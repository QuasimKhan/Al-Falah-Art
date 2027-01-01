import { model, Schema } from 'mongoose';
const log = new Schema(
    {
        actor: { type: Schema.Types.ObjectId, immutable: true },
        action: { type: String, immutable: true },
        target: { type: String, immutable: true },
        requestId: { type: String, immutable: true },
        status: { type: Number, immutable: true },
        at: { type: Date, default: Date.now, immutable: true },
    },
    { versionKey: false },
);
log.index({ at: -1 });
log.pre(
    [
        'updateOne',
        'updateMany',
        'findOneAndUpdate',
        'deleteOne',
        'deleteMany',
        'replaceOne',
        'findOneAndDelete',
        'findOneAndReplace',
    ],
    function () {
        throw Error('Audit records are append only');
    },
);
export const Audit = model('AdminAudit', log);
const event = new Schema(
    {
        at: { type: Date, default: Date.now, expires: 90 * 86400 },
        sessionId: String,
        userId: Schema.Types.ObjectId,
        name: String,
        productId: String,
        promoId: String,
        term: String,
        resultCount: Number,
    },
    { versionKey: false },
);
event.index({ userId: 1, at: -1 });
event.index({ at: 1, name: 1 });
export const Activity = model('Activity', event);
const metric = new Schema(
    { day: String, name: String, key: String, count: Number, zero: Number },
    { versionKey: false },
);
metric.index({ day: 1, name: 1, key: 1 }, { unique: true });
export const DailyMetric = model('DailyMetric', metric);
