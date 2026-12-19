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
    const options = product.printSpecificationOptions;
    if (!options) return null;
    const field = (key: keyof PrintOptions, title: string, values: (number | string)[]) =>
        values?.length ? (
            <label>
                {title}
                <select
                    required
                    value={value[key]}
                    onChange={(e) => update({ ...value, [key]: e.target.value })}
                >
                    <option value="">Choose {title.toLowerCase()}</option>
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
                Margin notes (optional)
                <input
                    maxLength={2000}
                    value={value.marginNotes}
                    onChange={(e) => update({ ...value, marginNotes: e.target.value })}
                />
            </label>
        </>
    );
}
export function PriceTiers({ product }: { product: CatalogProduct }) {
    return (
        <details>
            <summary>Quantity pricing</summary>
            {product.pricingSlabs.map((s) => (
                <div className="price-row" key={s.minQty}>
                    <span>
                        {s.minQty}
                        {s.maxQty ? "–" + s.maxQty : "+"} copies
                    </span>
                    <strong>{formatRupees(s.unitPricePaise)} each</strong>
                </div>
            ))}
        </details>
    );
}
