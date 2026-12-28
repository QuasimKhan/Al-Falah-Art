// Mirror the API's decimal half-up rule. Invalid input stays invalid in numeric
// form state instead of silently becoming a zero charge.
export function rupeesToPaise(value) {
    if (!Number.isFinite(value) || value < 0) return NaN;
    const [mantissa, exponent = "0"] = String(value).split("e");
    const [whole, fraction = ""] = mantissa.split(".");
    const scale = fraction.length - Number(exponent) - 2;
    const n = BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -scale));
    const d = 10n ** BigInt(Math.max(0, scale));
    const paise = Number((n + d / 2n) / d);
    return Number.isSafeInteger(paise) ? paise : NaN;
}
