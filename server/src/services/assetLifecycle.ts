import { observeItem, retryEvent, serviceEvent } from './diagnostics';
import { workerControl } from './workerControl';
import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession, Schema, model } from 'mongoose';
import { privateCloudinary } from '../config/cloudinary';
import { AppError } from '../utils/AppError';
import Category from '../models/Category';
import {Review} from '../models/Review';
import {Promotion} from './promotions';
import Product from '../models/Product';
import DesignTemplate from '../models/DesignTemplate';
import DesignSample from '../models/DesignSample';
import SiteSettings from '../models/SiteSettings';
import Order from '../models/Order';
import Proof from '../models/Proof';
import Enquiry from '../models/Enquiry';

type Delivery = 'authenticated' | 'upload';
type Resource = 'raw' | 'image';
const schema = new Schema({
    _id: { type: String, required: true },
    owner: { type: Schema.Types.ObjectId, required: true },
    delivery: { type: String, enum: ['authenticated', 'upload'], required: true },
    resource: { type: String, enum: ['raw', 'image'], required: true },
    state: { type: String, enum: ['pending', 'ready', 'linked', 'deleting', 'deleted'], default: 'pending' },
    url: String, dueAt: Date, lease: String, failures: { type: Number, default: 0 }, errorCode: String,
}, { timestamps: true, versionKey: false });
// Not a TTL index. A document is evidence of a provider side effect.
schema.index({ state: 1, dueAt: 1 });
export const ManagedAsset = model('ManagedAsset', schema);
const lifetime = 24 * 3600000;
const managed = /al-falah-art\/(?:catalog|private-references)\/staged-[a-f0-9-]{36}(?:\.pdf)?/;

export async function stageAsset(owner: mongoose.Types.ObjectId, delivery: Delivery, resource: Resource) {
    const folder = 'al-falah-art/' + (delivery === 'upload' ? 'catalog' : 'private-references');
    const name = 'staged-' + randomUUID() + (resource === 'raw' ? '.pdf' : '');
    const id = folder + '/' + name;
    await ManagedAsset.create({ _id: id, owner, delivery, resource, dueAt: new Date(Date.now() + lifetime) });
    return { id, folder, name };
}

export async function finishAsset(id: string, actual: string, url?: string) {
    if (actual !== id || (url !== undefined && !url.includes(id))) throw new AppError('Upload identity mismatch', 502);
    const changed = await ManagedAsset.updateOne({ _id: id, state: 'pending' }, { $set: { state: 'ready', url } });
    if (!changed.matchedCount) throw new AppError('Upload expired. Please upload it again.', 409);
}

// The reference and the transition to linked must commit together. A reaper
// that wins the write race makes the save fail instead of leaving a broken file.
export async function linkAssets(ids: readonly string[], owner: mongoose.Types.ObjectId, session: ClientSession) {
    for (const id of new Set(ids)) {
        const result = await ManagedAsset.updateOne({
            _id: id,
            $or: [{ state: 'ready', owner, dueAt: { $gt: new Date() } }, { state: 'linked', delivery: 'upload' }],
        }, { $set: { state: 'linked' }, $unset: { dueAt: 1, errorCode: 1 } }, { session });
        if (!result.matchedCount) throw new AppError('Photo or file unavailable. Please upload it again.', 409);
    }
}

export function saveWithAssets<T>(input: Record<string, unknown>, owner: mongoose.Types.ObjectId | undefined,
    write: (session?: ClientSession) => Promise<T>, transactional = false): Promise<T> {
    const candidates = [input.storageKey, input.previewUrl, input.imageUrl, input.heroImageUrl, input.shopLogoUrl,
        input.managerPhotoUrl, ...(Array.isArray(input.gallery) ? input.gallery : [])];
    const ids = candidates.flatMap(value => typeof value === 'string' ? value.match(managed)?.[0] ?? [] : []);
    if (!ids.length && !transactional) return write();
    if (!owner) throw new AppError('Sign in before saving uploads.', 401);
    return mongoose.connection.transaction(async session => {
        await linkAssets(ids, owner, session);
        return write(session);
    });
}

export async function abandonAssets(assets: readonly { publicId: string }[]) {
    const ids = assets.map(asset => asset.publicId);
    if (!ids.length) return;
    // If scheduling fails, the durable original deadline still applies.
    await ManagedAsset.updateMany({ _id: { $in: ids }, state: 'ready' }, { $set: { dueAt: new Date() } })
        .catch(() => serviceEvent('ASSET_PENDING'));
}

async function referenced(id: string, delivery: string) {
    if (delivery === 'authenticated') {
        return await Order.exists({ 'attachments.storageKey': id }) || await Proof.exists({ storageKey: id }) ||
            await DesignTemplate.exists({ storageKey: id }) ||
            await Enquiry.exists({ $or: [{ 'privateFiles.storageKey': id }, { 'privateProof.storageKey': id }] });
    }
    // Generated IDs contain only letters, digits, slashes and hyphens. Also
    // recognize transformed public URLs and snapshots retained by inactive jobs.
    const match = new RegExp(id);
    return await Review.exists({mediaUrls:match}) || await Promotion.exists({$or:[{"rule.imageUrl":match},{"rule.mobileImage":match}]}) || await Product.exists({ $or: [{ imageUrl: match }, { gallery: match }] }) ||
        await Category.exists({ imageUrl: match }) || await DesignSample.exists({ imageUrl: match }) ||
        await DesignTemplate.exists({ previewUrl: match }) ||
        await SiteSettings.exists({ $or: [{ shopLogoUrl: match }, { heroImageUrl: match }, { managerPhotoUrl: match }] }) ||
        await Order.exists({ $or: [{ 'productSnapshot.imageUrl': match }, { 'designSampleSnapshot.imageUrl': match },
            { 'recordSnapshot.shop.shopLogoUrl': match }] }) || await Enquiry.exists({ 'recordSnapshot.shop.shopLogoUrl': match });
}

export async function reapAssets(limit = 8) {
    for (let i = 0; !workerControl.stopping && i < limit; i++) {
        const lease = randomUUID();
        const asset = await ManagedAsset.findOneAndUpdate({
            state: { $in: ['pending', 'ready', 'deleting'] }, dueAt: { $lte: new Date() },
        }, { $set: { state: 'deleting', lease, dueAt: new Date(Date.now() + 300000) } },
        { sort: { dueAt: 1 }, returnDocument: 'after' });
        if (!asset) return;
        observeItem(asset.createdAt);
        const guard = { _id: asset._id, state: 'deleting', lease } as const;
        try {
            if (!asset._id || asset._id.match(managed)?.[0] !== asset._id) throw Error();
            const keep = await referenced(asset._id, asset.delivery);
            if (!keep) {
                const response = await privateCloudinary.uploader.destroy(asset._id, {
                    type: asset.delivery, resource_type: asset.resource, invalidate: true,
                });
                if (!['ok', 'not found'].includes(response?.result)) throw Error();
            }
            await ManagedAsset.updateOne(guard, {
                $set: { state: keep ? 'linked' : 'deleted' }, $unset: { dueAt: 1, lease: 1, errorCode: 1 },
            });
        } catch {
            const delay = Math.min(3600000, 60000 * 2 ** Math.min(asset.failures, 6));
            await ManagedAsset.updateOne(guard, { $inc: { failures: 1 }, $unset: { lease: 1 },
                $set: { errorCode: 'CLEANUP_FAILED', dueAt: new Date(Date.now() + delay) } });
            retryEvent('CLEANUP_FAILED');
        }
    }
}
