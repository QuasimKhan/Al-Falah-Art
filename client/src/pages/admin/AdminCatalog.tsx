import { Notice } from "../../components/ui/Feedback";
import { mayDiscard, useDraftGuard } from "../../components/admin/useDraftGuard";
import { DesignPreview } from "../../components/catalog/DesignPreview";
import { refreshViews } from "../../lib/refresh";
import { useAdminList } from "../../components/admin/useAdminList";
import { adminOptions } from "../../lib/adminPages";
import { rupeesToPaise } from "../../lib/paise.js";
import { useSearchParams, Link } from "react-router-dom";
import { formatRupees } from "../../lib/catalog";
import { messageFor } from "../../lib/studio";
import { useId, useRef, useState, type FormEvent, type Ref } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Layers3, Plus, Search } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { useCatalogSave } from "../../components/admin/useCatalogSave";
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
import {Saving} from '../../components/checkout/PriceDetails';
import {ProductFields,type ProductTerms} from '../../components/admin/CommerceFields'
interface RecordItem extends ProductTerms {
    __v: number;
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
    "rounded-lg border border-border bg-white p-5 sm:p-6";
const fieldClass =
    "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10";

function CatalogPhotoInput({ inputRef, onSelect, required, kind }: {
    inputRef?: Ref<HTMLInputElement>;
    onSelect: (file: File | null) => void;
    required?: boolean;
    kind: "category" | "product";
}) {
    const id = useId();
    const [error, setError] = useState("");
    const category = kind === "category";
    return (
        <span className="block text-sm">
            <label htmlFor={id}>
                {category ? "Cover photo (optional)" : required ? "Product image" : "Replace product image (optional)"}
            </label>
            <input
                id={id}
                ref={inputRef}
                className={fieldClass}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                required={required}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? id + "-error " + id + "-hint" : id + "-hint"}
                onChange={({ currentTarget }) => {
                    const file = currentTarget.files?.[0] ?? null;
                    const problem = !file ? "" :
                        !file.size || !["image/png", "image/jpeg", "image/webp"].includes(file.type)
                            ? "Choose a non-empty PNG, WebP or JPG."
                            : file.size > 10 * 1024 * 1024 ? "Choose an image up to 10 MiB." : "";
                    currentTarget.setCustomValidity(problem);
                    setError(problem);
                    // Keep a good preview until the replacement is valid.
                    if (!problem) onSelect(file);
                }}
            />
            {error && <span role="alert" id={id + "-error"} className="mt-1 block text-danger">{error}</span>}
            <span id={id + "-hint"} className="mt-1 block text-xs text-muted-foreground">
                {category
                    ? "Use a 1200×800 px landscape image (3:2). Without a cover, the first product photo is shown."
                    : "Use 1200×900 px (4:3) or 1000×1000 px (square)."}
                {" "}PNG, WebP or JPG up to 10 MiB.
            </span>
        </span>
    );
}

export function AdminCatalog() {
    const [params, setParams] = useSearchParams();
    const selected = params.get("tab") as Tab;
    const tab: Tab = Object.hasOwn(tabs, selected) ? selected : "products";
    return <CatalogEditor key={tab} tab={tab} params={params} setParams={setParams} />;
}

function CatalogEditor({ tab, params, setParams }: {
    tab: Tab; params: URLSearchParams; setParams: ReturnType<typeof useSearchParams>[1];
}) {
    const [creating, setCreating] = useState(false);
    const [edited, setEdited] = useState(false);
    const [setupChanged, setSetupChanged] = useState(false);
    const dirty = creating || edited || setupChanged;
    useDraftGuard(dirty);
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
    const [terms,setTerms]=useState<ProductTerms>({});
    const [editTerms,setEditTerms]=useState<ProductTerms>({});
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
    const [baseline, setBaseline] = useState<RecordItem>();
    const catalogSave = useCatalogSave();
    const [newFieldLabel, setNewFieldLabel] = useState("");
    const [newFieldType, setNewFieldType] = useState<FormField["type"]>("text");
    const [newFieldRequired, setNewFieldRequired] = useState(false);
    const fieldLabel = useRef<HTMLInputElement>(null);
    const [notice, setNotice] = useState("");
    const queryClient = useQueryClient();
    const categories = useQuery({
        queryKey: ["admin-categories", "options"],
        enabled: tab === "products",
        queryFn: ({ signal }) => adminOptions<RecordItem>(apiClient, "/v1/admin/catalog/categories", {}, signal),
    });
    const list = useAdminList<RecordItem>("admin-" + tab, "/v1/admin/catalog/" + tab,
        { q: search.trim(), visibility }, tab === "products" || tab === "categories");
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
        mutationFn: async (input:
            | { method: "post"; path: string; body: object }
            | { method: "put"; path: string; body: object; base: RecordItem }
        ) => {
            if (input.method === "put")
                return (await catalogSave.save(input.path, input.base, input.body)).message;
            await apiClient.post(input.path, input.body);
            return "Saved. The public catalog will reflect this change.";
        },
        onSuccess: async (message) => {
            setNotice(message);
            await refreshViews(queryClient, "catalog");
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
        if (isUploadingCategoryImage || saveMutation.isPending) return;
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
            setCreating(false);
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
        if (isUploadingProductImage || saveMutation.isPending) return;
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
                (terms.fulfillmentType!=="READY_TO_SHIP" && !newDesign && !category.designSourcePolicy)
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
                    ...terms,...(newDesign && terms.fulfillmentType!=="READY_TO_SHIP" ? { designSourcePolicy: newDesign } : {}),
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
            setCreating(false);
            setProductName("");
            setProductImageFile(null);
            setTerms({});setSizeLabel("");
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
        const {fulfillmentType,sku,compareAtPaise,offerLabel,shippingDimensionsCm}=item;
        setEditTerms({fulfillmentType,sku,compareAtPaise,offerLabel,shippingDimensionsCm});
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
                        ? rupeesToPaise(slab.pricePerUnit)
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
        setBaseline(item);
        setNewFieldLabel("");
    };

    const saveExisting = async (event: FormEvent, id: string) => {
        event.preventDefault();
        if (!baseline || baseline._id !== id || saveMutation.isPending || isUploadingEditImage) return;
        const path = `/v1/admin/catalog/${tab}/${id}`;
        let body: Record<string, unknown> = {};
        if (tab === "categories") {
            body = {
                name: editName,
                description: editDescription,
                formSchema: editFields,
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
                ...editTerms,sizeLabel: editSize,
                pricingSlabs,
                shippingWeightGrams: weight ?? null,
            };
        }
        try {
            if (editImageFile) {
                setIsUploadingEditImage(true);
                body.imageUrl = await uploadCatalogImage(editImageFile);
            }
            saveMutation.mutate(
                { method: "put", path, body, base: baseline },
                {
                    onSuccess: () => {
                        setEdited(false);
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
        setEdited(true);
        setEditFields((fields) => [
            ...fields,
            { key, label, type: newFieldType, required: newFieldRequired },
        ]);
        setNewFieldLabel("");
        setNewFieldRequired(false);
        fieldLabel.current?.focus();
    };

    const recordList = list.data;
    const loading = list.isLoading;
    const listError = list.isError;

    const pending = saveMutation.isPending || isUploadingEditImage || isUploadingCategoryImage || isUploadingProductImage;
    const managePrint =
        tab === "print" || tab === "stock" || tab === "templates";
    return (
        <div className="admin-catalog mx-auto max-w-6xl space-y-5 text-foreground">
            {catalogSave.dialog}
            <h1>Catalog</h1>
            {dirty && <p className="text-small text-warning" role="status">Unsaved changes · Save in the section you edited.</p>}
            <nav aria-label="Catalog sections" className="catalog-tabs">
                {Object.entries(tabs).map(([key, label]) => (
                    <button
                        key={key}
                        disabled={pending}
                        aria-current={tab === key ? "page" : undefined}
                        onClick={() => {
                            if (key !== tab && mayDiscard(dirty)) {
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
                <PrintManagement key={tab} section={tab} onDraftChange={setSetupChanged} dirty={setupChanged} />
            ) : (
                <>
                    {notice && (
                        <Notice error={saveMutation.isError || !/^(Saved|Changes saved|No changes)/.test(notice)}>{notice}</Notice>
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
                                    onChangeCapture={() => setCreating(true)}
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
                                    <div className="text-sm sm:col-span-2">
                                        <CatalogPhotoInput kind="category" inputRef={categoryImageInputRef} onSelect={setCategoryImageFile} />
                                        {categoryImageFile && (
                                            <ProductImageFilePreview
                                                file={categoryImageFile}
                                                alt={`${categoryName || "New category"} cover preview`}
                                                className="mt-2 rounded-lg"
                                            />
                                        )}
                                    </div>
                                    <button
                                        disabled={
                                            saveMutation.isPending ||
                                            isUploadingCategoryImage
                                        }
                                        data-dirty={creating}
                                        className="save-bar shrink-0 justify-self-start rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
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
                                    onChangeCapture={() => setCreating(true)}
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
                                    <ProductFields value={terms} onChange={setTerms}/>
                                    {terms.fulfillmentType!=="READY_TO_SHIP" && <label className="text-sm">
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
                                    </label>}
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
                                    <div className="text-sm">
                                        <CatalogPhotoInput kind="product" required inputRef={productImageInputRef} onSelect={setProductImageFile} />
                                        {productImageFile && (
                                            <ProductImageFilePreview
                                                file={productImageFile}
                                                alt={`${productName || "New product"} preview`}
                                                className="mt-2 rounded-lg"
                                            />
                                        )}
                                    </div>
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
                                        onChange={next => { setCreating(true); setCreatePricingSlabs(next); }}
                                    />
                                    <button
                                        disabled={
                                            saveMutation.isPending ||
                                            isUploadingProductImage
                                        }
                                        data-dirty={creating}
                                        className="save-bar self-end rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                                    >
                                        {isUploadingProductImage
                                            ? "Uploading image…"
                                            : saveMutation.isPending && creating ? "Saving…" : "Save product"}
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
                                maxLength={100}
                                disabled={edited}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </label>
                        <select
                            aria-label="Visibility"
                            disabled={edited}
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
                            <Layers3 className="h-5 w-5 text-primary" />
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
                                className="py-6 text-sm text-muted-foreground"
                            >
                                Loading content…
                            </p>
                        ) : listError ? (
                            <p
                                role="alert"
                                className="py-6 text-sm text-red-700"
                            >
                                Saved content could not be loaded.
                            </p>
                        ) : recordList.length ? (
                            <div className="divide-y divide-muted">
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
                                                                className={`rounded-full px-2 py-0.5 text-[11px] ${item.isActive ? "bg-success-surface text-success" : "bg-muted text-muted-foreground"}`}
                                                            >
                                                                {item.isActive
                                                                    ? "Visible"
                                                                    : "Hidden"}
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 text-xs text-muted-foreground">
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
                                                                                rupeesToPaise(rate.pricePerUnit ?? 0),
                                                                        ) +
                                                                        " each · from " +
                                                                        rate.minQty
                                                                      : item.slug,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(" · ")}
                                                        </p>
                                                        {tab==="products" && rate && <Saving price={rate.unitPricePaise??rupeesToPaise(rate.pricePerUnit??0)} before={item.compareAtPaise??undefined} label={item.offerLabel??undefined}/>}
                                                        {tab === "products" && item.fulfillmentType !== "READY_TO_SHIP" &&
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
                                                            className="inline-flex items-center min-h-11 rounded-lg bg-secondary px-3 text-xs font-semibold text-primary"
                                                            to={
                                                                "/admin/catalog?tab=print&product=" +
                                                                id
                                                            }
                                                        >
                                                            Print setup
                                                        </Link>
                                                    )}
                                                    <button
                                                        onClick={() => {
                                                            if (pending || !mayDiscard(edited)) return;
                                                            setEdited(false);
                                                            if (editingId === id) setEditingId("");
                                                            else beginEdit(item);
                                                        }}
                                                        className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary"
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
                                                                    base: item,
                                                                    body: {
                                                                        isActive:
                                                                            action.nextValue,
                                                                    },
                                                                },
                                                            );
                                                        }}
                                                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary"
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
                                                    onChangeCapture={() => setEdited(true)}
                                                    onSubmit={(event) =>
                                                        saveExisting(event, id)
                                                    }
                                                    aria-busy={saveMutation.isPending || isUploadingEditImage}
                                                    className="mt-4 grid gap-3 rounded-lg bg-secondary p-4 sm:grid-cols-2"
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
                                                            <CatalogPhotoInput kind="category" key={editingId} onSelect={file => {
                                                                setEditImageFile(file);
                                                                setRemoveEditCategoryImage(false);
                                                            }} />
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
                                                                    <DesignPreview src={item.imageUrl} name={name + " cover"} className="w-48 max-w-full aspect-[3/2]" />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setEdited(true);
                                                                            setRemoveEditCategoryImage(true);
                                                                        }}
                                                                        className="text-xs font-medium text-primary underline"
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
                                                        <div className="text-sm">
                                                            <CatalogPhotoInput kind="product" key={editingId} onSelect={setEditImageFile} />
                                                            {editImageFile && (
                                                                <span className="mt-1 block text-xs text-muted-foreground">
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
                                                                        className="mt-2 block h-auto max-h-80 w-auto max-w-full rounded-lg border border-border bg-muted object-contain"
                                                                    />
                                                                )
                                                            )}
                                                        </div>
                                                    )}
                                                    {tab === "products" && (
                                                        <><ProductFields value={editTerms} onChange={next=>{setEdited(true);setEditTerms(next)}}/>
                                                        <PricingSlabEditor
                                                            rows={
                                                                editPricingSlabs
                                                            }
                                                            onChange={next => { setEdited(true); setEditPricingSlabs(next); }}
                                                        /></>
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
                                                            {!editShippingWeight.trim() && (
                                                                <small className="block text-amber-900">
                                                                    Without a weight, courier delivery by weight is unavailable.
                                                                </small>
                                                            )}
                                                        </label>
                                                    )}
                                                    {tab === "categories" && (
                                                        <div className="sm:col-span-2">
                                                            <p className="text-sm font-medium">
                                                                Custom order
                                                                fields
                                                            </p>
                                                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                                <label>Field label
                                                                <input
                                                                    className={
                                                                        fieldClass
                                                                    }
                                                                    ref={fieldLabel}
                                                                    aria-label={`Field label · ${editName}`}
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
                                                                </label>
                                                                <label>Field type
                                                                <select
                                                                    className={
                                                                        fieldClass
                                                                    }
                                                                    aria-label={`Field type · ${editName}`}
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
                                                                </select></label>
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
                                                                    className="shrink-0 rounded-lg border border-border px-3 py-2 text-sm font-medium"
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
                                                                                    <span className="text-xs text-muted-foreground">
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
                                                                                    onClick={() => {
                                                                                        fieldLabel.current?.focus();
                                                                                        setEdited(true);
                                                                                        setEditFields(fields => fields.filter((_, row) => row !== index));
                                                                                    }}
                                                                                    className="text-xs text-primary"
                                                                                >
                                                                                    Remove
                                                                                </button>
                                                                            </li>
                                                                        ),
                                                                    )}
                                                                </ul>
                                                            )}
                                                            <p className="mt-2 text-xs text-muted-foreground">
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
                                                        aria-busy={pending}
                                                        data-dirty={edited}
                                                        className="save-bar rounded-md bg-primary px-4 py-3 text-sm font-semibold text-white sm:col-span-2 sm:justify-self-start"
                                                    >
                                                        {isUploadingEditImage
                                                            ? "Uploading image…"
                                                            : saveMutation.isPending ? "Saving…" : "Save changes"}
                                                    </button>
                                                </form>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="rounded-xl border border-dashed border-border px-5 py-10 text-center">
                                <p className="font-serif text-lg">
                                    No matching {tab}
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {search || visibility
                                        ? "Clear your filters or try another name."
                                        : "Use the add button above to get started."}
                                </p>
                            </div>
                        )}
                        {!loading && list.more}
                        {categories.isError && <button type="button" onClick={() => categories.refetch()}>
                            Retry loading category choices
                        </button>}
                    </section>
                </>
            )}
        </div>
    );
}
