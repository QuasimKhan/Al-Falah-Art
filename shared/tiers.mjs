export const MAX_TIERS = 50;

// Keep submitted order so both editors can highlight the same row as the API.
export function tierIssue(rows) {
    if (!rows?.length || rows.length > MAX_TIERS)
        return { index: 0, field: "minQty", message: "Enter between 1 and " + MAX_TIERS + " tiers." };
    for (const [index, row] of rows.entries()) {
        const issue = (field, message) => ({ index, field, message: "Tier " + (index + 1) + " · " + message });
        if (!Number.isSafeInteger(row?.minQty) || row.minQty < 1)
            return issue("minQty", "Start with a positive whole number.");
        if (index && row.minQty !== rows[index - 1].maxQty + 1)
            return issue("minQty", "Start at " + (rows[index - 1].maxQty + 1) + " to avoid gaps or overlaps.");
        if (row.maxQty == null) {
            if (index + 1 < rows.length) return issue("maxQty", "Only the last tier can have no upper limit.");
        } else if (!Number.isSafeInteger(row.maxQty) || row.maxQty < row.minQty) {
            return issue("maxQty", "End at or above " + row.minQty + " copies.");
        }
    }
    return null;
}
