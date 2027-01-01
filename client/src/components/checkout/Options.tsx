import {Saving} from './PriceDetails'
import { useLabels } from "../../lib/labels";
import type { CatalogProduct } from "../../lib/catalog";
import type { PrintOptions } from "../../../../shared/print";
import { formatRupees } from "../../lib/catalog";

export function Options({
    product,
    value,
    update,
}: {
    product: CatalogProduct;
    value: PrintOptions;
    update: (options: PrintOptions) => void;
}) {
    const tr = useLabels();
    const options = product.printSpecificationOptions;
    if (!options) return null;
    const field = (key: keyof PrintOptions, title: string, values: (number | string)[]) =>
        values?.length ? (
            <label>
                {tr(title)}
                <select
                    required
                    value={value[key]}
                    onChange={(e) => update({ ...value, [key]: e.target.value })}
                >
                    <option value="">{tr("Choose")} {tr(title)}</option>
                    {values.map((v) => (
                        <option key={v} value={v}>
                            {v}
                        </option>
                    ))}
                </select>
            </label>
        ) : null;
    return (
        <>
            {field(
                "dimensionLabel",
                "Size",
                options.dimensions?.map((d) => d.label),
            )}
            {field("paperGsm", "Paper (GSM)", options.paperGsmOptions)}
            {field("finish", "Finish", options.finishes)}
            {field("bleedMm", "Bleed (mm)", options.bleedOptionsMm)}
            <label>
                {tr("Margin notes (optional)")}<input dir="auto"
                    maxLength={2000}
                    value={value.marginNotes}
                    onChange={(e) => update({ ...value, marginNotes: e.target.value })}
                />
            </label>
        </>
    );
}
export function PriceTiers({ product }: { product: CatalogProduct }) {
    const tr = useLabels();
    return (
        <details>
            <summary>{tr("Quantity pricing")}</summary>
            {product.pricingSlabs.map((s) => (
                <div className="price-row" key={s.minQty}>
                    <span>
                        {s.minQty}
                        {s.maxQty ? "–" + s.maxQty : "+"} {tr("copies")}</span>
                    <Saving price={s.unitPricePaise} before={product.compareAtPaise} label={product.offerLabel}/><strong><bdi dir="ltr">{formatRupees(s.unitPricePaise)}</bdi> {tr("each")}</strong>
                </div>
            ))}
        </details>
    );
}
