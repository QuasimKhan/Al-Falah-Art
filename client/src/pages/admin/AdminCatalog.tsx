import { useSearchParams, Link } from "react-router-dom";
import { formatRupees } from "../../lib/catalog";
import { messageFor } from "../../lib/studio";
import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Layers3, Plus, Search } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { PrintManagement } from "../../components/admin/PrintManagement";
import { availabilityAction } from "../../lib/catalogPresentation";
import { PricingSlabEditor } from "../../components/admin/PricingSlabEditor";
import {
    parsePricingSlabs,
    type PricingSlabInput,
} from "../../components/admin/pricingSlabs.js";
import {
    ProductImage,
    ProductImageFilePreview,
} from "../../components/catalog/ProductImage";

const tabs = {
    products: "Products",
    categories: "Categories",
    print: "Print setup",
    templates: "Templates",
    stock: "Stock",
};
type Tab = keyof typeof tabs;
interface FormField {
    key: string;
    label: string | { en?: string; hi?: string; ur?: string };
    type: "text" | "textarea" | "number" | "date" | "time" | "checkbox";
    required?: boolean;
}
interface RecordItem {
    categoryId?: string;
    designSourcePolicy?: string;
    variants?: unknown[];
    _id: string;
    name?: string;
    slug?: string;
    isActive: boolean;
    imageUrl?: string;
    description?: string;
    sizeLabel?: string;
    shippingWeightGrams?: number;
    formSchemaVersion?: number;
    formSchema?: FormField[];
    pricingSlabs?: Array<{
        minQty: number;
        maxQty: number | null;
        unitPricePaise?: number;
        pricePerUnit?: number;
    }>;
}

const panelClass =
    "rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6";
const fieldClass =
    "mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10";

export function AdminCatalog() {
    const [params, setParams] = useSearchParams();
    const selected = params.get("tab") as Tab;
    const tab: Tab = Object.hasOwn(tabs, selected) ? selected : "products";
    const [search, setSearch] = useState("");
    const [visibility, setVisibility] = useState("");
    const [categoryType, setCategoryType] = useState("General");
    const [newDesign, setNewDesign] = useState("");
    const addPanel = useRef<HTMLDetailsElement>(null);
    const [categoryName, setCategoryName] = useState("");
    const [categoryImageFile, setCategoryImageFile] = useState<File | null>(
        null,
    );
    const categoryImageInputRef = useRef<HTMLInputElement>(null);
    const [isUploadingCategoryImage, setIsUploadingCategoryImage] =
        useState(false);
    const [productName, setProductName] = useState("");
    const [productImageFile, setProductImageFile] = useState<File | null>(null);
    const productImageInputRef = useRef<HTMLInputElement>(null);
    const [isUploadingProductImage, setIsUploadingProductImage] =
        useState(false);
    const [categoryId, setCategoryId] = useState("");
    const [createPricingSlabs, setCreatePricingSlabs] = useState<
        PricingSlabInput[]
    >([{ minQty: "100", maxQty: "", unitPriceRupees: "" }]);
    const [sizeLabel, setSizeLabel] = useState("");
    const [shippingWeight, setShippingWeight] = useState("");
    const [editingId, setEditingId] = useState("");
    const [editName, setEditName] = useState("");
    const [editDescription, setEditDescription] = useState("");
    const [editSize, setEditSize] = useState("");
    const [editShippingWeight, setEditShippingWeight] = useState("");
    const [editImageFile, setEditImageFile] = useState<File | null>(null);
    const [removeEditCategoryImage, setRemoveEditCategoryImage] =
        useState(false);
    const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);
    const [editPricingSlabs, setEditPricingSlabs] = useState<
        PricingSlabInput[]
    >([]);
    const [editFields, setEditFields] = useState<FormField[]>([]);
    const [editFormSchemaVersion, setEditFormSchemaVersion] = useState(1);
    const [newFieldLabel, setNewFieldLabel] = useState("");
    const [newFieldType, setNewFieldType] = useState<FormField["type"]>("text");
    const [newFieldRequired, setNewFieldRequired] = useState(false);
    const [notice, setNotice] = useState("");
    const queryClient = useQueryClient();
    const categories = useQuery({
        queryKey: ["admin-categories"],
        queryFn: async () =>
            (await apiClient.get("/v1/admin/catalog/categories")).data
                .data as RecordItem[],
    });
    const products = useQuery({
        queryKey: ["admin-products"],
        queryFn: async () =>
            (await apiClient.get("/v1/admin/catalog/products")).data
                .data as RecordItem[],
    });
    const uploadCatalogImage = async (file: File) => {
        const form = new FormData();
        form.append("image", file);
        const uploaded = await apiClient.post(
            "/v1/admin/catalog/uploads",
            form,
            {
                headers: { "Content-Type": "multipart/form-data" },
            },
        );
        return uploaded.data.data.imageUrl as string;
    };
    const saveMutation = useMutation({
        mutationFn: async ({
            method,
            path,
            body,
        }: {
            method: "post" | "put";
            path: string;
            body?: unknown;
        }) =>
            method === "post"
                ? apiClient.post(path, body)
                : apiClient.put(path, body),
        onSuccess: async () => {
            setNotice("Saved. The public catalog will reflect this change.");
            await Promise.all(
                [
                    "admin-categories",
                    "admin-products",
                    "catalog-products",
                    "catalog-categories",
                    "catalog-product",
                    "quote",
                ].map((key) =>
                    queryClient.invalidateQueries({ queryKey: [key] }),
                ),
            );
        },
        onError: (error: unknown) =>
            setNotice(
                messageFor(
                    error,
                    "Could not save this change. Check the fields and try again.",
                ),
            ),
    });

    const createCategory = async (event: FormEvent) => {
        event.preventDefault();
        setNotice("");
        setIsUploadingCategoryImage(Boolean(categoryImageFile));
        try {
            const imageUrl = categoryImageFile
                ? await uploadCatalogImage(categoryImageFile)
                : undefined;
            await saveMutation.mutateAsync({
                method: "post",
                path: "/v1/admin/catalog/categories",
                body: {
                    name: categoryName,
                    briefType: categoryType,
                    printFamily:
                        categoryType === "Wedding Card"
                            ? "card"
                            : categoryType === "Poster/Banner"
                              ? "poster_banner"
                              : "custom_print",
                    designSourcePolicy: "studio_or_customer_artwork",
                    ...(imageUrl ? { imageUrl } : {}),
                },
            });
            setCategoryName("");
            setCategoryImageFile(null);
            if (categoryImageInputRef.current)
                categoryImageInputRef.current.value = "";
            setSearch("");
            if (addPanel.current) addPanel.current.open = false;
        } catch (error: unknown) {
            setNotice(
                messageFor(
                    error,
                    "The category cover photo could not be uploaded. Choose a PNG, WebP or JPG and try again.",
                ),
            );
        } finally {
            setIsUploadingCategoryImage(false);
        }
    };
    const createProduct = async (event: FormEvent) => {
        event.preventDefault();
        const pricingSlabs = parsePricingSlabs(createPricingSlabs);
        const weight = shippingWeight.trim()
            ? Number(shippingWeight)
            : undefined;
        if (
            !categoryId ||
            !productName.trim() ||
            !productImageFile ||
            !pricingSlabs ||
            (weight !== undefined &&
                (!Number.isSafeInteger(weight) || weight < 1))
        ) {
            setNotice(
                "Choose a category, add a product image, enter valid quantity tiers and prices, and use a whole-number shipping weight.",
            );
            return;
        }
        setNotice("");
        setIsUploadingProductImage(Boolean(productImageFile));
        try {
            const category = categories.data?.find(
                (item) => item._id === categoryId,
            );
            if (
                !category?.isActive ||
                (!newDesign && !category.designSourcePolicy)
            ) {
                setNotice("Choose an active category and a design method.");
                return;
            }
            const imageUrl = productImageFile
                ? await uploadCatalogImage(productImageFile)
                : undefined;
            await saveMutation.mutateAsync({
                method: "post",
                path: "/v1/admin/catalog/products",
                body: {
                    categoryId,
                    ...(newDesign ? { designSourcePolicy: newDesign } : {}),
                    name: productName,
                    sizeLabel,
                    pricingSlabs,
                    ...(imageUrl ? { imageUrl } : {}),
                    ...(weight !== undefined
                        ? { shippingWeightGrams: weight }
                        : {}),
                },
            });
            setSearch("");
            setVisibility("");
            setNewDesign("");
            setCreatePricingSlabs([
                { minQty: "100", maxQty: "", unitPriceRupees: "" },
            ]);
            if (addPanel.current) addPanel.current.open = false;
            setProductName("");
            setProductImageFile(null);
            setSizeLabel("");
            setShippingWeight("");
            if (productImageInputRef.current)
                productImageInputRef.current.value = "";
        } catch (error: unknown) {
            setNotice(
                messageFor(
                    error,
                    "The product image could not be uploaded. Choose a PNG, WebP or JPG and try again.",
                ),
            );
        } finally {
            setIsUploadingProductImage(false);
        }
    };
    const beginEdit = (item: RecordItem) => {
        setEditingId(item._id);
        setEditName(item.name || "");
        setEditDescription(item.description || "");
        setEditSize(item.sizeLabel || "");
        setEditShippingWeight(
            item.shippingWeightGrams === undefined
                ? ""
                : String(item.shippingWeightGrams),
        );
        setEditImageFile(null);
        setRemoveEditCategoryImage(false);
        setEditPricingSlabs(
            (item.pricingSlabs || []).map((slab) => {
                const pricePaise =
                    slab.unitPricePaise ??
                    (slab.pricePerUnit !== undefined
                        ? slab.pricePerUnit * 100
                        : undefined);
                return {
                    minQty: String(slab.minQty),
                    maxQty: slab.maxQty == null ? "" : String(slab.maxQty),
                    unitPriceRupees:
                        pricePaise === undefined
                            ? ""
                            : (pricePaise / 100).toFixed(2),
                };
            }),
        );
        setEditFields(item.formSchema || []);
        setEditFormSchemaVersion(item.formSchemaVersion || 1);
        setNewFieldLabel("");
    };

    const saveExisting = async (event: FormEvent, id: string) => {
        event.preventDefault();
        const path = `/v1/admin/catalog/${tab}/${id}`;
        let body: Record<string, unknown> = {};
        if (tab === "categories") {
            body = {
                name: editName,
                description: editDescription,
                formSchema: editFields,
                formSchemaVersion: editFormSchemaVersion + 1,
            };
            if (removeEditCategoryImage && !editImageFile) {
                body.imageUrl = "";
            }
        } else if (tab === "products") {
            const pricingSlabs = parsePricingSlabs(editPricingSlabs);
            const weight = editShippingWeight.trim()
                ? Number(editShippingWeight)
                : undefined;
            if (
                !pricingSlabs ||
                (weight !== undefined &&
                    (!Number.isSafeInteger(weight) || weight < 1))
            ) {
                setNotice(
                    "Enter valid, ordered quantity tiers, prices, and a whole-number shipping weight.",
                );
                return;
            }
            body = {
                name: editName,
                description: editDescription,
                sizeLabel: editSize,
                pricingSlabs,
                ...(weight !== undefined
                    ? { shippingWeightGrams: weight }
                    : {}),
            };
        }
        try {
            if (editImageFile) {
                setIsUploadingEditImage(true);
                body.imageUrl = await uploadCatalogImage(editImageFile);
            }
            saveMutation.mutate(
                { method: "put", path, body },
                {
                    onSuccess: () => {
                        setEditingId("");
                        setEditImageFile(null);
                        setRemoveEditCategoryImage(false);
                    },
                },
            );
        } catch (error: unknown) {
            setNotice(
                messageFor(
                    error,
                    "The image could not be uploaded. Choose a PNG, WebP or JPG and try again.",
                ),
            );
        } finally {
            setIsUploadingEditImage(false);
        }
    };

    const addFormField = () => {
        const label = newFieldLabel.trim();
        if (!label) return;
        const baseKey = label
            .normalize("NFKD")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_|_$/g, "");
        const key = /^[a-z]/.test(baseKey)
            ? baseKey.slice(0, 64)
            : "field_" + crypto.randomUUID().replaceAll("-", "");
        if (editFields.some((field) => field.key === key)) {
            setNotice("That field already exists. Choose a different label.");
            return;
        }
        setEditFields((fields) => [
            ...fields,
            { key, label, type: newFieldType, required: newFieldRequired },
        ]);
        setNewFieldLabel("");
        setNewFieldRequired(false);
    };

    const recordList = (
        tab === "products" ? products.data || [] : categories.data || []
    ).filter(
        (item) =>
            (!visibility || item.isActive === (visibility === "visible")) &&
            [
                item.name,
                item.slug,
                item.sizeLabel,
                categories.data?.find((c) => c._id === item.categoryId)?.name,
            ]
                .join(" ")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
    );

    const loading =
        tab === "products" ? products.isLoading : categories.isLoading;
    const listError =
        tab === "products" ? products.isError : categories.isError;

    const managePrint =
        tab === "print" || tab === "stock" || tab === "templates";
    return (
        <div className="admin-catalog mx-auto max-w-6xl space-y-5 text-[#29231f]">
            <h1>Catalog</h1>
            <nav aria-label="Catalog sections" className="catalog-tabs">
                {Object.entries(tabs).map(([key, label]) => (
                    <button
                        key={key}
                        aria-current={tab === key ? "page" : undefined}
                        onClick={() => {
                            if (key !== tab) {
                                setParams({ tab: key });
                                setSearch("");
                                setVisibility("");
                                setEditingId("");
                                setNotice("");
                            }
                        }}
                    >
                        {label}
                    </button>
                ))}
            </nav>
            {managePrint ? (
                <PrintManagement key={tab} section={tab} />
            ) : (
                <>
                    {notice && (
                        <p
                            role="status"
                            className="rounded-xl bg-[#f3eadc] px-4 py-3 text-sm text-[#5e4534]"
                        >
                            {notice}
                        </p>
                    )}

                    <details
                        ref={addPanel}
                        key={tab}
                        className="settings-group"
                        open={params.get("add") === "1"}
                    >
                        <summary>
                            <Plus className="inline me-2" size={18} />
                            {tab === "products"
                                ? "Add product"
                                : "Add category"}
                        </summary>
                        {tab === "categories" && (
                            <section className={panelClass}>
                                <p className="text-sm">
                                    Choose the order form. Customers can request
                                    a design or upload a file. Change this under
                                    Print setup.
                                </p>
                                <form
                                    onSubmit={createCategory}
                                    className="mt-4 grid gap-4 sm:grid-cols-2"
                                >
                                    <label className="text-sm">
                                        Category name
                                        <input
                                            className={fieldClass}
                                            aria-label="Category name"
                                            placeholder="e.g. Wedding invitations"
                                            value={categoryName}
                                            onChange={(event) =>
                                                setCategoryName(
                                                    event.target.value,
                                                )
                                            }
                                            required
                                        />
                                    </label>
                                    <label className="text-sm">
                                        Order form
                                        <select
                                            className={fieldClass}
                                            value={categoryType}
                                            onChange={(e) =>
                                                setCategoryType(e.target.value)
                                            }
                                            aria-label="Order form"
                                        >
                                            <option>General</option>
                                            <option>Wedding Card</option>
                                            <option>Poster/Banner</option>
                                        </select>
                                    </label>
                                    <label className="text-sm sm:col-span-2">
                                        Cover photo (optional)
                                        <input
                                            ref={categoryImageInputRef}
                                            className={fieldClass}
                                            type="file"
                                            accept=".jpg,.jpeg,.png,image/jpeg,image/png,image/webp"
                                            onChange={(event) =>
                                                setCategoryImageFile(
                                                    event.target.files?.[0] ??
                                                        null,
                                                )
                                            }
                                        />
                                        <span className="mt-1 block text-xs text-[#766a5e]">
                                            Recommended: 1200×800 px (3:2
                                            landscape, PNG/WebP/JPG). If left
                                            empty, the first product photo in
                                            this category is shown.
                                        </span>
                                        {categoryImageFile && (
                                            <ProductImageFilePreview
                                                file={categoryImageFile}
                                                alt={`${categoryName || "New category"} cover preview`}
                                                className="mt-2 rounded-lg"
                                            />
                                        )}
                                    </label>
                                    <button
                                        disabled={
                                            saveMutation.isPending ||
                                            isUploadingCategoryImage
                                        }
                                        className="shrink-0 justify-self-start rounded-lg bg-[#7c2638] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
                                    >
                                        {isUploadingCategoryImage
                                            ? "Uploading photo…"
                                            : "Add category"}
                                    </button>
                                </form>
                            </section>
                        )}

                        {tab === "products" && (
                            <section className={panelClass}>
                                {!categories.data?.some((c) => c.isActive) && (
                                    <Link
                                        className="underline"
                                        to="/admin/catalog?tab=categories&add=1"
                                    >
                                        Create or activate a category first
                                    </Link>
                                )}
                                <form
                                    onSubmit={createProduct}
                                    className="mt-4 grid gap-4 sm:grid-cols-2"
                                >
                                    <label className="text-sm">
                                        Product name
                                        <input
                                            className={fieldClass}
                                            placeholder="Classic wedding card"
                                            value={productName}
                                            onChange={(event) =>
                                                setProductName(
                                                    event.target.value,
                                                )
                                            }
                                            required
                                        />
                                    </label>
                                    <label className="text-sm">
                                        Category
                                        <select
                                            className={fieldClass}
                                            value={categoryId}
                                            onChange={(event) =>
                                                setCategoryId(
                                                    event.target.value,
                                                )
                                            }
                                            required
                                        >
                                            <option value="">
                                                Choose a category
                                            </option>
                                            {categories.data
                                                ?.filter(
                                                    (category) =>
                                                        category.isActive,
                                                )
                                                .map((category) => (
                                                    <option
                                                        key={category._id}
                                                        value={category._id}
                                                    >
                                                        {category.name}
                                                    </option>
                                                ))}
                                        </select>
                                    </label>
                                    <label className="text-sm">
                                        How will customers provide artwork?
                                        <select
                                            className={fieldClass}
                                            value={newDesign}
                                            onChange={(e) =>
                                                setNewDesign(e.target.value)
                                            }
                                        >
                                            <option value="">
                                                Use category default
                                            </option>
                                            <option value="studio_or_customer_artwork">
                                                Design for me or upload a file
                                            </option>
                                            <option value="template_or_customer_artwork">
                                                Choose a template or upload a
                                                file
                                            </option>
                                            <option value="admin_template_only">
                                                Choose a template only
                                            </option>
                                        </select>
                                    </label>
                                    <label className="text-sm">
                                        Everyday size or format
                                        <input
                                            className={fieldClass}
                                            placeholder="Small handbill · Notebook size / A5"
                                            value={sizeLabel}
                                            onChange={(event) =>
                                                setSizeLabel(event.target.value)
                                            }
                                        />
                                    </label>
                                    <label className="text-sm">
                                        Product image (PNG, WebP or JPG)
                                        <input
                                            ref={productImageInputRef}
                                            className={fieldClass}
                                            type="file"
                                            accept=".jpg,.jpeg,.png,image/jpeg,image/png,image/webp"
                                            onChange={(event) =>
                                                setProductImageFile(
                                                    event.target.files?.[0] ??
                                                        null,
                                                )
                                            }
                                            required
                                        />
                                        <span className="mt-1 block text-xs text-[#766a5e]">
                                            Recommended: 1200×900 px (4:3) or
                                            1000×1000 px (square).
                                        </span>
                                        {productImageFile && (
                                            <ProductImageFilePreview
                                                file={productImageFile}
                                                alt={`${productName || "New product"} preview`}
                                                className="mt-2 rounded-lg"
                                            />
                                        )}
                                    </label>
                                    <label className="text-sm">
                                        Package weight per copy (grams)
                                        <input
                                            className={fieldClass}
                                            type="number"
                                            min="1"
                                            step="1"
                                            value={shippingWeight}
                                            onChange={(event) =>
                                                setShippingWeight(
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Required for weight-based delivery"
                                        />
                                    </label>
                                    <PricingSlabEditor
                                        rows={createPricingSlabs}
                                        onChange={setCreatePricingSlabs}
                                    />
                                    <button
                                        disabled={
                                            saveMutation.isPending ||
                                            isUploadingProductImage
                                        }
                                        className="self-end rounded-lg bg-[#7c2638] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                                    >
                                        {isUploadingProductImage
                                            ? "Uploading image…"
                                            : "Save product"}
                                    </button>
                                </form>
                            </section>
                        )}
                    </details>
                    <div className="flex gap-2">
                        <label className="flex min-w-0 grow items-center gap-2 border border-stone-300 bg-white rounded-lg px-3">
                            <Search size={17} />
                            <input
                                type="search"
                                className="min-w-0 w-full min-h-11"
                                aria-label={"Search " + tab}
                                placeholder={"Search " + tab}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </label>
                        <select
                            aria-label="Visibility"
                            value={visibility}
                            onChange={(e) => setVisibility(e.target.value)}
                            className="px-3 border border-stone-300 bg-white rounded-lg"
                        >
                            <option value="">All</option>
                            <option value="visible">Visible</option>
                            <option value="hidden">Hidden</option>
                        </select>
                    </div>
                    <section className={panelClass}>
                        <div className="mb-4 flex items-center gap-2">
                            <Layers3 className="h-5 w-5 text-[#7c2638]" />
                            <h2 className="font-serif text-xl">
                                {recordList.length}{" "}
                                {recordList.length === 1
                                    ? tab === "products"
                                        ? "product"
                                        : "category"
                                    : tab}
                            </h2>
                        </div>
                        {loading ? (
                            <p
                                role="status"
                                className="py-6 text-sm text-[#766a5e]"
                            >
                                Loading content…
                            </p>
                        ) : listError ? (
                            <p
                                role="alert"
                                className="py-6 text-sm text-red-700"
                            >
                                Saved content could not be loaded. Refresh to
                                try again.
                            </p>
                        ) : recordList.length ? (
                            <div className="divide-y divide-[#eee6dc]">
                                {recordList.map((item) => {
                                    const name = item.name || "Untitled";
                                    const id = item._id;
                                    const category = categories.data?.find(
                                        (c) => c._id === item.categoryId,
                                    );
                                    const rate = item.pricingSlabs?.[0];
                                    const action = availabilityAction(
                                        item.isActive,
                                    );
                                    const endpoint = `/v1/admin/catalog/${tab}/${id}`;
                                    return (
                                        <div key={id} className="py-4">
                                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="flex min-w-0 items-center gap-3">
                                                    {(tab === "products" ||
                                                        item.imageUrl) && (
                                                        <ProductImage
                                                            src={item.imageUrl}
                                                            illustration={
                                                                name +
                                                                " " +
                                                                (category?.name ||
                                                                    "")
                                                            }
                                                            alt={name}
                                                            className="h-16 w-16 rounded-lg"
                                                        />
                                                    )}
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="truncate font-medium">
                                                                {name}
                                                            </h3>
                                                            <span
                                                                className={`rounded-full px-2 py-0.5 text-[11px] ${item.isActive ? "bg-[#e4f0e5] text-[#366340]" : "bg-[#eee9e2] text-[#766a5e]"}`}
                                                            >
                                                                {item.isActive
                                                                    ? "Visible"
                                                                    : "Hidden"}
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 text-xs text-stone-600">
                                                            {[
                                                                category?.name,
                                                                item.sizeLabel,
                                                                item.variants
                                                                    ?.length
                                                                    ? item
                                                                          .variants
                                                                          .length +
                                                                      " sizes / options"
                                                                    : rate
                                                                      ? formatRupees(
                                                                            rate.unitPricePaise ??
                                                                                Math.round(
                                                                                    (rate.pricePerUnit ??
                                                                                        0) *
                                                                                        100,
                                                                                ),
                                                                        ) +
                                                                        " each · from " +
                                                                        rate.minQty
                                                                      : item.slug,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(" · ")}
                                                        </p>
                                                        {tab === "products" &&
                                                            category &&
                                                            (!category.isActive ||
                                                                !(
                                                                    item.designSourcePolicy ||
                                                                    category.designSourcePolicy
                                                                )) && (
                                                                <p className="text-xs text-amber-800">
                                                                    {!category.isActive
                                                                        ? "Category hidden"
                                                                        : "Choose a design method"}
                                                                </p>
                                                            )}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2 self-start sm:self-auto">
                                                    {tab === "products" && (
                                                        <Link
                                                            className="inline-flex items-center min-h-11 rounded-lg bg-[#f7efe9] px-3 text-xs font-semibold text-[#712437]"
                                                            to={
                                                                "/admin/catalog?tab=print&product=" +
                                                                id
                                                            }
                                                        >
                                                            Print setup
                                                        </Link>
                                                    )}
                                                    <button
                                                        onClick={() =>
                                                            editingId === id
                                                                ? setEditingId(
                                                                      "",
                                                                  )
                                                                : beginEdit(
                                                                      item,
                                                                  )
                                                        }
                                                        className="rounded-lg border border-[#d8cbbd] px-3 py-2 text-xs font-semibold text-[#5c4e42] hover:bg-[#f7f1e8]"
                                                    >
                                                        {editingId === id
                                                            ? "Close"
                                                            : "Edit"}
                                                    </button>
                                                    <button
                                                        disabled={
                                                            saveMutation.isPending
                                                        }
                                                        onClick={() => {
                                                            if (
                                                                item.isActive &&
                                                                !confirm(
                                                                    "Hide " +
                                                                        name +
                                                                        (tab ===
                                                                        "categories"
                                                                            ? " and its products"
                                                                            : "") +
                                                                        " from the storefront?",
                                                                )
                                                            )
                                                                return;
                                                            saveMutation.mutate(
                                                                {
                                                                    method: "put",
                                                                    path: endpoint,
                                                                    body: {
                                                                        isActive:
                                                                            action.nextValue,
                                                                    },
                                                                },
                                                            );
                                                        }}
                                                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#d8cbbd] px-3 py-2 text-xs font-semibold text-[#5c4e42] hover:bg-[#f7f1e8]"
                                                    >
                                                        {item.isActive ? (
                                                            <Archive className="h-3.5 w-3.5" />
                                                        ) : (
                                                            <Check className="h-3.5 w-3.5" />
                                                        )}
                                                        {action.label}
                                                    </button>
                                                </div>
                                            </div>
                                            {editingId === id && (
                                                <form
                                                    onSubmit={(event) =>
                                                        saveExisting(event, id)
                                                    }
                                                    className="mt-4 grid gap-3 rounded-xl bg-[#f7f2e9] p-4 sm:grid-cols-2"
                                                >
                                                    <label className="text-sm">
                                                        {tab === "products"
                                                            ? "Product name"
                                                            : "Category name"}
                                                        <input
                                                            className={
                                                                fieldClass
                                                            }
                                                            value={editName}
                                                            onChange={(event) =>
                                                                setEditName(
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                            required
                                                        />
                                                    </label>
                                                    <label className="text-sm">
                                                        Description
                                                        <textarea
                                                            className={
                                                                fieldClass
                                                            }
                                                            rows={2}
                                                            value={
                                                                editDescription
                                                            }
                                                            onChange={(event) =>
                                                                setEditDescription(
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                        />
                                                    </label>
                                                    {tab === "products" && (
                                                        <label className="text-sm">
                                                            Everyday size
                                                            <input
                                                                className={
                                                                    fieldClass
                                                                }
                                                                value={editSize}
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setEditSize(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    )
                                                                }
                                                                placeholder="Notebook size / A5"
                                                            />
                                                        </label>
                                                    )}
                                                    {tab === "categories" && (
                                                        <div className="text-sm sm:col-span-2">
                                                            <label>
                                                                Cover photo
                                                                (optional)
                                                                <input
                                                                    key={`${editingId}-category-image`}
                                                                    className={
                                                                        fieldClass
                                                                    }
                                                                    type="file"
                                                                    accept=".jpg,.jpeg,.png,image/jpeg,image/png,image/webp"
                                                                    onChange={(
                                                                        event,
                                                                    ) => {
                                                                        setEditImageFile(
                                                                            event
                                                                                .target
                                                                                .files?.[0] ??
                                                                                null,
                                                                        );
                                                                        setRemoveEditCategoryImage(
                                                                            false,
                                                                        );
                                                                    }}
                                                                />
                                                            </label>
                                                            <span className="mt-1 block text-xs text-[#766a5e]">
                                                                Recommended:
                                                                1200×800 px (3:2
                                                                landscape,
                                                                PNG/WebP/JPG).
                                                                If empty, the
                                                                first product
                                                                photo in this
                                                                category is
                                                                shown.
                                                            </span>
                                                            {editImageFile ? (
                                                                <ProductImageFilePreview
                                                                    file={
                                                                        editImageFile
                                                                    }
                                                                    alt={`${name} new cover preview`}
                                                                    className="mt-2 rounded-lg"
                                                                />
                                                            ) : item.imageUrl &&
                                                              !removeEditCategoryImage ? (
                                                                <div className="mt-2 flex flex-wrap items-center gap-3">
                                                                    <img
                                                                        src={
                                                                            item.imageUrl
                                                                        }
                                                                        alt={
                                                                            name
                                                                        }
                                                                        className="block h-28 w-auto rounded-lg border border-[#e5dace] bg-[#eee5d9] object-cover"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setRemoveEditCategoryImage(
                                                                                true,
                                                                            )
                                                                        }
                                                                        className="text-xs font-medium text-[#7c2638] underline"
                                                                    >
                                                                        Remove
                                                                        cover
                                                                        photo
                                                                    </button>
                                                                </div>
                                                            ) : removeEditCategoryImage ? (
                                                                <p className="mt-2 text-xs text-amber-800">
                                                                    Cover photo
                                                                    will be
                                                                    removed when
                                                                    you save.
                                                                </p>
                                                            ) : null}
                                                        </div>
                                                    )}
                                                    {tab === "products" && (
                                                        <label className="text-sm">
                                                            Product image (PNG,
                                                            WebP or JPG)
                                                            <input
                                                                key={`${editingId}-product-image`}
                                                                className={
                                                                    fieldClass
                                                                }
                                                                type="file"
                                                                accept=".jpg,.jpeg,.png,image/jpeg,image/png,image/webp"
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setEditImageFile(
                                                                        event
                                                                            .target
                                                                            .files?.[0] ??
                                                                            null,
                                                                    )
                                                                }
                                                            />
                                                            <span className="mt-1 block text-xs text-[#766a5e]">
                                                                Recommended:
                                                                1200×900 px
                                                                (4:3) or
                                                                1000×1000 px
                                                                (square).
                                                            </span>
                                                            {editImageFile && (
                                                                <span className="mt-1 block text-xs text-[#766a5e]">
                                                                    Selected:{" "}
                                                                    {
                                                                        editImageFile.name
                                                                    }
                                                                </span>
                                                            )}
                                                            {editImageFile ? (
                                                                <ProductImageFilePreview
                                                                    file={
                                                                        editImageFile
                                                                    }
                                                                    alt={`${name} new image preview`}
                                                                    className="mt-2 rounded-lg"
                                                                />
                                                            ) : (
                                                                item.imageUrl && (
                                                                    <img
                                                                        src={
                                                                            item.imageUrl
                                                                        }
                                                                        alt={
                                                                            name
                                                                        }
                                                                        className="mt-2 block h-auto max-h-80 w-auto max-w-full rounded-lg border border-[#e5dace] bg-[#eee5d9] object-contain"
                                                                    />
                                                                )
                                                            )}
                                                        </label>
                                                    )}
                                                    {tab === "products" && (
                                                        <PricingSlabEditor
                                                            rows={
                                                                editPricingSlabs
                                                            }
                                                            onChange={
                                                                setEditPricingSlabs
                                                            }
                                                        />
                                                    )}
                                                    {tab === "products" && (
                                                        <label className="text-sm">
                                                            Package weight per
                                                            copy (grams)
                                                            <input
                                                                className={
                                                                    fieldClass
                                                                }
                                                                type="number"
                                                                min="1"
                                                                step="1"
                                                                value={
                                                                    editShippingWeight
                                                                }
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setEditShippingWeight(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    )
                                                                }
                                                                placeholder="Required for weight-based delivery"
                                                            />
                                                        </label>
                                                    )}
                                                    {tab === "categories" && (
                                                        <div className="sm:col-span-2">
                                                            <p className="text-sm font-medium">
                                                                Custom order
                                                                fields
                                                            </p>
                                                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                                                <input
                                                                    className={
                                                                        fieldClass
                                                                    }
                                                                    value={
                                                                        newFieldLabel
                                                                    }
                                                                    onChange={(
                                                                        event,
                                                                    ) =>
                                                                        setNewFieldLabel(
                                                                            event
                                                                                .target
                                                                                .value,
                                                                        )
                                                                    }
                                                                    placeholder="Field label, e.g. Event date"
                                                                />
                                                                <select
                                                                    className={
                                                                        fieldClass
                                                                    }
                                                                    value={
                                                                        newFieldType
                                                                    }
                                                                    onChange={(
                                                                        event,
                                                                    ) =>
                                                                        setNewFieldType(
                                                                            event
                                                                                .target
                                                                                .value as FormField["type"],
                                                                        )
                                                                    }
                                                                >
                                                                    <option value="text">
                                                                        Short
                                                                        answer
                                                                    </option>
                                                                    <option value="textarea">
                                                                        Long
                                                                        answer
                                                                    </option>
                                                                    <option value="date">
                                                                        Date
                                                                    </option>
                                                                    <option value="time">
                                                                        Time
                                                                    </option>
                                                                    <option value="number">
                                                                        Number
                                                                    </option>
                                                                    <option value="checkbox">
                                                                        Yes / no
                                                                    </option>
                                                                </select>
                                                                <label className="flex shrink-0 items-center gap-2 text-sm">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={
                                                                            newFieldRequired
                                                                        }
                                                                        onChange={(
                                                                            event,
                                                                        ) =>
                                                                            setNewFieldRequired(
                                                                                event
                                                                                    .target
                                                                                    .checked,
                                                                            )
                                                                        }
                                                                    />
                                                                    Required
                                                                </label>
                                                                <button
                                                                    type="button"
                                                                    onClick={
                                                                        addFormField
                                                                    }
                                                                    className="shrink-0 rounded-lg border border-[#cbbbaa] px-3 py-2 text-sm font-medium"
                                                                >
                                                                    Add field
                                                                </button>
                                                            </div>
                                                            {editFields.length >
                                                                0 && (
                                                                <ul className="mt-3 space-y-2">
                                                                    {editFields.map(
                                                                        (
                                                                            field,
                                                                            index,
                                                                        ) => (
                                                                            <li
                                                                                key={`${field.key}-${index}`}
                                                                                className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm"
                                                                            >
                                                                                <span>
                                                                                    {typeof field.label ===
                                                                                    "string"
                                                                                        ? field.label
                                                                                        : field
                                                                                              .label
                                                                                              .en ||
                                                                                          field
                                                                                              .label
                                                                                              .hi ||
                                                                                          field
                                                                                              .label
                                                                                              .ur ||
                                                                                          field.key}{" "}
                                                                                    <span className="text-xs text-[#8a7d70]">
                                                                                        ·{" "}
                                                                                        {
                                                                                            field.type
                                                                                        }
                                                                                        {field.required
                                                                                            ? " · required"
                                                                                            : ""}
                                                                                    </span>
                                                                                </span>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setEditFields(
                                                                                            (
                                                                                                fields,
                                                                                            ) =>
                                                                                                fields.filter(
                                                                                                    (
                                                                                                        _,
                                                                                                        fieldIndex,
                                                                                                    ) =>
                                                                                                        fieldIndex !==
                                                                                                        index,
                                                                                                ),
                                                                                        )
                                                                                    }
                                                                                    className="text-xs text-[#7c2638]"
                                                                                >
                                                                                    Remove
                                                                                </button>
                                                                            </li>
                                                                        ),
                                                                    )}
                                                                </ul>
                                                            )}
                                                            <p className="mt-2 text-xs text-[#8a7d70]">
                                                                These fields
                                                                appear on the
                                                                category’s
                                                                custom order
                                                                form.
                                                            </p>
                                                        </div>
                                                    )}
                                                    <button
                                                        disabled={
                                                            saveMutation.isPending ||
                                                            isUploadingEditImage
                                                        }
                                                        className="rounded-lg bg-[#7c2638] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-start"
                                                    >
                                                        {isUploadingEditImage
                                                            ? "Uploading image…"
                                                            : "Save changes"}
                                                    </button>
                                                </form>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="rounded-xl border border-dashed border-[#d5c7b8] px-5 py-10 text-center">
                                <p className="font-serif text-lg">
                                    No matching {tab}
                                </p>
                                <p className="mt-1 text-sm text-[#766a5e]">
                                    {search || visibility
                                        ? "Clear your filters or try another name."
                                        : "Use the add button above to get started."}
                                </p>
                            </div>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}
