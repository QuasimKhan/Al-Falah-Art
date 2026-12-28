import { AppError } from '../utils/AppError';

export function checkedPaise(value: number) {
    if (!Number.isSafeInteger(value) || value < 0) throw new AppError('Invalid or unsafe monetary value', 400);
    return value;
}

// Use the stored number's decimal representation, including scientific notation.
// Scaling before conversion would already lose the half-paise in e.g. 1.005.
function scaledDecimal(value: number | undefined, multiplier: bigint, divisor: bigint) {
    if (value === undefined || !Number.isFinite(value) || value < 0)
        throw new AppError('Missing or invalid price or percentage', 400);
    const [mantissa, exponent = '0'] = value.toString().split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    const scale = fraction.length - Number(exponent);
    const numerator = BigInt(whole + fraction) * multiplier * 10n ** BigInt(Math.max(0, -scale));
    const denominator = divisor * 10n ** BigInt(Math.max(0, scale));
    return checkedPaise(Number((numerator + denominator / 2n) / denominator));
}

export function rupeesToPaise(rupees: number | undefined) {
    return scaledDecimal(rupees, 100n, 1n);
}

export function percentageOf(paise: number, percent: number) {
    return scaledDecimal(percent, BigInt(checkedPaise(paise)), 100n);
}

export function slabPrice(slab: { unitPricePaise?: number; pricePerUnit?: number }) {
    return slab.unitPricePaise == null ? rupeesToPaise(slab.pricePerUnit) : checkedPaise(slab.unitPricePaise);
}

export function legacyRupees(paise: number) {
    const rupees = checkedPaise(paise) / 100;
    if (rupeesToPaise(rupees) !== paise) throw new AppError('Amount cannot be represented in rupees', 400);
    return rupees;
}
