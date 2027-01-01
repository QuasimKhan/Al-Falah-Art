import {track} from '../lib/activity'
import { DesignPreview } from "../components/catalog/DesignPreview";
import { deliveryAddress } from "../../../shared/address.mjs";
import { localDate } from "../lib/orderMessages";
import { useLabels } from "../lib/labels";
import { localized } from "../lib/labels";
import { catalogLink, catalogParams, normalizeClientReturnTo } from "../../../shared/returnPath.mjs";
import { refreshViews } from "../lib/refresh";
import { answerIssues } from "../../../shared/fieldIssues.mjs";
import { compatibleAnswers, focusIssue } from "../components/forms/FormSchemaRenderer";
import { forgetReference, pendingReference, recoverReference, submitOrderOnce, type SubmissionResult } from "../lib/submissionReference";
import { startingPrint, hasStock } from "../lib/catalogPresentation";
import { CheckoutCoupons } from "../components/checkout/CheckoutCoupons";
import { appendArtwork, selectArtwork } from "../lib/artwork";
import { LocalFile } from "../components/ArtworkPreview";
import type { SizeChoice } from "../../../shared/print";
import { SizePicker } from "../components/checkout/SizePicker";
import { sizes } from "../lib/printSizes";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Upload, ShieldCheck } from "lucide-react";
import { isAxiosError } from "axios";
import { apiClient } from "../lib/axios";
import {Reviews} from '../components/Reviews'
import {Ready} from '../components/checkout/Ready'
import {Charges} from '../components/checkout/PriceDetails'
import {useCart} from '../lib/cart'
import { getProduct, formatRupees, type CatalogProduct } from "../lib/catalog";
import {
    clearOrderDraft,
    eligibleDraft,
    getOrderDraftStorage,
    readOrderDraft,
    saveOrderDraft,
    type OrderDraft,
} from "../lib/orderDraft";
import { privateHead } from "../lib/pageHead";
import { setPageMetadata, usePublicHead } from "../lib/metadata";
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
export function Enquiry({ slug }: { slug?: string }) {
    const [params] = useSearchParams();
    return <OrderEntry key={slug || params.toString()} slug={slug} />;
}

function OrderEntry({ slug }: { slug?: string }) {
    const tr = useLabels();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const cache = useQueryClient();
    const { state } = useLocation();
    const from = normalizeClientReturnTo(state?.catalog);
    const back = from?.split("?")[0] === "/catalog" ? from : catalogLink(params);
    const target = slug || params.get("productId") || "";
    const nonce = !slug && params.get("resume") || "";
    const session = useAuthStore(state => state.session);
    const [draft] = useState(() => nonce ? readOrderDraft(getOrderDraftStorage(), params) : null);
    useEffect(() => {
        if (nonce) clearOrderDraft(getOrderDraftStorage(), nonce);
    }, [nonce]);
    const query = useQuery({
        queryKey: ["catalog-product", target],
        queryFn: () => getProduct(target),
        enabled: !!target,
    });
    usePublicHead({ path: slug && query.data ? "/products" : "", product: query.data || undefined });
    useEffect(() => {
        if (target && (query.data === null || (isAxiosError(query.error) && query.error.response?.status === 404))) {
            setPageMetadata(privateHead("", "Print option unavailable"));
        } else if (slug && !query.data) {
            setPageMetadata(privateHead("", query.error ? "Unable to load this print" : "Loading your print"));
        } else if (query.data) {
            track("product_view",{productId:query.data.id});rememberProduct(query.data.id);
            if (slug && query.data.slug && slug !== query.data.slug) {
                cache.setQueryData(["catalog-product", query.data.slug], query.data);
                navigate(catalogLink(params, query.data.slug), { replace: true, state: { catalog: back } });
            }
        }
    }, [query.data, query.error, target, slug, cache, navigate, params, back]);
    if (!target) return <Catalog />;
    if (query.isLoading || (nonce && session === "checking"))
        return (
            <div className="journey" role="status">
                {tr("Loading your print…")}</div>
        );
    if (query.isError && (!isAxiosError(query.error) || query.error.response?.status !== 404))
        return <div className="journey" role="alert">{tr("Unable to load this print.")}<button onClick={() => void query.refetch()}>{tr("Retry")}</button></div>;
    if (!query.data)
        return (
            <div className="journey">
                <h1>{tr("This print is unavailable")}</h1>
                <Link className="secondary" to={back}>
                    {tr("Choose another print")}</Link>
            </div>
        );
    if(query.data.fulfillmentType==="READY_TO_SHIP")return <><Ready p={query.data}/><Reviews p={query.data}/></>;
    return (<>
        <Journey
            key={query.data.id}
            product={query.data}
            draft={session === "active" ? eligibleDraft(draft, query.data) : null}
            returning={Boolean(nonce)}
            back={back}
            initialQty={catalogParams(params, true).get("quantity")}
        /></>
    );
}

function Journey({
    product: p,
    draft,
    returning,
    back,
    initialQty,
}: {
    product: CatalogProduct;
    draft: OrderDraft | null;
    returning: boolean;
    back: string;
    initialQty: string | null;
}) {
    const tr = useLabels();
    const navigate = useNavigate();
    const cache = useQueryClient();
    const { user, isAuthenticated, isLoading, checkAuth, session } = useAuthStore();
    const { locale } = useLanguage();
    const t = useWords();
    const [restored] = useState(draft);
    const [current, setStep] = useState(restored ? 0 : 1);
    const step = !current || (current === 2 && !isAuthenticated) ? 1 : current;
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
    const photos = [...new Set([p.imageUrl, ...(p.gallery ?? [])].filter((url): url is string => Boolean(url)))];
    const [chosenPhoto, setPhoto] = useState(photos[0]);
    const photo = photos.includes(chosenPhoto) ? chosenPhoto : photos[0];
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
        hybrid && (restored ? restored.source === "customer_artwork" : params.get("intent") === "custom")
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
    const expired = session === "expired";
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [issues, setIssues] = useState<Record<string, string>>({});
    const pendingFocus = useRef(false);
    const checkoutForm = useRef<HTMLFormElement>(null);
    useEffect(() => {
        if (!busy && pendingFocus.current && Object.keys(issues).length) {
            pendingFocus.current = false;
            focusIssue(checkoutForm.current, issues);
        }
    }, [issues, step, busy]);
    const [progress, setProgress] = useState(0);
    const scope = "order:" + p.id;
    const storage = getOrderDraftStorage();
    const [reference, setReference] = useState(() => pendingReference(storage, scope));
    const lookup = useQuery({
        queryKey: ["order-submission", user?.id, reference],
        enabled: Boolean(reference && isAuthenticated && !busy),
        retry: false,
        queryFn: () => recoverReference<SubmissionResult>(apiClient, "/v1/orders/submission", reference!),
    });
    const posting = useRef(false);
    const customSheet = choice?.width !== undefined && p.customSizing?.method === "sheet";
    const [offlineBalance,setOfflineBalance]=useState(false);
    const request: EstimateRequest = {
        offlineBalance:!courier&&offlineBalance,
        productId: p.id,
        stockVariant: choice ? undefined : variant,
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
    // A rejected estimate has no price. Keep the stock-specific recovery path
    // available even when the catalog snapshot still showed enough units.
    const stockError = Boolean(price && !hasStock(p, stockKey, Number(quantity))) ||
        (isAxiosError(estimate.error) && estimate.error.response?.status === 409 &&
            estimate.error.response.data?.message === "Not enough stock is available for this quantity");
    const missingTemplate = !hybrid && templates.isSuccess && !templates.data?.length;
    if (current === 0 && !estimate.isFetching && (!templates.isFetching || hybrid)) {
        setStep(price && price.revision === restored?.revision && !stockError && policy && !missingTemplate &&
            isAuthenticated && (hybrid || templates.isSuccess) ? 2 : 1);
    }
    const [seenForm, setSeenForm] = useState(p.category);
    if (!busy && seenForm.formSchemaVersion !== p.category.formSchemaVersion) {
        setSeenForm(p.category);
        setBrief({ ...brief, fields: compatibleAnswers(seenForm.formSchema, p.category.formSchema, brief.fields) });
        if (current >= 2) {
            setStep(2);
            setError(t("The studio updated the form. Review your answers before continuing.",
                "फ़ॉर्म बदल गया है। आगे बढ़ने से पहले अपने जवाब जाँचें।",
                "فارم بدل گیا ہے۔ آگے بڑھنے سے پہلے اپنے جواب دیکھیں۔"));
        }
    }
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
    function replaceFiles(next: File[]) {
        setFiles(next);
        setProgress(0);
    }
    function changeSource(next: typeof source) {
        if (next === source) return;
        replaceFiles([]);
        setError("");
        setSource(next);
    }
    function go(next: number) {
        setError("");
        setShowSignIn(false);
        setStep(next);
        window.scrollTo(0, 0);
    }
    function signIn() {
        if (!price?.revision || !policy) return;
        const resume = saveOrderDraft(storage, {
            productId: p.id, quantity: Number(quantity), deliveryMode: courier ? "Delivery" : "Pickup",
            offerCode: code, variant, source, choice, options, policy, formVersion: p.category.formSchemaVersion,
            revision: price.revision,
        });
        const destination = catalogParams(params);
        destination.set("productId", p.id);
        destination.set("resume", resume);
        window.location.assign(googleSignInUrl("/enquiry?" + destination));
    }
    useEffect(() => {
        if (!expired) return;
        const recheck = async () => {
            await checkAuth(apiClient);
            if (useAuthStore.getState().isAuthenticated) {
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
            !price?.revision ||
            estimate.isFetching ||
            estimate.isError ||
            stockError ||
            !policy ||
            missingTemplate ||
            busy ||
            posting.current
        )
            return;
        if (expired || session === "offline") return;
        if (step === 1) {
            if (!isAuthenticated) {
                setShowSignIn(true);
                return;
            }
            track("checkout_started",{productId:p.id});go(2);
            return;
        }
        if (step === 2) {
            const problems = answerIssues(p.category.formSchema, brief.fields);
            if (!printReady) {
                const kind = p.category.briefType ?? "General";
                const required = kind === "Wedding Card"
                    ? ["groomName", "groomFather", "brideFather", "venue", ...(brief.copy.printBrideName ? ["brideName"] : [])]
                    : kind === "Poster/Banner" ? ["textContent"] : isRequest ? ["designBrief"] : [];
                for (const key of required)
                    if (!String(brief.copy[key] ?? "").trim()) problems[key] = t("Enter text.", "विवरण भरें।", "متن درج کریں۔");
            }
            pendingFocus.current = !!Object.keys(problems).length;
            setIssues(problems);
            if (Object.keys(problems).length) return;
            if (needsTemplate && !template) return setError("Select a studio design to continue.");
            if (isArtwork && !files.length) return setError("Choose your artwork first.");
            go(3);
            return;
        }
        if (step === 3) {
            if (courier) {
                const { name, phone, addressLine1, addressLine2, city, state, postalCode } = contact;
                const result = deliveryAddress({ recipientName:name, phone, addressLine1, addressLine2, city, state, postalCode });
                if (result.errors) {
                    pendingFocus.current = true;
                    setIssues(Object.fromEntries(Object.entries(result.errors)
                        .map(([key, value]) => [key === "recipientName" ? "name" : key, value])));
                    return;
                }
                setContact({ ...contact, phone: result.data.phone, postalCode: result.data.postalCode });
            }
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
        const form = new FormData();
        for (const [k, v] of Object.entries(payload))
            if (v !== undefined) form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
        if (isArtwork && !appendArtwork(form, files)) {
            replaceFiles([]);
            go(2);
            setError("Choose your artwork first.");
            return;
        }
        if((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="cart" && user){
            if(!useCart.getState().add({name:p.name,payload,files:isArtwork?files:[],owner:user.id})){
                setError("A cart holds up to 10 items and 5 files.");return
            }
            navigate("/cart");return
        }
        posting.current = true;
        setBusy(true);
        setProgress(0);
        try {
            const result = await submitOrderOnce(apiClient, storage, scope, form,
                ({ progress }) => setProgress(Math.round((progress || 0) * 100)));
            if (result.recovered) {
                cache.setQueryData(["order-submission", user?.id, result.key], result.order);
                setReference(result.key);
                setError(t("The earlier order was saved. Review it before starting another.",
                    "पिछला ऑर्डर सहेजा गया था। नया ऑर्डर देने से पहले उसे देखें।",
                    "پچھلا آرڈر محفوظ ہے۔ نیا آرڈر دینے سے پہلے اسے دیکھیں۔"));
                return;
            }
            setReference(null);
            void refreshViews(cache, "orders", user?.id);
            navigate("/account/orders/" + result.order.id, { replace: true });
        } catch (err) {
            const pending = pendingReference(storage, scope);
            setReference(pending);
            if (pending && pending === reference) void lookup.refetch();
            if (isAxiosError(err) && err.response?.data?.code === "QUOTE_CHANGED") {
                go(1);
                setError(t("Review the updated total and advance, then confirm again.",
                    "बदली हुई कुल और अग्रिम राशि की जाँच करें।", "نئی قیمت اور پیشگی رقم دوبارہ دیکھیں۔"));
                void estimate.refetch();
                return;
            }
            if (isAxiosError(err) && err.response?.data?.code === "FORM_ISSUES") {
                const data = err.response.data;
                pendingFocus.current = true;
                setIssues(data.fieldErrors);
                go(data.step === 3 ? 3 : 2);
                if (data.fieldErrors._form) setError(data.message);
                return;
            }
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
            {tr(label)}
            {required ? " *" : ""}
            <input dir={type === "tel" || type === "email" || key === "postalCode" ? "ltr" : "auto"}
                type={type}
                autoComplete={auto}
                required={required}
                id={key}
                aria-invalid={!!issues[key]}
                aria-describedby={issues[key] ? key + "-error" : undefined}
                value={contact[key] || ""}
                maxLength={courier ? undefined : key === "name" ? 120 : key === "phone" ? 32 : 254}
                onChange={(e) => setContact({ ...contact, [key]: e.target.value })}
            />
            {issues[key] && <span id={key + "-error"} role="alert">{tr(issues[key], "Check this field.")}</span>}
        </label>
    );
    const summary = (
        <div className="price-summary">
            {price && (
                <>
                    <div className="price-row">
                        <span>
                            <bdi dir="ltr">{quantity}</bdi> × <bdi dir="ltr">{formatRupees(price.unitPricePaise)}</bdi>
                        </span>
                        <span><bdi dir="ltr">{formatRupees(price.subtotalPaise)}</bdi></span>
                    </div>
                    <Charges quote={price}/>
                    {!courier&&price.feeBreakdownSnapshot?.onlineOnly&&<label><input type="checkbox" checked={offlineBalance} onChange={e=>setOfflineBalance(e.target.checked)}/>{t('Pay balance at pickup','शेष राशि दुकान पर दें','باقی رقم دکان پر ادا کریں')}</label>}
                    {price.discountPaise > 0 && (
                        <div className="price-row">
                            <span><bdi dir="ltr">{code}</bdi></span>
                            <span>−<bdi dir="ltr">{formatRupees(price.discountPaise)}</bdi></span>
                        </div>
                    )}
                    <div className="price-row">
                        <span>{courier ? tr("Home Delivery") : tr("Shop Pickup: Free (₹0)")}</span>
                        {courier && <span><bdi dir="ltr">{formatRupees(price.deliveryChargePaise)}</bdi></span>}
                    </div>
                    <p className="text-sm">
                        {price.printChoice?.label} {price.printChoice?.basis}
                    </p>
                    <p className="text-sm font-semibold">
                        {tr("Ready by")} <bdi>{localDate(price.estimatedReadyDate ?? "", locale)}</bdi>
                        {price.estimatedDeliveryDate && <> · {tr("Delivery by")} <bdi>{localDate(price.estimatedDeliveryDate, locale)}</bdi></>}
                    </p>
                    <div className="price-row">
                        <strong>{t("Total", "कुल", "کل")}</strong>
                        <strong><bdi dir="ltr">{formatRupees(price.totalPaise)}</bdi></strong>
                    </div>
                    <div className="price-row">
                        <span>{t("Balance when ready", "तैयार होने पर शेष", "تیاری پر بقایا")}</span>
                        <span><bdi dir="ltr">{formatRupees(price.balancePaise)}</bdi></span>
                    </div>
                </>
            )}
        </div>
    );
    return (
        <div className="journey" lang={locale} dir={locale === "ur" ? "rtl" : "ltr"}>
            {(params.has("designId") || params.has("designSampleId")) && (
                <p role="status">{t("This gallery sample cannot be attached. Choose a current design in the Design step.",
                    "यह नमूना नहीं जोड़ा जा सकता। डिज़ाइन चरण में उपलब्ध डिज़ाइन चुनें।",
                    "یہ نمونہ شامل نہیں کیا جا سکتا۔ ڈیزائن کے مرحلے میں دستیاب ڈیزائن منتخب کریں۔")}</p>
            )}
            {returning && (
                <p role="status">
                    {restored && step !== 1
                        ? t("Print choices restored.", "प्रिंट के विकल्प वापस मिल गए।", "پرنٹ کے انتخاب بحال ہو گئے۔")
                        : t("Please check your print choices. They may have changed or expired.",
                            "प्रिंट विकल्प जाँचें। वे बदल गए या समाप्त हो गए होंगे।", "پرنٹ کے انتخاب دیکھیں۔ یہ بدل گئے ہوں یا ان کی مدت ختم ہو گئی ہو۔")}
                    {" "}<button type="button" disabled={busy} className="underline"
                        onClick={() => navigate("/enquiry?productId=" + p.id, { replace: true, state: { catalog: back } })}>
                        {t("Start over", "फिर शुरू करें", "دوبارہ شروع کریں")}
                    </button>
                </p>
            )}
            <div className="journey-head">
                {step === 1 ? (
                    <Link to={back}>
                        <ArrowLeft className="rtl:rotate-180" size={17} /> {tr("Catalog")}</Link>
                ) : (
                    <button disabled={busy} onClick={() => go(step - 1)}>
                        <ArrowLeft className="rtl:rotate-180" size={17} /> {t("Back", "पीछे", "واپس")}
                    </button>
                )}
                <span>{t("Step " + step + " of 4", "चरण " + step + " / 4", "مرحلہ " + step + " / 4")}</span>
            </div>
            {reference && isAuthenticated && (
                <section className="panel" aria-live="polite">
                    {lookup.isFetching && <p>{t("Checking the last order…", "पिछला ऑर्डर जाँच रहे हैं…", "پچھلا آرڈر دیکھ رہے ہیں…")}</p>}
                    {lookup.isError && (
                        <button type="button" className="secondary" onClick={() => void lookup.refetch()}>
                            {t("Retry order check", "ऑर्डर फिर जाँचें", "آرڈر دوبارہ دیکھیں")}
                        </button>
                    )}
                    {lookup.data && (
                        <>
                            <p>{t("Your earlier order was saved.", "पिछला ऑर्डर सहेजा गया है।", "پچھلا آرڈر محفوظ ہے۔")}</p>
                            <Link className="primary" to={"/account/orders/" + lookup.data.id} onClick={() => {
                                forgetReference(storage, scope, reference);
                            }}>
                                {t("Open order", "ऑर्डर देखें", "آرڈر دیکھیں")} <bdi>{lookup.data.orderNumber}</bdi>
                            </Link>
                            <button type="button" className="secondary" disabled={busy || lookup.isFetching} onClick={() => {
                                if (!confirm(t("Start a separate order? The previous order will remain.",
                                    "अलग ऑर्डर शुरू करें? पिछला ऑर्डर बना रहेगा।",
                                    "الگ آرڈر شروع کریں؟ پچھلا آرڈر موجود رہے گا۔"))) return;
                                forgetReference(storage, scope, reference);
                                setReference(null);
                                setError("");
                            }}>{t("Start a separate order", "अलग ऑर्डर शुरू करें", "الگ آرڈر شروع کریں")}</button>
                        </>
                    )}
                </section>
            )}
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
            <form ref={checkoutForm} onSubmit={submit} className="checkout-grid"
                onInput={event => {
                    const key = (event.target as HTMLInputElement).id;
                    if (issues[key]) setIssues(current => {
                        const next = { ...current };
                        delete next[key];
                        return next;
                    });
                }}>
                <div className="checkout-body">
                    {step === 1 && (
                        <>
                            <ProductImage priority
                                    className="w-full aspect-[5/3] rounded-lg"
                                    src={photo}
                                    alt={localized(p.localizedName, p.name, locale)}
                            />
                            {photos.length > 1 && (
                                <div className="flex gap-2 overflow-auto py-2">
                                    {photos.map((url, i) => (
                                        <button
                                            key={url}
                                            type="button"
                                            aria-pressed={photo === url}
                                            className="shrink-0 rounded-lg p-1 border-2 aria-pressed:border-primary"
                                            onClick={() => setPhoto(url)}
                                            onKeyDown={event => {
                                                if (event.altKey || event.ctrlKey || event.metaKey) return;
                                                const step = locale === "ur" ? -1 : 1;
                                                const next = event.key === "Home" ? 0 : event.key === "End" ? photos.length - 1 :
                                                    event.key === "ArrowLeft" ? i - step : event.key === "ArrowRight" ? i + step : null;
                                                if (next === null) return;
                                                event.preventDefault();
                                                const index = (next + photos.length) % photos.length;
                                                setPhoto(photos[index]);
                                                event.currentTarget.parentElement?.querySelectorAll("button")[index]?.focus();
                                            }}
                                        >
                                            <ProductImage
                                                className="size-16 object-cover rounded"
                                                src={url}
                                                alt={localized(p.localizedName, p.name, locale) + " · " + (i + 1)}
                                            />
                                        </button>
                                    ))}
                                </div>
                            )}
                            <section>
                                <p className="eyebrow">
                                    {localized(p.category.localizedName, p.category.name, locale)}
                                </p>
                                <h1>{localized(p.localizedName, p.name, locale)}</h1>
                                <p className="mt-2">{p.sizeLabel}</p>
                                <p className="mt-2">{localized(p.localizedDescription, p.description, locale)}</p>
                            </section>
                            <section className="panel">
                                <h2>{t("Print options", "प्रिंट विकल्प", "پرنٹ کے اختیارات")}</h2>
                                <p>
                                    {!policy
                                        ? tr("Contact us to order this print.")
                                        : studioPolicy
                                          ? t(
                                                "Send us your wording for a custom design, or upload finished artwork.",
                                                "डिज़ाइन के लिए अपना विवरण दें या तैयार फ़ाइल अपलोड करें।",
                                                "ڈیزائن کے لیے متن بھیجیں یا تیار فائل اپ لوڈ کریں۔",
                                            )
                                          : hybrid
                                            ? tr("Choose a studio design or upload your own artwork.")
                                            : tr("Choose from our studio designs.")}
                                </p>
                                <label>
                                    {t("Quantity", "मात्रा", "تعداد")}
                                    <input dir="ltr"
                                        type="number"
                                        inputMode="numeric"
                                        required
                                        min={customSheet ? 1 : Math.min(...tiers.map((s) => s.minQty))}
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
                                        {tr("Stock variant")}<select value={variant} onChange={(e) => setVariant(e.target.value)}>
                                            {p.variants?.map((v) => (
                                                <option key={v.key} value={v.key}>
                                                    {v.key} · {v.available} {tr("available")}</option>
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
                                                changeSource(studioPolicy ? "studio_request" : "admin_template")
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
                                            onClick={() => changeSource("customer_artwork")}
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
                                                {tr("Design instructions and wording")}<textarea
                                                    id="designBrief" aria-invalid={!!issues.designBrief}
                                                    aria-describedby={issues.designBrief ? "designBrief-error" : undefined}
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
                                                {issues.designBrief && <span id="designBrief-error" role="alert">{tr(issues.designBrief, "Check this field.")}</span>}
                                            </label>
                                        )}
                                    </>
                                ) : needsTemplate ? (
                                    <>
                                        {templates.isLoading ? (
                                            <p>{tr("Loading designs…")}</p>
                                        ) : templates.isError ? (
                                            <button type="button" onClick={() => templates.refetch()}>
                                                {tr("Retry loading designs")}</button>
                                        ) : !templates.data?.length ? (
                                            <p>
                                                {tr("No templates available.")}{" "}
                                                {hybrid
                                                    ? tr("Upload your artwork instead.")
                                                    : tr("Please contact the studio.")}
                                            </p>
                                        ) : null}
                                        <div className="grid grid-cols-2 gap-3">
                                            {templates.data?.map((item) => (
                                                <DesignPreview key={item.id} src={item.previewUrl}
                                                    name={item.title + " · " + item.code + " · " + tr("Version") + " " + item.version}
                                                    selected={templateId === item.id}
                                                    onSelect={() => {
                                                        if (templateId !== item.id) {
                                                            setTemplateId(item.id);
                                                            setPersonal({});
                                                        }
                                                    }} />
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
                                            {tr("Upload Your Own Design / Ready File · PDF, JPG, PNG or WebP · 5 files, 20 MiB each")}<input
                                                type="file"
                                                multiple
                                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                                onChange={(e) => {
                                                    const { files: chosen, invalid } = selectArtwork(e.currentTarget.files);
                                                    replaceFiles(chosen);
                                                    if (invalid) e.currentTarget.value = "";
                                                    setError(invalid
                                                        ? tr("Select up to five non-empty PDF, JPG, PNG or WebP files, 20 MiB each.")
                                                        : "");

                                                }}
                                            />
                                        </label>
                                        {p.printSpecificationOptions?.minimumImageResolutionPx && (
                                            <p>
                                                {tr("Minimum image size")}{" "}
                                                {p.printSpecificationOptions.minimumImageResolutionPx.width} ×{" "}
                                                {p.printSpecificationOptions.minimumImageResolutionPx.height}{" "}
                                                {tr("pixels")}</p>
                                        )}
                                        {files.map((f, i) => (
                                            <LocalFile key={i} file={f} />
                                        ))}
                                    </>
                                )}
                            </section>
                            <PrintBrief issues={issues} product={p} brief={brief} set={setBrief} printReady={printReady} />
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
                                {tr("Email me occasional offers at my signed-in email. Unsubscribe anytime.")}</label>
                            {courier && (
                                <>
                                    <h2>{tr("Delivery address")}</h2>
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
                                    <bdi>{localized(p.localizedName, p.name, locale)}</bdi> · <bdi dir="ltr">{quantity}</bdi> {Number(quantity) === 1 ? tr("copy") : tr("copies")}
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
                                    {price?.printChoice && (
                                        <span className="block" dir="auto">
                                            {price.printChoice.label} · {t("Billed on", "बिल का आधार", "بل کی بنیاد")} {price.printChoice.basis}
                                        </span>
                                    )}
                                    {isRequest
                                        ? tr("Studio design request")
                                        : needsTemplate
                                          ? template?.title
                                          : files.map((f) => f.name).join(", ")}
                                </p>
                                <p>
                                    <bdi>{contact.name}</bdi> · <bdi dir="ltr">{contact.phone}</bdi> <bdi>{contact.email}</bdi>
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
                                        : tr("Collect from studio")}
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
                                {tr("By placing your order, you agree to our")}{" "}
                                <Link to="/terms" target="_blank" rel="noreferrer" className="underline">
                                    {tr("terms")}</Link>
                                {tr(". Review our")}{" "}
                                <Link to="/privacy" target="_blank" rel="noreferrer" className="underline">
                                    {tr("privacy")}</Link>
                                ,{" "}
                                <Link to="/shipping" target="_blank" rel="noreferrer" className="underline">
                                    {tr("delivery")}</Link>{" "}
                                {tr("and")}{" "}
                                <Link to="/refunds" target="_blank" rel="noreferrer" className="underline">
                                    {tr("refund policies")}</Link>
                                .
                            </p>
                            <p className="flex items-center gap-2">
                                <ShieldCheck size={20} />
                                {price?.advancePaise
                                    ? tr("Place your order here. Pay the advance securely on the order page.")
                                    : tr("No advance is due. We’ll review your design after you place the order.")}
                            </p>
                        </>
                    )}
                </div>
                <aside className="panel checkout-total" aria-live="polite">
                    <h2><bdi>{localized(p.localizedName, p.name, locale)}</bdi></h2>
                    {summary}
                    {!request.quantity && <p role="alert">{tr("Enter the number of copies.")}</p>}
                    {estimate.isFetching && <p role="status">{tr("Updating price…")}</p>}
                    {estimate.isError && !stockError && (
                        <p role="alert">
                            {tr(messageFor(estimate.error), "Could not load a price. Check your choices or retry.")}{" "}
                            <button type="button" onClick={() => estimate.refetch()}>
                                {tr("Retry")}</button>
                        </p>
                    )}
                    {step !== 1 && (stockError || estimate.isError || !request.quantity) && (
                        <button type="button" className="secondary" onClick={() => go(1)}>
                            {tr("Change quantity, delivery or coupon")}</button>
                    )}
                    {stockError && (
                        <p role="alert">
                            {startingPrint(p)
                                ? tr("Choose a smaller quantity or a different print option.")
                                : tr("This print is out of stock.")}{" "}
                            <button
                                className="underline"
                                type="button"
                                disabled={estimate.isFetching}
                                onClick={() => {
                                    void cache.invalidateQueries({ queryKey: ["catalog-product"] });
                                    void estimate.refetch();
                                }}
                            >
                                {tr("Check stock again")}</button>
                        </p>
                    )}
                    {(!policy || missingTemplate) && (
                        <p role="alert">
                            {!policy
                                ? tr("This print is currently unavailable.")
                                : tr("Studio designs are unavailable.")}{" "}
                            <Link to={back}>{tr("Choose another print")}</Link>
                        </p>
                    )}
                    {error && <p role="alert">{tr(error, "Check the form and try again.")}</p>}

                    {expired && (
                        <a
                            className="secondary"
                            href={googleSignInUrl("/enquiry")}
                            target="_blank"
                            rel="noreferrer"
                        >
                            {tr("Sign in again, then return to this tab")}</a>
                    )}
                    {busy && <progress max="100" value={progress} aria-label={tr("Order upload")} />}
                    <div className="checkout-action">
                        <span>
                            <span>
                                {t("Order total", "कुल", "کُل")}{" "}
                                <bdi className="amount">{price ? formatRupees(price.totalPaise) : "—"}</bdi>
                            </span>
                            <strong>
                                {t("Advance", "अग्रिम", "پیشگی")}{" "}
                                <bdi className="amount">{price ? formatRupees(price.advancePaise) : "—"}</bdi>
                            </strong>
                        </span>
                        {showSignIn &&
                        !expired && session !== "offline" && !isAuthenticated &&
                        !isLoading &&
                        price &&
                        !estimate.isFetching &&
                        !stockError &&
                        policy &&
                        !missingTemplate ? (
                            <button type="button" className="primary" onClick={signIn}>
                                {t("Continue with Google", "Google से आगे बढ़ें", "Google سے آگے بڑھیں")}
                            </button>
                        ) : (
                            <button
                                className="primary"
                                type="submit"
                                disabled={
                                    busy ||
                                    (step === 4 && Boolean(reference && (lookup.isFetching || lookup.isError || lookup.data))) ||
                                    expired || session === "offline" || isLoading ||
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
                                        ? tr("Saving…")
                                        : progress + "%"
                                    : step === 4
                                      ? t("Place order", "ऑर्डर दें", "آرڈر دیں")
                                      : step === 1
                                        ? t("Choose design", "डिज़ाइन चुनें", "ڈیزائن منتخب کریں")
                                        : step === 3
                                          ? t("Review order", "ऑर्डर जाँचें", "آرڈر دیکھیں")
                                          : t("Continue", "आगे बढ़ें", "آگے بڑھیں")}{" "}
                                <ArrowRight className="rtl:rotate-180" size={17} />
                            </button>
                        )}
                    </div>
                    {step===4&&user&&<button type="submit" value="cart" className="secondary" disabled={busy||!!reference}>{t('Add to cart','कार्ट में डालें','کارٹ میں ڈالیں')}</button>}
                    {user && <small>{tr("Signed in as")} <bdi dir="ltr">{user.email}</bdi></small>}
                </aside>
            </form>
            {step === 1 && <Reviews p={p} />}
        </div>
    );
}
