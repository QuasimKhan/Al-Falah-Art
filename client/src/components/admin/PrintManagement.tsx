import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { apiClient } from "../../lib/axios";

type Policy = "admin_template_only" | "template_or_customer_artwork";
type PrintFamily = "card" | "poster_banner" | "custom_print" | "unclassified";
interface CategoryRecord {
    _id: string;
    name: string;
    printFamily: PrintFamily;
    designSourcePolicy?: Policy;
}
interface ProductRecord {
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

const fieldClass = "mt-1 min-h-11 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10";
const policyOptions: Array<{ value: Policy; label: string }> = [
    { value: "admin_template_only", label: "Admin templates only" },
    { value: "template_or_customer_artwork", label: "Template or customer artwork" },
];

function getErrorMessage(error: unknown, fallback: string) {
    if (error instanceof AxiosError) {
        const data = error.response?.data;
        if (typeof data === "object" && data !== null && "message" in data && typeof data.message === "string") {
            return data.message;
        }
    }
    return fallback;
}

export function PrintManagement() {
    const [notice, setNotice] = useState("");
    const [productId, setProductId] = useState("");
    const [templateCode, setTemplateCode] = useState("");
    const [templateTitle, setTemplateTitle] = useState("");
    const [templateFile, setTemplateFile] = useState<File | null>(null);
    const [previewFile, setPreviewFile] = useState<File | null>(null);
    const [inventoryProductId, setInventoryProductId] = useState("");
    const [variantKey, setVariantKey] = useState("default");
    const [stockDelta, setStockDelta] = useState("");
    const [stockReason, setStockReason] = useState("");
    const [specProductId, setSpecProductId] = useState("");
    const [specJson, setSpecJson] = useState("");
    const queryClient = useQueryClient();
    const categories = useQuery({
        queryKey: ["admin-categories"],
        queryFn: async () => (await apiClient.get("/v1/admin/catalog/categories")).data.data as CategoryRecord[],
    });
    const products = useQuery({
        queryKey: ["admin-products"],
        queryFn: async () => (await apiClient.get("/v1/admin/catalog/products")).data.data as ProductRecord[],
    });
    const templates = useQuery({
        queryKey: ["admin-templates"],
        queryFn: async () => (await apiClient.get("/v1/admin/catalog/templates")).data.data as TemplateRecord[],
    });
    const inventory = useQuery({
        queryKey: ["admin-inventory"],
        queryFn: async () => (await apiClient.get("/v1/admin/inventory")).data.data as InventoryRecord[],
    });

    const refresh = async () => {
        await Promise.all([
            "admin-categories",
            "admin-products",
            "admin-templates",
            "admin-inventory",
            "catalog-products",
            "catalog-categories",
            "catalog-product-templates",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    };
    const savePolicy = async (path: string, body: Record<string, unknown>) => {
        setNotice("");
        try {
            await apiClient.put(path, body);
            await refresh();
            setNotice("Print settings saved.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not save print settings."));
        }
    };

    const createTemplate = async (event: FormEvent) => {
        event.preventDefault();
        const product = products.data?.find((item) => item._id === productId);
        if (!product || !templateFile || !previewFile || !templateCode.trim() || !templateTitle.trim()) {
            setNotice("Choose a product, preview image, print-ready file, template code, and title.");
            return;
        }
        setNotice("");
        try {
            const previewForm = new FormData();
            previewForm.append("image", previewFile);
            const preview = await apiClient.post("/v1/admin/catalog/uploads", previewForm, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            const templateForm = new FormData();
            templateForm.append("template", templateFile);
            const asset = await apiClient.post("/v1/admin/catalog/templates/upload", templateForm, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            await apiClient.post("/v1/admin/catalog/templates", {
                productId: product._id,
                categoryId: product.categoryId,
                code: templateCode.trim().toUpperCase(),
                version: 1,
                title: templateTitle.trim(),
                previewUrl: preview.data.data.imageUrl,
                storageKey: asset.data.data.storageKey,
                mimeType: asset.data.data.mimeType,
                personalizationFields: [],
            });
            setTemplateCode("");
            setTemplateTitle("");
            setTemplateFile(null);
            setPreviewFile(null);
            await refresh();
            setNotice("Template added.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not upload or save this template."));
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
            await apiClient.post("/v1/admin/inventory/adjustments", {
                productId: inventoryProductId,
                variantKey: variantKey.trim() || "default",
                delta,
                reason: stockReason.trim(),
                idempotencyKey: globalThis.crypto.randomUUID(),
            });
            setStockDelta("");
            setStockReason("");
            await refresh();
            setNotice("Inventory adjustment recorded.");
        } catch (error) {
            setNotice(getErrorMessage(error, "Could not adjust inventory."));
        }
    };

    const savePrintOptions = async (event: FormEvent) => {
        event.preventDefault();
        try {
            const printSpecificationOptions = JSON.parse(specJson);
            await savePolicy(`/v1/admin/catalog/products/${specProductId}`, { printSpecificationOptions });
        } catch (error) {
            setNotice(error instanceof SyntaxError ? "Print options must be valid JSON." : "Could not save print options.");
        }
    };

    const loading = categories.isLoading || products.isLoading;
    const loadError = categories.isError || products.isError;

    return (
        <div className="space-y-6">
            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                <h2 className="font-serif text-xl text-[#29231f]">Category design policies</h2>
                <p className="mt-1 text-sm text-[#766a5e]">Card families default to admin templates only; poster and custom-print families default to hybrid.</p>
                {loading ? <p className="mt-4 text-sm">Loading categories…</p> : loadError ? <p role="alert" className="mt-4 text-sm text-red-700">Could not load catalog settings.</p> : (
                    <div className="mt-4 divide-y divide-[#eee6dc]">
                        {categories.data?.map((category) => (
                            <div key={category._id} className="grid gap-3 py-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                                <strong className="text-sm">{category.name}</strong>
                                <label className="text-xs text-[#766a5e]">Product family
                                    <select className={fieldClass} value={category.printFamily || "unclassified"} onChange={(event) => {
                                        const family = event.target.value as PrintFamily;
                                        const policy: Policy = family === "card" ? "admin_template_only" : "template_or_customer_artwork";
                                        void savePolicy(`/v1/admin/catalog/categories/${category._id}`, { printFamily: family, designSourcePolicy: family === "unclassified" ? null : policy });
                                    }}>
                                        <option value="unclassified">Needs classification</option>
                                        <option value="card">Wedding / invitation / visiting card</option>
                                        <option value="poster_banner">Poster / banner</option>
                                        <option value="custom_print">Other custom print</option>
                                    </select>
                                </label>
                                <label className="text-xs text-[#766a5e]">Allowed design source
                                    <select className={fieldClass} value={category.designSourcePolicy || ""} onChange={(event) => {
                                        void savePolicy(`/v1/admin/catalog/categories/${category._id}`, {
                                            designSourcePolicy: event.target.value || null,
                                        });
                                    }}>
                                        <option value="">Unclassified / unavailable</option>
                                        {policyOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                                    </select>
                                </label>
                                <span className="text-xs text-[#766a5e]">Server enforced</span>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                <h2 className="font-serif text-xl text-[#29231f]">Product overrides and print options</h2>
                <div className="mt-4 divide-y divide-[#eee6dc]">
                    {products.data?.map((product) => (
                        <div key={product._id} className="grid gap-3 py-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                            <strong className="text-sm">{product.name}</strong>
                            <label className="text-xs text-[#766a5e]">Product policy
                                <select className={fieldClass} value={product.designSourcePolicy || "inherit"} onChange={(event) => {
                                    void savePolicy(`/v1/admin/catalog/products/${product._id}`, {
                                        designSourcePolicy: event.target.value === "inherit" ? null : event.target.value,
                                    });
                                }}>
                                    <option value="inherit">Use category default</option>
                                    {policyOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                                </select>
                            </label>
                            <button className="min-h-11 rounded-lg border border-[#d8cbbd] px-3 text-xs font-semibold" onClick={() => {
                                setSpecProductId(product._id);
                                setSpecJson(JSON.stringify(product.printSpecificationOptions || {
                                    dimensions: [],
                                    paperGsmOptions: [],
                                    finishes: [],
                                    bleedOptionsMm: [],
                                }, null, 2));
                            }}>Edit print options</button>
                        </div>
                    ))}
                </div>
                {specProductId && <form onSubmit={savePrintOptions} className="mt-4 rounded-xl bg-[#f7f2e9] p-4">
                    <label className="block text-sm font-medium">Print options JSON
                        <textarea className={`${fieldClass} font-mono`} rows={8} value={specJson} onChange={(event) => setSpecJson(event.target.value)} />
                    </label>
                    <div className="mt-3 flex gap-2">
                        <button className="min-h-10 rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white">Save options</button>
                        <button type="button" className="min-h-10 rounded-lg border border-[#d8cbbd] px-4 text-sm" onClick={() => setSpecProductId("")}>Cancel</button>
                    </div>
                </form>}
            </section>

            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                <h2 className="font-serif text-xl text-[#29231f]">Admin print templates</h2>
                <form onSubmit={createTemplate} className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">Product<select className={fieldClass} value={productId} onChange={(event) => setProductId(event.target.value)} required>
                        <option value="">Choose product</option>
                        {products.data?.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}
                    </select></label>
                    <label className="text-sm">Template code<input className={fieldClass} value={templateCode} onChange={(event) => setTemplateCode(event.target.value)} required /></label>
                    <label className="text-sm">Template title<input className={fieldClass} value={templateTitle} onChange={(event) => setTemplateTitle(event.target.value)} required /></label>
                    <label className="text-sm">Public preview image<input className={fieldClass} type="file" accept="image/jpeg,image/png" onChange={(event) => setPreviewFile(event.target.files?.[0] ?? null)} required /></label>
                    <label className="text-sm">Private print-ready file<input className={fieldClass} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setTemplateFile(event.target.files?.[0] ?? null)} required /></label>
                    <button className="min-h-11 self-end rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white">Add template</button>
                </form>
                {templates.data?.length ? <div className="mt-5 divide-y divide-[#eee6dc]">
                    {templates.data.map((template) => <div key={template._id} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <span>{template.title} <span className="text-xs text-[#766a5e]">· {template.code} v{template.version}</span></span>
                        <button className="min-h-9 rounded-lg border border-[#d8cbbd] px-3 text-xs" onClick={() => void savePolicy(`/v1/admin/catalog/templates/${template._id}`, { isActive: !template.isActive })}>
                            {template.isActive ? "Deactivate" : "Activate"}
                        </button>
                    </div>)}
                </div> : <p className="mt-4 text-sm text-[#766a5e]">No templates have been added.</p>}
            </section>

            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                <h2 className="font-serif text-xl text-[#29231f]">Physical inventory</h2>
                <form onSubmit={adjustStock} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <label className="text-sm">Product<select className={fieldClass} value={inventoryProductId} onChange={(event) => setInventoryProductId(event.target.value)} required>
                        <option value="">Choose product</option>
                        {products.data?.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}
                    </select></label>
                    <label className="text-sm">Variant / SKU<input className={fieldClass} value={variantKey} onChange={(event) => setVariantKey(event.target.value)} required /></label>
                    <label className="text-sm">Stock change (+/-)<input className={fieldClass} type="number" step="1" value={stockDelta} onChange={(event) => setStockDelta(event.target.value)} required /></label>
                    <label className="text-sm">Reason<input className={fieldClass} value={stockReason} onChange={(event) => setStockReason(event.target.value)} required /></label>
                    <button className="min-h-11 self-end rounded-lg bg-[#7c2638] px-4 text-sm font-semibold text-white">Record adjustment</button>
                </form>
                <div className="mt-5 divide-y divide-[#eee6dc]">
                    {inventory.data?.map((item) => <div key={item._id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                        <span>{typeof item.productId === "string" ? item.productId : item.productId.name} · {item.variantKey}</span>
                        <span>On hand {item.onHandQuantity} · Reserved {item.reservedQuantity} · Available {item.onHandQuantity - item.reservedQuantity}</span>
                    </div>)}
                    {inventory.isError && <p role="alert" className="py-3 text-sm text-red-700">Inventory could not be loaded.</p>}
                </div>
            </section>
            {notice && <p role="status" className="rounded-xl bg-[#f3eadc] px-4 py-3 text-sm text-[#5e4534]">{notice}</p>}
        </div>
    );
}
