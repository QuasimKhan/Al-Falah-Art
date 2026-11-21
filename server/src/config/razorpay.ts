import Razorpay from 'razorpay';
import { serverEnvironment } from './env';
import { AppError } from '../utils/AppError';

let instance: Razorpay | undefined;

export function getRazorpayInstance() {
    if (!serverEnvironment.RAZORPAY_KEY_ID || !serverEnvironment.RAZORPAY_KEY_SECRET) {
        throw new AppError('Razorpay checkout is not configured', 503);
    }
    instance ??= new Razorpay({ key_id: serverEnvironment.RAZORPAY_KEY_ID, key_secret: serverEnvironment.RAZORPAY_KEY_SECRET });
    return instance;
}
