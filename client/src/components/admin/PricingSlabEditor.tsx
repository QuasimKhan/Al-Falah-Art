import { MAX_TIERS, tierIssue } from "../../../../shared/tiers.mjs";
import type { Dispatch, SetStateAction } from "react";
import { type PricingSlabInput, type PricingSlabPayload } from "./pricingSlabs.js";


export type { PricingSlabInput, PricingSlabPayload };

export function PricingSlabEditor({ rows, onChange }: {
    rows: PricingSlabInput[];
    onChange: Dispatch<SetStateAction<PricingSlabInput[]>>;
}) {
    const issue = tierIssue(rows.map(r => ({ minQty: Number(r.minQty), maxQty: r.maxQty ? Number(r.maxQty) : null })));
    const update = (index: number, field: keyof PricingSlabInput, value: string) => {
        onChange((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
    };
    return <fieldset className="space-y-3 rounded-xl border border-[#e5dace] bg-[#fffdf9] p-4 sm:col-span-2">
        <legend className="px-2 text-sm font-semibold">Quantity pricing</legend>
        {rows.map((row, index) => <div key={index} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <label className="text-xs text-[#625950]">From copies<input className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2 text-sm" type="number" min="1" step="1" value={row.minQty} onChange={(event) => update(index, "minQty", event.target.value)} required /></label>
            <label className="text-xs text-[#625950]">To copies (blank means more)<input className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2 text-sm" type="number" min={row.minQty || 1} step="1" value={row.maxQty} onChange={(event) => update(index, "maxQty", event.target.value)} placeholder="No upper limit" /></label>
            <label className="text-xs text-[#625950]">Price per copy (₹)<input className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2 text-sm" type="number" min="0" step="0.01" value={row.unitPriceRupees} onChange={(event) => update(index, "unitPriceRupees", event.target.value)} required /></label>
            <button type="button" disabled={rows.length === 1} onClick={() => onChange((current) => current.filter((_, rowIndex) => rowIndex !== index))} className="self-end rounded-lg border border-[#d8cbbd] px-3 py-2 text-xs text-[#7c2638] disabled:opacity-40">Remove</button>
        </div>)}
        {issue && <p role="alert" className="text-sm text-red-800">{issue.message}</p>}
        <button type="button" disabled={rows.length >= MAX_TIERS} onClick={() => onChange((current) => {
            const previous = current.at(-1);
            const min = Number(previous?.maxQty || previous?.minQty || 100) + 1;
            const bounded = previous && !previous.maxQty
                ? current.map((row, index) => index === current.length - 1 ? { ...row, maxQty: String(min - 1) } : row)
                : current;
            return [...bounded, { minQty: String(min), maxQty: "", unitPriceRupees: "" }];
        })} className="rounded-lg border border-[#cbbbaa] px-3 py-2 text-xs font-medium disabled:opacity-40">Add quantity tier</button>
        <p className="text-xs text-[#8a7d70]">Use consecutive ranges without gaps or overlaps. Leave the final “To copies” value blank for an open-ended tier.</p>
    </fieldset>;
}
