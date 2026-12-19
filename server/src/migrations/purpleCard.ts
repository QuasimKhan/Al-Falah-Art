import mongoose from 'mongoose';
import Product from '../models/Product';

const alias = 'purple-shadi-card';
const policy = 'studio_or_customer_artwork';
export async function correctPurpleCard(id: string, mode = 'check') {
    if (!mongoose.isObjectIdOrHexString(id) || !['check', 'apply', 'rollback'].includes(mode))
        throw new Error('Expected a product ID and check, apply or rollback');
    return mongoose.connection.transaction(async (session) => {
        const card = await Product.findOne({ _id: id, slug: 'purple-card', isActive: true }).session(session);
        if (!card || !/^purple card$/i.test(card.name.trim())) throw new Error('Verify the active Purple Card ID');
        if (
            await Product.exists({ _id: { $ne: card._id }, $or: [{ slug: alias }, { slugAliases: alias }] }).session(
                session,
            )
        )
            throw new Error('Former slug is already reserved');
        const configured =
            card.designSourcePolicy === policy &&
            card.briefType === 'Wedding Card' &&
            card.slugAliases?.length === 1 &&
            card.slugAliases[0] === alias;
        if (
            !configured &&
            ((card.designSourcePolicy && card.designSourcePolicy !== 'admin_template_only') ||
                (card.briefType && card.briefType !== 'Wedding Card') ||
                card.slugAliases?.length)
        )
            throw new Error('Product settings changed. Review manually.');
        const rollback = mode === 'rollback';
        if (configured === !rollback) return 'unchanged';
        if (mode === 'check') return 'eligible';
        const log = mongoose.connection.collection('purple_card_corrections');
        const previous = await log.findOne({ _id: card._id }, { session });
        if (rollback) {
            const removed = await log.deleteOne({ _id: card._id }, { session });
            if (!removed.deletedCount) throw new Error('No correction to roll back');
        } else
            await log.insertOne(
                { _id: card._id, at: new Date(), brief: card.briefType, policy: card.designSourcePolicy },
                { session },
            );
        card.set({
            slugAliases: rollback ? undefined : [alias],
            briefType: rollback ? (previous?.brief ?? undefined) : 'Wedding Card',
            designSourcePolicy: rollback ? (previous?.policy ?? undefined) : policy,
        });
        await card.save({ session });
        return rollback ? 'rolled back' : 'updated';
    });
}
if (require.main === module) {
    const { serverEnvironment } = require('../config/env');
    mongoose
        .connect(serverEnvironment.MONGO_URI, { autoIndex: false, autoCreate: false })
        .then(() => correctPurpleCard(process.argv[2], process.argv[3]))
        .then(console.log)
        .catch((e) => {
            console.error(e.message);
            process.exitCode = 1;
        })
        .finally(() => mongoose.disconnect());
}
