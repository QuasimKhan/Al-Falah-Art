import { ProductImage } from "../catalog/ProductImage";
import { useState } from "react";
import type { PrintVariant, CustomSizing } from "../../../../shared/print";
import type { CatalogFormField } from "../../lib/catalog";
import { apiClient } from "../../lib/axios";
import { messageFor } from "../../lib/studio";

export interface Setup {
    _id: string;
    imageUrl?: string;
    gallery?: string[];
    variants?: PrintVariant[];
    estimatedDays?: number;
    customSizing?: CustomSizing;
    formSchema?: CatalogFormField[];
}
const blank = (): PrintVariant => ({
    id: crypto.randomUUID(),
    label: "A4",
    reference: "Notebook page",
    unit: "inch",
    width: 8.3,
    height: 11.7,
    quality: "Standard",
    backing: "Regular",
    stockKey: "default",
    tiers: [{ minQty: 1, maxQty: null, unitPricePaise: Number.NaN }],
});
const limits: CustomSizing = {
    method: "sheet",
    minWidth: 1,
    minHeight: 1,
    maxWidth: 36,
    maxHeight: 48,
    rotate: true,
};
export function VariantEditor({ product, refresh }: { product: Setup; refresh: () => Promise<unknown> }) {
    const [rows, set] = useState(product.variants ?? []);
    const [days, setDays] = useState(String(product.estimatedDays ?? ""));
    const [photos, setPhotos] = useState(
        product.gallery?.length ? product.gallery : product.imageUrl ? [product.imageUrl] : [],
    );
    const [rules, configure] = useState(product.customSizing);
    const [fields, setFields] = useState(product.formSchema);
    const [busy, wait] = useState(false);
    const [note, notice] = useState("");
    const patch = (id: string, p: Partial<PrintVariant>) =>
        set(rows.map((v) => (v.id === id ? { ...v, ...p } : v)));
    async function upload(files: File[]) {
        if (
            files.length + photos.length > 12 ||
            files.some(
                (f) =>
                    !f.size ||
                    f.size > 10485760 ||
                    !["image/png", "image/jpeg", "image/webp"].includes(f.type),
            )
        )
            return notice("Choose up to 12 photos, at most 10 MB each.");
        wait(true);
        try {
            for (const file of files) {
                notice("Uploading " + file.name);
                const body = new FormData();
                body.append("image", file);
                const { data } = await apiClient.post("/v1/admin/catalog/uploads", body);
                setPhotos((old) => [...old, data.data.imageUrl]);
            }
            notice("Review the photos and save changes.");
        } catch {
            notice("Upload failed. Retry the missing photos.");
        } finally {
            wait(false);
        }
    }
    const move = (i: number, to: number) => {
        const copy = [...photos];
        copy.splice(to, 0, ...copy.splice(i, 1));
        setPhotos(copy);
    };
    return (
        <details className="col-span-full rounded-xl border p-3 min-w-0">
            <summary className="cursor-pointer py-2 font-medium">Photos, sizes, prices and questions</summary>
            <form
                className="setup-form space-y-4"
                onInvalidCapture={(event) => {
                    const group = (event.target as HTMLElement).closest("details");
                    if (group) group.open = true;
                }}
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy) return;
                    if (rules && !rows.length) return notice("Add a size or material to set custom rates.");
                    wait(true);
                    try {
                        await apiClient.put("/v1/admin/catalog/products/" + product._id, {
                            gallery: photos,
                            variants: rows.map((row) => {
                                const shared = rows.find((item) => item.id === row.sharedRatesFrom);
                                return shared ? { ...row, tiers: shared.tiers } : row;
                            }),
                            customSizing: rows.length ? (rules ?? null) : null,
                            estimatedDays: days === "" ? null : Number(days),
                            formSchema: fields ?? null,
                        });
                        await refresh();
                        notice("Product options saved.");
                    } catch (e) {
                        notice(messageFor(e, "Check the fields and try again."));
                    } finally {
                        wait(false);
                    }
                }}
            >
                <label>
                    Usually ready in how many days?
                    <input
                        type="number"
                        min={0}
                        max={365}
                        value={days}
                        placeholder="Use shop default"
                        onChange={(e) => setDays(e.target.value)}
                    />
                </label>
                <details className="option-group">
                    <summary>Product photos · {photos.length}</summary>
                    <label>
                        Add product photos
                        <input
                            type="file"
                            multiple
                            accept="image/png,image/jpeg,image/webp"
                            disabled={busy}
                            onChange={(e) => {
                                void upload(Array.from(e.target.files ?? []));
                                e.target.value = "";
                            }}
                        />
                    </label>
                    <div className="flex gap-3 flex-wrap">
                        {photos.map((url, i) => (
                            <div className="border rounded-lg p-2" key={url}>
                                <ProductImage
                                    className="size-24 object-cover rounded"
                                    alt={"Photo " + (i + 1)}
                                    src={url}
                                />
                                {i === 0 ? (
                                    <strong>Cover</strong>
                                ) : (
                                    <button type="button" onClick={() => move(i, 0)}>
                                        Make cover
                                    </button>
                                )}
                                <div>
                                    {i > 0 && (
                                        <button type="button" onClick={() => move(i, i - 1)}>
                                            Earlier
                                        </button>
                                    )}
                                    {i + 1 < photos.length && (
                                        <button type="button" onClick={() => move(i, i + 1)}>
                                            Later
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            confirm("Remove this photo from the product?") &&
                                            setPhotos(photos.filter((x) => x !== url))
                                        }
                                    >
                                        Remove
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </details>
                <details className="option-group">
                    <summary>Questions for customers</summary>
                    <label>
                        Customer questions
                        <select
                            value={fields ? "own" : "inherit"}
                            onChange={(e) => setFields(e.target.value === "own" ? [] : undefined)}
                        >
                            <option value="inherit">Use category questions</option>
                            <option value="own">Use only the questions below</option>
                        </select>
                    </label>
                    {fields?.map((f, i) => (
                        <div className="flex flex-wrap gap-2" key={f.key}>
                            <label>
                                Question
                                <input
                                    required
                                    dir="auto"
                                    value={typeof f.label === "string" ? f.label : f.label.en}
                                    onChange={(e) =>
                                        setFields(
                                            fields.map((x) =>
                                                x === f ? { ...x, label: e.target.value } : x,
                                            ),
                                        )
                                    }
                                />
                            </label>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={!!f.required}
                                    onChange={(e) =>
                                        setFields(
                                            fields.map((x) =>
                                                x === f ? { ...x, required: e.target.checked } : x,
                                            ),
                                        )
                                    }
                                />{" "}
                                Required
                            </label>
                            <button
                                type="button"
                                onClick={() =>
                                    confirm("Remove question?") && setFields(fields.filter((_, j) => i !== j))
                                }
                            >
                                Remove
                            </button>
                        </div>
                    ))}
                    {fields && (
                        <button
                            type="button"
                            onClick={() =>
                                setFields([
                                    ...fields,
                                    {
                                        key: "field" + crypto.randomUUID().replaceAll("-", ""),
                                        label: "",
                                        type: "text",
                                        direction: "auto",
                                    },
                                ])
                            }
                        >
                            + Add question
                        </button>
                    )}
                </details>
                <details className="option-group">
                    <summary>
                        Sizes, materials & prices · {rows.length} {rows.length === 1 ? "option" : "options"}
                    </summary>
                    <p className="text-sm">
                        Each size uses its own price tiers. Without sizes, customers pay the base price in
                        Products.
                    </p>
                    <label>
                        How do you charge for size?
                        <select
                            value={rules?.method ?? ""}
                            onChange={(e) =>
                                configure(
                                    e.target.value
                                        ? { ...limits, method: e.target.value as "sheet" | "area" }
                                        : undefined,
                                )
                            }
                        >
                            <option value="">Preset sizes only · per piece</option>
                            <option value="area">Flex and banners · per square foot</option>
                            <option value="sheet">Custom prints · smallest fitting sheet</option>
                        </select>
                    </label>
                    {rules && (
                        <div className="grid grid-cols-2 gap-3">
                            {(["minWidth", "maxWidth", "minHeight", "maxHeight"] as const).map((k) => (
                                <label key={k}>
                                    {k.replace("min", "Minimum ").replace("max", "Maximum ")} (inches)
                                    <input
                                        type="number"
                                        min=".01"
                                        step=".01"
                                        required
                                        value={rules[k]}
                                        onChange={(e) => configure({ ...rules, [k]: Number(e.target.value) })}
                                    />
                                </label>
                            ))}
                            {rules.method === "sheet" && (
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={rules.rotate}
                                        onChange={(e) => configure({ ...rules, rotate: e.target.checked })}
                                    />{" "}
                                    Allow rotation
                                </label>
                            )}
                        </div>
                    )}
                    {rows.map((v) => (
                        <fieldset
                            className="grid gap-3 border rounded-xl p-3 grid-cols-2 md:grid-cols-3 min-w-0"
                            key={v.id}
                        >
                            <legend className="font-semibold">
                                {v.label} · {v.width} × {v.height} {v.unit}
                            </legend>
                            {(
                                [
                                    ["label", "Size name"],
                                    ["reference", "Looks like (e.g. shop board)"],
                                    ["quality", "Quality (e.g. Thick)"],
                                    ["backing", "Backing (Regular or Sticker)"],
                                    ["finish", "Finish"],
                                    ["color", "Colour"],
                                    ["stockKey", "Stock name (default if untracked)"],
                                ] as const
                            ).map(([k, l]) => (
                                <label key={k}>
                                    {l}
                                    <input
                                        dir="auto"
                                        maxLength={k === "stockKey" ? 64 : 80}
                                        required={["label", "reference", "stockKey"].includes(k)}
                                        value={v[k] ?? ""}
                                        onChange={(e) => patch(v.id, { [k]: e.target.value })}
                                    />
                                </label>
                            ))}
                            <label>
                                Unit
                                <select
                                    value={v.unit}
                                    onChange={(e) => patch(v.id, { unit: e.target.value as "ft" | "inch" })}
                                >
                                    <option value="inch">Inches</option>
                                    <option value="ft">Feet</option>
                                </select>
                            </label>
                            {(["width", "height", "gsm"] as const).map((k) => (
                                <label key={k}>
                                    {k === "gsm" ? "Paper weight (GSM, optional)" : k}
                                    <input
                                        type="number"
                                        step={k === "gsm" ? 1 : 0.01}
                                        min={k === "gsm" ? 1 : 0.01}
                                        max={k === "gsm" ? 5000 : 10000}
                                        required={k !== "gsm"}
                                        value={v[k] ?? ""}
                                        onChange={(e) =>
                                            patch(v.id, {
                                                [k]: e.target.value ? Number(e.target.value) : undefined,
                                            })
                                        }
                                    />
                                </label>
                            ))}
                            <label>
                                Pricing
                                <select
                                    value={v.sharedRatesFrom ?? ""}
                                    onChange={(e) =>
                                        patch(v.id, { sharedRatesFrom: e.target.value || undefined })
                                    }
                                >
                                    <option value="">Own prices</option>
                                    {rows
                                        .filter(
                                            (r) =>
                                                r !== v &&
                                                r.width === v.width &&
                                                r.height === v.height &&
                                                r.unit === v.unit &&
                                                !r.sharedRatesFrom,
                                        )
                                        .map((r) => (
                                            <option key={r.id} value={r.id}>
                                                Same as {r.label} {r.quality} {r.backing}
                                            </option>
                                        ))}
                                </select>
                            </label>
                            {!v.sharedRatesFrom &&
                                v.tiers.map((tier, i) => (
                                    <div key={i} className="col-span-full grid gap-2 grid-cols-3">
                                        {(["minQty", "maxQty", "unitPricePaise"] as const).map((k) => (
                                            <label key={k}>
                                                {k === "minQty"
                                                    ? "From"
                                                    : k === "maxQty"
                                                      ? "To (or blank)"
                                                      : rules?.method === "area"
                                                        ? "₹ per ft²"
                                                        : "₹ each"}
                                                <input
                                                    type="number"
                                                    min={k === "unitPricePaise" ? 0 : 1}
                                                    required={k !== "maxQty"}
                                                    step={k === "unitPricePaise" ? 0.01 : 1}
                                                    value={
                                                        k === "unitPricePaise"
                                                            ? Number.isFinite(tier[k])
                                                                ? tier[k] / 100
                                                                : ""
                                                            : (tier[k] ?? "")
                                                    }
                                                    onChange={(e) =>
                                                        patch(v.id, {
                                                            tiers: v.tiers.map((t, j) =>
                                                                j !== i
                                                                    ? t
                                                                    : {
                                                                          ...t,
                                                                          [k]:
                                                                              k === "unitPricePaise"
                                                                                  ? Math.round(
                                                                                        e.target
                                                                                            .valueAsNumber *
                                                                                            100,
                                                                                    )
                                                                                  : e.target.value
                                                                                    ? Number(e.target.value)
                                                                                    : null,
                                                                      },
                                                            ),
                                                        })
                                                    }
                                                />
                                            </label>
                                        ))}
                                        {v.tiers.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    confirm("Remove this price tier?") &&
                                                    patch(v.id, { tiers: v.tiers.filter((t) => t !== tier) })
                                                }
                                            >
                                                Remove tier
                                            </button>
                                        )}
                                    </div>
                                ))}
                            {!v.sharedRatesFrom && (
                                <button
                                    type="button"
                                    disabled={v.tiers.length >= 10}
                                    onClick={() => {
                                        const last = v.tiers.at(-1);
                                        const next = last ? (last.maxQty ?? last.minQty) + 1 : 1;
                                        const bounded = v.tiers.map((t) =>
                                            t === last && t.maxQty == null ? { ...t, maxQty: next - 1 } : t,
                                        );
                                        patch(v.id, {
                                            tiers: [
                                                ...bounded,
                                                {
                                                    minQty: next,
                                                    maxQty: null,
                                                    unitPricePaise: last?.unitPricePaise ?? Number.NaN,
                                                },
                                            ],
                                        });
                                    }}
                                >
                                    + Add Price Tier
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    confirm("Remove this print option?") && set(rows.filter((x) => x !== v))
                                }
                            >
                                Remove option
                            </button>
                        </fieldset>
                    ))}
                    <button type="button" onClick={() => set([...rows, blank()])}>
                        + Add size or material
                    </button>
                </details>
                <p role="status">{note}</p>
                <button className="primary" disabled={busy}>
                    Save product options
                </button>
            </form>
        </details>
    );
}
