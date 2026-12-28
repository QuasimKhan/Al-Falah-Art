import { tierIssue } from "../../../../shared/tiers.mjs";
import { rupeesToPaise } from "../../lib/paise.js";
/**
 * Validate the visual price-tier editor and convert rupees to the server's
 * integer paise representation.
 */
export function parsePricingSlabs(rows) {
    const payload = rows.map(row => ({
        minQty: Number(row.minQty),
        maxQty: row.maxQty.trim() ? Number(row.maxQty) : null,
        unitPricePaise: row.unitPriceRupees.trim() ? rupeesToPaise(Number(row.unitPriceRupees)) : NaN,
    }));
    if (tierIssue(payload) || payload.some(row => !Number.isSafeInteger(row.unitPricePaise))) return null;
    return payload;
}
