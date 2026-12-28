export const MAX_TIERS: 50;
export function tierIssue(rows: readonly { minQty: number; maxQty?: number | null }[]):
    { index: number; field: "minQty" | "maxQty"; message: string } | null;
