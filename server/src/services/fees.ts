import { z } from 'zod';
import type { FeeConfig, FeeSnapshot } from '../../../shared/print';
import { checkedPaise, percentageOf } from './money';
import { AppError } from '../utils/AppError';

const money = z.number().int().nonnegative();
const label = z
    .string()
    .trim()
    .min(1)
    .max(70)
    .regex(/^[^<>]+$/);
export const localized = z.strictObject({ en: label, hi: label, ur: label });
export const feeConfig = z
    .strictObject({
        enabled: z.boolean(),
        label: localized,
        feeMode: z.enum(['ABSORB', 'ADDITIVE_PERCENT', 'GROSS_UP', 'FLAT', 'HYBRID']),
        percentBps: money.max(1999),
        gstOnFeePercentBps: money.max(10000),
        flatFeePaise: money,
        minFeePaise: money,
        maxFeePaise: money.nullable(),
        appliesToOnlineOnly: z.boolean(),
        partialInstallmentBehavior: z.enum(['EACH', 'ADVANCE_ONLY']),
        refundable: z.boolean(),
    })
    .refine(
        (c) =>
            c.percentBps * (10000 + c.gstOnFeePercentBps) < 20000000 &&
            (c.maxFeePaise === null || c.minFeePaise <= c.maxFeePaise),
        'Check the fee cap and keep the effective rate below 20%.',
    );
export const defaults: FeeConfig = {
    enabled: false,
    feeMode: 'ABSORB',
    percentBps: 200,
    gstOnFeePercentBps: 1800,
    flatFeePaise: 0,
    minFeePaise: 0,
    maxFeePaise: null,
    appliesToOnlineOnly: true,
    partialInstallmentBehavior: 'EACH',
    refundable: true,
    label: { en: 'Platform & payment fee', hi: 'प्लेटफ़ॉर्म और भुगतान शुल्क', ur: 'پلیٹ فارم اور ادائیگی کی فیس' },
};
const round = (n: bigint, d: bigint) => checkedPaise(Number((n + d / 2n) / d));
export function fee(base: number, c: FeeConfig, online = true) {
    const amount = BigInt(checkedPaise(base));
    if (!c.enabled || !base || c.feeMode === 'ABSORB' || (!online && c.appliesToOnlineOnly)) return 0;
    const n = BigInt(checkedPaise(c.percentBps)) * (10000n + BigInt(checkedPaise(c.gstOnFeePercentBps))),
        d = 100000000n;
    if (n >= d / 5n) throw new AppError('Effective fee must be below 20%', 400);
    const charge =
        c.feeMode === 'GROSS_UP'
            ? Number((amount * n + d - n - 1n) / (d - n))
            : c.feeMode === 'FLAT'
              ? c.flatFeePaise
              : round(amount * n, d) + (c.feeMode === 'HYBRID' ? c.flatFeePaise : 0);
    return checkedPaise(
        Math.min(c.maxFeePaise ?? Number.MAX_SAFE_INTEGER, Math.max(c.minFeePaise, checkedPaise(charge))),
    );
}
export function feeSchedule(
    subtotalPaise: number,
    discountPaise: number,
    shippingPaise: number,
    settings: { advancePaymentPercent: number; feeConfig?: FeeConfig; updatedAt?: Date },
    offlineBalance = false,
) {
    const base = checkedPaise(subtotalPaise - discountPaise + shippingPaise);
    const c = settings.feeConfig ? feeConfig.parse(settings.feeConfig) : defaults;
    const advance = Math.min(base, percentageOf(base, settings.advancePaymentPercent));
    const first = fee(advance, c),
        second = c.partialInstallmentBehavior === 'EACH' ? fee(base - advance, c, !offlineBalance) : 0;
    const platformFeePaise = checkedPaise(first + second),
        totalPaise = checkedPaise(base + platformFeePaise);
    const gst = (value: number) =>
        round(BigInt(value) * BigInt(c.gstOnFeePercentBps), BigInt(10000 + c.gstOnFeePercentBps));
    const tax = gst(first) + gst(second);
    const feeBreakdownSnapshot: FeeSnapshot = {
        subtotalPaise,
        discountPaise,
        shippingPaise,
        taxPaise: 0,
        platformFeeBasePaise: platformFeePaise - tax,
        platformFeeGstPaise: tax,
        platformFeeTotalPaise: platformFeePaise,
        grandTotalPaise: totalPaise,
        feeConfigVersion: settings.updatedAt?.toISOString() ?? 'default',
        label: c.label,
        refundable: c.refundable,
        advanceTotalPaise: advance + first,
        advanceFeePaise: first,
        balanceFeePaise: second,
        onlineOnly: c.enabled && c.appliesToOnlineOnly && c.feeMode !== 'ABSORB',
        offlineBalance,
        percentBps: c.percentBps,
        gstOnFeePercentBps: c.gstOnFeePercentBps,
    };
    return {
        platformFeePaise,
        totalPaise,
        advancePaise: advance + first,
        balancePaise: base - advance + second,
        feeBreakdownSnapshot,
    };
}
// Allocate cumulative shares so splitting a counter balance into several
// receipts cannot duplicate fees, lose a paise, or charge a flat fee twice.
export function installment(s: FeeSnapshot | undefined, advance: boolean, amount: number, paid = 0) {
    if (!s) return;
    const principal = s.grandTotalPaise - s.platformFeeTotalPaise;
    const boundary = s.advanceTotalPaise ?? (advance ? amount : paid);
    const start = advance ? 0 : boundary;
    const length = advance ? boundary : s.grandTotalPaise - boundary;
    const charge = advance ? s.advanceFeePaise : s.balanceFeePaise;
    const portion = (value: number, n: number, den: number) =>
        den ? round(BigInt(value) * BigInt(n), BigInt(den)) : 0;
    const before = Math.max(0, paid - start),
        after = before + amount;
    if (after > length) throw new AppError('Payment split changed. Check receipts before collecting.', 409);
    const share = (value: number) => portion(value, after, length) - portion(value, before, length);
    const total = share(charge);
    const gstTotal = portion(charge, s.gstOnFeePercentBps, 10000 + s.gstOnFeePercentBps);
    const gst =
        portion(gstTotal, portion(charge, after, length), charge) -
        portion(gstTotal, portion(charge, before, length), charge);
    const offset = start - (advance ? 0 : s.advanceFeePaise) + before - portion(charge, before, length);
    const base = amount - total;
    const allocate = (value: number) =>
        portion(value, offset + base, principal) - portion(value, offset, principal);
    const shippingPaise = allocate(s.shippingPaise),
        discountPaise = allocate(s.discountPaise);
    return {
        ...s,
        subtotalPaise: base - shippingPaise + discountPaise,
        shippingPaise,
        discountPaise,
        platformFeeBasePaise: total - gst,
        platformFeeGstPaise: gst,
        platformFeeTotalPaise: total,
        grandTotalPaise: amount,
    };
}

// Full reversals always win over the configured retention policy.
export function verifiedRetention(s: FeeSnapshot | undefined, remaining: number) {
    return remaining === 0 || (!!s && !s.refundable && remaining === s.platformFeeTotalPaise);
}

// On pro-rata refunds use cumulative amounts so a series of small refunds
// cannot exceed the original fee. Retained fees are reversed last.
export function remainingFee(s: FeeSnapshot, remaining: number) {
    const total = s.refundable
        ? round(BigInt(s.platformFeeTotalPaise) * BigInt(remaining), BigInt(s.grandTotalPaise))
        : Math.min(s.platformFeeTotalPaise, remaining);
    const gst = s.platformFeeTotalPaise
        ? round(BigInt(s.platformFeeGstPaise) * BigInt(total), BigInt(s.platformFeeTotalPaise))
        : 0;
    return { total, gst };
}
