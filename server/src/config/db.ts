import { serviceEvent } from '../services/diagnostics';
import mongoose from "mongoose";
import { serverEnvironment } from './env';

export const connectDB = async () => {
    const started = Date.now();
    try {
        await mongoose.connect(serverEnvironment.MONGO_URI);
        serviceEvent('DB_CONNECTED', 'log', Date.now() - started);
    } catch {
        serviceEvent('DB_UNAVAILABLE', 'error', Date.now() - started);
        process.exit(1);
    }
}
