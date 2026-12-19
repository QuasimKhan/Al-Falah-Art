import { Link, useSearchParams } from "react-router-dom";
import { FilePicker } from "../ArtworkPreview";
import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { apiClient } from "../../lib/axios";

type Policy = "admin_template_only" | "template_or_customer_artwork" | "studio_or_customer_artwork";
type PrintFamily = "card" | "poster_banner" | "custom_print" | "unclassified";
interface CategoryRecord {
    _id: string;
    name: string;
    printFamily: PrintFamily;
    briefType?: string;
    designSourcePolicy?: Policy;
}
import { VariantEditor, type Setup } from "./VariantEditor";
interface ProductRecord extends Setup {
    briefType?: string;
    _id: string;
    name: string;
    categoryId: string;
    imageUrl?: string;
    designSourcePolicy?: Policy | null;
    printSpecificationOptions?: {
        dimensions: Array<{ label: string; width: number; height: number; unit: "mm" | "cm" | "in" }>;
        paperGsmOptions: number[];
        finishes: string[];
        bleedOptionsMm: number[];
        minimumImageResolutionPx?: { width: number; height: number };
    };
}
interface TemplateRecord {
    _id: string;
    productId: string;
    title: string;
    code: string;
    version: number;
    isActive: boolean;
}
interface InventoryRecord {
    _id: string;
    productId: { _id: string; name: string } | string;
    variantKey: string;
    onHandQuantity: number;
    reservedQuantity: number;
}

const fieldClass =
    "mt-1 min-h-11 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10";
const policyOptions: Array<{ value: Policy; label: string }> = [
    { value: "studio_or_customer_artwork", label: "Studio design or upload" },
    { value: "admin_template_only", label: "Templates only" },
    { value: "template_or_customer_artwork", label: "Template or upload" },
];

function getErrorMessage(error: unknown, fallback: string) {
    if (error instanceof AxiosError) {
        const data = error.response?.data;
        if (
            typeof data === "object" &&
            data !== null &&
            "message" in data &&
            typeof data.message === "string"
        ) {
            return data.message;
        }
    }
    return fallback;
}

export function PrintManagement({ section }: { section: "print" | "stock" | "templates" }) {
    const [params, setParams] = useSearchParams();
    const [saving, setSaving] = useState(false);
    const [categoryId, setCategoryId] = useState("");
    const [notice, setNotice] = useState("");
    const [productId, setProductId] = useState(params.get("product") || "");
    const [templateCode, setTemplateCode] = useState("");
    const [templateTitle, setTemplateTitle] = useState("");
    const [templateFile, setTemplateFile] = useState<File | null>(null);
    const [previewFile, setPreviewFile] = useState<File | null>(null);
    const [inventoryProductId, setInventoryProductId] = useState("");
    const [variantKey, setVariantKey] = useState("default");
    const [stockDelta, setStockDelta] = useState("");
    const [stockReason, setStockReason] = useState("");
    const [specProductId, setSpecProductId] = useState("");
    const [spec, setSpec] = useState<NonNullable<ProductRecord["printSpecificationOptions"]>>({
        dimensions: [],
        paperGsmOptions: [],
        finishes: [],
        bleedOptionsMm: [],
    });
    const [upload, setUpload] = useState<number | null>(null);
    const stockKey = useRef({ payload: "", key: "" });
    const [adjusting, setAdjusting] = useState(false);
    const history = useQuery({
        queryKey: ["stock-history"],
        enabled: section === "stock",
        queryFn: async () =>
            (await apiClient.get("/v1/admin/inventory?history=1")).data.data as Array<{
                _id: string;
                createdAt: string;
                inventoryItemId?: { productId?: { name: string }; variantKey: string };
                reason: string;
                delta: number;
                resultingOnHandQuantity: number;
            }>,
    });
    const queryClient = useQueryClient();
    const categories = useQuery({
        queryKey: ["admin-categories"],
        queryFn: async () =>
            (await apiClient.get("/v1/admin/catalog/categories")).data.data as CategoryRecord[],
    });
    const products = useQuery({
        queryKey: ["admin-products"],
        queryFn: async () => (await apiClient.get("/v1/admin/catalog/products")).data.data as ProductRecord[],
    });
    const templates = useQuery({
        queryKey: ["admin-templates"],
        enabled: section !== "stock",
        queryFn: async () =>
            (await apiClient.get("/v1/admin/catalog/templates")).data.data as TemplateRecord[],
    });
    const inventory = useQuery({
        queryKey: ["admin-inventory"],
        enabled: section === "stock",
        queryFn: async () => (await apiClient.get("/v1/admin/inventory")).data.data as InventoryRecord[],
    });

    const refresh = async () => {
        await Promise.all(
            [
                "admin-categories",
                "admin-products",
                "admin-templates",
                "admin-inventory",
                "operations",
                "stock-history",
                "catalog-product",
                "catalog-products",
                "catalog-categories",
                "catalog-product-templates",
            ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
        );
    };
    const savePolicy = async (path: string, body: Record<string, unknown>) => {
        setNotice("");
        try {
            setSaving(true);
            await apiClient.put(path, body);
            await refresh();
            setNotice("Print settings saved.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not save print settings."));
        } finally {
            setSaving(false);
        }
    };

    const createTemplate = async (event: FormEvent) => {
        event.preventDefault();
        const product = products.data?.find((item) => item._id === productId);
        const form = event.currentTarget as HTMLFormElement;
        if (!product || !templateFile || !previewFile || !templateCode.trim() || !templateTitle.trim()) {
            setNotice("Choose a product, preview image, print-ready file, template code, and title.");
            return;
        }
        setNotice("");
        try {
            setUpload(0);
            const previewForm = new FormData();
            previewForm.append("image", previewFile);
            const preview = await apiClient.post("/v1/admin/catalog/uploads", previewForm, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            const templateForm = new FormData();
            templateForm.append("template", templateFile);
            templateForm.append(
                "details",
                JSON.stringify({
                    productId: product._id,
                    categoryId: product.categoryId,
                    code: templateCode.trim().toUpperCase(),
                    version: 1,
                    title: templateTitle.trim(),
                    previewUrl: preview.data.data.imageUrl,
                    personalizationFields: [],
                }),
            );
            await apiClient.post("/v1/admin/catalog/templates/upload", templateForm, {
                onUploadProgress: (e) => setUpload(Math.round((e.progress || 0) * 100)),
            });
            form.reset();
            setTemplateCode("");
            setTemplateTitle("");
            setTemplateFile(null);
            setPreviewFile(null);
            await refresh();
            setNotice("Template added.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not upload or save this template."));
        } finally {
            setUpload(null);
        }
    };

    const adjustStock = async (event: FormEvent) => {
        event.preventDefault();
        const delta = Number(stockDelta);
        if (!inventoryProductId || !Number.isSafeInteger(delta) || delta === 0 || !stockReason.trim()) {
            setNotice("Choose a product, enter a non-zero whole-number adjustment, and provide a reason.");
            return;
        }
        setNotice("");
        try {
            setAdjusting(true);
            const payload = JSON.stringify([inventoryProductId, variantKey, delta, stockReason]);
            if (stockKey.current.payload !== payload)
                stockKey.current = { payload, key: crypto.randomUUID() };
            await apiClient.post("/v1/admin/inventory/adjustments", {
                productId: inventoryProductId,
                variantKey: variantKey.trim() || "default",
                delta,
                reason: stockReason.trim(),
                idempotencyKey: stockKey.current.key,
            });
            stockKey.current.payload = "";
            setStockDelta("");
            setStockReason("");
            await refresh();
            setNotice("Inventory adjustment recorded.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not adjust inventory."));
        } finally {
            setAdjusting(false);
        }
    };

    const savePrintOptions = async (event: FormEvent) => {
        event.preventDefault();
        try {
            const form = new FormData(event.currentTarget as HTMLFormElement);
            const list = (key: string) =>
                String(form.get(key) || "")
                    .split(",")
                    .map((v) => v.trim())
                    .filter(Boolean);
            const width = Number(form.get("width")),
                height = Number(form.get("height"));
            if (Boolean(width) !== Boolean(height)) return setNotice("Enter both pixel dimensions.");
            const dimensions = spec.dimensions.map((_, i) => ({
                label: form.get("label" + i),
                unit: form.get("unit" + i),
                width: Number(form.get("width" + i)),
                height: Number(form.get("height" + i)),
            }));
            const printSpecificationOptions = {
                dimensions,
                paperGsmOptions: list("gsm").map(Number),
                finishes: list("finish"),
                bleedOptionsMm: list("bleed").map(Number),
                ...(width && height ? { minimumImageResolutionPx: { width, height } } : {}),
            };
            await savePolicy(`/v1/admin/catalog/products/${specProductId}`, { printSpecificationOptions });
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not save print options."));
        }
    };

    const requested = params.get("product");
    const chosen = requested
        ? products.data?.find((p) => p._id === requested)?._id || ""
        : products.data?.[0]?._id || "";
    const loading = categories.isLoading || products.isLoading;
    const loadError = categories.isError || products.isError;

    return (
        <div className="space-y-6">
            {loadError && (
                <p role="alert">
                    Catalog unavailable.{" "}
                    <button className="underline" onClick={() => void refresh()}>
                        Try again
                    </button>
                </p>
            )}
            <fieldset className="space-y-4 min-w-0" disabled={saving}>
                {section === "print" && (
                    <>
                        <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                            <h2 className="font-serif text-xl text-[#29231f]">Print setup</h2>
                            {loading && <p role="status">Loading products…</p>}
                            {!loading && !products.data?.length && !loadError && (
                                <Link className="underline" to="/admin/catalog?add=1">
                                    Add a product to get started
                                </Link>
                            )}
                            {!!products.data?.length && (
                                <label className="block mt-4 text-sm">
                                    Choose a product
                                    <select
                                        className={fieldClass}
                                        value={chosen}
                                        onChange={(e) => {
                                            setSpecProductId("");
                                            setNotice("");
                                            setParams(
                                                { tab: "print", product: e.target.value },
                                                { replace: true },
                                            );
                                        }}
                                    >
                                        {!chosen && <option value="">Choose another product</option>}
                                        {products.data.map((p) => (
                                            <option key={p._id} value={p._id}>
                                                {p.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <div className="mt-2 divide-y divide-[#eee6dc]">
                                {products.data
                                    ?.filter((p) => p._id === chosen)
                                    .map((product) => (
                                        <div
                                            key={product._id}
                                            className="grid gap-3 py-4 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end"
                                        >
                                            <div>
                                                <strong className="text-sm" dir="auto">
                                                    {product.name}
                                                </strong>
                                                {(() => {
                                                    const effective =
                                                        product.designSourcePolicy ??
                                                        categories.data?.find(
                                                            (c) => c._id === product.categoryId,
                                                        )?.designSourcePolicy;
                                                    if (!effective)
                                                        return (
                                                            <p className="text-sm text-amber-900">
                                                                Ordering is paused. Choose how customers
                                                                provide a design.
                                                            </p>
                                                        );
                                                    if (
                                                        effective === "admin_template_only" &&
                                                        templates.isSuccess &&
                                                        !templates.data.some(
                                                            (t) => t.productId === product._id && t.isActive,
                                                        )
                                                    )
                                                        return (
                                                            <p className="text-sm text-amber-900">
                                                                Ordering is paused.{" "}
                                                                <Link
                                                                    className="underline"
                                                                    to={
                                                                        "/admin/catalog?tab=templates&product=" +
                                                                        product._id
                                                                    }
                                                                >
                                                                    Add a template
                                                                </Link>{" "}
                                                                or allow uploads.
                                                            </p>
                                                        );
                                                    return null;
                                                })()}
                                            </div>
                                            <label className="text-xs text-[#766a5e]">
                                                Artwork choices
                                                <select
                                                    className={fieldClass}
                                                    value={product.designSourcePolicy || "inherit"}
                                                    onChange={(event) => {
                                                        void savePolicy(
                                                            `/v1/admin/catalog/products/${product._id}`,
                                                            {
                                                                designSourcePolicy:
                                                                    event.target.value === "inherit"
                                                                        ? null
                                                                        : event.target.value,
                                                            },
                                                        );
                                                    }}
                                                >
                                                    <option value="inherit">Use category default</option>
                                                    {policyOptions.map((option) => (
                                                        <option key={option.value} value={option.value}>
                                                            {option.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="text-xs text-[#766a5e]">
                                                Order form
                                                <select
                                                    className={fieldClass}
                                                    value={product.briefType || ""}
                                                    onChange={(event) =>
                                                        void savePolicy(
                                                            "/v1/admin/catalog/products/" + product._id,
                                                            {
                                                                briefType: event.target.value || null,
                                                            },
                                                        )
                                                    }
                                                >
                                                    <option value="">Use category default</option>
                                                    {["Wedding Card", "Poster/Banner", "General"].map(
                                                        (name) => (
                                                            <option key={name}>{name}</option>
                                                        ),
                                                    )}
                                                </select>
                                            </label>
                                            <button
                                                className="min-h-11 rounded-lg border border-[#d8cbbd] px-3 text-xs font-semibold"
                                                onClick={() => {
                                                    setSpecProductId(product._id);
                                                    setSpec(
                                                        product.printSpecificationOptions || {
                                                            dimensions: [],
                                                            paperGsmOptions: [],
                                                            finishes: [],
                                                            bleedOptionsMm: [],
                                                        },
                                                    );
                                                }}
                                            >
                                                Edit print options
                                            </button>
                                            <p className="col-span-full text-xs text-stone-600">
                                                Artwork and order form changes save automatically. Use print
                                                options for paper, finish and file requirements.
                                            </p>
                                            <div className="col-span-full min-w-0" hidden={!!specProductId}>
                                                <VariantEditor product={product} refresh={refresh} />
                                            </div>
                                        </div>
                                    ))}
                            </div>
                            {specProductId && (
                                <form key={specProductId} onSubmit={savePrintOptions} className="mt-4 panel">
                                    <h3>
                                        Print options ·{" "}
                                        {products.data?.find((p) => p._id === specProductId)?.name}
                                    </h3>
                                    {spec.dimensions.map((d, i) => (
                                        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4" key={i}>
                                            <label>
                                                Size name
                                                <input required name={"label" + i} defaultValue={d.label} />
                                            </label>
                                            <label>
                                                Width
                                                <input
                                                    required
                                                    type="number"
                                                    min=".01"
                                                    step="any"
                                                    name={"width" + i}
                                                    defaultValue={d.width}
                                                />
                                            </label>
                                            <label>
                                                Height
                                                <input
                                                    required
                                                    type="number"
                                                    min=".01"
                                                    step="any"
                                                    name={"height" + i}
                                                    defaultValue={d.height}
                                                />
                                            </label>
                                            <label>
                                                Unit
                                                <select name={"unit" + i} defaultValue={d.unit}>
                                                    <option>mm</option>
                                                    <option>cm</option>
                                                    <option>in</option>
                                                </select>
                                            </label>
                                        </div>
                                    ))}
                                    <div className="choices">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSpec({
                                                    ...spec,
                                                    dimensions: [
                                                        ...spec.dimensions,
                                                        { label: "", width: 1, height: 1, unit: "mm" },
                                                    ],
                                                })
                                            }
                                        >
                                            Add size
                                        </button>
                                        {!!spec.dimensions.length && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSpec({
                                                        ...spec,
                                                        dimensions: spec.dimensions.slice(0, -1),
                                                    })
                                                }
                                            >
                                                Remove last size
                                            </button>
                                        )}
                                    </div>
                                    <p>Separate multiple choices with commas.</p>
                                    <label>
                                        Paper weights (GSM)
                                        <input
                                            name="gsm"
                                            defaultValue={spec.paperGsmOptions.join(", ")}
                                            placeholder="180, 250, 300"
                                        />
                                    </label>
                                    <label>
                                        Finishes
                                        <input
                                            name="finish"
                                            defaultValue={spec.finishes.join(", ")}
                                            placeholder="Matte, Gloss"
                                        />
                                    </label>
                                    <label>
                                        Bleed (mm)
                                        <input
                                            name="bleed"
                                            defaultValue={spec.bleedOptionsMm.join(", ")}
                                            placeholder="0, 3"
                                        />
                                    </label>
                                    <label>
                                        Minimum image width (px)
                                        <input
                                            name="width"
                                            type="number"
                                            min="1"
                                            defaultValue={spec.minimumImageResolutionPx?.width}
                                        />
                                    </label>
                                    <label>
                                        Minimum image height (px)
                                        <input
                                            name="height"
                                            type="number"
                                            min="1"
                                            defaultValue={spec.minimumImageResolutionPx?.height}
                                        />
                                    </label>
                                    <div className="mt-3 flex gap-2">
                                        <button className="min-h-10 rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white">
                                            Save options
                                        </button>
                                        <button
                                            type="button"
                                            className="min-h-10 rounded-lg border border-[#d8cbbd] px-4 text-sm"
                                            onClick={() => setSpecProductId("")}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            )}
                        </section>

                        <details className="settings-group">
                            <summary>Set defaults for a category</summary>
                            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                                <h2 className="font-serif text-xl text-[#29231f]">Category defaults</h2>
                                <p className="mt-1 text-sm text-[#766a5e]">
                                    These choices apply to products that use the category default. Changes
                                    save automatically.
                                </p>
                                {loading ? (
                                    <p className="mt-4 text-sm">Loading categories…</p>
                                ) : loadError ? (
                                    <p role="alert" className="mt-4 text-sm text-red-700">
                                        Could not load catalog settings.
                                    </p>
                                ) : (
                                    <div className="mt-4 divide-y divide-[#eee6dc]">
                                        <label className="text-sm">
                                            Choose a category
                                            <select
                                                className={fieldClass}
                                                value={categoryId}
                                                onChange={(e) => setCategoryId(e.target.value)}
                                            >
                                                <option value="">Select a category</option>
                                                {categories.data?.map((c) => (
                                                    <option key={c._id} value={c._id}>
                                                        {c.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        {categories.data
                                            ?.filter((c) => c._id === categoryId)
                                            .map((category) => (
                                                <div
                                                    key={category._id}
                                                    className="grid gap-3 py-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
                                                >
                                                    <strong className="text-sm">{category.name}</strong>
                                                    <label className="text-xs text-[#766a5e]">
                                                        Product family
                                                        <select
                                                            className={fieldClass}
                                                            value={category.printFamily || "unclassified"}
                                                            onChange={(event) => {
                                                                const family = event.target
                                                                    .value as PrintFamily;
                                                                const policy: Policy =
                                                                    family === "card"
                                                                        ? "admin_template_only"
                                                                        : "template_or_customer_artwork";
                                                                void savePolicy(
                                                                    `/v1/admin/catalog/categories/${category._id}`,
                                                                    {
                                                                        printFamily: family,
                                                                        designSourcePolicy:
                                                                            family === "unclassified"
                                                                                ? null
                                                                                : category.designSourcePolicy ||
                                                                                  policy,
                                                                    },
                                                                );
                                                            }}
                                                        >
                                                            <option value="unclassified">
                                                                Needs classification
                                                            </option>
                                                            <option value="card">
                                                                Wedding / invitation / visiting card
                                                            </option>
                                                            <option value="poster_banner">
                                                                Poster / banner
                                                            </option>
                                                            <option value="custom_print">
                                                                Other custom print
                                                            </option>
                                                        </select>
                                                    </label>
                                                    <label className="text-xs text-[#766a5e]">
                                                        Artwork choices
                                                        <select
                                                            className={fieldClass}
                                                            value={category.designSourcePolicy || ""}
                                                            onChange={(event) => {
                                                                void savePolicy(
                                                                    `/v1/admin/catalog/categories/${category._id}`,
                                                                    {
                                                                        designSourcePolicy:
                                                                            event.target.value || null,
                                                                    },
                                                                );
                                                            }}
                                                        >
                                                            <option value="">Family default</option>
                                                            {policyOptions.map((option) => (
                                                                <option
                                                                    key={option.value}
                                                                    value={option.value}
                                                                >
                                                                    {option.label}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    <label className="text-xs">
                                                        Order form
                                                        <select
                                                            className={fieldClass}
                                                            value={category.briefType || ""}
                                                            onChange={(e) =>
                                                                void savePolicy(
                                                                    "/v1/admin/catalog/categories/" +
                                                                        category._id,
                                                                    {
                                                                        briefType: e.target.value,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            <option disabled value="">
                                                                Family default
                                                            </option>
                                                            {["Wedding Card", "Poster/Banner", "General"].map(
                                                                (n) => (
                                                                    <option key={n}>{n}</option>
                                                                ),
                                                            )}
                                                        </select>
                                                    </label>
                                                </div>
                                            ))}
                                    </div>
                                )}
                            </section>
                        </details>
                    </>
                )}
                {section === "templates" && (
                    <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                        <h2 className="font-serif text-xl text-[#29231f]">Design templates</h2>
                        {templates.isError && <p role="alert">Could not load templates.</p>}
                        <form onSubmit={createTemplate} className="mt-4 grid gap-3 sm:grid-cols-2">
                            <label className="text-sm">
                                Product
                                <select
                                    className={fieldClass}
                                    value={productId}
                                    onChange={(event) => setProductId(event.target.value)}
                                    required
                                >
                                    <option value="">Choose product</option>
                                    {products.data?.map((product) => (
                                        <option key={product._id} value={product._id}>
                                            {product.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="text-sm">
                                Template code
                                <input
                                    className={fieldClass}
                                    value={templateCode}
                                    onChange={(event) => setTemplateCode(event.target.value)}
                                    required
                                />
                            </label>
                            <label className="text-sm">
                                Template title
                                <input
                                    className={fieldClass}
                                    value={templateTitle}
                                    onChange={(event) => setTemplateTitle(event.target.value)}
                                    required
                                />
                            </label>
                            <label className="text-sm">
                                Public preview image
                                <FilePicker
                                    className={fieldClass}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={(event) => setPreviewFile(event.target.files?.[0] ?? null)}
                                    required
                                />
                            </label>
                            <label className="text-sm">
                                Private print-ready file
                                <FilePicker
                                    className={fieldClass}
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png,image/webp"
                                    onChange={(event) => setTemplateFile(event.target.files?.[0] ?? null)}
                                    required
                                />
                            </label>
                            <button
                                disabled={upload !== null}
                                className="min-h-11 self-end rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white"
                            >
                                <span role="status">
                                    {upload === null ? "Add template" : "Uploading " + upload + "%"}
                                </span>
                            </button>
                        </form>
                        {templates.data?.some((t) => !productId || t.productId === productId) ? (
                            <div className="mt-5 divide-y divide-[#eee6dc]">
                                {templates.data
                                    .filter((t) => !productId || t.productId === productId)
                                    .map((template) => (
                                        <div
                                            key={template._id}
                                            className="flex items-center justify-between gap-3 py-3 text-sm"
                                        >
                                            <span>
                                                {template.title}{" "}
                                                <span className="text-xs text-[#766a5e]">
                                                    · {template.code} v{template.version}
                                                </span>
                                            </span>
                                            <button
                                                className="min-h-9 rounded-lg border border-[#d8cbbd] px-3 text-xs"
                                                onClick={() =>
                                                    void savePolicy(
                                                        `/v1/admin/catalog/templates/${template._id}`,
                                                        {
                                                            isActive: !template.isActive,
                                                        },
                                                    )
                                                }
                                            >
                                                {template.isActive ? "Deactivate" : "Activate"}
                                            </button>
                                        </div>
                                    ))}
                            </div>
                        ) : (
                            <p className="mt-4 text-sm text-[#766a5e]">No matching templates.</p>
                        )}
                    </section>
                )}
                {section === "stock" && (
                    <>
                        <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                            <h2 className="font-serif text-xl text-[#29231f]">Stock levels</h2>
                            <form
                                onSubmit={adjustStock}
                                className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
                            >
                                <label className="text-sm">
                                    Product
                                    <select
                                        className={fieldClass}
                                        value={inventoryProductId}
                                        onChange={(event) => setInventoryProductId(event.target.value)}
                                        required
                                    >
                                        <option value="">Choose product</option>
                                        {products.data?.map((product) => (
                                            <option key={product._id} value={product._id}>
                                                {product.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="text-sm">
                                    Stock name
                                    <input
                                        className={fieldClass}
                                        value={variantKey}
                                        onChange={(event) => setVariantKey(event.target.value)}
                                        required
                                    />
                                </label>
                                <label className="text-sm">
                                    Stock change (+/-)
                                    <input
                                        className={fieldClass}
                                        type="number"
                                        step="1"
                                        value={stockDelta}
                                        onChange={(event) => setStockDelta(event.target.value)}
                                        required
                                    />
                                </label>
                                <label className="text-sm">
                                    Reason
                                    <input
                                        className={fieldClass}
                                        value={stockReason}
                                        onChange={(event) => setStockReason(event.target.value)}
                                        required
                                    />
                                </label>
                                <button
                                    disabled={adjusting}
                                    className="min-h-11 self-end rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white"
                                >
                                    Record adjustment
                                </button>
                            </form>
                            <div className="mt-5 divide-y divide-[#eee6dc]">
                                {inventory.data?.length === 0 && (
                                    <p className="pt-4 text-sm">
                                        No stock is tracked yet. Add a positive quantity to start tracking a
                                        product.
                                    </p>
                                )}
                                {inventory.data?.map((item) => (
                                    <div
                                        key={item._id}
                                        className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                                    >
                                        <span>
                                            {typeof item.productId === "string"
                                                ? item.productId
                                                : item.productId?.name || "Removed product"}{" "}
                                            · {item.variantKey}
                                        </span>
                                        <span>
                                            {item.onHandQuantity - item.reservedQuantity <= 10 && (
                                                <strong className="text-red-800">Low stock · </strong>
                                            )}
                                            On hand {item.onHandQuantity} · Reserved {item.reservedQuantity} ·
                                            Available {item.onHandQuantity - item.reservedQuantity}
                                        </span>
                                    </div>
                                ))}
                                {inventory.isError && (
                                    <p role="alert" className="py-3 text-sm text-red-700">
                                        Inventory could not be loaded.
                                    </p>
                                )}
                            </div>
                        </section>
                        <details className="panel">
                            <summary>Stock history · last 100 adjustments</summary>
                            {history.isError && <p role="alert">Could not load inventory history.</p>}
                            {history.data?.map((h) => (
                                <div className="price-row" key={h._id}>
                                    <span>
                                        {h.inventoryItemId?.productId?.name} · {h.inventoryItemId?.variantKey}
                                        <br />
                                        {new Date(h.createdAt).toLocaleString("en-IN")} · {h.reason}
                                    </span>
                                    <strong>
                                        {h.delta > 0 ? "+" : ""}
                                        {h.delta} → {h.resultingOnHandQuantity}
                                    </strong>
                                </div>
                            ))}
                        </details>
                    </>
                )}
            </fieldset>
            {notice && (
                <p
                    role="status"
                    className="sticky bottom-24 rounded-xl bg-[#f3eadc] px-4 py-3 text-sm text-[#5e4534]"
                >
                    {notice}
                </p>
            )}
        </div>
    );
}
