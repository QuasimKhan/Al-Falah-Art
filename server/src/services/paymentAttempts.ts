import type { IPayment, PaymentStatus } from '../models/Payment';

export const pendingStatuses: PaymentStatus[] = ['pending', 'Pending'];
export const pendingGateway = { provider: 'razorpay' as const, status: { $in: pendingStatuses } };

export function hasUncertainReference(p: Pick<IPayment, 'status' | 'provider' | 'razorpayOrderId' | 'purpose'>) {
    return pendingStatuses.includes(p.status) && (p.provider !== 'razorpay' ||
        (!p.razorpayOrderId && (p.status === 'Pending' || !p.purpose)));
}
