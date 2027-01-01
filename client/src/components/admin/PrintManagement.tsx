import { mayDiscard } from "./useDraftGuard";
import { DesignPreview } from "../catalog/DesignPreview";
import { refreshViews } from "../../lib/refresh";
import { useAdminList } from "./useAdminList";
import { adminOptions } from "../../lib/adminPages";
import { stockKeys, stockName } from "../../../../shared/stockKeys.mjs";
import { Link, useSearchParams } from "react-router-dom";
import { useCatalogSave } from "./useCatalogSave";
import { FilePicker, LocalFile } from "../ArtworkPreview";
import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { apiClient } from "../../lib/axios";

type Policy = "admin_template_only" | "template_or_customer_artwork" | "studio_or_customer_artwork";
type PrintFamily = "card" | "poster_banner" | "custom_print" | "unclassified";
interface CategoryRecord {
    __v: number;
    _id: string;
    name: string;
    printFamily: PrintFamily;
    briefType?: string;
    designSourcePolicy?: Policy;
}
import { VariantEditor, type Setup } from "./VariantEditor";
interface ProductRecord extends Setup {
    fulfillmentType?:string;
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
type Question = { key: string; label: string; required: boolean };
interface TemplateRecord {
    previewUrl: string;
    personalizationFields?: Question[];
    __v: number;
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
    "mt-1 min-h-11 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10";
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

export function PrintManagement({ section, onDraftChange, dirty }: { onDraftChange: (dirty: boolean) => void; dirty: boolean; section: "print" | "stock" | "templates" }) {
    const [params, setParams] = useSearchParams();
    const [saving, setSaving] = useState(false);
    const [categoryId, setCategoryId] = useState("");
    const [notice, setNotice] = useState("");
    const [productId, setProductId] = useState(params.get("product") || "");
    const [templateCode, setTemplateCode] = useState("");
    const [questions, setQuestions] = useState<Question[] | null>(null);
    const publishing = useRef(false);
    const templateForm = useRef<HTMLFormElement>(null);
    const toggling = useRef(false);
    const [templateTitle, setTemplateTitle] = useState("");
    const [templateFile, setTemplateFile] = useState<File | null>(null);
    const [previewFile, setPreviewFile] = useState<File | null>(null);
    const [inventoryProductId, setInventoryProductId] = useState("");
    const [variantKey, setVariantKey] = useState("");
    const [newKey, setNewKey] = useState("");
    const [stockDelta, setStockDelta] = useState("");
    const [stockReason, setStockReason] = useState("");
    const catalogSave = useCatalogSave();
    const [specBase, setSpecBase] = useState<ProductRecord>();
    const specProductId = specBase?._id;
    const [spec, setSpec] = useState<NonNullable<ProductRecord["printSpecificationOptions"]>>({
        dimensions: [],
        paperGsmOptions: [],
        finishes: [],
        bleedOptionsMm: [],
    });
    const [upload, setUpload] = useState<number | null>(null);
    const stockKey = useRef({ payload: "", key: "" });
    const [adjusting, setAdjusting] = useState(false);
    const [reasonSearch, setReasonSearch] = useState("");
    const [stockSearch, setStockSearch] = useState("");
    const history = useAdminList<{
        _id: string; createdAt: string; inventoryItemId?: { productId?: { name: string }; variantKey: string };
        reason: string; delta: number; resultingOnHandQuantity: number;
    }>("stock-history", "/v1/admin/inventory", { history: "1", q: reasonSearch.trim(),
        productId: inventoryProductId || undefined }, section === "stock");
    const queryClient = useQueryClient();
    const categories = useQuery({
        queryKey: ["admin-categories", "options"],
        enabled: section === "print",
        queryFn: ({ signal }) => adminOptions<CategoryRecord>(apiClient, "/v1/admin/catalog/categories", {}, signal),
    });
    const productList = useAdminList<ProductRecord>("admin-products", "/v1/admin/catalog/products");
    const requested = section === "stock" ? inventoryProductId : section === "templates" ? productId : params.get("product");
    const selectedProduct = useQuery({
        queryKey: ["admin-products", "selected", requested],
        enabled: !!requested && !productList.data.some(p => p._id === requested),
        queryFn: async ({ signal }) => (await apiClient.get("/v1/admin/catalog/products/" +
            encodeURIComponent(requested!), { signal })).data.data as ProductRecord,
    });
    const picked = selectedProduct.data;
    const choices = { ...productList, data: picked && !productList.data.some(p => p._id === picked._id)
        ? [picked, ...productList.data] : productList.data };
    const products={...choices,data:choices.data.filter(p=>section==='stock'||p.fulfillmentType!=='READY_TO_SHIP')};
    const chosen = requested ? products.data.find(p => p._id === requested)?._id || "" : products.data[0]?._id || "";
    const templateProduct = section === "print" ? chosen : productId;
    const templates = useQuery({
        queryKey: ["admin-templates", templateProduct],
        enabled: section !== "stock" && !!templateProduct,
        queryFn: ({ signal }) => adminOptions<TemplateRecord>(apiClient, "/v1/admin/catalog/templates",
            { productId: templateProduct }, signal),
    });
    const allTemplates = useAdminList<TemplateRecord>("admin-templates", "/v1/admin/catalog/templates", {},
        section === "templates" && !templateProduct);
    const shownTemplates = templateProduct ? templates : allTemplates;
    const inventory = useAdminList<InventoryRecord>("admin-inventory", "/v1/admin/inventory",
        { q: stockSearch.trim(), productId: inventoryProductId || undefined }, section === "stock");

    const refresh = () => refreshViews(queryClient, "catalog");
    const savePolicy = async (path: string, base: ProductRecord | CategoryRecord | TemplateRecord, body: object) => {
        setNotice("");
        try {
            setSaving(true);
            const result = await catalogSave.save(path, base, body);
            await refresh();
            setNotice(result.message);
            return true;
        } catch (error) {
            setNotice(error instanceof Error && !(error instanceof AxiosError) ? error.message : getErrorMessage(error, "Could not save print settings."));
        } finally {
            setSaving(false);
        }
    };

    async function toggleTemplate(template: TemplateRecord) {
        if (saving || publishing.current || toggling.current) return;
        toggling.current = true;
        setSaving(true);
        try {
            // An unfiltered list may only contain its first page.
            const rows = await adminOptions<TemplateRecord>(apiClient, "/v1/admin/catalog/templates",
                { productId: template.productId });
            const current = rows.find(row => row._id === template._id);
            if (!current || current.__v !== template.__v || current.isActive !== template.isActive) {
                await refresh();
                setNotice("This template changed. Review the current list before trying again.");
                return;
            }
            const remaining = rows.filter(row => row.isActive && row._id !== template._id).length;
            const warning = template.isActive
                ? remaining === 0 ? "This is the last active template. Template-only orders will be unavailable until another is active."
                    : remaining + " other active template(s) will remain for this product."
                : "This design will be available for new orders.";
            if (!confirm((template.isActive ? "Deactivate " : "Activate ") + template.title + " · " +
                template.code + " v" + template.version + " for new orders? " + warning)) return;
            await savePolicy("/v1/admin/catalog/templates/" + template._id, template, { isActive: !template.isActive });
        } catch {
            setNotice("Could not check active designs. Retry before changing availability.");
        } finally {
            toggling.current = false;
            setSaving(false);
        }
    }

    const code = templateCode.trim().toUpperCase();
    const prior = templates.data?.filter(row => row.productId === productId && row.code === code)
        .sort((a, b) => b.version - a.version)[0];
    const nextVersion = (prior?.version ?? 0) + 1;
    const fields = questions ?? prior?.personalizationFields ?? [];
    function changeQuestions(next: Question[]) {
        setQuestions(next);
        onDraftChange(true);
    }

    function selectTemplateProduct(next: string) {
        if (publishing.current || !mayDiscard(Boolean(templateCode || templateTitle || templateFile || previewFile || questions)))
            return;
        // Clear native file pickers as well as the React file references.
        templateForm.current?.reset();
        setProductId(next);
        setQuestions(null);
        setTemplateCode("");
        setTemplateTitle("");
        setTemplateFile(null);
        setPreviewFile(null);
        setNotice("");
        onDraftChange(false);
    }

    const patchQuestion = (index: number, change: Partial<Question>) =>
        changeQuestions(fields.map((field, i) => i === index ? { ...field, ...change } : field));

    const createTemplate = async (event: FormEvent) => {
        event.preventDefault();
        const product = products.data?.find((item) => item._id === productId);
        const form = event.currentTarget as HTMLFormElement;
        if (!product || !templateFile || !previewFile || !templateCode.trim() || !templateTitle.trim()) {
            setNotice("Choose a product, preview image, print-ready file, template code, and title.");
            return;
        }
        if (publishing.current || !templates.isSuccess) return;
        const personalizationFields = fields.map(({ key, label, required }) =>
            ({ key: key.trim(), label: label.trim(), required }));
        if (new Set(personalizationFields.map(field => field.key)).size !== fields.length ||
            personalizationFields.some(field => !field.label || ["constructor", "prototype"].includes(field.key)))
            return setNotice("Each question needs a different key and a label.");
        if (prior && !confirm(`Publish ${code} v${nextVersion} for ${product.name} with ${fields.length} questions? This hides v${prior.version} for new orders. Existing orders keep their original file.`)) return;
        publishing.current = true;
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
                    code, version: nextVersion,
                    replace: prior ? { id: prior._id, expectedVersion: prior.__v } : undefined,
                    title: templateTitle.trim(),
                    previewUrl: preview.data.data.imageUrl,
                    personalizationFields,
                }),
            );
            await apiClient.post("/v1/admin/catalog/templates/upload", templateForm, {
                onUploadProgress: (e) => setUpload(Math.round((e.progress || 0) * 100)),
            });
            onDraftChange(false);
            form.reset();
            setQuestions(null);
            setTemplateCode("");
            setTemplateTitle("");
            setTemplateFile(null);
            setPreviewFile(null);
            await refresh();
            setNotice("Template added.");
        } catch (error) {
            if (error instanceof AxiosError && error.response?.status === 409) await templates.refetch();
            setNotice(getErrorMessage(error, "Could not upload or save this template."));
        } finally {
            publishing.current = false;
            setUpload(null);
        }
    };

    const stockProduct = products.data?.find(p => p._id === inventoryProductId);
    const stockLevels = useQuery({
        queryKey: ["admin-inventory", inventoryProductId],
        enabled: section === "stock" && !!inventoryProductId,
        queryFn: ({ signal }) => adminOptions<InventoryRecord>(apiClient, "/v1/admin/inventory",
            { productId: inventoryProductId }, signal),
    });
    const levels = stockLevels.data ?? [];
    const configured = stockKeys(stockProduct?.variants);
    const options = configured.length ? configured : [...new Set(["default", ...levels.map(i => i.variantKey)])];
    function selectStockTarget(product: string, variant: string) {
        if (adjusting || !mayDiscard(Boolean(stockDelta || stockReason || newKey))) return;
        setInventoryProductId(product);
        setVariantKey(variant);
        setNewKey("");
        setStockDelta("");
        setStockReason("");
        setNotice("");
        onDraftChange(false);
    }
    const adjustStock = async (event: FormEvent) => {
        event.preventDefault();
        if (adjusting || !stockLevels.isSuccess || !stockProduct) return;
        const name = variantKey ? variantKey : stockName(newKey);
        if ((variantKey && !options.includes(variantKey)) || (!variantKey && (!name || options.includes(name) || configured.length))) {
            setNotice("Stock options changed. Choose a current stock name.");
            return;
        }
        const openStock = !levels.some(item => item.variantKey === name);
        const delta = Number(stockDelta);
        if (!inventoryProductId || !Number.isSafeInteger(delta) || delta === 0 || !stockReason.trim()) {
            setNotice("Choose a product, enter a non-zero whole-number adjustment, and provide a reason.");
            return;
        }
        setNotice("");
        try {
            setAdjusting(true);
            if (openStock && (delta < 1 || !confirm("Start tracking " + name + " for " + stockProduct.name +
                " with " + delta + " units? Orders will now check this stock."))) return;
            const payload = JSON.stringify([inventoryProductId, name, delta, stockReason]);
            if (stockKey.current.payload !== payload)
                stockKey.current = { payload, key: crypto.randomUUID() };
            await apiClient.post("/v1/admin/inventory/adjustments", {
                productId: inventoryProductId,
                variantKey: name, openStock,
                delta,
                reason: stockReason.trim(),
                idempotencyKey: stockKey.current.key,
            });
            stockKey.current.payload = "";
            if (!variantKey) {
                setVariantKey(name);
                setNewKey("");
            }
            onDraftChange(false);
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
            if (specBase && await savePolicy(`/v1/admin/catalog/products/${specProductId}`, specBase, { printSpecificationOptions }))
                { setSpecBase(undefined); onDraftChange(false); }
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not save print options."));
        }
    };

    const loading = categories.isLoading || products.isLoading || selectedProduct.isLoading;
    const loadError = categories.isError || products.isError;

    return (
        <div className="space-y-6">
            {catalogSave.dialog}
            {selectedProduct.isError && <p role="alert">Selected product unavailable.
                <button type="button" onClick={() => selectedProduct.refetch()}>Retry</button></p>}
            {!products.isLoading && <div className="flex items-center gap-3 text-sm">Product choices {products.more}</div>}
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
                        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
                            <h2 className="font-serif text-xl text-foreground">Print setup</h2>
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
                                            if (!mayDiscard(dirty)) return;
                                            onDraftChange(false);
                                            setSpecBase(undefined);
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
                            <div className="mt-2 divide-y divide-muted">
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
                                            <label className="text-xs text-muted-foreground">
                                                Artwork choices
                                                <select
                                                    className={fieldClass}
                                                    value={product.designSourcePolicy || "inherit"}
                                                    onChange={(event) => {
                                                        void savePolicy(
                                                            `/v1/admin/catalog/products/${product._id}`,
                                                            product,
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
                                            <label className="text-xs text-muted-foreground">
                                                Order form
                                                <select
                                                    className={fieldClass}
                                                    value={product.briefType || ""}
                                                    onChange={(event) =>
                                                        void savePolicy(
                                                            "/v1/admin/catalog/products/" + product._id,
                                                            product,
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
                                                className="min-h-11 rounded-lg border border-border px-3 text-xs font-semibold"
                                                onClick={() => {
                                                    if (dirty) { setNotice("Save your product changes before editing print options."); return; }
                                                    setSpecBase(product);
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
                                                The artwork and order form selectors above save automatically. The editors below have separate Save buttons.
                                            </p>
                                            <div className="col-span-full min-w-0" hidden={!!specProductId}>
                                                <VariantEditor onDraftChange={onDraftChange} product={product} refresh={refresh} />
                                            </div>
                                        </div>
                                    ))}
                            </div>
                            {specProductId && (
                                <form key={specProductId} onChangeCapture={() => onDraftChange(true)} onSubmit={savePrintOptions} className="mt-4 panel">
                                    <h3>
                                        Print options ·{" "}
                                        {products.data?.find((p) => p._id === specProductId)?.name}
                                    </h3>
                                    <p>Choose Save options to apply changes to paper, finish and file requirements.</p>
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
                                        <button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">
                                            Save options
                                        </button>
                                        <button
                                            type="button"
                                            className="min-h-10 rounded-lg border border-border px-4 text-sm"
                                            onClick={() => { if (mayDiscard(dirty)) { setSpecBase(undefined); onDraftChange(false); } }}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            )}
                        </section>

                        <details className="settings-group">
                            <summary>Set defaults for a category</summary>
                            <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
                                <h2 className="font-serif text-xl text-foreground">Category defaults</h2>
                                <p className="mt-1 text-sm text-muted-foreground">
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
                                    <div className="mt-4 divide-y divide-muted">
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
                                                    <label className="text-xs text-muted-foreground">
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
                                                                    category,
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
                                                    <label className="text-xs text-muted-foreground">
                                                        Artwork choices
                                                        <select
                                                            className={fieldClass}
                                                            value={category.designSourcePolicy || ""}
                                                            onChange={(event) => {
                                                                void savePolicy(
                                                                    `/v1/admin/catalog/categories/${category._id}`,
                                                                    category,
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
                                                                    category,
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
                    <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
                        <h2 className="font-serif text-xl text-foreground">Design templates</h2>
                        {templateProduct && templates.isError && <button onClick={() => templates.refetch()}>Retry loading templates</button>}
                        {templateProduct && templates.isLoading && <p role="status">Loading templates…</p>}
                        <p className="text-sm">Publish a version to save the template. Activation changes take effect on confirmation.</p>
                        <form ref={templateForm} onChangeCapture={() => onDraftChange(true)} onSubmit={createTemplate}>
                          <fieldset disabled={upload !== null} className="mt-4 grid gap-3 sm:grid-cols-2">
                            <label className="text-sm">
                                Product
                                <select
                                    className={fieldClass}
                                    value={productId}
                                    onChange={(event) => selectTemplateProduct(event.target.value)}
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
                                    id="template-code" value={templateCode}
                                    maxLength={64} pattern={"[a-zA-Z0-9_\\-]+"}
                                    onChange={(event) => {
                                        if (questions !== null && !confirm("Discard edited questions and load the questions for the new code?")) return;
                                        setTemplateCode(event.target.value);
                                        setQuestions(null);
                                    }}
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
                                Public preview image · JPEG, PNG or WebP up to 10 MiB. Use a square preview with the complete design visible.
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
                            <section className="space-y-3 sm:col-span-2">
                                {prior && <div className="flex flex-wrap gap-4">
                                    <DesignPreview src={prior.previewUrl} name={prior.title + " · " + prior.code + " v" + prior.version}
                                        className="size-28" />
                                    <p>Replacing {prior.code} v{prior.version} · {prior.title}</p>
                                </div>}
                                {previewFile && <LocalFile file={previewFile} />}
                                <h3>Personalisation questions</h3>
                                {fields.map((field, i) => <div key={i} className="grid gap-2 sm:grid-cols-2">
                                    <label>Key
                                        <input className={fieldClass} required maxLength={64} pattern="[A-Za-z][A-Za-z0-9_]*"
                                            placeholder="guest_name" value={field.key}
                                            onChange={e => patchQuestion(i, { key: e.target.value })} />
                                    </label>
                                    <label>Question
                                        <input className={fieldClass} required maxLength={120} value={field.label}
                                            onChange={e => patchQuestion(i, { label: e.target.value })} />
                                    </label>
                                    <label><input type="checkbox" checked={field.required}
                                        onChange={e => patchQuestion(i, { required: e.target.checked })} /> Required</label>
                                    <button type="button" onClick={() => changeQuestions(fields.filter((_, j) => i !== j))}>
                                        Remove question {i + 1}
                                    </button>
                                </div>)}
                                <button type="button" disabled={fields.length >= 100}
                                    onClick={() => changeQuestions([...fields, { key: "", label: "", required: false }])}>
                                    Add question
                                </button>
                            </section>
                            <button
                                disabled={upload !== null || !templates.isSuccess}
                                className="min-h-11 self-end rounded-lg bg-primary px-4 text-sm font-semibold text-white"
                            >
                                <span role="status">
                                    {upload === null ? "Publish version " + nextVersion : "Uploading " + upload + "%"}
                                </span>
                            </button>
                          </fieldset>
                        </form>
                        {shownTemplates.data?.length ? (
                            <div className="mt-5 divide-y divide-muted">
                                {shownTemplates.data
                                    .filter((t) => !productId || t.productId === productId)
                                    .map((template) => (
                                        <div
                                            key={template._id}
                                            className="flex items-center justify-between gap-3 py-3 text-sm"
                                        >
                                            <div className="min-w-0">
                                                <DesignPreview name={template.title + " · " + template.code + " v" + template.version}
                                                    src={template.previewUrl} className="size-24" />
                                                {template.title}{" "}
                                                <span className="text-xs text-muted-foreground">
                                                    · {template.code} v{template.version}
                                                </span>
                                                <button type="button" className="block min-h-11 underline"
                                                    disabled={upload !== null}
                                                    onClick={() => {
                                                        if ((templateCode || templateTitle || templateFile || previewFile || questions) &&
                                                            !confirm("Discard the template draft and prepare a replacement?")) return;
                                                        templateForm.current?.reset();
                                                        setTemplateFile(null);
                                                        setPreviewFile(null);
                                                        setQuestions(null);
                                                        setProductId(template.productId);
                                                        setTemplateCode(template.code);
                                                        setTemplateTitle(template.title);
                                                        onDraftChange(true);
                                                        document.getElementById("template-code")?.focus();
                                                    }}>Replace with a new version</button>
                                            </div>
                                            <button
                                                className="min-h-9 rounded-lg border border-border px-3 text-xs"
                                                type="button" disabled={saving || upload !== null || (!template.isActive && shownTemplates.data?.some(row =>
                                                    row.productId === template.productId && row.code === template.code &&
                                                    row.version > template.version))}
                                                onClick={() => void toggleTemplate(template)}
                                            >
                                                {template.isActive ? "Deactivate" : "Activate"}
                                            </button>
                                        </div>
                                    ))}
                            </div>
                        ) : (
                            shownTemplates.isSuccess && <p className="mt-4 text-sm text-muted-foreground">No matching templates.</p>
                        )}
                        {!templateProduct && allTemplates.more}
                    </section>
                )}
                {section === "stock" && (
                    <>
                        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
                            <h2 className="font-serif text-xl text-foreground">Stock levels</h2>
                            <form
                                onChangeCapture={() => onDraftChange(true)} onSubmit={adjustStock}
                            >
                                <fieldset disabled={adjusting} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                                <label className="text-sm">
                                    Product
                                    <select
                                        className={fieldClass}
                                        value={inventoryProductId}
                                        onChange={(event) => {
                                            const id = event.target.value;
                                            const product = products.data.find(p => p._id === id);
                                            selectStockTarget(id, stockKeys(product?.variants)[0] ?? "default");
                                        }}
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
                                    <select className={fieldClass} disabled={!stockLevels.isSuccess}
                                        value={variantKey} onChange={event => selectStockTarget(inventoryProductId, event.target.value)}>
                                        {options.map(key => {
                                            const item = levels.find(row => row.variantKey === key);
                                            return <option key={key} value={key}>{key} · {item ?
                                                (item.onHandQuantity - item.reservedQuantity) + " available" : "Start tracking"}</option>;
                                        })}
                                        {!configured.length && <option value="">New stock name…</option>}
                                    </select>
                                    {stockLevels.isError && <button type="button" onClick={() => stockLevels.refetch()}>
                                        Retry loading stock
                                    </button>}
                                    {!variantKey && inventoryProductId && <input required maxLength={64} aria-label="New stock name"
                                        className={fieldClass} value={newKey} onChange={event => {
                                            if (!mayDiscard(Boolean(stockDelta || stockReason))) return;
                                            setStockDelta("");
                                            setStockReason("");
                                            setNewKey(event.target.value);
                                        }} />}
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
                                    disabled={adjusting || !stockLevels.isSuccess || (!variantKey && (!newKey.trim() || options.includes(stockName(newKey))))}
                                    className="min-h-11 self-end rounded-lg bg-primary px-4 text-sm font-semibold text-white"
                                >
                                    Record adjustment
                                </button>
                                </fieldset>
                            </form>
                            <div className="mt-5 divide-y divide-muted">
                                <label>Filter by stock name<input type="search" className={fieldClass} maxLength={100}
                                    value={stockSearch} onChange={event => setStockSearch(event.target.value)} /></label>
                                {inventory.isSuccess && inventory.data.length === 0 && (
                                    <p className="pt-4 text-sm">
                                        {stockSearch ? "No matching stock." : "No stock tracked. Enter an opening count to start."}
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
                                {inventory.more}
                            </div>
                        </section>
                        <details className="panel">
                            <summary>Stock history</summary>
                            <label>Search reasons<input type="search" className={fieldClass} maxLength={100}
                                value={reasonSearch} onChange={event => setReasonSearch(event.target.value)} /></label>
                            {history.isSuccess && !history.data.length && <p>No matching adjustments.</p>}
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
                            {history.more}
                        </details>
                    </>
                )}
            </fieldset>
            {notice && (
                <p
                    role="status"
                    className="sticky bottom-24 rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground"
                >
                    {notice}
                </p>
            )}
        </div>
    );
}
