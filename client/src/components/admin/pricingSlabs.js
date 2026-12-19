/**
 * Validate the visual price-tier editor and convert rupees to the server's
 * integer paise representation.
 */
export function parsePricingSlabs(rows) {
    if (rows.length === 0 || rows.length > 10) return null;
    const payload = [];
    for (const [index, row] of rows.entries()) {
        const minQty = Number(row.minQty);
        const maxQty = row.maxQty.trim() ? Number(row.maxQty) : null;
        if (!row.unitPriceRupees.trim()) return null;
        const price = Number(row.unitPriceRupees);
        const unitPricePaise = Math.round(price * 100);
        if (!Number.isSafeInteger(minQty) || minQty < 1 || (maxQty !== null && (!Number.isSafeInteger(maxQty) || maxQty < minQty)) || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(unitPricePaise)) return null;
        if (maxQty === null && index !== rows.length - 1) return null;
        if (index > 0) {
            const previousMax = payload[index - 1].maxQty;
            if (previousMax === null || minQty <= previousMax) return null;
        }
        payload.push({ minQty, maxQty, unitPricePaise });
    }
    return payload;
}
