import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { buildLegacyMigrationPlan, executeLegacyMigrationPlan, MigrationCollection } from './legacyMigrationPlan';
import Product from '../models/Product';
import Category from '../models/Category';
import Customer from '../models/Customer';
import User from '../models/User';
import Payment from '../models/Payment';
import Enquiry from '../models/Enquiry';

const args = new Set(process.argv.slice(2));
const applyChanges = args.has('--apply');
const confirmed = args.has('--confirm');
dotenv.config({ path: process.env.ENV_FILE });
const mongoUri = process.env.MONGO_URI;

function summarize(plan: ReturnType<typeof buildLegacyMigrationPlan>) {
    return {
        mode: applyChanges ? 'apply' : 'dry-run',
        plannedUpdates: Object.fromEntries(
            Object.entries(plan.updates).map(([collection, updates]) => [
                collection,
                updates.map(({ id, set }) => ({ id, fields: Object.keys(set) })),
            ]),
        ),
        preservedLegacyEnquiries: plan.preservedEnquiries.map(({ id, trackingToken }) => ({
            id,
            hasTrackingToken: Boolean(trackingToken),
        })),
        ambiguous: plan.ambiguous,
        unresolved: plan.unresolved,
    };
}

async function main() {
    if (args.has('--help')) {
        process.stdout.write('Dry run: npm run migrate:legacy\nApply after backup and review: npm run migrate:legacy -- --apply --confirm\n');
        return;
    }
    if (applyChanges && !confirmed) {
        throw new Error('Apply mode requires both --apply and --confirm. The default mode is read-only.');
    }
    if (!applyChanges && confirmed) {
        throw new Error('--confirm is only valid with --apply.');
    }
    if (!mongoUri) throw new Error('Set MONGO_URI or ENV_FILE before running the legacy migration.');

    mongoose.set('autoIndex', false);
    await mongoose.connect(mongoUri, { autoIndex: false });

    const [categories, products, customers, verifiedUsers, payments, enquiries] = await Promise.all([
        Category.find().select('_id printFamily').lean(),
        Product.find().select('_id name slug pricingSlabs').lean(),
        Customer.find().select('_id email userId').lean(),
        User.find({ isActive: true, emailVerified: true }).select('_id email').lean(),
        Payment.find().select('_id amount amountPaise type purpose status currency provider razorpayOrderId razorpayPaymentId').lean(),
        Enquiry.find().select('_id trackingToken').lean(),
    ]);

    const plan = buildLegacyMigrationPlan({
        categories: categories.map((category) => ({
            id: category._id.toString(),
            printFamily: category.printFamily,
        })),
        products: products.map((product) => ({
            id: product._id.toString(),
            name: product.name,
            slug: product.slug,
            pricingSlabs: (product.pricingSlabs ?? []).map((slab) => ({
                pricePerUnit: slab.pricePerUnit,
                unitPricePaise: slab.unitPricePaise,
            })),
        })),
        customers: customers.map((customer) => ({
            id: customer._id.toString(),
            email: customer.email,
            userId: customer.userId?.toString(),
        })),
        // User records are created only after Google returns a verified email.
        verifiedUsers: verifiedUsers.map((user) => ({ id: user._id.toString(), email: user.email })),
        payments: payments.map((payment) => ({
            id: payment._id.toString(),
            amount: payment.amount,
            amountPaise: payment.amountPaise,
            type: payment.type,
            purpose: payment.purpose,
            status: payment.status,
            currency: payment.currency,
            provider: payment.provider,
            razorpayOrderId: payment.razorpayOrderId,
            razorpayPaymentId: payment.razorpayPaymentId,
        })),
        enquiries: enquiries.map((enquiry) => ({
            id: enquiry._id.toString(),
            trackingToken: enquiry.trackingToken,
        })),
    });

    const appliedCount = await executeLegacyMigrationPlan(
        plan,
        applyChanges ? 'apply' : 'dry-run',
        async (collectionName: MigrationCollection, updates) => {
            const collectionNames: Record<MigrationCollection, string> = {
                categories: Category.collection.name,
                products: Product.collection.name,
                customers: Customer.collection.name,
                payments: Payment.collection.name,
            };
            const collection = mongoose.connection.collection(collectionNames[collectionName]);
            await collection.bulkWrite(updates.map(({ id, set }) => ({
                updateOne: {
                    filter: { _id: new mongoose.Types.ObjectId(id) },
                    update: {
                        $set: {
                            ...set,
                            ...(collectionName === 'customers' && typeof set.userId === 'string'
                                ? { userId: new mongoose.Types.ObjectId(set.userId) }
                                : {}),
                        },
                    },
                },
            })), { ordered: true });
        },
    );

    process.stdout.write(`${JSON.stringify({ ...summarize(plan), appliedCount }, null, 2)}\n`);
    await mongoose.disconnect();
}

main().catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    await mongoose.disconnect().catch(() => undefined);
    process.exitCode = 1;
});
