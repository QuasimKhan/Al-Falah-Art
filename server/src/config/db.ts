import mongoose from "mongoose";
import { serverEnvironment } from './env';

export const connectDB = async () => {
    try {
        const conn = await mongoose.connect(serverEnvironment.MONGO_URI);
        console.log(`MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`Database Connection Error: ${(error as Error).message}`);
        process.exit(1);
    }
}
