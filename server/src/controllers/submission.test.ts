import { ManagedAsset } from '../services/assetLifecycle';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import sharp from 'sharp';
import { privateCloudinary } from '../config/cloudinary';
import { getPriceEstimate, submitEnquiry, trackEnquiry } from './enquiryController';
import { estimateOrderPrice, requireQuote } from '../services/orderPricing';
import Settings from '../models/Settings';
import Enquiry from '../models/Enquiry';
import Order from '../models/Order';
import Product from '../models/Product';
import Category from '../models/Category';
import SiteSettings from '../models/SiteSettings';
import InventoryItem from '../models/InventoryItem';
import StockReservation from '../models/StockReservation';
import Customer from '../models/Customer';
import Coupon from '../models/Coupon';
import GatewayEvent from '../models/GatewayEvent';
import Payment from '../models/Payment';
import Proof from '../models/Proof';
import { createCustomerOrder, recoverCustomerOrder, listMyOrders, getMyOrder } from './orderController';

function query<T>(data: T) {
    return { skip(){return this;},limit(){return this;},populate() { return this; }, sort() { return this; }, select() { return this; }, session() { return this; }, lean() { return data; },
        then(resolve: (value: T) => unknown) { return resolve(data); } };
}

for (const mode of ['pickup', 'flat', 'weight'] as const)
test(mode + ' lost committed response: same owner, ordered bytes and nested form values recover one sale', async t => {
    const fulfillmentMode = mode === 'pickup' ? 'pickup' : 'courier';
    const tracked = mode !== 'weight';
    const choice = mode === 'pickup' ? undefined : { variantId:'copy',width:24,height:12,unit:'inch' as const };
    const source = { id:'rate',stockKey:'default',label:'Source',reference:'source',width:24,height:18,unit:'inch',
        tiers:[{minQty:1,unitPricePaise:10000}] };
    const inventory = { _id:new Types.ObjectId(),onHandQuantity:2,reservedQuantity:0 };
    const user = { _id: new Types.ObjectId(), email: 'test@example.test', emailVerified: true };
    const category = { _id: new Types.ObjectId(), name: 'Cards', isActive: true, formSchemaVersion: 1,
        formSchema: [] as unknown[], designSourcePolicy: 'studio_or_customer_artwork', briefType: 'General' };
    const product = { _id: new Types.ObjectId(), name: 'Print', categoryId: category._id, updatedAt: new Date(),
        isActive: true, imageUrl:'https://example.test/image', shippingWeightGrams:250,
        ...(choice && { customSizing: { minWidth:1,minHeight:1,maxWidth:36,maxHeight:36,rotate:false,
            method: mode === 'flat' ? 'area' : 'sheet' },
            variants:[source,{...source,id:'copy',label:'Copy',tiers:[],sharedRatesFrom:source.id}] }),
        pricingSlabs: [{ minQty: 1, unitPricePaise: 10000 }] };
    const coupon = { _id: new Types.ObjectId(), code: 'SAVE', isActive: true, discountType: 'fixed',
        discountValue: 100, minimumSubtotalPaise: 0, validFrom: new Date(0), validUntil: new Date('2099-01-01'),
        redemptionCount: 0, maxRedemptions: 1 };
    const effects = { order: 0, stock: 0, coupon: 0, upload: 0, deletion: 0 };
    let saved: InstanceType<typeof Order> | undefined;
    t.mock.method(mongoose, 'startSession', async () => ({
        withTransaction: async (run: () => Promise<void>) => run(), endSession() {},
    }));
    t.mock.method(Order, 'findOne', (where: { userId: Types.ObjectId; idempotencyKey: string; _id:string; trackingToken:string }) => {
        if (where.trackingToken) return query(where.trackingToken === saved?.trackingToken ? saved?.toObject() : null);
        if (where._id) return query(user._id.equals(where.userId) && where._id === saved?.id ? saved?.toObject() : null);
        return query(user._id.equals(where.userId) && where.idempotencyKey === saved?.idempotencyKey ? saved : null);
    });
    t.mock.method(Order,'find',() => query([saved?.toObject()]));
    t.mock.method(Enquiry,'findOne',() => query(null));
    t.mock.method(Payment,'find',() => query([]));
    t.mock.method(GatewayEvent,'find',() => query([]));
    t.mock.method(Proof,'find',() => query([]));
    t.mock.method(StockReservation,'findOne',() => query(null));
    t.mock.method(Order, 'create', async ([row]: object[]) => {
        effects.order++;
        saved = new Order({ ...row, orderNumber: 'AFA-1', trackingToken: 'private-secret' });
        return [saved];
    });
    t.mock.method(Customer, 'findOne', () => query({ _id: new Types.ObjectId(), save: async () => {} }));
    t.mock.method(Product, 'findById', () => query(product));
    t.mock.method(Product, 'findOne', () => query(product));
    t.mock.method(Category, 'findById', () => query(category));
    t.mock.method(Category, 'findOne', () => query(category));
    t.mock.method(SiteSettings, 'findOne', () => query({ processingDays: 3, deliveryDays: 2,
        advancePaymentPercent:50, deliveryChargeMode:mode === 'weight' ? mode : 'flat', weightRatePaisePerKg:1000,
        minimumDeliveryChargePaise:0,flatDeliveryChargePaise:400 }));
    t.mock.method(Coupon, 'findOne', () => query(coupon));
    t.mock.method(Coupon, 'updateOne', async () => {
        coupon.redemptionCount++;
        effects.coupon++;
        return { modifiedCount:1 };
    });
    t.mock.method(InventoryItem,'exists',() => query(null));
    t.mock.method(InventoryItem,'findOne',() => query(tracked ? inventory : null));
    t.mock.method(InventoryItem,'updateOne',async (_filter:unknown, change: { $inc:{reservedQuantity:number} }) => {
        inventory.reservedQuantity += change.$inc.reservedQuantity;
        return {modifiedCount:1};
    });
    t.mock.method(StockReservation, 'create', async () => { effects.stock++; });
    t.mock.method(ManagedAsset, 'create', async () => ({}));
    t.mock.method(ManagedAsset, 'updateOne', async () => ({ matchedCount: 1 }));
    t.mock.method(privateCloudinary.uploader, 'destroy', async () => { effects.deletion++; });
    t.mock.method(privateCloudinary.uploader, 'upload_stream', (opts: { folder: string; public_id: string },
        cb: (err: null, data: { public_id: string; bytes: number }) => void) =>
        new Writable({ write(_chunk, _encoding, done) { done(); }, final(done) {
            effects.upload++;
            cb(null, { public_id: opts.folder + '/' + opts.public_id, bytes: 100 });
            done();
        } }));
    const buffer = await sharp({ create: { width: 300, height: 300, channels: 3, background: 'white' } }).png().toBuffer();
    const accepted = await estimateOrderPrice({ productId: String(product._id), quantity: 2,
        fulfillmentMode, choice, couponCode: 'SAVE' });
    const total = mode === 'pickup' ? 19900 : mode === 'flat' ? 40300 : 20400;
    assert.equal(accepted.totalPaise,total);
    assert.equal(accepted.advancePaise,total/2);
    assert.equal(accepted.balancePaise,total/2);
    const body = { formSchemaVersion: 1, expectedRevision: accepted.revision,
        expectedTotalPaise: accepted.totalPaise, expectedAdvancePaise: accepted.advancePaise,
        productId: String(product._id), quantity: '2', fulfillmentMode, couponCode: 'SAVE',
        ...(choice && {choice:JSON.stringify(choice), shippingAddress:JSON.stringify({
            recipientName:'Test',phone:'9876543210',addressLine1:'Road',city:'City',postalCode:'110025',
        })}),
        contactName: 'Test', phone: '9876543210', designSelection: '{"source":"customer_artwork"}',
        customizationData: '{"categoryFields":{},"textDirections":{}}' };
    const req = { user, body, get: () => 'opaque-reference', files: [
        { buffer, originalname: 'old.png', mimetype: 'image/png', size: buffer.length },
    ] };
    let output: unknown, dropped = true;
    const res = { status() { return this; }, set() { return this; }, json(value: { data: unknown }) {
        if (dropped) throw Error('response lost');
        output = value.data;
    } };
    const next = (err: unknown) => { throw err; };
    const submit = () => createCustomerOrder(req as never, res as never, next);
    product.name = 'Renamed print';
    product.updatedAt = new Date(Date.now() + 50);
    category.formSchemaVersion++;
    category.formSchema = [{ key: 'title', type: 'text', label: 'Title', required: true }];
    await assert.rejects(submit(), /order form changed/);
    assert.equal(effects.upload, 0);
    body.formSchemaVersion = 2;
    await assert.rejects(submit(), /required/);
    body.customizationData = '{"categoryFields":{"title":"Print"},"textDirections":{}}';
    await assert.rejects(submit(), /response lost/);
    dropped = false;
    assert.ok(saved);
    const check = (id: Types.ObjectId) => recoverCustomerOrder({ user: { _id: id }, get: req.get } as never,
        res as never, next);
    await check(new Types.ObjectId());
    assert.equal(output, null);
    await check(user._id);
    assert.deepEqual(output, { id: saved.id, orderNumber: saved.orderNumber, state: saved.state });
    req.files[0] = { ...req.files[0], buffer: Buffer.from(buffer), originalname: 'reselected.png' };
    assert.equal(saved.formSnapshot.version, 2);
    assert.equal(saved.formSnapshot.fields.length, 1);
    category.formSchema.length = 0;
    assert.equal(saved.formSnapshot.fields.length, 1);
    body.customizationData = '{"textDirections":{}, "categoryFields":{"title":"Print"}}';
    await submit();
    assert.equal((output as { id: string }).id, saved.id);
    body.quantity = '3';
    await assert.rejects(submit(), { statusCode: 409 });
    body.quantity = '2';
    req.files[0].buffer = Buffer.from('different');
    await assert.rejects(submit(), { statusCode: 409 });
    assert.deepEqual(effects, { order: 1, stock: Number(tracked), coupon: 1, upload: 1, deletion: 0 });
    assert.equal(inventory.reservedQuantity,tracked ? 2 : 0);
    assert.equal(coupon.redemptionCount,1);
    assert.equal(saved.shippingWeightGrams,500);
    assert.equal(saved.printChoice?.variantId,choice?.variantId);
    assert.equal(saved.fulfillmentMode,fulfillmentMode);
    assert.ok(saved.advanceExpiresAt && saved.advanceExpiresAt > new Date());
    for (const field of ['unitPricePaise','totalPaise','advancePaise','balancePaise','deliveryChargePaise','discountPaise'] as const)
        assert.equal(saved.priceSnapshot[field],accepted[field],field);
    const request = {user, params:{id:saved.id,trackingToken:saved.trackingToken}};
    for (const read of [listMyOrders,getMyOrder,trackEnquiry]) {
        await read(request as never,res as never,next);
        type ReadModel = {
            orderNumber:string; priceSnapshot:typeof accepted; balanceDue:number; amountPaid:number;
            trackingToken?:string; shippingAddress?:unknown;
        };
        const view = (Array.isArray(output) ? output[0] : output) as ReadModel;
        assert.equal(view.orderNumber,saved.orderNumber);
        assert.equal(view.priceSnapshot.totalPaise,total);
        assert.equal(view.balanceDue,total);
        assert.equal(view.amountPaid,0);
        if (read === getMyOrder) {
            assert.equal(view.priceSnapshot.advancePaise,total/2);
            assert.equal(view.priceSnapshot.balancePaise,total/2);
        }
        if (read === trackEnquiry) {
            assert.equal(view.priceSnapshot.deliveryChargePaise,accepted.deliveryChargePaise);
            assert.equal(view.trackingToken,undefined);
            assert.equal(view.shippingAddress,undefined);
        }
    }
});

function legacyFixture(t: import('node:test').TestContext) {
    const user = { _id: new Types.ObjectId(), email: 'buyer@example.test' };
    const category = { _id: new Types.ObjectId(), isActive: true, formSchemaVersion: 3, updatedAt: new Date(),
        formSchema: [{ key: 'ignored', label: 'Ignored', type: 'text', required: true }],
        designSourcePolicy: 'studio_or_customer_artwork', briefType: 'General' };
    const product = { _id: new Types.ObjectId(), isActive: true, categoryId: category._id, updatedAt: new Date(),
        formRevision: 3, formSchema: [{ key: 'title', label: 'Title', type: 'text', required: true }],
        name: 'Product', pricingSlabs: [{ minQty: 1, unitPricePaise: 10000 }] };
    const coupon = { _id: new Types.ObjectId(), code: 'SAVE', isActive: true, discountType: 'fixed',
        discountValue: 500, minimumSubtotalPaise: 0, validFrom: new Date(0), validUntil: new Date('2099-01-01'),
        redemptionCount: 0, maxRedemptions: 1 };
    const body = { productId: String(product._id), name: 'Buyer', phone: '9876543210', type: 'General', quantity: '1',
        deliveryMode: 'Pickup', offerCode: 'save', formSchemaVersion: 3,
        formData: JSON.stringify({ categoryFields: { title: 'Hello' }, designBrief: 'Design' }) };
    const req = { user, body, get: () => 'opaque-reference', files: [] as object[] };
    const effects = { users: 0, jobs: 0, redeemed: 0, uploads: 0 };
    let job: InstanceType<typeof Enquiry> | undefined;
    let output: { data: Record<string, unknown>; trackingToken: string };
    let status = 0;
    let stale = false;
    let failed = false;
    let dropped = false;
    let old: object | null = { deliveryCharge: 7.25, platformFeeType: 'fixed', platformFeeValue: 10 };
    const res = { status(code: number) { status = code; return this; }, set() { return this; },
        json(value: typeof output) { if (dropped) throw Error('response lost'); output = value; } };
    const next = (err: unknown) => { throw err; };
    t.mock.method(mongoose.connection, 'transaction', async (run: (s: object) => Promise<void>) => run({}));
    t.mock.method(SiteSettings, 'findOne', () => query(null));
    t.mock.method(SiteSettings, 'findOneAndUpdate', () => assert.fail('settings upsert'));
    t.mock.method(Settings, 'findOne', () => query(old));
    t.mock.method(Settings, 'create', () => assert.fail('legacy settings creation'));
    t.mock.method(Product, 'findById', () => query(product));
    t.mock.method(Product, 'findOne', () => query(product));
    t.mock.method(Category, 'findById', () => query(category));
    t.mock.method(Category, 'findOne', () => query(stale ? null : category));
    t.mock.method(InventoryItem, 'findOne', () => query(null));
    t.mock.method(InventoryItem, 'exists', () => query(false));
    t.mock.method(Coupon, 'findOne', (where: { code: string }) => query(where.code === 'SAVE' ? coupon : null));
    t.mock.method(Coupon, 'updateOne', async () => { effects.redeemed++; return { modifiedCount: 1 }; });
    t.mock.method(Customer, 'findOne', (where: { userId: Types.ObjectId }) => {
        assert.equal(where.userId, user._id);
        return query(null);
    });
    t.mock.method(Customer.prototype, 'save', async function(this: InstanceType<typeof Customer>) {
        assert.ok(this.userId?.equals(user._id));
        effects.users++;
    });
    t.mock.method(Enquiry, 'findOne', () => query(job));
    t.mock.method(Enquiry.prototype, 'save', async function(this: InstanceType<typeof Enquiry>) {
        await this.validate();
        this.trackingToken = 'private-token';
        job = this;
        effects.jobs++;
    });
    t.mock.method(ManagedAsset, 'create', async () => ({}));
    t.mock.method(ManagedAsset, 'updateOne', async () => ({ matchedCount: 1 }));
    t.mock.method(privateCloudinary.uploader, 'upload_stream', (opts: { folder: string; public_id: string },
        cb: (err: Error | null, data?: object) => void) => new Writable({
        write(_chunk, _encoding, done) { done(); }, final(done) {
            effects.uploads++;
            if (failed) cb(Error('upload failed'));
            else cb(null, { public_id: opts.folder + '/' + opts.public_id, bytes: 100 });
            done();
        },
    }));
    return { req, body, effects, category, coupon, job: () => job, status: () => status, output: () => output,
        stale: (state: boolean) => { stale = state; }, fail: (state: boolean) => { failed = state; },
        drop: (state: boolean) => { dropped = state; }, clearSettings: () => { old = null; },
        quote: () => getPriceEstimate(req as never, res as never, next),
        submit: () => submitEnquiry(req as never, res as never, next) };
}

test('legacy pickup ignores the old fixed fee, uses current coupon and shares read-only defaults', async t => {
    const f = legacyFixture(t);
    for (const mode of ['Pickup', 'Delivery']) {
        f.body.deliveryMode = mode;
        await f.quote();
        const price = f.output().data;
        const modern = await estimateOrderPrice({ productId: f.body.productId, quantity: 1,
            fulfillmentMode: mode === 'Pickup' ? 'pickup' : 'courier', couponCode: 'SAVE' });
        assert.equal(price.platformFee, 0);
        assert.equal(price.discount, 5);
        assert.equal(price.deliveryCharge, mode === 'Pickup' ? 0 : 7.25);
        assert.equal(price.totalPayable, modern.totalPaise / 100);
        assert.equal(price.advanceRequired, modern.advancePaise / 100);
    }
    f.clearSettings();
    f.body.offerCode = '';
    await f.quote();
    assert.equal(f.output().data.totalPayable, 100);
    f.body.offerCode = 'OLD-OFFER';
    await assert.rejects(f.quote(), /Coupon/);
    assert.deepEqual(f.effects, { users: 0, jobs: 0, redeemed: 0, uploads: 0 });
});

test('legacy intake rejects hidden, stale, over-limit and invalid form requests before commitment', async t => {
    const f = legacyFixture(t);
    f.category.isActive = false;
    await assert.rejects(f.quote(), /category/);
    await assert.rejects(f.submit(), /category/);
    f.category.isActive = true;
    f.body.quantity = '1000001';
    await assert.rejects(f.submit(), /quantity/i);
    f.body.quantity = '1';
    f.stale(true);
    await assert.rejects(f.submit(), /category changed/);
    f.stale(false);
    f.body.formSchemaVersion = 1;
    await assert.rejects(f.submit(), /form has changed/);
    f.body.formSchemaVersion = 3;
    f.body.formData = '{}';
    await assert.rejects(f.submit(), { fieldErrors: { 'custom-title': 'This field is required.' } });
    assert.deepEqual(f.effects, { users: 0, jobs: 0, redeemed: 0, uploads: 0 });
});

test('legacy files stage first, one user, promotion and effective form survive a lost response', async t => {
    const f = legacyFixture(t);
    const buffer = await sharp({ create: { width: 300, height: 300, channels: 3, background: 'white' } }).png().toBuffer();
    f.req.files = [{ originalname: 'art.png', mimetype: 'image/png', size: buffer.length, buffer }];
    f.fail(true);
    await assert.rejects(f.submit(), /upload failed/);
    assert.deepEqual(f.effects, { users: 0, jobs: 0, redeemed: 0, uploads: 1 });
    f.fail(false);
    f.drop(true);
    await assert.rejects(f.submit(), /response lost/);
    f.drop(false);
    f.coupon.redemptionCount = 1;
    await f.submit();
    assert.equal(f.status(), 200);
    assert.equal(f.output().trackingToken, 'private-token');
    assert.equal(f.job()?.pricingSnapshot.totalPayable, 95);
    assert.equal(f.job()?.formSchemaSnapshot?.version, 3);
    assert.equal(f.job()?.formData.categoryFields.title, 'Hello');
    assert.equal(f.job()?.couponSnapshot?.code, 'SAVE');
    f.body.quantity = '2';
    await assert.rejects(f.submit(), /different enquiry/);
    assert.deepEqual(f.effects, { users: 1, jobs: 1, redeemed: 1, uploads: 2 });
});
test('equal priced sheet choices cannot reuse the other quote, even on the same billed sheet', async t => {
    const variant = require('../../../shared/catalog.fixture.json').variant;
    const product = { _id: new Types.ObjectId(), isActive: true, variants: [variant, { ...variant, id: 'other' }],
        customSizing: { method: 'sheet', minWidth: 1, minHeight: 1, maxWidth: 24, maxHeight: 24, rotate: true } };
    t.mock.method(Product, 'findById', () => query(product));
    t.mock.method(SiteSettings, 'findOne', () => query(new SiteSettings()));
    t.mock.method(InventoryItem, 'findOne', () => query({ onHandQuantity: 100, reservedQuantity: 0 }));
    const quote = (variantId: string) => estimateOrderPrice({ productId: String(product._id), quantity: 10,
        fulfillmentMode: 'pickup', choice: { variantId, width: 2, height: 3, unit: 'inch' } });
    const a = await quote('blue'), b = await quote('other');
    assert.equal(a.totalPaise, b.totalPaise);
    assert.deepEqual(a.printChoice, b.printChoice);
    assert.throws(() => requireQuote({ expectedTotalPaise: a.totalPaise, expectedAdvancePaise: a.advancePaise,
        expectedRevision: a.revision }, b), /Review/);
});
test('legacy staff queue searches snapshots before paging and returns a recoverable missing detail', async t => {
    const { getAdminEnquiries, getAdminEnquiryById } = await import('./enquiryController');
    const names = () => ({ session() { return this; }, distinct: async () => [] });
    t.mock.method(Customer, 'find', names);
    t.mock.method(Product, 'find', names);
    t.mock.method(Enquiry, 'find', (where: { status: object; $or: Record<string, RegExp>[] }) => {
        assert.deepEqual(where.status, { $in: ['Revision Requested'] });
        const pattern = where.$or[0]['recordSnapshot.customer.name'];
        assert.ok(pattern.test('A+B'));
        assert.equal(pattern.test('AB'), false);
        let offset = 0;
        return { select() { return this; }, populate() { return this; },
            sort(order: object) { assert.deepEqual(order, { createdAt: -1, _id: -1 }); return this; },
            skip(n: number) { offset = n; return this; }, limit(n: number) { assert.equal(n, 25); return this; },
            lean: async () => Array.from({ length: 26 }, (_, i) => ({ _id: i })).slice(offset, offset + 25) };
    });
    for (const [page, count] of [[1, 24], [2, 2], [3, 0]]) {
        let body;
        await getAdminEnquiries({ query: { page, q: 'A+B', status: 'Revision Requested' } } as never,
            { set() { return this; }, json(value: unknown) { body = value; } } as never, err => { throw err; });
        assert.deepEqual(body, { success: true, data: Array.from({ length: count }, (_, i) => ({ _id: (page - 1) * 24 + i })),
            pagination: { page, hasMore: page === 1 } });
    }
    t.mock.method(Enquiry, 'findById', () => ({ populate() { return this; }, then(done: (item: null) => void) { done(null); } }));
    let missing;
    await getAdminEnquiryById({ params: { id: 'a'.repeat(24) } } as never, {} as never, error => { missing = error; });
    assert.match(String(missing), /Enquiry not found/);
});
test('legacy proof changes preserve the original, require the reviewed version and unlock payment only on approval', async () => {
    const { decideProof, shareProof, proofVersion, canShareProof } = await import('../services/legacyProof');
    const job = new Enquiry({ status: 'Content/Design Approved', privateProof: { storageKey: 'private1', mimeType: 'image/png' } });
    assert.equal(proofVersion(job), 1);
    assert.equal(canShareProof(job), false);
    assert.throws(() => decideProof(job, 1, '   '));
    decideProof(job, 1, '  Fix the name  ');
    assert.equal(job.status, 'Revision Requested');
    assert.equal(job.revisionNote, 'Fix the name');
    assert.throws(() => decideProof(job, 1));
    const second = { storageKey: 'private2', mimeType: 'image/png' };
    assert.throws(() => shareProof(job, 0, second));
    shareProof(job, 1, second);
    assert.equal(job.proofHistory?.[0]?.file?.storageKey, 'private1');
    assert.equal(job.proofHistory?.[0]?.note, 'Fix the name');
    assert.equal(proofVersion(job), 2);
    assert.throws(() => decideProof(job, 1));
    assert.equal(job.status, 'Content/Design Approved');
    decideProof(job, 2);
    assert.equal(job.status, 'Awaiting Payment');
    assert.throws(() => shareProof(job, 2, second));
    assert.throws(() => decideProof(job, 2, 'Too late'));
});

import { saveMyAddress } from './customerController';
import { deliveryAddress } from '../../../shared/address.mjs';

test('profile and courier addresses preserve each script, invalid defaults fail before a customer read', async t => {
    const base = { recipientName: ' Test ', phone: '09876 543210', city: 'City', postalCode: '۱۱۰ ۰۲۵' };
    const customer = new Customer({ name: 'Test', phone: '9876543210', addresses: [{
        ...base, addressLine1: 'Main', isDefault: true,
    }] });
    let reads = 0;
    t.mock.method(Customer, 'findOne', async () => { reads++; return customer; });
    t.mock.method(customer, 'save', async () => customer);
    async function save(values: object) {
        let error, data;
        await saveMyAddress({ body: { ...base, addressLine1: 'Main', isDefault: true, ...values } } as never,
            { status(code: number) { assert.equal(code, 201); return this; },
                json(payload: { data: object }) { data = payload.data; } } as never, err => { error = err; });
        return { error, data };
    }
    for (const bad of [{addressLine1:'x'.repeat(180)+'A'}, {city:'  '}, {addressLine2:'y'.repeat(181)},
        {phone:'++91'}, {phone:'0000000000'}, {postalCode:'000000'}, {postalCode:'A11000'}, {isDefault:'yes'}]) {
        assert.ok((await save(bad)).error);
    }
    assert.equal(reads, 0);
    assert.equal(customer.addresses.length, 1);
    assert.equal(customer.addresses[0].isDefault, true);
    for (const letter of ['A', 'घ', 'ب']) {
        const street = letter.repeat(179) + '7';
        const result = await save({ addressLine1: '  ' + street + '  ' });
        assert.equal(result.error, undefined);
        assert.equal(customer.addresses.at(-1)?.addressLine1, street);
        assert.equal(customer.addresses.filter(a => a.isDefault).length, 1);
        assert.equal(customer.addresses.at(-1)?.phone, '+919876543210');
        assert.equal(customer.addresses.at(-1)?.postalCode, '110025');
        assert.equal(deliveryAddress({ ...base, addressLine1: street }).data?.addressLine1, street);
    }
});
