import {Review} from '../models/Review';
import {Promotion} from './promotions';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { ManagedAsset, stageAsset, finishAsset, saveWithAssets, reapAssets, abandonAssets } from './assetLifecycle';
import Product from '../models/Product';
import Category from '../models/Category';
import Order from '../models/Order';
import Proof from '../models/Proof';
import DesignTemplate from '../models/DesignTemplate';
import DesignSample from '../models/DesignSample';
import SiteSettings from '../models/SiteSettings';
import Enquiry from '../models/Enquiry';
import { privateCloudinary } from '../config/cloudinary';

test('abandonment, lost upload results, duplicate templates, linked covers, expired leases and destroy retries', async t => {
    type Row = { _id: string; owner: mongoose.Types.ObjectId; delivery: string; resource: string;
        state: string; dueAt: Date; lease?: string; failures: number; errorCode?: string };
    let rows = new Map<string, Row>();
    const owner = new mongoose.Types.ObjectId();
    t.mock.method(ManagedAsset, 'create', async (row: Row) => {
        assert.equal(row.owner, owner);
        assert.ok(row.dueAt.getTime() > Date.now());
        rows.set(row._id, { ...row, state: 'pending', failures: 0 });
    });
    t.mock.method(ManagedAsset, 'updateOne', async (filter: Partial<Row> & { $or?: Row[] },
        update: { $set: Partial<Row>; $inc?: { failures: number } }) => {
        const row = rows.get(filter._id!)!;
        if (filter.$or) {
            if (!(row.state === 'ready' && row.owner.equals(filter.$or[0].owner)) &&
                !(row.state === 'linked' && row.delivery === 'upload')) return { matchedCount: 0 };
        } else if (row.state !== filter.state || row.lease !== filter.lease) return { matchedCount: 0 };
        Object.assign(row, update.$set);
        if (update.$inc) row.failures++;
        return { matchedCount: 1 };
    });
    t.mock.method(ManagedAsset, 'updateMany', async (filter: { _id: { $in: string[] }; state: string }) => {
        for (const id of filter._id.$in) {
            const row = rows.get(id)!;
            if (row.state === filter.state) row.dueAt = new Date(0);
        }
    });
    t.mock.method(ManagedAsset, 'findOneAndUpdate', async (_filter: unknown, update: { $set: Partial<Row> }) => {
        const row = [...rows.values()].find(row => ['ready', 'pending', 'deleting'].includes(row.state) && row.dueAt <= new Date());
        return row ? Object.assign(row, update.$set) : null;
    });
    t.mock.method(mongoose.connection, 'transaction', async (work: (session: object) => Promise<unknown>) => {
        const before = new Map([...rows].map(([key, row]) => [key, { ...row }]));
        try { return await work({}); } catch (err) { rows = before; throw err; }
    });
    const preview = await stageAsset(owner, 'upload', 'image');
    const url = 'https://assets.test/' + preview.id + '.png';
    const privateFile = await stageAsset(owner, 'authenticated', 'raw');
    const unknown = await stageAsset(owner, 'upload', 'image');
    await assert.rejects(finishAsset(unknown.id, 'unexpected'), /mismatch/);
    assert.equal(rows.get(unknown.id)?.state, 'pending');
    await finishAsset(preview.id, preview.id, url);
    await finishAsset(privateFile.id, privateFile.id);
    await assert.rejects(saveWithAssets({ imageUrl: url }, new mongoose.Types.ObjectId(), async () => {}), /unavailable/);
    await assert.rejects(saveWithAssets({ storageKey: privateFile.id, previewUrl: url }, owner, async () => {
        throw Error('duplicate template');
    }), /duplicate/);
    assert.equal(rows.get(preview.id)?.state, 'ready');
    assert.equal(rows.get(privateFile.id)?.state, 'ready');
    const cover = await stageAsset(owner, 'upload', 'image');
    const imageUrl = 'https://assets.test/' + cover.id + '.png';
    await finishAsset(cover.id, cover.id, imageUrl);
    await saveWithAssets({ imageUrl }, owner, async () => {});
    await saveWithAssets({ gallery: [imageUrl] }, new mongoose.Types.ObjectId(), async () => {});
    const history = await stageAsset(owner, 'authenticated', 'image');
    const old = await stageAsset(owner, 'upload', 'image');
    for (const model of [Review,Promotion,Proof, SiteSettings, Product, Category, Enquiry, DesignSample, DesignTemplate])
        t.mock.method(model, 'exists', async () => null);
    t.mock.method(Order, 'exists', async (filter: Record<string, unknown>) =>
        filter['attachments.storageKey'] === history.id || JSON.stringify(filter, (_, v) => v instanceof RegExp ? v.source : v)
            .includes(old.name) ? { _id: owner } : null);
    const removed: string[] = [];
    let failed = false;
    t.mock.method(privateCloudinary.uploader, 'destroy', async (id: string, options: {type: string; resource_type: string}) => {
        const row = rows.get(id)!;
        assert.equal(options.type, row.delivery);
        assert.equal(options.resource_type, row.resource);
        if (id === privateFile.id && !failed) { failed = true; throw Error('provider offline'); }
        removed.push(id);
        return { result: 'ok' };
    });
    const logs = t.mock.method(console, 'warn', () => {});
    await abandonAssets([{ publicId: privateFile.id }, { publicId: cover.id }]);
    await reapAssets();
    assert.equal(rows.get(privateFile.id)?.errorCode, 'CLEANUP_FAILED');
    assert.equal(rows.get(privateFile.id)?.failures, 1);
    assert.equal(rows.get(privateFile.id)!.dueAt > new Date(), true);
    assert.equal(logs.mock.calls.length, 1);
    for (const row of rows.values()) row.dueAt = new Date(0);
    await Promise.all([reapAssets(), reapAssets()]);
    assert.deepEqual(removed.sort(), [privateFile.id, unknown.id, preview.id].sort());
    for (const id of [cover.id, old.id, history.id]) assert.equal(rows.get(id)?.state, 'linked');
    await assert.rejects(saveWithAssets({ previewUrl: url }, owner, async () => {}), /unavailable/);
});
