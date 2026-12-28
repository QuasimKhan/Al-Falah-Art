type Size = { id: string; stockKey: string };
type Level = { variantKey: string; onHandQuantity: number; reservedQuantity: number };
export type StockMove = { from: string; to: string; quantity: number };
export function stockName(value: string): string;
export function stockKeys(variants?: Size[]): string[];
export function stockPlan<T extends Level>(before: Size[], after: Size[], inventory: T[]): { affected: T[]; moves: StockMove[] };
