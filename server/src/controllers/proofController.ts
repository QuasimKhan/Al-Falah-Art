import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order';
import Proof from '../models/Proof';
import { privateCloudinary } from '../config/cloudinary';
import { transitionOrder } from '../services/orderTransitions';
import { AppError } from '../utils/AppError';
import { queueOrderMilestone } from '../services/communications';

export async function uploadOrderProof(req: Request, res: Response, next: NextFunction) {
    const file = req.file as (Express.Multer.File & { filename?: string }) | undefined;
    const orderId = String(req.params.id);
    let createdProof: { id: string; version: number } | undefined;
    try {
        if (!file) throw new AppError('Choose a PDF, PNG, or JPG proof file', 400);
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const order = await Order.findById(orderId).session(session);
                if (!order) throw new AppError('Order not found', 404);
                if (!['DESIGNING', 'REVISION_REQUESTED'].includes(order.state)) throw new AppError('A proof can only be shared while the order is being designed', 409);
                if (order.state === 'REVISION_REQUESTED') transitionOrder(order, 'DESIGNING', { type: 'admin', id: req.user?._id.toString() }, 'Revision work started');
                const version = (await Proof.findOne({ orderId: order._id }).sort({ version: -1 }).select('version').session(session))?.version ?? 0;
                const mimeType = file.mimetype as 'application/pdf' | 'image/png' | 'image/jpeg';
                const [proof] = await Proof.create([{ orderId: order._id, version: version + 1, storageKey: file.filename ?? file.path, originalName: file.originalname, mimeType, sizeBytes: file.size, uploadedBy: req.user?._id, adminNote: req.body.adminNote }], { session });
                transitionOrder(order, 'PROOF_SHARED', { type: 'admin', id: req.user?._id.toString() }, `Proof version ${proof.version} shared`);
                await order.save({ session }); createdProof = { id: proof.id, version: proof.version };
            });
        } finally { await session.endSession(); }
        void queueOrderMilestone(orderId, 'proof_shared', 'Design proof ready', `Proof version ${createdProof?.version} is ready for your review.`).catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.status(201).json({ success: true, data: createdProof });
    } catch (error) {
        if (file?.filename) void privateCloudinary.uploader.destroy(file.filename, { resource_type: file.mimetype === 'application/pdf' ? 'raw' : 'image', type: 'authenticated' }).catch(() => undefined);
        next(error);
    }
}

export async function decideOrderProof(req: Request, res: Response, next: NextFunction) {
    const orderId = String(req.params.id);
    let orderState: string | undefined;
    let savedProof: unknown;
    try {
        const decision = req.body.decision;
        const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';
        if (!['approved', 'changes_requested'].includes(decision)) throw new AppError('Choose approve or request changes', 400);
        if (decision === 'changes_requested' && !comment) throw new AppError('Add a note describing the requested changes', 400);
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const order = await Order.findOne({ _id: orderId, userId: req.user?._id }).session(session);
                if (!order) throw new AppError('Order not found', 404);
                if (order.state !== 'PROOF_SHARED') throw new AppError('There is no proof awaiting your review', 409);
                const proof = await Proof.findOne({ _id: req.params.proofId, orderId: order._id }).session(session);
                const latest = await Proof.findOne({ orderId: order._id }).sort({ version: -1 }).select('_id').session(session);
                if (!proof || !latest || proof.id !== latest.id || proof.customerDecision !== 'pending') throw new AppError('Proof is no longer awaiting review', 409);
                proof.customerDecision = decision; proof.customerComment = comment || undefined; proof.decidedBy = req.user?._id; proof.decidedAt = new Date();
                await proof.save({ session });
                transitionOrder(order, decision === 'approved' ? 'APPROVED_FOR_PRINT' : 'REVISION_REQUESTED', { type: 'customer', id: req.user?._id.toString() }, comment || 'Customer approved proof');
                await order.save({ session }); orderState = order.state; savedProof = proof;
            });
        } finally { await session.endSession(); }
        const eventType = decision === 'approved' ? 'approved_for_print' : 'revision_updated';
        const title = decision === 'approved' ? 'Design approved' : 'Revision requested';
        void queueOrderMilestone(orderId, eventType, title, comment || 'Your design decision has been recorded.').catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: { proof: savedProof, state: orderState } });
    } catch (error) { next(error); }
}

export async function listOrderProofs(req: Request, res: Response, next: NextFunction) {
    try {
        const filter: Record<string, unknown> = { _id: req.params.id };
        if (req.user?.role !== 'admin') filter.userId = req.user?._id;
        const order = await Order.findOne(filter).select('_id');
        if (!order) throw new AppError('Order not found', 404);
        const proofs = await Proof.find({ orderId: order._id }).sort({ version: -1 }).lean();
        res.json({ success: true, data: proofs.map(({ storageKey: _key, ...proof }) => proof) });
    } catch (error) { next(error); }
}

export async function getProofAccessUrl(req: Request, res: Response, next: NextFunction) {
    try {
        const filter: Record<string, unknown> = { _id: req.params.id };
        if (req.user?.role !== 'admin') filter.userId = req.user?._id;
        const order = await Order.findOne(filter).select('_id');
        if (!order) throw new AppError('Order not found', 404);
        const proof = await Proof.findOne({ _id: req.params.proofId, orderId: order._id });
        if (!proof) throw new AppError('Proof not found', 404);
        const isPdf = proof.mimeType === 'application/pdf';
        const format = isPdf ? 'pdf' : proof.mimeType === 'image/png' ? 'png' : 'jpg';
        const url = privateCloudinary.utils.private_download_url(proof.storageKey, format, { resource_type: isPdf ? 'raw' : 'image', type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 300, attachment: false });
        res.json({ success: true, data: { url, expiresInSeconds: 300 } });
    } catch (error) { next(error); }
}
