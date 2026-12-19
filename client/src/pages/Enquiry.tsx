import { startingPrint, hasStock } from "../lib/catalogPresentation";
import { CheckoutCoupons } from "../components/checkout/CheckoutCoupons";
import { LocalFile } from "../components/ArtworkPreview";
import type { SizeChoice } from "../../../shared/print";
import { SizePicker } from "../components/checkout/SizePicker";
import { sizes } from "../lib/printSizes";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Upload, ShieldCheck } from "lucide-react";
import { isAxiosError } from "axios";
import { apiClient } from "../lib/axios";
import { getProduct, formatRupees, type CatalogProduct } from "../lib/catalog";
import {
    clearOrderDraft,
    getOrderDraftStorage,
    readOrderDraft,
    saveOrderDraft,
    type OrderDraft,
} from "../lib/orderDraft";
import { setPageMetadata } from "../lib/metadata";
import { googleSignInUrl } from "../lib/auth";
import { messageFor, rememberProduct, useLanguage, useWords } from "../lib/studio";
import { useAuthStore } from "../store/useAuthStore";
import { ProductImage } from "../components/catalog/ProductImage";
import { PrintBrief, CopyPreview, type Brief } from "../components/checkout/PrintBrief";
import { Options, PriceTiers } from "../components/checkout/Options";
import type { Submission, Quote, PrintOptions, EstimateRequest } from "../../../shared/print";
import { Catalog } from "./Catalog";

type Template = {
    id: string;
    title: string;
    code: string;
    version: number;
    previewUrl: string;
    personalizationFields: Array<{ key: string; label: string; required: boolean }>;
};
const emptyOptions: PrintOptions = {
    dimensionLabel: "",
    paperGsm: "",
    finish: "",
    bleedMm: "",
    marginNotes: "",
};
const selectionKey = "afa-options";
function restoreOptions(id: string) {
    try {
        const data = JSON.parse(sessionStorage.getItem(selectionKey) || "null");
        if (data?.id === id)
            return data as {
                variant: string;
                options: PrintOptions;
                choice?: SizeChoice;
                source?: Submission["designSelection"]["source"];
            };
    } catch {
        /* storage disabled */
    }
}

export function Enquiry({ slug }: { slug?: string }) {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const cache = useQueryClient();
    const [draft] = useState(() =>
        slug || params.has("productId") ? null : readOrderDraft(getOrderDraftStorage()),
    );
    const target = slug || params.get("productId") || draft?.productId || "";
    const query = useQuery({
        queryKey: ["catalog-product", target],
        queryFn: () => getProduct(target),
        enabled: !!target,
    });
    useEffect(() => {
        if (query.data) {
            rememberProduct(query.data.id);
            if (slug && query.data.slug && slug !== query.data.slug) {
                cache.setQueryData(["catalog-product", query.data.slug], query.data);
                navigate(
                    {
                        pathname: "/products/" + encodeURIComponent(query.data.slug),
                        search: params.toString(),
                    },
                    { replace: true },
                );
            }
            if (query.data.metadata) setPageMetadata(query.data.metadata);
        }
    }, [query.data, slug, cache, navigate, params]);
    if (!target) return <Catalog />;
    if (query.isLoading)
        return (
            <div className="journey" role="status">
                Loading your print…
            </div>
        );
    if (!query.data)
        return (
            <div className="journey">
                <h1>This print is unavailable</h1>
                <Link className="secondary" to="/catalog">
                    Choose another print
                </Link>
            </div>
        );
    return (
        <Journey
            key={query.data.id}
            product={query.data}
            draft={draft?.productId === query.data.id ? draft : null}
            initialQty={params.get("quantity")}
        />
    );
}

function Journey({
    product: p,
    draft,
    initialQty,
}: {
    product: CatalogProduct;
    draft: OrderDraft | null;
    initialQty: string | null;
}) {
    const navigate = useNavigate();
    const cache = useQueryClient();
    const { user, isAuthenticated, isLoading, checkAuth } = useAuthStore();
    const { locale } = useLanguage();
    const t = useWords();
    const [restored] = useState(() => (draft ? restoreOptions(p.id) : undefined));
    const [current, setStep] = useState(draft?.resumeToDetails && restored ? 2 : 1);
    const step = current === 2 && !isAuthenticated ? 1 : current;
    const [initialPrint] = useState(() => startingPrint(p));
    const [choice, setChoice] = useState<SizeChoice | undefined>(() =>
        p.printVariants?.length
            ? p.printVariants.some((x) => x.id === restored?.choice?.variantId)
                ? restored?.choice
                : { variantId: initialPrint?.variantId ?? p.printVariants[0].id }
            : undefined,
    );
    const selected = p.printVariants?.find((v) => v.id === choice?.variantId);
    const rate = selected?.sharedRatesFrom
        ? p.printVariants?.find((v) => v.id === selected.sharedRatesFrom)
        : selected;
    const tiers = rate?.tiers?.length ? rate.tiers : p.pricingSlabs;
    const [quantity, setQuantity] = useState(
        String(Number(initialQty) || draft?.quantity || Math.min(...tiers.map((s) => s.minQty))),
    );
    const [courier, setCourier] = useState(draft?.deliveryMode === "Delivery");
    const [coupon, setCoupon] = useState(draft?.offerCode || "");
    const [code, setCode] = useState(coupon);
    const [options, setOptions] = useState(restored?.options || emptyOptions);
    const [params] = useSearchParams();
    const [photo, setPhoto] = useState(p.imageUrl || p.gallery?.[0]);
    const [variant, setVariant] = useState(
        () =>
            p.variants?.find((v) => v.key === restored?.variant)?.key ??
            p.variants?.find((v) => v.available >= Number(quantity))?.key ??
            initialPrint?.stockKey ??
            p.variants?.[0]?.key ??
            "default",
    );
    const policy = p.designSourcePolicy || p.category.designSourcePolicy;
    const studioPolicy = policy === "studio_or_customer_artwork";
    const hybrid = studioPolicy || policy === "template_or_customer_artwork";
    const [source, setSource] = useState<Submission["designSelection"]["source"]>(
        hybrid && (restored?.source === "customer_artwork" || params.get("intent") === "custom")
            ? "customer_artwork"
            : studioPolicy
              ? "studio_request"
              : "admin_template",
    );
    const isArtwork = source === "customer_artwork";
    const isRequest = source === "studio_request";
    const printReady = studioPolicy && isArtwork;
    const [templateId, setTemplateId] = useState("");
    const [personal, setPersonal] = useState<Record<string, string>>({});
    const [files, setFiles] = useState<File[]>([]);
    const [brief, setBrief] = useState<Brief>(
        (): Brief => ({
            fields: {},
            directions: {},
            copy:
                p.category.briefType === "Wedding Card"
                    ? { eventType: "Nikah", printBrideName: false, rsvpWording: "Muntazir" }
                    : !choice && p.category.briefType === "Poster/Banner"
                      ? { posterSize: sizes[0] }
                      : {},
        }),
    );
    const [optIn, setOptIn] = useState(false);
    const [contact, setContact] = useState<Record<string, string>>({});
    const [showSignIn, setShowSignIn] = useState(false);
    const [expired, setExpired] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const attempt = useRef<{ key: string; body: string; files: File[] } | null>(null);
    const posting = useRef(false);
    const request: EstimateRequest = {
        productId: p.id,
        quantity: Number(quantity),
        fulfillmentMode: courier ? "courier" : "pickup",
        couponCode: code || undefined,
        choice,
    };
    const estimate = useQuery({
        queryKey: ["quote", request],
        queryFn: async ({ signal }) =>
            (await apiClient.post("/v1/orders/estimate", request, { signal })).data.data as Quote,
        enabled: request.quantity > 0,
        retry: false,
        staleTime: 0,
    });
    const price = estimate.isError ? undefined : estimate.data;
    const coupons = (
        <CheckoutCoupons
            code={code}
            input={coupon}
            disabled={busy}
            subtotal={price?.subtotalPaise}
            discount={price?.discountPaise}
            change={(value) => {
                setCoupon(value);
                setCode("");
            }}
            apply={(value) => {
                setCoupon(value);
                setCode(value);
                setError("");
                if (value === code) void estimate.refetch();
            }}
        />
    );

    const templates = useQuery({
        queryKey: ["catalog-product-templates", p.id],
        queryFn: async () =>
            (await apiClient.get("/v1/catalog/products/" + p.id + "/templates")).data.data as Template[],
        enabled: !!policy && !studioPolicy,
    });
    const template = templates.data?.find((item) => item.id === templateId);
    const stockKey = price?.printChoice?.stockKey ?? selected?.stockKey ?? variant;
    const stockError = Boolean(price && !hasStock(p, stockKey, Number(quantity)));
    const missingTemplate = !hybrid && templates.isSuccess && !templates.data?.length;
    const needsTemplate = source === "admin_template";
    const steps = [
        t("Print", "प्रिंट", "پرنٹ"),
        t("Design", "डिज़ाइन", "ڈیزائن"),
        t("Contact", "संपर्क", "رابطہ"),
        t("Review", "समीक्षा", "جائزہ"),
    ];
    useEffect(() => {
        if (error || showSignIn || expired)
            document.querySelector(".checkout-total")?.scrollIntoView({ block: "center" });
    }, [error, showSignIn, expired]);
    function go(next: number) {
        setError("");
        setShowSignIn(false);
        setStep(next);
        window.scrollTo(0, 0);
    }
    function persist(resume: boolean) {
        const ok = saveOrderDraft(
            getOrderDraftStorage(),
            {
                productId: p.id,
                quantity,
                deliveryMode: courier ? "Delivery" : "Pickup",
                offerCode: code,
                type: p.category.briefType,
            },
            resume,
        );
        try {
            sessionStorage.setItem(
                selectionKey,
                JSON.stringify({
                    id: p.id,
                    variant,
                    choice,
                    source,
                    options: { ...options, marginNotes: "" },
                }),
            );
        } catch {
            /* no sensitive data saved */
        }
        return ok;
    }
    useEffect(() => {
        if (!expired) return;
        const recheck = async () => {
            await checkAuth(apiClient);
            if (useAuthStore.getState().isAuthenticated) {
                setExpired(false);
                setError("");
            }
        };
        window.addEventListener("focus", recheck);
        return () => window.removeEventListener("focus", recheck);
    }, [expired, checkAuth]);
    async function submit(e: FormEvent) {
        e.preventDefault();
        setError("");
        if (
            !price ||
            estimate.isFetching ||
            estimate.isError ||
            stockError ||
            !policy ||
            missingTemplate ||
            busy ||
            posting.current
        )
            return;
        if (step === 1) {
            if (!isAuthenticated) {
                if (!persist(true)) setError("Storage unavailable. You may need to select your print again.");
                setShowSignIn(true);
                return;
            }
            persist(true);
            go(2);
            return;
        }
        if (step === 2) {
            if (needsTemplate && !template) return setError("Select a studio design to continue.");
            if (isArtwork && !files.length) return setError("Choose your artwork first.");
            go(3);
            return;
        }
        if (step === 3) {
            go(4);
            return;
        }
        const { name, phone, email, ...address } = contact;
        const payload: Submission = {
            ...request,
            stockVariant: price.printChoice?.stockKey ?? variant,
            expectedRevision: price.revision,
            contactName: name,
            emailOptIn: optIn,
            phone,
            email: email || "",
            printType: p.category.briefType || "General",
            formSchemaVersion: p.category.formSchemaVersion || 1,
            designSelection: needsTemplate
                ? { source, templateId, personalizationData: personal }
                : { source },
            printSpecifications: choice ? emptyOptions : options,
            customizationData: {
                ...(printReady ? {} : brief.copy),
                categoryFields: brief.fields,
                textDirections: printReady ? {} : brief.directions,
            },
            expectedTotalPaise: price.totalPaise,
            expectedAdvancePaise: price.advancePaise,
            ...(courier
                ? { shippingAddress: { ...address, phone, recipientName: name, country: "India" } }
                : {}),
        };
        const body = JSON.stringify(payload);
        if (!attempt.current || attempt.current.body !== body || attempt.current.files !== files)
            attempt.current = { key: crypto.randomUUID(), body, files };
        const form = new FormData();
        for (const [k, v] of Object.entries(payload))
            if (v !== undefined) form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
        if (isArtwork) files.forEach((f) => form.append("attachments", f));
        posting.current = true;
        setBusy(true);
        setProgress(0);
        try {
            const { data } = await apiClient.post("/v1/orders", form, {
                headers: { "Idempotency-Key": attempt.current.key },
                onUploadProgress: ({ progress }) => setProgress(Math.round((progress || 0) * 100)),
            });
            clearOrderDraft(getOrderDraftStorage());
            try {
                sessionStorage.removeItem(selectionKey);
            } catch {
                /* optional */
            }
            void cache.invalidateQueries({ queryKey: ["my-orders"] });
            void cache.invalidateQueries({ queryKey: ["storefront-content"] });
            void cache.invalidateQueries({ queryKey: ["catalog-products"] });
            void cache.invalidateQueries({ queryKey: ["catalog-product"] });
            navigate("/account/orders/" + data.data.id, { replace: true });
        } catch (err) {
            if (isAxiosError(err) && [401, 403].includes(err.response?.status || 0)) setExpired(true);
            if (
                isAxiosError(err) &&
                (err.response?.status === 409 || (code && err.response?.status === 400))
            ) {
                void cache.invalidateQueries({ queryKey: ["storefront-content"] });
                void estimate.refetch();
                void cache.invalidateQueries({ queryKey: ["catalog-product"] });
                if (!studioPolicy) void templates.refetch();
            }
            setError(messageFor(err, "Could not confirm your order. Retry here with the same details."));
        } finally {
            posting.current = false;
            setBusy(false);
        }
    }
    const field = (key: string, label: string, auto: string, required = true, type = "text") => (
        <label>
            {label}
            {required ? " *" : ""}
            <input
                type={type}
                autoComplete={auto}
                required={required}
                value={contact[key] || ""}
                maxLength={180}
                onChange={(e) => setContact({ ...contact, [key]: e.target.value })}
            />
        </label>
    );
    const summary = (
        <div className="price-summary">
            {price && (
                <>
                    <div className="price-row">
                        <span>
                            {quantity} × {formatRupees(price.unitPricePaise)}
                        </span>
                        <span>{formatRupees(price.subtotalPaise)}</span>
                    </div>
                    {price.discountPaise > 0 && (
                        <div className="price-row">
                            <span>{code}</span>
                            <span>−{formatRupees(price.discountPaise)}</span>
                        </div>
                    )}
                    <div className="price-row">
                        <span>{courier ? "Home Delivery" : "Shop Pickup: Free (₹0)"}</span>
                        {courier && <span>{formatRupees(price.deliveryChargePaise)}</span>}
                    </div>
                    <p className="text-sm">
                        {price.printChoice?.label} {price.printChoice?.basis}
                    </p>
                    <p className="text-sm font-semibold">
                        Ready by {price.estimatedReadyDate}
                        {price.estimatedDeliveryDate && " · Delivery by " + price.estimatedDeliveryDate}
                    </p>
                    <div className="price-row">
                        <strong>{t("Total", "कुल", "کل")}</strong>
                        <strong>{formatRupees(price.totalPaise)}</strong>
                    </div>
                    <div className="price-row">
                        <span>{t("Balance when ready", "तैयार होने पर शेष", "تیاری پر بقایا")}</span>
                        <span>{formatRupees(price.balancePaise)}</span>
                    </div>
                </>
            )}
        </div>
    );
    return (
        <div className="journey" lang={locale} dir={locale === "ur" ? "rtl" : "ltr"}>
            <div className="journey-head">
                {step === 1 ? (
                    <Link to="/catalog">
                        <ArrowLeft size={17} /> Catalog
                    </Link>
                ) : (
                    <button disabled={busy} onClick={() => go(step - 1)}>
                        <ArrowLeft size={17} /> {t("Back", "पीछे", "واپس")}
                    </button>
                )}
                <span>{t("Step " + step + " of 4", "चरण " + step + " / 4", "مرحلہ " + step + " / 4")}</span>
            </div>
            <ol className="stepper">
                {steps.map((name, i) => (
                    <li
                        key={name}
                        aria-current={i === step - 1 ? "step" : undefined}
                        className={i < step ? "done" : ""}
                    >
                        {i + 1}. {name}
                    </li>
                ))}
            </ol>
            <form onSubmit={submit} className="checkout-grid">
                <div className="checkout-body">
                    {step === 1 && (
                        <>
                            {photo && (
                                <ProductImage
                                    className="w-full aspect-[5/3] rounded-2xl"
                                    src={photo}
                                    alt={p.name}
                                />
                            )}
                            {p.gallery && p.gallery.length > 1 && (
                                <div className="flex gap-2 overflow-auto py-2">
                                    {p.gallery.map((url, i) => (
                                        <button
                                            key={url}
                                            type="button"
                                            aria-pressed={photo === url}
                                            className="rounded-lg p-1 border-2 aria-pressed:border-[#7c2638]"
                                            onClick={() => setPhoto(url)}
                                        >
                                            <ProductImage
                                                className="size-16 object-cover rounded"
                                                src={url}
                                                alt={p.name + " view " + (i + 1)}
                                            />
                                        </button>
                                    ))}
                                </div>
                            )}
                            <section>
                                <p className="eyebrow">
                                    {p.category.localizedName?.[locale] || p.category.name}
                                </p>
                                <h1>{p.localizedName?.[locale] || p.name}</h1>
                                <p className="mt-2">{p.sizeLabel}</p>
                                <p className="mt-2">{p.localizedDescription?.[locale] || p.description}</p>
                            </section>
                            <section className="panel">
                                <h2>{t("Print options", "प्रिंट विकल्प", "پرنٹ کے اختیارات")}</h2>
                                <p>
                                    {!policy
                                        ? "Contact us to order this print."
                                        : studioPolicy
                                          ? t(
                                                "Send us your wording for a custom design, or upload finished artwork.",
                                                "डिज़ाइन के लिए अपना विवरण दें या तैयार फ़ाइल अपलोड करें।",
                                                "ڈیزائن کے لیے متن بھیجیں یا تیار فائل اپ لوڈ کریں۔",
                                            )
                                          : hybrid
                                            ? "Choose a studio design or upload your own artwork."
                                            : "Choose from our studio designs."}
                                </p>
                                <label>
                                    {t("Quantity", "मात्रा", "تعداد")}
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        required
                                        min={Math.min(...tiers.map((s) => s.minQty))}
                                        max="1000000"
                                        value={quantity}
                                        onChange={(e) => setQuantity(e.target.value)}
                                    />
                                </label>
                                <div className="choices">
                                    {[...new Set([...tiers.map((s) => s.minQty), 100, 200, 500])]
                                        .filter(
                                            (n) =>
                                                hasStock(p, stockKey, n) &&
                                                tiers.some(
                                                    (s) => s.minQty <= n && (!s.maxQty || s.maxQty >= n),
                                                ),
                                        )
                                        .sort((a, b) => a - b)
                                        .slice(0, 6)
                                        .map((n) => (
                                            <button
                                                type="button"
                                                key={n}
                                                aria-pressed={Number(quantity) === n}
                                                onClick={() => setQuantity(String(n))}
                                            >
                                                {n}
                                            </button>
                                        ))}
                                </div>
                                {choice ? (
                                    <SizePicker
                                        product={p}
                                        choice={choice}
                                        change={(next) => {
                                            setChoice(next);
                                            const row = p.printVariants?.find((v) => v.id === next.variantId);
                                            const nextRate = row?.sharedRatesFrom
                                                ? p.printVariants?.find((v) => v.id === row.sharedRatesFrom)
                                                : row;
                                            if (
                                                nextRate?.tiers.length &&
                                                next.variantId !== choice.variantId &&
                                                !nextRate.tiers.some(
                                                    (t) =>
                                                        Number(quantity) >= t.minQty &&
                                                        (!t.maxQty || Number(quantity) <= t.maxQty),
                                                )
                                            )
                                                setQuantity(String(nextRate.tiers[0].minQty));
                                        }}
                                    />
                                ) : (
                                    <PriceTiers product={p} />
                                )}
                                {!choice && Boolean(p.variants?.length) && (
                                    <label>
                                        Stock variant
                                        <select value={variant} onChange={(e) => setVariant(e.target.value)}>
                                            {p.variants?.map((v) => (
                                                <option key={v.key} value={v.key}>
                                                    {v.key} · {v.available} available
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                {!choice && <Options product={p} value={options} update={setOptions} />}
                                <div className="choices">
                                    <button
                                        type="button"
                                        aria-pressed={!courier}
                                        onClick={() => setCourier(false)}
                                    >
                                        {t("Shop Pickup (Free)", "दुकान से लें", "دکان سے وصول کریں")}
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={courier}
                                        onClick={() => setCourier(true)}
                                    >
                                        {t("Home Delivery", "घर पर डिलीवरी", "گھر پر ترسیل")}
                                        {courier &&
                                            price &&
                                            " (+" + formatRupees(price.deliveryChargePaise) + ")"}
                                    </button>
                                </div>
                                {coupons}
                            </section>
                        </>
                    )}
                    {step === 2 && (
                        <>
                            <section className="panel">
                                <h1>{t("Make it yours", "अपना डिज़ाइन चुनें", "اپنا ڈیزائن منتخب کریں")}</h1>
                                {hybrid && (
                                    <div className="choices">
                                        <button
                                            type="button"
                                            aria-pressed={!isArtwork}
                                            onClick={() =>
                                                setSource(studioPolicy ? "studio_request" : "admin_template")
                                            }
                                        >
                                            {studioPolicy
                                                ? t(
                                                      "Design for me",
                                                      "मेरे लिए डिज़ाइन करें",
                                                      "میرے لیے ڈیزائن کریں",
                                                  )
                                                : t("Studio designs", "स्टूडियो डिज़ाइन", "اسٹوڈیو ڈیزائن")}
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={isArtwork}
                                            onClick={() => setSource("customer_artwork")}
                                        >
                                            <Upload size={16} />{" "}
                                            {t("Upload artwork", "फ़ाइल अपलोड करें", "فائل اپ لوڈ کریں")}
                                        </button>
                                    </div>
                                )}
                                {isRequest ? (
                                    <>
                                        <p>
                                            {t(
                                                "Tell us what to print. We’ll send a proof for your approval before printing.",
                                                "अपना विवरण भरें। प्रिंट से पहले आपको प्रूफ़ मिलेगा।",
                                                "متن درج کریں۔ چھپائی سے پہلے ہم پروف بھیجیں گے۔",
                                            )}
                                        </p>
                                        {(!p.category.briefType || p.category.briefType === "General") && (
                                            <label>
                                                Design instructions and wording
                                                <textarea
                                                    value={String(brief.copy.designBrief || "")}
                                                    dir="auto"
                                                    required
                                                    maxLength={8000}
                                                    rows={6}
                                                    onChange={(e) =>
                                                        setBrief({
                                                            ...brief,
                                                            copy: {
                                                                ...brief.copy,
                                                                designBrief: e.target.value,
                                                            },
                                                        })
                                                    }
                                                />
                                            </label>
                                        )}
                                    </>
                                ) : needsTemplate ? (
                                    <>
                                        {templates.isLoading ? (
                                            <p>Loading designs…</p>
                                        ) : templates.isError ? (
                                            <button type="button" onClick={() => templates.refetch()}>
                                                Retry loading designs
                                            </button>
                                        ) : !templates.data?.length ? (
                                            <p>
                                                No templates available.{" "}
                                                {hybrid
                                                    ? "Upload your artwork instead."
                                                    : "Please contact the studio."}
                                            </p>
                                        ) : null}
                                        <div className="grid grid-cols-2 gap-3">
                                            {templates.data?.map((item) => (
                                                <button
                                                    type="button"
                                                    key={item.id}
                                                    className="template"
                                                    aria-pressed={templateId === item.id}
                                                    onClick={() => {
                                                        setTemplateId(item.id);
                                                        setPersonal({});
                                                    }}
                                                >
                                                    <img src={item.previewUrl} alt="" loading="lazy" />
                                                    {item.title}{" "}
                                                    {item.id === templateId && (
                                                        <Check className="inline" size={18} />
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                        {template?.personalizationFields.map((field) => (
                                            <label key={field.key}>
                                                {field.label}
                                                <input
                                                    dir="auto"
                                                    maxLength={2000}
                                                    required={field.required}
                                                    value={personal[field.key] || ""}
                                                    onChange={(e) =>
                                                        setPersonal({
                                                            ...personal,
                                                            [field.key]: e.target.value,
                                                        })
                                                    }
                                                />
                                            </label>
                                        ))}
                                    </>
                                ) : (
                                    <>
                                        <label>
                                            Upload Your Own Design / Ready File · PDF, JPG, PNG or WebP · 5
                                            files, 20 MB each
                                            <input
                                                type="file"
                                                multiple
                                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                                onChange={(e) => {
                                                    const chosen = Array.from(e.target.files || []);
                                                    const invalid =
                                                        chosen.length > 5 ||
                                                        chosen.some(
                                                            (f) =>
                                                                ![
                                                                    "image/jpeg",
                                                                    "image/png",
                                                                    "image/webp",
                                                                    "application/pdf",
                                                                ].includes(f.type) ||
                                                                f.size > 20 * 1024 * 1024 ||
                                                                !f.size,
                                                        );
                                                    setError(
                                                        invalid
                                                            ? "Select up to five non-empty PDF, JPG, PNG or WebP files, 20 MB each."
                                                            : "",
                                                    );
                                                    if (invalid) {
                                                        e.currentTarget.value = "";
                                                        return;
                                                    }
                                                    setFiles(chosen);
                                                }}
                                            />
                                        </label>
                                        {p.printSpecificationOptions?.minimumImageResolutionPx && (
                                            <p>
                                                Minimum image size{" "}
                                                {p.printSpecificationOptions.minimumImageResolutionPx.width} ×{" "}
                                                {p.printSpecificationOptions.minimumImageResolutionPx.height}{" "}
                                                pixels
                                            </p>
                                        )}
                                        {files.map((f, i) => (
                                            <LocalFile key={i} file={f} />
                                        ))}
                                    </>
                                )}
                            </section>
                            <PrintBrief product={p} brief={brief} set={setBrief} printReady={printReady} />
                        </>
                    )}
                    {step === 3 && (
                        <section className="panel">
                            <h1>{t("Contact details", "संपर्क विवरण", "رابطے کی تفصیلات")}</h1>
                            {field("name", t("Full name", "पूरा नाम", "پورا نام"), "name")}
                            {field("phone", t("WhatsApp or phone", "फ़ोन", "فون"), "tel", true, "tel")}
                            {field("email", "Email (optional)", "email", false, "email")}
                            <label className="flex gap-2">
                                <input
                                    type="checkbox"
                                    checked={optIn}
                                    onChange={(e) => setOptIn(e.target.checked)}
                                />{" "}
                                Email me occasional offers at my signed-in email. Unsubscribe anytime.
                            </label>
                            {courier && (
                                <>
                                    <h2>Delivery address</h2>
                                    {field("addressLine1", "Street and house number", "address-line1")}
                                    {field("addressLine2", "Landmark", "address-line2", false)}
                                    {field("city", "City", "address-level2")}
                                    {field("state", "State", "address-level1", false)}
                                    {field("postalCode", "Postal code", "postal-code")}
                                </>
                            )}
                        </section>
                    )}
                    {step === 4 && (
                        <>
                            <section className="panel">
                                <h1>{t("Review your order", "ऑर्डर जाँचें", "آرڈر کا جائزہ")}</h1>
                                <strong>
                                    {p.name} · {quantity} {Number(quantity) === 1 ? "copy" : "copies"}
                                </strong>
                                <p>
                                    {[
                                        options.dimensionLabel,
                                        options.paperGsm && options.paperGsm + " GSM",
                                        options.finish,
                                        options.bleedMm && options.bleedMm + " mm bleed",
                                        options.marginNotes,
                                        stockKey !== "default" && stockKey,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </p>
                                <p>
                                    {price?.printChoice?.label}{" "}
                                    {isRequest
                                        ? "Studio design request"
                                        : needsTemplate
                                          ? template?.title
                                          : files.map((f) => f.name).join(", ")}
                                </p>
                                <p>
                                    {contact.name} · {contact.phone} {contact.email}
                                </p>
                                <p>
                                    {courier
                                        ? [
                                              contact.addressLine1,
                                              contact.addressLine2,
                                              contact.city,
                                              contact.state,
                                              contact.postalCode,
                                          ]
                                              .filter(Boolean)
                                              .join(", ")
                                        : "Collect from studio"}
                                </p>
                                <button
                                    className="secondary"
                                    disabled={busy}
                                    type="button"
                                    onClick={() => go(1)}
                                >
                                    {t("Edit print options", "विकल्प बदलें", "تفصیل بدلیں")}
                                </button>
                            </section>
                            <CopyPreview
                                brief={printReady ? { ...brief, copy: {} } : brief}
                                personalization={needsTemplate ? personal : {}}
                            />
                            <section className="panel">{coupons}</section>
                            <p className="text-sm leading-6">
                                By placing your order, you agree to our{" "}
                                <Link to="/terms" target="_blank" rel="noreferrer" className="underline">
                                    terms
                                </Link>
                                . Review our{" "}
                                <Link to="/privacy" target="_blank" rel="noreferrer" className="underline">
                                    privacy
                                </Link>
                                ,{" "}
                                <Link to="/shipping" target="_blank" rel="noreferrer" className="underline">
                                    delivery
                                </Link>{" "}
                                and{" "}
                                <Link to="/refunds" target="_blank" rel="noreferrer" className="underline">
                                    refund policies
                                </Link>
                                .
                            </p>
                            <p className="flex items-center gap-2">
                                <ShieldCheck size={20} />
                                {price?.advancePaise
                                    ? "Place your order here. Pay the advance securely on the order page."
                                    : "No advance is due. We’ll review your design after you place the order."}
                            </p>
                        </>
                    )}
                </div>
                <aside className="panel checkout-total" aria-live="polite">
                    <h2>{p.name}</h2>
                    {summary}
                    {!request.quantity && <p role="alert">Enter the number of copies.</p>}
                    {estimate.isFetching && <p role="status">Updating price…</p>}
                    {estimate.isError && (
                        <p role="alert">
                            {messageFor(estimate.error)}{" "}
                            <button type="button" onClick={() => estimate.refetch()}>
                                Retry
                            </button>
                        </p>
                    )}
                    {step !== 1 && (stockError || estimate.isError || !request.quantity) && (
                        <button type="button" className="secondary" onClick={() => go(1)}>
                            Change quantity, delivery or coupon
                        </button>
                    )}
                    {stockError && (
                        <p role="alert">
                            {startingPrint(p)
                                ? "Choose a smaller quantity or a different print option."
                                : "This print is out of stock."}{" "}
                            <button
                                className="underline"
                                type="button"
                                onClick={() =>
                                    void cache.invalidateQueries({ queryKey: ["catalog-product"] })
                                }
                            >
                                Check stock again
                            </button>
                        </p>
                    )}
                    {(!policy || missingTemplate) && (
                        <p role="alert">
                            {!policy
                                ? "This print is currently unavailable."
                                : "Studio designs are unavailable."}{" "}
                            <Link to="/catalog">Choose another print</Link>
                        </p>
                    )}
                    {error && <p role="alert">{error}</p>}

                    {expired && (
                        <a
                            className="secondary"
                            href={googleSignInUrl("/enquiry")}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Sign in again, then return to this tab
                        </a>
                    )}
                    {busy && <progress max="100" value={progress} aria-label="Order upload" />}
                    <div className="checkout-action">
                        <span>
                            <span>
                                {t("Order total", "कुल", "کُل")}{" "}
                                {price ? formatRupees(price.totalPaise) : "—"}
                            </span>
                            <strong>
                                {t("Advance", "अग्रिम", "پیشگی")}{" "}
                                {price ? formatRupees(price.advancePaise) : "—"}
                            </strong>
                        </span>
                        {showSignIn &&
                        !isAuthenticated &&
                        !isLoading &&
                        price &&
                        !estimate.isFetching &&
                        !stockError &&
                        policy &&
                        !missingTemplate ? (
                            <a
                                className="primary"
                                href={googleSignInUrl("/enquiry")}
                                onClick={() => persist(true)}
                            >
                                {t("Continue with Google", "Google से आगे बढ़ें", "Google سے آگے بڑھیں")}
                            </a>
                        ) : (
                            <button
                                className="primary"
                                type="submit"
                                disabled={
                                    busy ||
                                    isLoading ||
                                    !price ||
                                    estimate.isFetching ||
                                    estimate.isError ||
                                    stockError ||
                                    !policy ||
                                    missingTemplate
                                }
                            >
                                {busy
                                    ? progress === 100
                                        ? "Saving…"
                                        : progress + "%"
                                    : step === 4
                                      ? t("Place order", "ऑर्डर दें", "آرڈر دیں")
                                      : step === 1
                                        ? t("Choose design", "डिज़ाइन चुनें", "ڈیزائن منتخب کریں")
                                        : step === 3
                                          ? t("Review order", "ऑर्डर जाँचें", "آرڈر دیکھیں")
                                          : t("Continue", "आगे बढ़ें", "آگے بڑھیں")}{" "}
                                <ArrowRight size={17} />
                            </button>
                        )}
                    </div>
                    {user && <small>Signed in as {user.email}</small>}
                </aside>
            </form>
        </div>
    );
}
