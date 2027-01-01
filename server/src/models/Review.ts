import { model, Schema, type ClientSession, type Types } from 'mongoose';
import Product from './Product';
const ref = { type: Schema.Types.ObjectId, required: true, immutable: true };
const schema = new Schema(
    {
        productId: ref,
        orderId: ref,
        orderItemId: ref,
        userId: ref,
        rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
        title: String,
        body: String,
        mediaUrls: [String],
        verifiedPurchase: { type: Boolean, default: true, immutable: true },
        status: { type: String, enum: ['PENDING', 'PUBLISHED', 'HIDDEN', 'REJECTED'], default: 'PENDING' },
        adminReply: { body: String, at: Date },
        featured: Boolean,
        helpfulCount: { type: Number, default: 0 },
        flaggedCount: { type: Number, default: 0 },
        editedAt: Date,
        deletedAt: Date,
    },
    { timestamps: true, optimisticConcurrency: true },
);
schema.index({ productId: 1, userId: 1, orderId: 1 }, { unique: true });
schema.index({ productId: 1, status: 1, deletedAt: 1, createdAt: -1 });
schema.index({ userId: 1, createdAt: -1 });
schema.index({ status: 1, flaggedCount: -1, createdAt: -1 });
export const Review = model('Review', schema);
const vote = new Schema({ reviewId: ref, userId: ref, kind: { type: String, enum: ['helpful', 'flag'] } });
vote.index({ reviewId: 1, userId: 1, kind: 1 }, { unique: true });
export const ReviewVote = model('ReviewVote', vote);
export const visible = { status: 'PUBLISHED', deletedAt: null } as const;
export const publicFields =
    'rating title body mediaUrls verifiedPurchase featured helpfulCount adminReply createdAt editedAt';
export async function recount(productId: Types.ObjectId, session: ClientSession) {
    const bins = await Review.aggregate<{ _id: number; n: number }>([
        { $match: { productId, ...visible } },
        { $group: { _id: '$rating', n: { $sum: 1 } } },
    ]).session(session);
    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingCount = 0,
        total = 0;
    for (const bin of bins) {
        ratingDistribution[bin._id] = bin.n;
        ratingCount += bin.n;
        total += bin._id * bin.n;
    }
    // Concurrent transactions both write this product. A write conflict restarts the losing snapshot.
    const result = await Product.updateOne(
        { _id: productId },
        {
            $set: { ratingDistribution, ratingCount, ratingAvg: ratingCount ? total / ratingCount : 0 },
            $inc: { ratingRevision: 1 },
        },
        { session, timestamps: false },
    );
    if (!result.matchedCount) throw Error('Review product missing');
}
