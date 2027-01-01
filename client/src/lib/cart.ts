import { track } from './activity';
import { create } from 'zustand';
import type { EstimateRequest, Submission } from '../../../shared/print';
export type Line = { name: string; payload: EstimateRequest & Partial<Submission>; files: File[]; owner?: string };
function restore(): Line[] {
    try {
        const rows = JSON.parse(sessionStorage.getItem('afa-ready') || '[]');
        if (!Array.isArray(rows)) return [];
        return rows
            .slice(0, 10)
            .filter(
                (r) =>
                    r &&
                    typeof r.name === 'string' &&
                    typeof r.productId === 'string' &&
                    /^[a-f0-9]{24}$/i.test(r.productId) &&
                    Number.isSafeInteger(r.quantity),
            )
            .map((r) => ({
                name: r.name,
                payload: {
                    productId: r.productId,
                    quantity: r.quantity,
                    fulfillmentMode: 'pickup',
                    stockVariant: typeof r.stockVariant === 'string' ? r.stockVariant : 'default',
                },
                files: [],
            }));
    } catch {
        return [];
    }
}
function store(lines: Line[]) {
    try {
        sessionStorage.setItem(
            'afa-ready',
            JSON.stringify(
                lines
                    .filter((l) => !l.owner)
                    .map((l) => ({
                        name: l.name,
                        productId: l.payload.productId,
                        quantity: l.payload.quantity,
                        stockVariant: l.payload.stockVariant,
                    })),
            ),
        );
    } catch {
        /* optional */
    }
    return { lines };
}
export const useCart = create<{ lines: Line[]; add: (line: Line) => boolean; replace: (lines: Line[]) => void }>(
    (set, get) => ({
        lines: restore(),
        replace: (lines) => set(store(lines)),
        add: (line) => {
            const next = [...get().lines, line];
            if (next.length > 10 || next.reduce((n, l) => n + l.files.length, 0) > 5) return false;
            track('add_to_cart', { productId: line.payload.productId });
            set(store(next));
            return true;
        },
    }),
);
