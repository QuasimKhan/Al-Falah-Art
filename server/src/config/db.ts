import { serviceEvent } from '../services/diagnostics';
import mongoose from "mongoose";
import { serverEnvironment } from './env';

export const connectDB = async () => {
    const started = Date.now();
    try {
        await mongoose.connect(serverEnvironment.MONGO_URI, { maxPoolSize: serverEnvironment.MONGO_POOL_SIZE, minPoolSize: 0, waitQueueTimeoutMS: 8000, serverSelectionTimeoutMS: 10000 });
        serviceEvent('DB_CONNECTED', 'log', Date.now() - started);
    } catch {
        serviceEvent('DB_UNAVAILABLE', 'error', Date.now() - started);
        process.exit(1);
    }
}
