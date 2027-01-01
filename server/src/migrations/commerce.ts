import mongoose from 'mongoose';
import { serverEnvironment } from '../config/env';
async function migrate() {
    const apply = process.argv.includes('--apply');
    await mongoose.connect(serverEnvironment.MONGO_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 5 });
    for (const name of ['products', 'orders']) {
        const collection = mongoose.connection.collection(name);
        const missing = { fulfillmentType: { $exists: false } };
        const count = await collection.countDocuments(missing);
        console.log(
            name,
            apply ? 'updated' : 'would update',
            apply
                ? (await collection.updateMany(missing, { $set: { fulfillmentType: 'PRINT_CUSTOM' } }))
                      .modifiedCount
                : count,
        );
    }
}
migrate()
    .catch(() => {
        console.error('Migration failed');
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
