import { useLabels } from "../../lib/labels";
import type { CatalogProduct } from "../../lib/catalog";
import type { SizeChoice } from "../../../../shared/print";
export function SizePicker({
    product,
    choice,
    change,
}: {
    product: CatalogProduct;
    choice: SizeChoice;
    change: (v: SizeChoice) => void;
}) {
    const tr = useLabels();
    const rows = product.printVariants ?? [];
    const rules = product.customSizing;
    const selected = rows.find((v) => v.id === choice.variantId);
    const width = choice.width ?? selected?.width ?? 0,
        height = choice.height ?? selected?.height ?? 0;
    const invalidPrecision = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) > 1e-6;
    const scale = Math.max(width, height, 1);
    return (
        <fieldset className="space-y-4">
            <legend className="font-semibold">{tr("Choose size and material")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
                {rows.map((v) => (
                    <button
                        type="button"
                        className="p-3 border rounded-xl text-start aria-pressed:border-[#7c2638] aria-pressed:bg-rose-50"
                        aria-pressed={choice.variantId === v.id}
                        key={v.id}
                        onClick={() => change({ variantId: v.id })}
                    >
                        <strong dir="auto">
                            {v.label} · {v.width} × {v.height} {v.unit}
                        </strong>
                        <span className="block text-sm" dir="auto">
                            {v.reference}
                        </span>
                        <span className="block text-sm" dir="auto">
                            {[v.quality, v.gsm && v.gsm + " GSM", v.backing, v.finish, v.color]
                                .filter(Boolean)
                                .join(" · ")}
                        </span>
                    </button>
                ))}
            </div>
            {rules && selected && (
                <>
                    <label>
                        <input
                            type="checkbox"
                            checked={choice.width !== undefined}
                            onChange={(e) =>
                                change(
                                    e.target.checked
                                        ? {
                                              variantId: selected.id,
                                              width: selected.width,
                                              height: selected.height,
                                              unit: selected.unit,
                                          }
                                        : { variantId: selected.id },
                                )
                            }
                        />{" "}
                        {tr("Enter custom dimensions")}</label>
                    {choice.width !== undefined && (
                        <>
                            <p className="text-sm">
                                {tr("Width")} {rules.minWidth}–{rules.maxWidth} {tr("inches · Height")} {rules.minHeight}–
                                {rules.maxHeight} {tr("inches.")}{" "}
                                {rules.method === "area"
                                    ? tr("Priced per square foot.")
                                    : tr("Priced by the smallest matching sheet with a rate for your quantity.")}
                            </p>
                            {(invalidPrecision(width) || invalidPrecision(height)) && (
                                <p role="alert">{tr("Use at most two decimal places for each dimension.")}</p>
                            )}
                            <div className="grid grid-cols-3 gap-2">
                                {(["width", "height"] as const).map((k) => (
                                    <label key={k}>
                                        {k === "width" ? tr("Width") : tr("Height")}
                                        <input dir="ltr"
                                            type="number"
                                            required
                                            min={
                                                Math.ceil((k === "width" ? rules.minWidth : rules.minHeight) * 100 /
                                                    (choice.unit === "ft" ? 12 : 1) - 1e-8) / 100
                                            }
                                            max={
                                                (k === "width" ? rules.maxWidth : rules.maxHeight) /
                                                (choice.unit === "ft" ? 12 : 1)
                                            }
                                            step="0.01"
                                            aria-invalid={invalidPrecision(choice[k] ?? 0)}
                                            value={choice[k] || ""}
                                            onChange={(e) =>
                                                change({ ...choice, [k]: Number(e.target.value) })
                                            }
                                        />
                                    </label>
                                ))}
                                <label>
                                    {tr("Unit")}<select
                                        value={choice.unit}
                                        onChange={(e) =>
                                            change({ ...choice, unit: e.target.value as "ft" | "inch" })
                                        }
                                    >
                                        <option value="inch">{tr("inches")}</option>
                                        <option value="ft">{tr("feet")}</option>
                                    </select>
                                </label>
                            </div>
                        </>
                    )}
                </>
            )}
            {width > 0 && height > 0 && (
                <div className="flex gap-4 items-center justify-center bg-stone-50 rounded-xl p-4">
                    <div
                        className="bg-white shadow border border-[#7c2638]"
                        style={{ width: (120 * width) / scale, height: (120 * height) / scale }}
                    />
                    <small>
                        {width} × {height} {choice.unit ?? selected?.unit}
                    </small>
                </div>
            )}
        </fieldset>
    );
}
