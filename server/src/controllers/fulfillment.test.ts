import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import type { RequestHandler } from 'express';
import sharp from 'sharp';
import { privateCloudinary } from '../config/cloudinary';
import Order from '../models/Order';
import Proof from '../models/Proof';
import Payment from '../models/Payment';
import GatewayEvent from '../models/GatewayEvent';
import InventoryItem from '../models/InventoryItem';
import StockReservation from '../models/StockReservation';
import Product from '../models/Product';
import { ManagedAsset } from '../services/assetLifecycle';
import { reviseArtwork } from './recoveryController';
import { uploadOrderProof, decideOrderProof } from './proofController';
import { changeAdminOrderState, completeOrder, dispatchCourierOrder, getMyOrder } from './orderController';

function query<T>(value:T) {
    return { select() { return this; }, sort() { return this; }, session() { return this; },
        lean: () => value, then(resolve:(data:T) => unknown) { return resolve(value); } };
}

for (const fulfillmentMode of ['pickup','courier'] as const)
test(fulfillmentMode + ' keeps originals, approves only the latest proof, consumes once and requires full payment', async t => {
    const owner = new Types.ObjectId(), staff = new Types.ObjectId();
    const order = new Order({
        state:'ARTWORK_REVIEW', userId:owner, fulfillmentMode, designSourceSnapshot:{source:'customer_artwork'},
        productSnapshot:{productId:new Types.ObjectId(),productName:'Test',imageUrl:'https://example.test/print'},
        priceSnapshot:{totalPaise:20000,advancePaise:10000}, quantity:2,
        attachments:[{storageKey:'original',originalName:'first.png',mimeType:'image/png',sizeBytes:99}],
    });
    const transaction = (run:(s:object) => Promise<unknown>) => run({});
    t.mock.method(mongoose,'startSession',async () => ({withTransaction:transaction,endSession() {}}));
    t.mock.method(mongoose.connection,'transaction',transaction);
    t.mock.method(order,'save',async () => order);
    t.mock.method(Order,'findOneAndUpdate',async () => order);
    t.mock.method(Order,'findOne',() => query(order));
    t.mock.method(Order,'updateOne',async (_filter:unknown, update:{$push:{attachments:typeof order.attachments[number]}}) => {
        order.attachments.push(update.$push.attachments);
    });
    t.mock.method(Product,'findById',async () => ({}));
    const proofs:InstanceType<typeof Proof>[] = [];
    t.mock.method(Proof,'create',async ([row]:object[]) => {
        const proof = new Proof(row);
        await proof.validate();
        t.mock.method(proof,'save',async () => proof);
        proofs.push(proof);
        return [proof];
    });
    t.mock.method(Proof,'findOne',({ _id }:{ _id?:string }) => query(
        _id ? proofs.find(p => p.id === _id) : proofs.at(-1)));
    t.mock.method(Proof,'find',() => query(proofs));
    const stock = { _id:new Types.ObjectId(),state:'confirmed',quantity:2 };
    let consumptions = 0;
    t.mock.method(StockReservation,'findOne',({state}:{state?:string}) => query(state ? null : stock));
    t.mock.method(StockReservation,'findOneAndUpdate',async () => {
        assert.equal(stock.state,'confirmed');
        stock.state = 'consumed';
        return stock;
    });
    t.mock.method(InventoryItem,'updateOne',async (_filter:unknown, update:{ $inc:object }) => {
        assert.deepEqual(update.$inc,{onHandQuantity:-2,reservedQuantity:-2});
        consumptions++;
        return {modifiedCount:1};
    });
    const receipt = () => ({_id:new Types.ObjectId(),orderId:order._id,status:'verified',createdAt:new Date(),
        amountPaise:10000,provider:'offline',method:'cash',recordedBy:staff});
    const receipts = [receipt()];
    t.mock.method(Payment,'find',() => query(receipts));
    t.mock.method(GatewayEvent,'find',() => query([]));
    const stored = new Set<string>();
    t.mock.method(ManagedAsset,'create',async () => ({}));
    t.mock.method(ManagedAsset,'updateOne',async () => ({matchedCount:1}));
    const buffer = await sharp({create:{width:300,height:300,channels:3,background:'white'}}).png().toBuffer();
    const file = { buffer, originalname:'latest.png',mimetype:'image/png',size:buffer.length };
    t.mock.method(privateCloudinary.uploader,'upload_stream',(opts:{folder:string;public_id:string;type:string},
        callback:(error:null,data:{public_id:string;bytes:number}) => void) => {
        assert.equal(opts.type,'authenticated');
        return new Writable({write(_chunk,_encoding,done) { done(); }, final(done) {
            const public_id = opts.folder+'/'+opts.public_id;
            stored.add(public_id);
            callback(null,{public_id,bytes:file.size});
            done();
        }});
    });
    let response:unknown;
    const res = { status() { return this; },json({data}:{data:unknown}) { response = data; } };
    async function invoke(handler:RequestHandler, actor:Types.ObjectId, body:object = {}, proofId?:string, upload?:object) {
        await handler({user:{_id:actor},params:{id:order.id,proofId},body,file:upload} as never,
            res as never,error => { throw error; });
    }
    const advance = (toState:string) => invoke(changeAdminOrderState,staff,{toState,note:'Correct alignment'});
    const share = () => invoke(uploadOrderProof,staff,{},undefined,file);
    const approve = (version:number, actor=owner) => invoke(decideOrderProof,actor,
        {decision:'approved'},proofs[version-1].id);
    await advance('ARTWORK_CHANGES_REQUIRED');
    await assert.rejects(invoke(reviseArtwork,owner,{},undefined,{...file,buffer:Buffer.from('bad')}),{statusCode:400});
    assert.equal(stored.size,0);
    await invoke(reviseArtwork,owner,{},undefined,file);
    assert.equal(order.attachments.length,2);
    assert.equal(order.attachments[0].storageKey,'original');
    await advance('DESIGNING');
    await share();
    await assert.rejects(approve(1,new Types.ObjectId()),{statusCode:404});
    await invoke(decideOrderProof,owner,{decision:'changes_requested',comment:'Move title'},proofs[0].id);
    await share();
    await assert.rejects(approve(1),{statusCode:409});
    await approve(2);
    await assert.rejects(approve(2),{statusCode:409});
    assert.deepEqual(proofs.map(p => [p.version,p.customerDecision]),[[1,'changes_requested'],[2,'approved']]);
    assert.deepEqual(stored,new Set([order.attachments[1].storageKey,...proofs.map(p => p.storageKey)]));
    await advance('PRINTING');
    await advance('QUALITY_CHECK');
    const pickup = fulfillmentMode === 'pickup';
    await advance(pickup ? 'READY_FOR_PICKUP' : 'READY_FOR_DISPATCH');
    const dispatch = () => invoke(dispatchCourierOrder,staff,{carrier:'Courier',trackingNumber:'T01'});
    const finish = () => invoke(completeOrder,staff,pickup ? {collectionConfirmed:true} : {deliveryConfirmed:true});
    await assert.rejects(pickup ? finish() : dispatch(),{statusCode:409});
    receipts.push(receipt());
    if (!pickup) {
        await assert.rejects(finish(),{statusCode:409});
        await dispatch();
    }
    await assert.rejects(invoke(completeOrder,staff),{statusCode:400});
    await finish();
    assert.equal(consumptions,1);
    assert.equal(order.state,'COMPLETED');
    assert.deepEqual(order.stateHistory.map(item => item.toState),[
        'ARTWORK_CHANGES_REQUIRED','ARTWORK_REVIEW','DESIGNING','PROOF_SHARED','REVISION_REQUESTED',
        'DESIGNING','PROOF_SHARED','APPROVED_FOR_PRINT','PRINTING','QUALITY_CHECK',
        ...(pickup ? ['READY_FOR_PICKUP'] : ['READY_FOR_DISPATCH','DISPATCHED']),'COMPLETED',
    ]);
    for (const [index,item] of order.stateHistory.entries()) {
        const customer = [1,4,7].includes(index);
        assert.equal(item.actorType,customer ? 'customer' : 'admin');
        assert.equal(String(item.actorId),String(customer ? owner : staff));
    }
    await invoke(getMyOrder,owner);
    const view = response as {transactionHistory:unknown[];balanceDue:number;proofs:unknown[]};
    assert.equal(view.transactionHistory.length,2);
    assert.equal(view.balanceDue,0);
    assert.equal(view.proofs.length,2);
    assert.doesNotMatch(JSON.stringify(view),/storageKey|private-references|uploadedBy|actorId/);
});
