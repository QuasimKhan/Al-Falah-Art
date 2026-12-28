export const stockName = value => (value || "default").trim().toLowerCase();

export function stockKeys(variants = []) {
    return [...new Set(variants.map(row => stockName(row.stockKey)))];
}

// Rows that still share a name continue to use the same pool. For a retired name
// propose a single destination, and require explicit review before any move.
export function stockPlan(before, after, inventory) {
    const keys = stockKeys(after);
    const changed = stockKeys(before).filter(key => before.some(row => stockName(row.stockKey) === key &&
        !after.some(next => next.id === row.id && stockName(next.stockKey) === key)));
    const affected = inventory.filter(item => changed.includes(item.variantKey) ||
        (keys.length && !keys.includes(item.variantKey)));
    const moves = affected.flatMap(item => {
        const from = item.variantKey;
        if (!keys.length || keys.includes(from)) return [];
        const previous = before.filter(row => stockName(row.stockKey) === from);
        const match = after.find(next => previous.some(row => row.id === next.id));
        if (!item.onHandQuantity && !previous.length) return [];
        const to = match ? stockName(match.stockKey) : keys[0];
        return [{ from, to, quantity: item.onHandQuantity }];
    });
    moves.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
    return { affected, moves };
}
