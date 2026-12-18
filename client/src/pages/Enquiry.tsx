import { useState, useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { apiClient } from "../lib/axios";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
    Loader2,
    CheckCircle2,
    ArrowRight,
    ArrowLeft,
    IndianRupee,
    Calculator,
    Search,
    Store,
    Truck,
    Sparkles,
    UploadCloud,
    FileText,
    Clock,
    MapPin,
    Globe2,
    Check,
    ShieldCheck,
    Tag,
    AlertCircle,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../store/useAuthStore";
import { googleSignInUrl } from "../lib/auth";
import { requiresCustomerAuthentication } from "../lib/access.js";
import {
    clearOrderDraft,
    getOrderDraftStorage,
    readOrderDraft,
    saveOrderDraft,
} from "../lib/orderDraft.js";
import type { OrderDraft } from "../lib/orderDraft.js";
import { FormSchemaRenderer } from "../components/forms/FormSchemaRenderer.js";
import {
    DirectionalInput,
    DirectionalTextarea,
} from "../components/forms/DirectionalInput";
import { ProductImage } from "../components/catalog/ProductImage";
import {
    formatRupees,
    getStorefrontContent,
    type CatalogFormField,
} from "../lib/catalog";
import { offerSummary } from "../lib/catalogPresentation";

// Interface for Product API response
interface Product {
    id: string;
    slug: string;
    name: string;
    imageUrl?: string;
    designSourcePolicy?: "admin_template_only" | "template_or_customer_artwork";
    printSpecificationOptions?: {
        dimensions: Array<{ label: string; width: number; height: number; unit: "mm" | "cm" | "in" }>;
        paperGsmOptions: number[];
        finishes: string[];
        bleedOptionsMm: number[];
        minimumImageResolutionPx?: { width: number; height: number };
    };
    category: {
        id: string;
        slug: string;
        name: string;
        printFamily?: "card" | "poster_banner" | "custom_print" | "unclassified";
        designSourcePolicy?: "admin_template_only" | "template_or_customer_artwork";
        formSchemaVersion: number;
        formSchema: CatalogFormField[];
    };
}
interface ProductTemplate {
    id: string;
    title: string;
    code: string;
    version: number;
    previewUrl: string;
    personalizationFields: Array<{ key: string; label: string; required: boolean }>;
}
type DesignSource = "admin_template" | "customer_artwork";

type PrintType = "Wedding Card" | "Poster/Banner" | "General";

function printTypeForProduct(product?: Product): PrintType {
    const category =
        `${product?.category.slug ?? ""} ${product?.category.name ?? ""} ${product?.name ?? ""}`.toLocaleLowerCase();
    if (/wedding|shaadi|shadi|nikah|invitation/.test(category))
        return "Wedding Card";
    if (/poster|pamphlet|banner|flex/.test(category)) return "Poster/Banner";
    return "General";
}

// Type for the pricing snapshot returned from the backend
interface PricingSnapshot {
    unitPrice: number;
    subtotal: number;
    discount: number;
    deliveryCharge: number;
    platformFee: number;
    totalPayable: number;
    advanceRequired: number;
}

function priceInRupees(value: any): PricingSnapshot {
    return {
        unitPrice: value.unitPricePaise / 100,
        subtotal: value.subtotalPaise / 100,
        discount: value.discountPaise / 100,
        deliveryCharge: value.deliveryChargePaise / 100,
        platformFee: value.platformFeePaise / 100,
        totalPayable: value.totalPaise / 100,
        advanceRequired: value.advancePaise / 100,
    };
}

interface EnquiryFormValues {
    // Step 1: Product & Pricing
    type: string;
    productId: string;
    quantity: number;
    deliveryMode: string;
    offerCode?: string;
    shippingAddress?: {
        addressLine1: string;
        addressLine2?: string;
        city: string;
        state?: string;
        postalCode: string;
        country?: string;
    };

    // Wedding card options
    printBrideName: boolean;

    // Groom details
    groomName?: string;
    groomFather?: string;

    // Bride details
    brideName?: string;
    brideFather?: string;

    // Event details
    eventDate?: string;
    eventTime?: string;
    eventType?: string;
    venue?: string;
    rsvpWording?: string;
    programBaratTime?: string;
    programNikahTime?: string;
    programRukhsatiTime?: string;
    programWalimaTime?: string;
    relativesNames?: string;
    additionalContent?: string;

    // Poster / General printing
    mainHeading?: string;
    textContent?: string;
    posterSize?: string;

    // Customer details
    customerName: string;
    phone: string;
    email?: string;

    // File uploads
    attachments?: FileList;
}

const quantityPresets = [50, 100, 200, 300, 500, 1000];

export const Enquiry = () => {
    const [searchParams] = useSearchParams();
    const selectedProductFromLink = searchParams.get("productId") ?? "";
    const [restoredDraft] = useState<OrderDraft | null>(() =>
        readOrderDraft(getOrderDraftStorage()),
    );
    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [isCalculating, setIsCalculating] = useState(false);
    const [isApplyingOffer, setIsApplyingOffer] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [designSource, setDesignSource] = useState<DesignSource>("admin_template");
    const [designTemplateId, setDesignTemplateId] = useState("");
    const [templatePersonalizationData, setTemplatePersonalizationData] = useState<Record<string, string>>({});
    const [printSpecifications, setPrintSpecifications] = useState({
        dimensionLabel: "",
        paperGsm: "",
        finish: "",
        bleedMm: "",
        marginNotes: "",
    });

    // Base estimate keyed by (productId|quantity|deliveryMode) so coupon errors never wipe the full price
    const [baseEstimateState, setBaseEstimateState] = useState<{
        key: string;
        pricing: PricingSnapshot | null;
        error: string | null;
    }>({ key: "", pricing: null, error: null });

    // Discounted estimate & inline field error keyed by (baseKey|couponCode)
    const [offerEstimateState, setOfferEstimateState] = useState<{
        key: string;
        couponCode: string;
        pricing: PricingSnapshot | null;
        error: string | null;
    }>({ key: "", couponCode: "", pricing: null, error: null });

    const [successToken, setSuccessToken] = useState<string | null>(null);
    const [customFieldValues, setCustomFieldValues] = useState<
        Record<string, unknown>
    >({});
    const [textDirections, setTextDirections] = useState<
        Record<string, "auto" | "ltr" | "rtl">
    >({});
    const directionFor = (key: string) => textDirections[key] ?? "auto";
    const [needsSignIn, setNeedsSignIn] = useState(false);
    const [expiredSignIn, setExpiredSignIn] = useState(false);
    const [draftStorageError, setDraftStorageError] = useState(false);
    const [isRestoringDraft, setIsRestoringDraft] = useState(false);
    const [draftWasRestored, setDraftWasRestored] = useState(false);

    // Visual product browser filter state (UI-only, preserves productId form state)
    const [productSearch, setProductSearch] = useState("");
    const [selectedCategoryFilter, setSelectedCategoryFilter] =
        useState<string>("all");

    const { isAuthenticated, isLoading: isAuthLoading } = useAuthStore();

    const { register, handleSubmit, control, setValue, getValues, reset } =
        useForm<EnquiryFormValues>({
            defaultValues: {
                type: restoredDraft?.type ?? "Wedding Card",
                productId: restoredDraft?.productId || selectedProductFromLink,
                quantity: restoredDraft?.quantity ?? 100,
                deliveryMode: restoredDraft?.deliveryMode ?? "Pickup",
                shippingAddress: {
                    addressLine1: "",
                    addressLine2: "",
                    city: "",
                    state: "",
                    postalCode: "",
                    country: "India",
                },
                printBrideName: false,

                offerCode: restoredDraft?.offerCode ?? "",

                groomName: "",
                groomFather: "",
                brideName: "",
                brideFather: "",
                eventDate: "",
                eventTime: "",
                eventType: "Nikah",
                venue: "",
                rsvpWording: "Muntazir",
                programBaratTime: "",
                programNikahTime: "",
                programRukhsatiTime: "",
                programWalimaTime: "",
                relativesNames: "",
                additionalContent: "",

                mainHeading: "",
                textContent: "",
                posterSize: "Small Handbill (Notebook Size / A5)",

                customerName: "",
                phone: "",
                email: "",
            },
        });

    // Watch fields to trigger UI changes
    const printBrideName = useWatch({ control, name: "printBrideName" });
    const eventType = useWatch({ control, name: "eventType" });
    const quantity = useWatch({ control, name: "quantity" });
    const deliveryMode = useWatch({ control, name: "deliveryMode" });
    const productId = useWatch({ control, name: "productId" });
    const offerCode = useWatch({ control, name: "offerCode" });
    const attachments = useWatch({ control, name: "attachments" });

    // Derive active base estimate, discounted estimate, and field-level offer error
    const normalizedOfferCode = (offerCode ?? "").trim().toUpperCase();
    const baseInputKey = `${productId}|${quantity}|${deliveryMode}`;
    const offerInputKey = `${baseInputKey}|${normalizedOfferCode}`;

    const activeBasePricing =
        baseEstimateState.key === baseInputKey
            ? baseEstimateState.pricing
            : null;
    const priceError =
        baseEstimateState.key === baseInputKey ? baseEstimateState.error : null;

    const activeOfferPricing =
        Boolean(normalizedOfferCode) && offerEstimateState.key === offerInputKey
            ? offerEstimateState.pricing
            : null;
    const offerError =
        Boolean(normalizedOfferCode) && offerEstimateState.key === offerInputKey
            ? offerEstimateState.error
            : null;

    // Show discounted price when a valid offer is applied; otherwise show full base price
    const pricingDetails = activeOfferPricing ?? activeBasePricing;
    const appliedCouponCode =
        activeOfferPricing && activeOfferPricing.discount > 0
            ? offerEstimateState.couponCode
            : "";
    const isOfferApplied = Boolean(appliedCouponCode);

    // 1. DYNAMIC API FETCH
    const {
        data: products,
        isLoading: isLoadingProducts,
        isError: isProductsError,
    } = useQuery({
        queryKey: ["products"],
        queryFn: async () => {
            const res = await apiClient.get("/v1/catalog/products");
            return res.data.data as Product[];
        },
    });

    const { data: storefrontContent } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60_000,
    });

    const sortedActiveOffers = useMemo(() => {
        const offers = storefrontContent?.offers ?? [];
        return [...offers].sort((a: any, b: any) => {
            const valA =
                a.discountPercent ??
                a.percentage ??
                (a.discountPaise ?? a.amountPaise ?? 0) / 100;
            const valB =
                b.discountPercent ??
                b.percentage ??
                (b.discountPaise ?? b.amountPaise ?? 0) / 100;
            return valB - valA;
        });
    }, [storefrontContent?.offers]);

    const selectedProduct = products?.find(
        (product) => product.id === productId,
    );
    const templatesQuery = useQuery({
        queryKey: ["catalog-product-templates", productId],
        enabled: Boolean(productId),
        queryFn: async () => {
            const response = await apiClient.get(
                `/v1/catalog/products/${encodeURIComponent(productId)}/templates`,
            );
            return response.data.data as ProductTemplate[];
        },
        staleTime: 60_000,
    });
    const selectedTemplate = templatesQuery.data?.find((template) => template.id === designTemplateId);
    const effectiveDesignPolicy = selectedProduct?.designSourcePolicy ?? selectedProduct?.category.designSourcePolicy;
    const trimmedOfferCode = (offerCode ?? "").trim();
    const selectedType = printTypeForProduct(selectedProduct);
    const customFormFields = selectedProduct?.category.formSchema ?? [];

    // Derive category tabs and filtered products for visual picker
    const availableCategories = useMemo(() => {
        if (!products) return [];
        const map = new Map<string, string>();
        products.forEach((p) => {
            if (p.category?.slug && p.category?.name) {
                map.set(p.category.slug, p.category.name);
            }
        });
        return Array.from(map.entries()).map(([slug, name]) => ({
            slug,
            name,
        }));
    }, [products]);

    const filteredProducts = useMemo(() => {
        if (!products) return [];
        const q = productSearch.trim().toLocaleLowerCase();
        return products.filter((p) => {
            const matchesCategory =
                selectedCategoryFilter === "all" ||
                p.category.slug === selectedCategoryFilter;
            const matchesQuery =
                !q ||
                p.name.toLocaleLowerCase().includes(q) ||
                p.category.name.toLocaleLowerCase().includes(q);
            return matchesCategory && matchesQuery;
        });
    }, [products, productSearch, selectedCategoryFilter]);

    // Calculate full base price (and re-apply coupon only if already validly applied)
    const calculatePrice = async () => {
        const vals = getValues();
        const currentBaseKey = `${vals.productId}|${vals.quantity}|${vals.deliveryMode}`;
        const currentCoupon = (vals.offerCode ?? "").trim().toUpperCase();
        const currentOfferKey = `${currentBaseKey}|${currentCoupon}`;

        if (!vals.productId || !vals.quantity || !selectedProduct) {
            setBaseEstimateState({
                key: currentBaseKey,
                pricing: null,
                error: "Choose an available product and enter a valid quantity before calculating your estimate.",
            });
            return;
        }

        setIsCalculating(true);
        setBaseEstimateState((prev) => ({ ...prev, error: null }));

        try {
            // Always fetch the full base estimate first so full price is guaranteed
            const baseRes = await apiClient.post("/v1/orders/estimate", {
                productId: vals.productId,
                quantity: vals.quantity,
                fulfillmentMode:
                    vals.deliveryMode === "Delivery" ? "courier" : "pickup",
            });
            const baseSnapshot = priceInRupees(baseRes.data.data);
            setBaseEstimateState({
                key: currentBaseKey,
                pricing: baseSnapshot,
                error: null,
            });

            // If user had a valid coupon applied or entered, try applying it silently without failing the base estimate
            if (currentCoupon) {
                try {
                    const offerRes = await apiClient.post(
                        "/v1/orders/estimate",
                        {
                            productId: vals.productId,
                            quantity: vals.quantity,
                            fulfillmentMode:
                                vals.deliveryMode === "Delivery"
                                    ? "courier"
                                    : "pickup",
                            couponCode: currentCoupon,
                        },
                    );
                    const offerSnapshot = priceInRupees(offerRes.data.data);
                    if (offerSnapshot.discount > 0) {
                        setOfferEstimateState({
                            key: currentOfferKey,
                            couponCode: currentCoupon,
                            pricing: offerSnapshot,
                            error: null,
                        });
                    } else {
                        setOfferEstimateState({
                            key: currentOfferKey,
                            couponCode: "",
                            pricing: null,
                            error: "This offer code does not apply to your current order.",
                        });
                    }
                } catch (couponErr: any) {
                    setOfferEstimateState({
                        key: currentOfferKey,
                        couponCode: "",
                        pricing: null,
                        error:
                            couponErr.response?.data?.message ||
                            "Invalid or expired offer code.",
                    });
                }
            }
        } catch (error: any) {
            setBaseEstimateState({
                key: currentBaseKey,
                pricing: null,
                error:
                    error.response?.data?.message ||
                    "Failed to calculate price.",
            });
        } finally {
            setIsCalculating(false);
        }
    };

    // Apply & validate an offer code; displays error directly inside the offer field if invalid/expired
    const applyCouponCode = async (overrideCode?: string) => {
        const vals = getValues();
        const cleanCode = (
            overrideCode !== undefined ? overrideCode : (vals.offerCode ?? "")
        )
            .trim()
            .toUpperCase();

        if (overrideCode !== undefined) {
            setValue("offerCode", cleanCode, { shouldDirty: true });
        }

        const currentBaseKey = `${vals.productId}|${vals.quantity}|${vals.deliveryMode}`;
        const currentOfferKey = `${currentBaseKey}|${cleanCode}`;

        if (!cleanCode) {
            setOfferEstimateState({
                key: currentOfferKey,
                couponCode: "",
                pricing: null,
                error: "Enter an offer code to apply.",
            });
            return;
        }

        if (!vals.productId || !vals.quantity || !selectedProduct) {
            setOfferEstimateState({
                key: currentOfferKey,
                couponCode: "",
                pricing: null,
                error: "Select a print design and quantity first before applying an offer.",
            });
            return;
        }

        setIsApplyingOffer(true);
        setOfferEstimateState((prev) => ({
            ...prev,
            key: currentOfferKey,
            error: null,
        }));

        try {
            // Ensure we also have the full base estimate ready so removing the offer falls back cleanly
            if (baseEstimateState.key !== currentBaseKey) {
                const baseRes = await apiClient.post("/v1/orders/estimate", {
                    productId: vals.productId,
                    quantity: vals.quantity,
                    fulfillmentMode:
                        vals.deliveryMode === "Delivery" ? "courier" : "pickup",
                });
                setBaseEstimateState({
                    key: currentBaseKey,
                    pricing: priceInRupees(baseRes.data.data),
                    error: null,
                });
            }

            const res = await apiClient.post("/v1/orders/estimate", {
                productId: vals.productId,
                quantity: vals.quantity,
                fulfillmentMode:
                    vals.deliveryMode === "Delivery" ? "courier" : "pickup",
                couponCode: cleanCode,
            });
            const snapshot = priceInRupees(res.data.data);

            if (snapshot.discount <= 0) {
                setOfferEstimateState({
                    key: currentOfferKey,
                    couponCode: "",
                    pricing: null,
                    error: "This offer code is not applicable to the selected quantity or design.",
                });
                return;
            }

            setOfferEstimateState({
                key: currentOfferKey,
                couponCode: cleanCode,
                pricing: snapshot,
                error: null,
            });
        } catch (error: any) {
            setOfferEstimateState({
                key: currentOfferKey,
                couponCode: "",
                pricing: null,
                error:
                    error.response?.data?.message ||
                    "Invalid or expired offer code.",
            });
        } finally {
            setIsApplyingOffer(false);
        }
    };

    const clearOfferCode = () => {
        setValue("offerCode", "", { shouldDirty: true });
        setOfferEstimateState({
            key: "",
            couponCode: "",
            pricing: null,
            error: null,
        });
    };

    useEffect(() => {
        if (!restoredDraft?.resumeToDetails || isAuthLoading) return;
        if (!isAuthenticated) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setNeedsSignIn(true);
            return;
        }

        let isCurrent = true;
        const restoredCoupon = (restoredDraft.offerCode ?? "")
            .trim()
            .toUpperCase();
        const restoredBaseKey = `${restoredDraft.productId}|${restoredDraft.quantity}|${restoredDraft.deliveryMode}`;
        const restoredOfferKey = `${restoredBaseKey}|${restoredCoupon}`;

        setIsRestoringDraft(true);
        apiClient
            .post("/v1/orders/estimate", {
                productId: restoredDraft.productId,
                quantity: restoredDraft.quantity,
                fulfillmentMode:
                    restoredDraft.deliveryMode === "Delivery"
                        ? "courier"
                        : "pickup",
                couponCode: restoredCoupon || undefined,
            })
            .then((res) => {
                if (!isCurrent) return;
                const snapshot = priceInRupees(res.data.data);
                setBaseEstimateState({
                    key: restoredBaseKey,
                    pricing: snapshot,
                    error: null,
                });
                if (restoredCoupon && snapshot.discount > 0) {
                    setOfferEstimateState({
                        key: restoredOfferKey,
                        couponCode: restoredCoupon,
                        pricing: snapshot,
                        error: null,
                    });
                }
                setStep(2);
                setDraftWasRestored(true);
                setNeedsSignIn(false);
                clearOrderDraft(getOrderDraftStorage());
            })
            .catch((error: any) => {
                if (!isCurrent) return;
                setBaseEstimateState({
                    key: restoredBaseKey,
                    pricing: null,
                    error:
                        error.response?.data?.message ||
                        "Please review your product selection and calculate the price again.",
                });
            })
            .finally(() => {
                if (isCurrent) setIsRestoringDraft(false);
            });

        return () => {
            isCurrent = false;
        };
    }, [restoredDraft, isAuthLoading, isAuthenticated]);

    useEffect(() => {
        if (
            !isAuthLoading &&
            !isAuthenticated &&
            restoredDraft?.resumeToDetails
        ) {
            setNeedsSignIn(true);
        }
    }, [restoredDraft, isAuthLoading, isAuthenticated]);

    const proceedToDetails = () => {
        setDraftStorageError(false);
        setExpiredSignIn(false);
        const draftPayload = {
            ...getValues(),
            offerCode: appliedCouponCode || "",
        };
        if (requiresCustomerAuthentication("customize", isAuthenticated)) {
            const saved = saveOrderDraft(
                getOrderDraftStorage(),
                draftPayload,
                true,
            );
            setDraftStorageError(!saved);
            setNeedsSignIn(true);
            return;
        }

        setNeedsSignIn(false);
        setStep(2);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const onSubmit = async (data: any) => {
        if (requiresCustomerAuthentication("submit", isAuthenticated)) {
            saveOrderDraft(
                getOrderDraftStorage(),
                { ...data, offerCode: appliedCouponCode || "" },
                true,
            );
            setExpiredSignIn(true);
            setNeedsSignIn(true);
            return;
        }

        setIsSubmitting(true);
        try {
            const formData = new FormData();

            // Top level fields
            formData.append("contactName", data.customerName);
            formData.append("phone", data.phone);
            formData.append("email", data.email || "");
            formData.append("printType", printTypeForProduct(selectedProduct));
            formData.append("productId", data.productId);
            formData.append("quantity", data.quantity);
            formData.append(
                "fulfillmentMode",
                data.deliveryMode === "Delivery" ? "courier" : "pickup",
            );
            if (data.deliveryMode === "Delivery")
                formData.append(
                    "shippingAddress",
                    JSON.stringify({
                        ...data.shippingAddress,
                        recipientName: data.customerName,
                        phone: data.phone,
                        country: data.shippingAddress?.country || "India",
                    }),
                );
            if (appliedCouponCode) {
                formData.append("couponCode", appliedCouponCode);
            }

            // Group content fields securely into JSON
            const { attachments, ...dynamicContent } = data;

            const curatedContent =
                printTypeForProduct(selectedProduct) === "Wedding Card"
                    ? (({
                          eventType,
                          groomName,
                          groomFather,
                          printBrideName,
                          brideName,
                          brideFather,
                          eventDate,
                          eventTime,
                          venue,
                          rsvpWording,
                          programBaratTime,
                          programNikahTime,
                          programRukhsatiTime,
                          programWalimaTime,
                          relativesNames,
                          additionalContent,
                      }) => ({
                          eventType,
                          groomName,
                          groomFather,
                          printBrideName,
                          brideName,
                          brideFather,
                          eventDate,
                          eventTime,
                          venue,
                          rsvpWording,
                          programBaratTime,
                          programNikahTime,
                          programRukhsatiTime,
                          programWalimaTime,
                          relativesNames,
                          additionalContent,
                      }))(dynamicContent)
                    : printTypeForProduct(selectedProduct) === "Poster/Banner"
                      ? (({ posterSize, mainHeading, textContent }) => ({
                            posterSize,
                            mainHeading,
                            textContent,
                        }))(dynamicContent)
                      : {};
            formData.append(
                "customizationData",
                JSON.stringify({
                    ...curatedContent,
                    categoryFields: customFieldValues,
                    textDirections,
                }),
            );
            formData.append(
                "formSchemaVersion",
                String(selectedProduct?.category.formSchemaVersion ?? 1),
            );
            if (!effectiveDesignPolicy) {
                throw new Error("This product is not yet available for online design selection.");
            }
            if (effectiveDesignPolicy === "admin_template_only" && designSource !== "admin_template") {
                throw new Error("This product accepts admin-provided templates only.");
            }
            if (designSource === "admin_template" && !designTemplateId) {
                throw new Error("Choose an available admin template.");
            }
            if (designSource === "customer_artwork" && (!attachments || attachments.length === 0)) {
                throw new Error("Choose at least one print-ready artwork file.");
            }
            formData.append("designSelection", JSON.stringify({
                source: designSource,
                ...(designSource === "admin_template" ? {
                    templateId: designTemplateId,
                    personalizationData: templatePersonalizationData,
                } : {}),
            }));
            formData.append("printSpecifications", JSON.stringify(printSpecifications));

            if (designSource === "customer_artwork" && attachments && attachments.length > 0) {
                for (let i = 0; i < attachments.length; i++) {
                    formData.append("attachments", attachments[i]);
                }
            }

            const res = await apiClient.post("/v1/orders", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            setSuccessToken(res.data.data.id);
            setStep(3);
            clearOrderDraft(getOrderDraftStorage());
            reset();
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (error) {
            const status = (error as { response?: { status?: number } })
                ?.response?.status;
            if (status === 401) {
                saveOrderDraft(
                    getOrderDraftStorage(),
                    { ...data, offerCode: appliedCouponCode || "" },
                    true,
                );
                setExpiredSignIn(true);
                setNeedsSignIn(true);
            } else {
                console.error("Submission failed", error);
                const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
                alert(message || (error instanceof Error ? error.message : "Failed to submit order. Please try again."));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    // STEP 3: CONFIRMATION RECEIPT
    if (step === 3 && successToken) {
        return (
            <main className="min-h-[75vh] bg-[#fbf8f2] px-4 py-12 sm:py-20">
                <section className="relative mx-auto max-w-xl overflow-hidden rounded-3xl border border-[#e5dace] bg-white p-7 text-center shadow-[0_24px_60px_-15px_rgba(41,35,31,0.12)] sm:p-11">
                    <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#7c2638] via-[#d7ba8b] to-[#47734d]"
                    />
                    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#cde0cb] bg-[#edf6ec] text-[#3d6b43] shadow-xs">
                        <CheckCircle2 className="h-8 w-8" />
                    </span>
                    <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                        Al-Falah Art · Order Registered
                    </p>
                    <h1 className="mt-2 font-serif text-3xl text-[#241e1a] sm:text-4xl">
                        Your request is in
                    </h1>
                    <p className="mt-3 text-sm leading-6 text-[#6c6156]">
                        We’ve saved your print brief. Open your order page to
                        review the advance payment and follow design proofs.
                    </p>
                    <div className="my-7 rounded-2xl border border-[#e6dcd0] bg-[#fbf8f2] p-5 text-left">
                        <div className="flex items-center justify-between">
                            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#8c624a]">
                                Reference Order ID
                            </p>
                            <span className="rounded-full bg-[#e9f2e8] px-2.5 py-0.5 text-[10px] font-semibold text-[#3d6b43]">
                                Saved
                            </span>
                        </div>
                        <p className="mt-2 break-all font-mono text-base font-semibold text-[#241e1a] sm:text-lg">
                            {successToken}
                        </p>
                    </div>
                    <Link
                        to={`/account/orders/${successToken}`}
                        className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                    >
                        <span>Open order & payment details</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                    <p className="mt-4 text-xs leading-5 text-[#8a7d70]">
                        Your digital proof, payment status, and pickup or
                        delivery updates will appear on this order page.
                    </p>
                </section>
            </main>
        );
    }

    const selectedFilesCount = attachments?.length ?? 0;

    return (
        <main className="min-h-[75vh] bg-[#fbf8f2] text-[#29231f]">
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
                {/* Page Header */}
                <header className="mb-8 flex flex-col gap-4 border-b border-[#e6dcd0] pb-6 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                            Custom Print Studio
                        </p>
                        <h1 className="mt-1.5 font-serif text-3xl tracking-tight text-[#241e1a] sm:text-5xl">
                            Request a quote
                        </h1>
                        <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[#6c6156]">
                            Browse designs visually, set your quantity for an
                            instant estimate, and share your print wording.
                        </p>
                    </div>
                    <Link
                        to="/catalog"
                        className="group inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#dfd2c3] bg-white px-4 py-2 text-xs font-semibold text-[#7c2638] shadow-2xs transition hover:border-[#b99f84] hover:bg-[#fdfaf5] sm:text-sm"
                    >
                        <span>Full catalog</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </header>

                {/* Step Progress Stepper */}
                <nav
                    aria-label="Quote request steps"
                    className="mb-7 grid grid-cols-2 overflow-hidden rounded-2xl border border-[#e5dace] bg-white shadow-2xs"
                >
                    {[
                        {
                            number: 1,
                            title: "Select design & quantity",
                            subtitle: "Visual picker & live estimate",
                        },
                        {
                            number: 2,
                            title: "Print wording & contact",
                            subtitle: "Multilingual details & files",
                        },
                    ].map(({ number, title, subtitle }) => {
                        const isActive = step === number;
                        const isDone = step > number;
                        return (
                            <div
                                key={number}
                                aria-current={isActive ? "step" : undefined}
                                className={`relative flex items-center gap-3.5 p-4 transition-colors sm:px-6 ${
                                    isActive ? "bg-[#f7f1e7]" : "bg-white"
                                } ${number === 1 ? "border-r border-[#e5dace]" : ""}`}
                            >
                                {isActive && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-0 bottom-0 h-0.5 bg-[#7c2638]"
                                    />
                                )}
                                <span
                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                                        isActive || isDone
                                            ? "bg-[#7c2638] text-white shadow-xs"
                                            : "bg-[#eee8df] text-[#766a5e]"
                                    }`}
                                >
                                    {isDone ? (
                                        <CheckCircle2 className="h-5 w-5" />
                                    ) : (
                                        number
                                    )}
                                </span>
                                <span className="min-w-0">
                                    <strong
                                        className={`block truncate text-sm ${
                                            isActive
                                                ? "text-[#7c2638]"
                                                : "text-[#3d342d]"
                                        }`}
                                    >
                                        {title}
                                    </strong>
                                    <span className="hidden text-xs text-[#8a7d70] sm:block">
                                        {subtitle}
                                    </span>
                                </span>
                            </div>
                        );
                    })}
                </nav>

                {draftWasRestored && (
                    <p
                        role="status"
                        className="mb-6 flex items-center gap-2.5 rounded-2xl border border-[#cbdcc8] bg-[#edf5eb] p-4 text-sm text-[#365c3a]"
                    >
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                            Your product and quantity were restored. Add the
                            remaining order details below.
                        </span>
                    </p>
                )}

                {needsSignIn && (
                    <section
                        role="status"
                        className="mb-6 space-y-3 rounded-2xl border border-[#e5d4ac] bg-[#fff9e9] p-5 text-sm text-[#57452b] shadow-sm"
                    >
                        <p className="font-semibold text-[#3f311d]">
                            Sign in with Google to continue your quote.
                        </p>
                        {expiredSignIn ? (
                            <p className="leading-relaxed">
                                Keep this page open so your typed details and
                                selected files stay in this tab. Sign in in a
                                new tab, then return here and submit again.
                            </p>
                        ) : (
                            <p className="leading-relaxed">
                                We’ll restore your product, quantity, delivery
                                choice, and offer code after sign-in. Add your
                                event details, address, and files once you
                                return.
                            </p>
                        )}
                        {draftStorageError && !expiredSignIn && (
                            <p className="text-xs text-[#8c5a2b]">
                                This browser could not save the selection. You
                                can still sign in, then choose the product
                                again.
                            </p>
                        )}
                        <a
                            href={googleSignInUrl("/enquiry")}
                            target={expiredSignIn ? "_blank" : undefined}
                            rel={expiredSignIn ? "noreferrer" : undefined}
                            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-6 py-2.5 font-semibold text-white shadow-xs transition hover:bg-[#64202f]"
                        >
                            Continue with Google
                        </a>
                    </section>
                )}

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                    {/* =========================================================
                        STEP 1: VISUAL PRODUCT PICKER & LIVE ESTIMATE WORKSPACE
                       ========================================================= */}
                    {step === 1 && (
                        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1.45fr_0.95fr] lg:items-start">
                            {/* Left Column: Visual Product Browser & Configuration */}
                            <div className="space-y-6">
                                {/* 1A. Visual Product Gallery Picker */}
                                <section className="rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <div className="flex flex-col gap-4 border-b border-[#efe7dc] pb-5 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">
                                                01 · Design Selection
                                            </p>
                                            <h2 className="mt-1 font-serif text-2xl text-[#241e1a]">
                                                Choose a print design *
                                            </h2>
                                        </div>

                                        {/* Quick Search Input */}
                                        <div className="relative w-full sm:w-60">
                                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9c8e80]" />
                                            <Input
                                                type="search"
                                                value={productSearch}
                                                onChange={(e) =>
                                                    setProductSearch(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Search designs…"
                                                aria-label="Search print designs"
                                                className="h-10 rounded-full border-[#dfd2c3] bg-[#fbf8f2] pl-9 text-sm focus-visible:border-[#7c2638] focus-visible:bg-white focus-visible:ring-[#7c2638]/20"
                                            />
                                        </div>
                                    </div>

                                    {/* Category Filter Pills */}
                                    {availableCategories.length > 1 && (
                                        <div
                                            role="tablist"
                                            aria-label="Filter designs by category"
                                            className="mt-4 flex flex-wrap gap-1.5"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedCategoryFilter(
                                                        "all",
                                                    )
                                                }
                                                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                                    selectedCategoryFilter ===
                                                    "all"
                                                        ? "bg-[#7c2638] text-white shadow-2xs"
                                                        : "bg-[#f5efe6] text-[#5c5248] hover:bg-[#ebe1d3]"
                                                }`}
                                            >
                                                All ({products?.length ?? 0})
                                            </button>
                                            {availableCategories.map((cat) => (
                                                <button
                                                    key={cat.slug}
                                                    type="button"
                                                    onClick={() =>
                                                        setSelectedCategoryFilter(
                                                            cat.slug,
                                                        )
                                                    }
                                                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                                                        selectedCategoryFilter ===
                                                        cat.slug
                                                            ? "bg-[#7c2638] text-white shadow-2xs"
                                                            : "bg-[#f5efe6] text-[#5c5248] hover:bg-[#ebe1d3]"
                                                    }`}
                                                >
                                                    {cat.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    {/* Visual Grid of Products */}
                                    {isLoadingProducts ? (
                                        <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                                            {[...Array(6)].map((_, i) => (
                                                <div
                                                    key={i}
                                                    className="animate-pulse rounded-2xl border border-[#efe7dc] bg-[#fbf8f2] p-2.5"
                                                >
                                                    <div className="aspect-[4/3] w-full rounded-xl bg-[#ebe2d5]" />
                                                    <div className="mt-2.5 h-3 w-1/2 rounded bg-[#e5dacb]" />
                                                    <div className="mt-1.5 h-4 w-4/5 rounded bg-[#dfd3c2]" />
                                                </div>
                                            ))}
                                        </div>
                                    ) : isProductsError ? (
                                        <p
                                            role="alert"
                                            className="mt-5 rounded-xl bg-[#fff0ee] p-4 text-xs font-medium text-[#9b293b]"
                                        >
                                            Products could not be loaded.
                                            Refresh the page before requesting a
                                            quote.
                                        </p>
                                    ) : filteredProducts.length === 0 ? (
                                        <div className="mt-5 rounded-2xl border border-dashed border-[#d8cbbd] bg-[#fbf8f2] p-8 text-center">
                                            <p className="text-sm font-medium text-[#4d433a]">
                                                No designs match your filter
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setProductSearch("");
                                                    setSelectedCategoryFilter(
                                                        "all",
                                                    );
                                                }}
                                                className="mt-2 text-xs font-semibold text-[#7c2638] hover:underline"
                                            >
                                                Reset filters
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="mt-5 grid max-h-[28rem] grid-cols-2 gap-3.5 overflow-y-auto pr-1 sm:grid-cols-3">
                                            {filteredProducts.map((p) => {
                                                const isSelected =
                                                    p.id === productId;
                                                return (
                                                    <button
                                                        key={p.id}
                                                        type="button"
                                                        aria-pressed={
                                                            isSelected
                                                        }
                                                        onClick={() => {
                                                            setValue(
                                                                "productId",
                                                                p.id,
                                                            );
                                                            setCustomFieldValues(
                                                                {},
                                                            );
                                                            setDesignSource("admin_template");
                                                            setDesignTemplateId("");
                                                            setTemplatePersonalizationData({});
                                                            setPrintSpecifications({
                                                                dimensionLabel: "",
                                                                paperGsm: "",
                                                                finish: "",
                                                                bleedMm: "",
                                                                marginNotes: "",
                                                            });
                                                            setValue("attachments", undefined);
                                                        }}
                                                        className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7c2638] ${
                                                            isSelected
                                                                ? "border-[#7c2638] bg-[#fdf8f5] ring-2 ring-[#7c2638]/25 shadow-sm"
                                                                : "border-[#e6dcd0] bg-white hover:border-[#b98f71] hover:shadow-md"
                                                        }`}
                                                    >
                                                        {/* Selected Check Badge */}
                                                        <span
                                                            className={`absolute right-2.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border transition-all ${
                                                                isSelected
                                                                    ? "scale-100 border-[#7c2638] bg-[#7c2638] text-white shadow-xs"
                                                                    : "scale-90 border-white/70 bg-black/25 text-transparent opacity-0 group-hover:opacity-100"
                                                            }`}
                                                        >
                                                            <Check className="h-3.5 w-3.5" />
                                                        </span>

                                                        <div className="aspect-[4/3] w-full overflow-hidden bg-[#f5efe6]">
                                                            <ProductImage
                                                                src={p.imageUrl}
                                                                alt={p.name}
                                                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                            />
                                                        </div>

                                                        <div className="flex flex-1 flex-col justify-between p-3">
                                                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8c624a]">
                                                                {
                                                                    p.category
                                                                        .name
                                                                }
                                                            </span>
                                                            <span
                                                                className={`mt-1 line-clamp-2 font-serif text-sm leading-snug ${
                                                                    isSelected
                                                                        ? "font-semibold text-[#7c2638]"
                                                                        : "text-[#241e1a]"
                                                                }`}
                                                            >
                                                                {p.name}
                                                            </span>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </section>

                                {/* 1B. Quantity, Fulfillment & Offers */}
                                <section className="space-y-6 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <div className="border-b border-[#efe7dc] pb-4">
                                        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">
                                            02 · Print Run & Delivery
                                        </p>
                                        <h2 className="mt-1 font-serif text-2xl text-[#241e1a]">
                                            Set quantity & receiving mode
                                        </h2>
                                    </div>

                                    {/* Quantity + Quick Presets */}
                                    <div className="space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <Label className="text-[#3d342d]">
                                                Print quantity (copies) *
                                            </Label>
                                            <div className="flex flex-wrap gap-1.5">
                                                {quantityPresets.map(
                                                    (preset) => (
                                                        <button
                                                            key={preset}
                                                            type="button"
                                                            onClick={() =>
                                                                setValue(
                                                                    "quantity",
                                                                    preset,
                                                                )
                                                            }
                                                            className={`rounded-full border px-2.5 py-0.5 font-mono text-xs transition ${
                                                                Number(
                                                                    quantity,
                                                                ) === preset
                                                                    ? "border-[#7c2638] bg-[#7c2638] font-semibold text-white"
                                                                    : "border-[#dfd2c3] bg-[#fbf8f2] text-[#5c5248] hover:border-[#b99f84]"
                                                            }`}
                                                        >
                                                            {preset}
                                                        </button>
                                                    ),
                                                )}
                                            </div>
                                        </div>
                                        <Input
                                            className="h-12 rounded-xl border-[#d8cbbd] bg-white text-base font-medium focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            type="number"
                                            min="1"
                                            {...register("quantity", {
                                                valueAsNumber: true,
                                            })}
                                        />
                                    </div>

                                    {/* Visual Delivery Mode Selector Cards */}
                                    <div className="space-y-2.5">
                                        <Label className="text-[#3d342d]">
                                            How would you like to receive it? *
                                        </Label>
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            {[
                                                {
                                                    value: "Pickup",
                                                    title: "Shop Pickup",
                                                    subtitle:
                                                        "Collect directly from studio · Free",
                                                    icon: Store,
                                                },
                                                {
                                                    value: "Delivery",
                                                    title: "Home Delivery",
                                                    subtitle:
                                                        "Courier to your doorstep · Charges apply",
                                                    icon: Truck,
                                                },
                                            ].map((option) => {
                                                const Icon = option.icon;
                                                const active =
                                                    deliveryMode ===
                                                    option.value;
                                                return (
                                                    <button
                                                        key={option.value}
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() =>
                                                            setValue(
                                                                "deliveryMode",
                                                                option.value,
                                                            )
                                                        }
                                                        className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all ${
                                                            active
                                                                ? "border-[#7c2638] bg-[#fdf8f5] ring-2 ring-[#7c2638]/20"
                                                                : "border-[#e5dace] bg-white hover:border-[#b98f71]"
                                                        }`}
                                                    >
                                                        <span
                                                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                                                active
                                                                    ? "bg-[#7c2638] text-white"
                                                                    : "bg-[#f5efe6] text-[#6c5e51]"
                                                            }`}
                                                        >
                                                            <Icon className="h-4 w-4" />
                                                        </span>
                                                        <div>
                                                            <p
                                                                className={`text-sm font-semibold ${
                                                                    active
                                                                        ? "text-[#7c2638]"
                                                                        : "text-[#241e1a]"
                                                                }`}
                                                            >
                                                                {option.title}
                                                            </p>
                                                            <p className="mt-0.5 text-xs text-[#766a5e]">
                                                                {
                                                                    option.subtitle
                                                                }
                                                            </p>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Studio Offer / Discount Section */}
                                    <div
                                        className={`rounded-2xl border p-4 transition-all duration-300 ${
                                            isOfferApplied
                                                ? "border-[#9bc49f] bg-gradient-to-br from-[#f2faf3] to-[#fbf8f2] shadow-xs"
                                                : offerError
                                                  ? "border-[#e5a8a3] bg-[#fffaf9]"
                                                  : "border-[#efe7dc] bg-[#fbf8f2]"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <Label
                                                htmlFor="offer-code-input"
                                                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3d342d]"
                                            >
                                                <Tag className="h-3.5 w-3.5 text-[#7c2638]" />
                                                Studio offer code
                                                <span className="font-normal text-[#8a7d70]">
                                                    (optional)
                                                </span>
                                            </Label>

                                            {isOfferApplied && (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-[#2e6b37] px-2.5 py-0.5 text-[11px] font-semibold text-white animate-in fade-in zoom-in-95 duration-300">
                                                    <Check className="h-3 w-3" />
                                                    Offer Applied
                                                </span>
                                            )}
                                        </div>

                                        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                            <div className="relative flex-1">
                                                <Input
                                                    id="offer-code-input"
                                                    aria-invalid={Boolean(
                                                        offerError,
                                                    )}
                                                    aria-describedby={
                                                        offerError
                                                            ? "offer-code-error"
                                                            : undefined
                                                    }
                                                    className={`h-11 rounded-xl bg-white pr-16 font-mono uppercase tracking-wider transition-colors focus-visible:ring-[#7c2638]/20 ${
                                                        isOfferApplied
                                                            ? "border-[#6fa875] text-[#225229] focus-visible:border-[#2e6b37]"
                                                            : offerError
                                                              ? "border-[#c93b4b] text-[#7c1d28] focus-visible:border-[#c93b4b] focus-visible:ring-[#c93b4b]/20"
                                                              : "border-[#d8cbbd] focus-visible:border-[#7c2638]"
                                                    }`}
                                                    placeholder="E.G. NIKAH10"
                                                    {...register("offerCode")}
                                                />
                                                {trimmedOfferCode && (
                                                    <button
                                                        type="button"
                                                        onClick={clearOfferCode}
                                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[#8a7d70] hover:text-[#7c2638]"
                                                    >
                                                        Clear
                                                    </button>
                                                )}
                                            </div>

                                            <Button
                                                type="button"
                                                onClick={() =>
                                                    void applyCouponCode()
                                                }
                                                disabled={
                                                    isApplyingOffer ||
                                                    !productId ||
                                                    !selectedProduct ||
                                                    !trimmedOfferCode
                                                }
                                                className={`h-11 shrink-0 rounded-xl px-5 text-xs font-semibold tracking-wide transition-all sm:text-sm ${
                                                    isOfferApplied
                                                        ? "bg-[#2e6b37] text-white hover:bg-[#24562c]"
                                                        : "bg-[#2b221c] text-[#f8eee0] hover:bg-[#7c2638] hover:text-white"
                                                }`}
                                            >
                                                {isApplyingOffer ? (
                                                    <>
                                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                                        Checking…
                                                    </>
                                                ) : isOfferApplied ? (
                                                    <>
                                                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                                        Applied
                                                    </>
                                                ) : (
                                                    "Apply Offer"
                                                )}
                                            </Button>
                                        </div>

                                        {/* Inline Field Error for Invalid / Expired Offer Code */}
                                        {offerError && (
                                            <div
                                                id="offer-code-error"
                                                role="alert"
                                                className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#f1c4c8] bg-[#fff0f1] px-3 py-2 text-xs font-medium text-[#9b293b] animate-in fade-in duration-200"
                                            >
                                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                <span>{offerError}</span>
                                            </div>
                                        )}

                                        {/* Animated Savings Celebration Banner when valid discount returns */}
                                        {isOfferApplied &&
                                        activeOfferPricing ? (
                                            <div
                                                role="status"
                                                className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#b7d9ba] bg-white px-3.5 py-2.5 shadow-2xs animate-in fade-in slide-in-from-top-2 duration-300"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e6f4e8] text-[#2e6b37]">
                                                        <Sparkles className="h-4 w-4 animate-pulse" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="truncate text-xs font-semibold text-[#1f4d26]">
                                                            Offer{" "}
                                                            <span className="font-mono">
                                                                {
                                                                    appliedCouponCode
                                                                }
                                                            </span>{" "}
                                                            unlocked!
                                                        </p>
                                                        <p className="text-[11px] text-[#4b7351]">
                                                            Instant discount
                                                            applied to your
                                                            estimate
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="shrink-0 rounded-full bg-[#e6f4e8] px-3 py-1 font-mono text-xs font-bold text-[#1f4d26]">
                                                    -₹
                                                    {activeOfferPricing.discount.toFixed(
                                                        2,
                                                    )}{" "}
                                                    OFF
                                                </span>
                                            </div>
                                        ) : (
                                            !offerError && (
                                                <p className="mt-2 text-xs text-[#8a7d70]">
                                                    {!productId
                                                        ? "Select a print design above first, then enter or pick an offer below."
                                                        : "Enter an offer code or pick an active studio offer below for instant savings."}
                                                </p>
                                            )
                                        )}

                                        {/* One-Click Active Studio Offers (Sorted by Best Deal) */}
                                        {sortedActiveOffers.length > 0 && (
                                            <div className="mt-4 border-t border-[#e8ddd0] pt-3.5">
                                                <div className="mb-2.5 flex items-center justify-between">
                                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7c5842]">
                                                        Available offers · Best
                                                        deal first
                                                    </span>
                                                    <span className="text-[11px] text-[#8a7d70]">
                                                        One-click apply
                                                    </span>
                                                </div>

                                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                    {sortedActiveOffers.map(
                                                        (offer, index) => {
                                                            const isSelected =
                                                                appliedCouponCode ===
                                                                offer.code.toUpperCase();
                                                            const isBestDeal =
                                                                index === 0;
                                                            const summaryTitle =
                                                                offerSummary(
                                                                    offer,
                                                                ).split(
                                                                    " · ",
                                                                )[1] ||
                                                                offerSummary(
                                                                    offer,
                                                                );

                                                            return (
                                                                <button
                                                                    key={
                                                                        offer.code
                                                                    }
                                                                    type="button"
                                                                    disabled={
                                                                        isApplyingOffer
                                                                    }
                                                                    onClick={() =>
                                                                        void applyCouponCode(
                                                                            offer.code,
                                                                        )
                                                                    }
                                                                    className={`group flex flex-col justify-between rounded-xl border p-3 text-left transition-all duration-200 ${
                                                                        isSelected
                                                                            ? "border-[#2e6b37] bg-[#edf7ee] ring-1 ring-[#2e6b37]/30"
                                                                            : "border-[#e2d5c5] bg-white hover:border-[#7c2638] hover:shadow-xs"
                                                                    }`}
                                                                >
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                                            <span className="rounded border border-dashed border-[#c7b39c] bg-[#fbf8f2] px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-[#7c2638]">
                                                                                {
                                                                                    offer.code
                                                                                }
                                                                            </span>
                                                                            {isBestDeal && (
                                                                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#7c2638] px-2 py-0.5 text-[10px] font-semibold text-white">
                                                                                    <Sparkles className="h-2.5 w-2.5" />
                                                                                    Best
                                                                                    deal
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        <span
                                                                            className={`shrink-0 text-[11px] font-semibold ${
                                                                                isSelected
                                                                                    ? "text-[#2e6b37]"
                                                                                    : "text-[#7c2638] group-hover:underline"
                                                                            }`}
                                                                        >
                                                                            {isSelected
                                                                                ? "Applied ✓"
                                                                                : "Apply"}
                                                                        </span>
                                                                    </div>

                                                                    <p className="mt-2 font-serif text-sm font-medium text-[#241e1a]">
                                                                        {
                                                                            summaryTitle
                                                                        }
                                                                    </p>

                                                                    <p className="mt-0.5 text-[11px] text-[#766a5e]">
                                                                        {offer.minimumSubtotalPaise
                                                                            ? `Min. order ${formatRupees(offer.minimumSubtotalPaise)}`
                                                                            : "No minimum order"}
                                                                    </p>
                                                                </button>
                                                            );
                                                        },
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            </div>

                            {/* Right Column: Sticky Selected Preview & Live Estimate Receipt */}
                            <aside className="space-y-5 lg:sticky lg:top-24">
                                <div className="overflow-hidden rounded-3xl border border-[#e2d5c5] bg-white shadow-[0_20px_45px_-15px_rgba(41,35,31,0.1)]">
                                    {/* Selected Design Preview Header */}
                                    {selectedProduct ? (
                                        <div className="border-b border-[#efe7dc] bg-[#fbf8f2] p-5">
                                            <div className="flex items-center gap-4">
                                                <ProductImage
                                                    src={
                                                        selectedProduct.imageUrl
                                                    }
                                                    alt={selectedProduct.name}
                                                    className="h-20 w-20 shrink-0 rounded-2xl border border-[#e5dace] object-cover shadow-2xs"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <span className="inline-block rounded-full bg-[#f1e6d8] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#7c5842]">
                                                        {
                                                            selectedProduct
                                                                .category.name
                                                        }
                                                    </span>
                                                    <h3 className="mt-1.5 line-clamp-2 font-serif text-lg leading-snug text-[#241e1a]">
                                                        {selectedProduct.name}
                                                    </h3>
                                                    <p className="mt-1 text-xs text-[#766a5e]">
                                                        {quantity || 0} copies ·{" "}
                                                        {deliveryMode ===
                                                        "Delivery"
                                                            ? "Home Delivery"
                                                            : "Shop Pickup"}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="border-b border-[#efe7dc] bg-[#fbf8f2] p-6 text-center">
                                            <p className="font-serif text-lg text-[#4d433a]">
                                                No design selected yet
                                            </p>
                                            <p className="mt-1 text-xs text-[#8a7d70]">
                                                Pick any card, poster, or print
                                                format on the left to preview
                                                and calculate pricing.
                                            </p>
                                        </div>
                                    )}

                                    <div className="p-5 sm:p-6">
                                        <Button
                                            type="button"
                                            onClick={() =>
                                                void calculatePrice()
                                            }
                                            disabled={
                                                isCalculating ||
                                                !productId ||
                                                !selectedProduct
                                            }
                                            className="h-12 w-full rounded-full bg-[#7c2638] text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                                        >
                                            {isCalculating ? (
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            ) : (
                                                <Calculator className="mr-2 h-4 w-4" />
                                            )}
                                            Calculate Estimated Price
                                        </Button>

                                        {priceError && (
                                            <p
                                                role="alert"
                                                className="mt-4 rounded-xl border border-red-200 bg-[#fff0ee] p-3.5 text-xs font-medium leading-relaxed text-[#9b293b]"
                                            >
                                                {priceError}
                                            </p>
                                        )}

                                        {pricingDetails && (
                                            <div className="mt-6 rounded-2xl border border-[#e5dace] bg-[#fbf8f2] p-5">
                                                <div className="mb-4 flex items-center justify-between border-b border-[#e8ddd0] pb-3">
                                                    <h3 className="flex items-center font-serif text-lg text-[#241e1a]">
                                                        <IndianRupee className="mr-1 h-4 w-4 text-[#7c2638]" />
                                                        Your estimate
                                                    </h3>
                                                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#8c624a]">
                                                        {quantity} PCS
                                                    </span>
                                                </div>

                                                <div className="space-y-2.5 text-sm text-[#5c5248]">
                                                    <div className="flex justify-between">
                                                        <span>Unit Price</span>
                                                        <span className="font-mono">
                                                            ₹
                                                            {pricingDetails.unitPrice.toFixed(
                                                                2,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>
                                                            Subtotal ({quantity}{" "}
                                                            pcs)
                                                        </span>
                                                        <span className="font-mono">
                                                            ₹
                                                            {pricingDetails.subtotal.toFixed(
                                                                2,
                                                            )}
                                                        </span>
                                                    </div>
                                                    {pricingDetails.discount >
                                                        0 && (
                                                        <div className="flex items-center justify-between rounded-xl border border-[#cbe3cd] bg-[#edf7ee] px-3 py-2 text-xs font-semibold text-[#22582a] animate-in fade-in duration-300">
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <Sparkles className="h-3.5 w-3.5 text-[#2e6b37]" />
                                                                Offer savings{" "}
                                                                {appliedCouponCode && (
                                                                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#2e6b37]">
                                                                        {
                                                                            appliedCouponCode
                                                                        }
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <span className="font-mono">
                                                                - ₹
                                                                {pricingDetails.discount.toFixed(
                                                                    2,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {pricingDetails.deliveryCharge >
                                                        0 && (
                                                        <div className="flex justify-between">
                                                            <span>
                                                                Delivery Charge
                                                            </span>
                                                            <span className="font-mono">
                                                                ₹
                                                                {pricingDetails.deliveryCharge.toFixed(
                                                                    2,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {pricingDetails.platformFee >
                                                        0 && (
                                                        <div className="flex justify-between">
                                                            <span>
                                                                Platform/Handling
                                                                Fee
                                                            </span>
                                                            <span className="font-mono">
                                                                ₹
                                                                {pricingDetails.platformFee.toFixed(
                                                                    2,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}

                                                    <div className="mt-3 flex items-baseline justify-between border-t border-[#dfd3c3] pt-3 text-base font-bold text-[#241e1a]">
                                                        <span>
                                                            {pricingDetails.discount >
                                                            0
                                                                ? "Discounted Total"
                                                                : "Total Amount"}
                                                        </span>
                                                        <span className="font-serif text-xl">
                                                            ₹
                                                            {pricingDetails.totalPayable.toFixed(
                                                                2,
                                                            )}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center justify-between rounded-xl bg-[#f3e8da] px-3.5 py-2.5 text-xs font-semibold text-[#7c2638]">
                                                        <span>
                                                            Advance to begin
                                                            design
                                                        </span>
                                                        <span className="font-mono text-sm">
                                                            ₹
                                                            {pricingDetails.advanceRequired.toFixed(
                                                                2,
                                                            )}
                                                        </span>
                                                    </div>
                                                </div>

                                                <p className="mt-3.5 text-[11px] leading-relaxed text-[#8a7d70]">
                                                    This estimate uses the
                                                    selected quantity and
                                                    delivery. The studio will
                                                    confirm details before
                                                    printing.
                                                </p>

                                                <Button
                                                    type="button"
                                                    onClick={proceedToDetails}
                                                    disabled={
                                                        isAuthLoading ||
                                                        isRestoringDraft
                                                    }
                                                    className="group mt-5 h-12 w-full rounded-full bg-[#2b221c] text-sm font-semibold text-[#f8eee0] shadow-md transition hover:bg-[#1e1713]"
                                                >
                                                    <span>
                                                        {isRestoringDraft
                                                            ? "Restoring your request…"
                                                            : isAuthLoading
                                                              ? "Checking sign-in…"
                                                              : "Continue to order details"}
                                                    </span>
                                                    <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Studio Assurance Note */}
                                <div className="flex items-start gap-3 rounded-2xl border border-[#e6dcd0] bg-white/70 p-4 text-xs leading-relaxed text-[#6c6156]">
                                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7c2638]" />
                                    <p>
                                        You will receive a{" "}
                                        <strong className="font-semibold text-[#3d342d]">
                                            digital layout proof
                                        </strong>{" "}
                                        to review and approve before your order
                                        goes to the printing press.
                                    </p>
                                </div>
                            </aside>
                        </div>
                    )}

                    {/* =========================================================
                        STEP 2: CONTENT, MULTILINGUAL DETAILS & CONTACT
                       ========================================================= */}
                    {step === 2 && (
                        <div className="space-y-6">
                            {/* Selected Summary Bar */}
                            <div className="flex flex-col gap-4 rounded-3xl border border-[#4a3931] bg-gradient-to-r from-[#362922] to-[#261d18] p-5 text-white shadow-lg shadow-[#392c22]/15 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                                <div className="flex min-w-0 items-center gap-4">
                                    {selectedProduct && (
                                        <ProductImage
                                            src={selectedProduct.imageUrl}
                                            alt={selectedProduct.name}
                                            className="h-20 w-20 shrink-0 rounded-2xl border border-white/15 object-cover"
                                        />
                                    )}
                                    <div className="min-w-0">
                                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e6cfa6]">
                                            <Sparkles className="h-3 w-3" />
                                            Quote Estimate · {quantity} copies
                                        </p>
                                        <p className="mt-1 truncate font-serif text-xl sm:text-2xl">
                                            {selectedProduct?.name ||
                                                "Selected print"}
                                        </p>
                                        <p className="mt-1 text-xs text-[#dfd3c4] sm:text-sm">
                                            Estimated total:{" "}
                                            <strong className="font-mono text-white">
                                                ₹
                                                {pricingDetails?.totalPayable.toFixed(
                                                    2,
                                                )}
                                            </strong>{" "}
                                            ·{" "}
                                            {deliveryMode === "Delivery"
                                                ? "Home Delivery"
                                                : "Shop Pickup"}
                                        </p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setStep(1)}
                                    className="min-h-10 shrink-0 rounded-full border-white/25 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20 hover:text-white sm:text-sm"
                                >
                                    <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                                    Change selection
                                </Button>
                            </div>

                            <div className="pt-1">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">
                                    Step 2 · Order Details
                                </p>
                                <h2 className="mt-1 font-serif text-2xl text-[#241e1a] sm:text-3xl">
                                    Tell us how to make it yours
                                </h2>
                                <p className="mt-1.5 text-sm text-[#6c6156]">
                                    Add the wording, event details, and a way
                                    for the studio to contact you.
                                </p>
                            </div>

                            {/* Shipping Address (when Delivery selected) */}
                            {deliveryMode === "Delivery" && (
                                <fieldset className="grid gap-4 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:grid-cols-2 sm:p-7">
                                    <legend className="flex items-center gap-2 px-2 font-serif text-xl text-[#241e1a]">
                                        <MapPin className="h-4 w-4 text-[#7c2638]" />
                                        Delivery address
                                    </legend>
                                    <div className="sm:col-span-2">
                                        <Label className="text-[#3d342d]">
                                            Street address *
                                        </Label>
                                        <Input
                                            className="mt-2 h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register(
                                                "shippingAddress.addressLine1",
                                            )}
                                            required
                                        />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <Label className="text-[#3d342d]">
                                            Apartment or landmark{" "}
                                            <span className="font-normal text-[#8a7d70]">
                                                (optional)
                                            </span>
                                        </Label>
                                        <Input
                                            className="mt-2 h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register(
                                                "shippingAddress.addressLine2",
                                            )}
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[#3d342d]">
                                            City *
                                        </Label>
                                        <Input
                                            className="mt-2 h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register(
                                                "shippingAddress.city",
                                            )}
                                            required
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[#3d342d]">
                                            State{" "}
                                            <span className="font-normal text-[#8a7d70]">
                                                (optional)
                                            </span>
                                        </Label>
                                        <Input
                                            className="mt-2 h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register(
                                                "shippingAddress.state",
                                            )}
                                        />
                                    </div>
                                    <div>
                                        <Label className="text-[#3d342d]">
                                            Postal code *
                                        </Label>
                                        <Input
                                            className="mt-2 h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register(
                                                "shippingAddress.postalCode",
                                            )}
                                            required
                                        />
                                    </div>
                                </fieldset>
                            )}

                            {/* Dynamic Category Form Schema */}
                            {customFormFields.length > 0 && (
                                <section className="rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <h2 className="mb-4 border-b border-[#efe7dc] pb-3 font-serif text-xl text-[#241e1a]">
                                        Additional print details
                                    </h2>
                                    <FormSchemaRenderer
                                        version={
                                            selectedProduct?.category
                                                .formSchemaVersion
                                        }
                                        fields={customFormFields}
                                        values={customFieldValues}
                                        directionOverrides={textDirections}
                                        onDirectionChange={(key, direction) =>
                                            setTextDirections((current) => ({
                                                ...current,
                                                [key]: direction,
                                            }))
                                        }
                                        onChange={(key, value) =>
                                            setCustomFieldValues((current) => ({
                                                ...current,
                                                [key]: value,
                                            }))
                                        }
                                    />
                                </section>
                            )}

                            {/* Wedding Card Specific Structured Fields */}
                            {selectedType === "Wedding Card" && (
                                <section className="rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <div className="mb-5 border-b border-[#efe7dc] pb-4">
                                        <h2 className="font-serif text-2xl text-[#241e1a]">
                                            Wedding invitation details
                                        </h2>
                                        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#ebe0d1] bg-[#fbf8f2] p-3.5 text-xs leading-5 text-[#5f5348]">
                                            <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7c2638]" />
                                            <p>
                                                Write in{" "}
                                                <strong>
                                                    English, Hindi, Urdu
                                                </strong>
                                                , or mix languages. On mobile,
                                                switch your keyboard language as
                                                needed. Use each field’s
                                                direction menu to set
                                                right-to-left (RTL) or
                                                left-to-right (LTR) layout.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-6">
                                        <label className="block max-w-sm text-sm font-medium text-[#3d342d]">
                                            Event type *
                                            <select
                                                className="mt-1.5 h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3.5 text-sm focus:border-[#7c2638] focus:outline-hidden"
                                                value={eventType}
                                                onChange={(event) =>
                                                    setValue(
                                                        "eventType",
                                                        event.target.value,
                                                    )
                                                }
                                            >
                                                <option value="Nikah">
                                                    Nikah
                                                </option>
                                                <option value="Walima">
                                                    Walima
                                                </option>
                                                <option value="Both">
                                                    Both
                                                </option>
                                            </select>
                                        </label>

                                        {/* Groom Block */}
                                        <div className="rounded-2xl border border-[#efe7dc] bg-[#fdfbf8] p-4 sm:p-5">
                                            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#8c624a]">
                                                Groom’s Family
                                            </p>
                                            <div className="grid gap-4 sm:grid-cols-2">
                                                <DirectionalInput
                                                    label="Groom’s full name"
                                                    registration={register(
                                                        "groomName",
                                                    )}
                                                    required
                                                    direction={directionFor(
                                                        "groomName",
                                                    )}
                                                    onDirectionChange={(
                                                        key,
                                                        direction,
                                                    ) =>
                                                        setTextDirections(
                                                            (current) => ({
                                                                ...current,
                                                                [key]: direction,
                                                            }),
                                                        )
                                                    }
                                                />
                                                <DirectionalInput
                                                    label="Groom’s father’s name"
                                                    registration={register(
                                                        "groomFather",
                                                    )}
                                                    required
                                                    direction={directionFor(
                                                        "groomFather",
                                                    )}
                                                    onDirectionChange={(
                                                        key,
                                                        direction,
                                                    ) =>
                                                        setTextDirections(
                                                            (current) => ({
                                                                ...current,
                                                                [key]: direction,
                                                            }),
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>

                                        {/* Bride Block */}
                                        <div className="rounded-2xl border border-[#efe7dc] bg-[#fdfbf8] p-4 sm:p-5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <p className="text-xs font-semibold uppercase tracking-wider text-[#8c624a]">
                                                    Bride’s Family
                                                </p>
                                                <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-[#dfd2c3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#3d342d] shadow-2xs transition hover:border-[#7c2638]">
                                                    <input
                                                        type="checkbox"
                                                        checked={printBrideName}
                                                        onChange={(event) => {
                                                            setValue(
                                                                "printBrideName",
                                                                event.target
                                                                    .checked,
                                                            );
                                                            if (
                                                                !event.target
                                                                    .checked
                                                            )
                                                                setValue(
                                                                    "brideName",
                                                                    "",
                                                                );
                                                        }}
                                                        className="h-4 w-4 accent-[#7c2638]"
                                                    />
                                                    Include Bride’s Name?
                                                </label>
                                            </div>
                                            <p className="mt-2 text-xs text-[#766a5e]">
                                                When off, the invitation uses
                                                only “D/o [father’s name]” for
                                                the bride.
                                            </p>
                                            <div className="mt-4 grid gap-4 sm:grid-cols-2">
                                                {printBrideName && (
                                                    <DirectionalInput
                                                        label="Bride’s full name"
                                                        registration={register(
                                                            "brideName",
                                                        )}
                                                        required
                                                        direction={directionFor(
                                                            "brideName",
                                                        )}
                                                        onDirectionChange={(
                                                            key,
                                                            direction,
                                                        ) =>
                                                            setTextDirections(
                                                                (current) => ({
                                                                    ...current,
                                                                    [key]: direction,
                                                                }),
                                                            )
                                                        }
                                                    />
                                                )}
                                                <DirectionalInput
                                                    label="Bride’s father’s name"
                                                    registration={register(
                                                        "brideFather",
                                                    )}
                                                    required
                                                    direction={directionFor(
                                                        "brideFather",
                                                    )}
                                                    onDirectionChange={(
                                                        key,
                                                        direction,
                                                    ) =>
                                                        setTextDirections(
                                                            (current) => ({
                                                                ...current,
                                                                [key]: direction,
                                                            }),
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>

                                        {/* Date, Time & Venue */}
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <DirectionalInput
                                                label="Event date"
                                                type="date"
                                                registration={register(
                                                    "eventDate",
                                                )}
                                                required
                                            />
                                            <DirectionalInput
                                                label="Event time"
                                                type="time"
                                                registration={register(
                                                    "eventTime",
                                                )}
                                                required
                                            />
                                            <div className="sm:col-span-2">
                                                <DirectionalTextarea
                                                    label="Venue and address"
                                                    registration={register(
                                                        "venue",
                                                    )}
                                                    required
                                                    direction={directionFor(
                                                        "venue",
                                                    )}
                                                    onDirectionChange={(
                                                        key,
                                                        direction,
                                                    ) =>
                                                        setTextDirections(
                                                            (current) => ({
                                                                ...current,
                                                                [key]: direction,
                                                            }),
                                                        )
                                                    }
                                                />
                                            </div>
                                        </div>

                                        {/* Program Schedule Card */}
                                        <div className="rounded-2xl border border-[#e8ddd0] bg-[#fbf8f2] p-4 sm:p-5">
                                            <div className="flex items-center gap-2">
                                                <Clock className="h-4 w-4 text-[#7c2638]" />
                                                <h3 className="text-sm font-semibold text-[#3d342d]">
                                                    Program schedule{" "}
                                                    <span className="font-normal text-[#8a7d70]">
                                                        (optional)
                                                    </span>
                                                </h3>
                                            </div>
                                            <div className="mt-3.5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                                <DirectionalInput
                                                    label="Barat time"
                                                    type="time"
                                                    registration={register(
                                                        "programBaratTime",
                                                    )}
                                                />
                                                <DirectionalInput
                                                    label="Nikah time"
                                                    type="time"
                                                    registration={register(
                                                        "programNikahTime",
                                                    )}
                                                />
                                                <DirectionalInput
                                                    label="Rukhsati time"
                                                    type="time"
                                                    registration={register(
                                                        "programRukhsatiTime",
                                                    )}
                                                />
                                                <DirectionalInput
                                                    label="Walima time"
                                                    type="time"
                                                    registration={register(
                                                        "programWalimaTime",
                                                    )}
                                                />
                                            </div>
                                        </div>

                                        <label className="block max-w-sm text-sm font-medium text-[#3d342d]">
                                            RSVP wording
                                            <select
                                                className="mt-1.5 h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3.5 text-sm focus:border-[#7c2638] focus:outline-hidden"
                                                {...register("rsvpWording")}
                                            >
                                                <option value="Muntazir">
                                                    Muntazir
                                                </option>
                                                <option value="Azeezan">
                                                    Azeezan
                                                </option>
                                            </select>
                                        </label>

                                        <div className="grid gap-4 sm:grid-cols-2">
                                            <DirectionalTextarea
                                                label="Relatives’ names"
                                                registration={register(
                                                    "relativesNames",
                                                )}
                                                placeholder="Add names to include on the invitation"
                                                direction={directionFor(
                                                    "relativesNames",
                                                )}
                                                onDirectionChange={(
                                                    key,
                                                    direction,
                                                ) =>
                                                    setTextDirections(
                                                        (current) => ({
                                                            ...current,
                                                            [key]: direction,
                                                        }),
                                                    )
                                                }
                                            />
                                            <DirectionalTextarea
                                                label="Other program notes"
                                                registration={register(
                                                    "additionalContent",
                                                )}
                                                placeholder="Any other wording or instructions"
                                                direction={directionFor(
                                                    "additionalContent",
                                                )}
                                                onDirectionChange={(
                                                    key,
                                                    direction,
                                                ) =>
                                                    setTextDirections(
                                                        (current) => ({
                                                            ...current,
                                                            [key]: direction,
                                                        }),
                                                    )
                                                }
                                            />
                                        </div>
                                    </div>
                                </section>
                            )}

                            {/* Poster / General Fallback Fields */}
                            {selectedType === "Poster/Banner" && (
                                <section className="rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <h2 className="mb-3 border-b border-[#efe7dc] pb-3 font-serif text-2xl text-[#241e1a]">
                                        Poster & pamphlet content
                                    </h2>
                                    <p className="mb-5 flex items-start gap-2 rounded-xl bg-[#fbf8f2] p-3 text-xs leading-5 text-[#6c6156]">
                                        <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7c2638]" />
                                        <span>
                                            Enter your text in English, Hindi,
                                            Urdu, or a mix. Switch your phone
                                            keyboard language to type in another
                                            script.
                                        </span>
                                    </p>
                                    <label className="block max-w-xl text-sm font-medium text-[#3d342d]">
                                        Choose a familiar size
                                        <select
                                            className="mt-1.5 h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3.5 text-sm focus:border-[#7c2638] focus:outline-hidden"
                                            {...register("posterSize")}
                                        >
                                            <option>
                                                Small Handbill (Notebook Size /
                                                A5)
                                            </option>
                                            <option>
                                                Standard Wall Poster (A3)
                                            </option>
                                            <option>
                                                Large Shop Poster (A2)
                                            </option>
                                            <option>Door/Event Banner</option>
                                        </select>
                                    </label>
                                    <div className="mt-4 space-y-4">
                                        <DirectionalInput
                                            label="Main heading or title"
                                            registration={register(
                                                "mainHeading",
                                            )}
                                            direction={directionFor(
                                                "mainHeading",
                                            )}
                                            onDirectionChange={(
                                                key,
                                                direction,
                                            ) =>
                                                setTextDirections(
                                                    (current) => ({
                                                        ...current,
                                                        [key]: direction,
                                                    }),
                                                )
                                            }
                                        />
                                        <DirectionalTextarea
                                            label="Complete text content"
                                            registration={register(
                                                "textContent",
                                            )}
                                            required
                                            direction={directionFor(
                                                "textContent",
                                            )}
                                            onDirectionChange={(
                                                key,
                                                direction,
                                            ) =>
                                                setTextDirections(
                                                    (current) => ({
                                                        ...current,
                                                        [key]: direction,
                                                    }),
                                                )
                                            }
                                        />
                                    </div>
                                </section>
                            )}

                            {selectedProduct && (
                                <section className="space-y-5 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                    <div className="border-b border-[#efe7dc] pb-4">
                                        <h2 className="font-serif text-2xl text-[#241e1a]">Choose your design source</h2>
                                        <p className="mt-1.5 text-sm text-[#6c6156]">
                                            {effectiveDesignPolicy === "admin_template_only"
                                                ? "This product uses approved studio templates only. Customer artwork uploads are disabled."
                                                : effectiveDesignPolicy === "template_or_customer_artwork"
                                                  ? "Choose an approved studio template or upload your own print-ready artwork."
                                                  : "This product is awaiting studio classification and cannot be submitted online yet."}
                                        </p>
                                    </div>
                                    {effectiveDesignPolicy === "template_or_customer_artwork" && (
                                        <div className="flex flex-wrap gap-2" role="group" aria-label="Design source">
                                            <button
                                                type="button"
                                                aria-pressed={designSource === "admin_template"}
                                                className={`min-h-11 rounded-full px-4 text-sm font-medium ${designSource === "admin_template" ? "bg-[#7c2638] text-white" : "border border-[#d8cbbd] bg-white text-[#5c5248]"}`}
                                                onClick={() => {
                                                    setDesignSource("admin_template");
                                                    setValue("attachments", undefined);
                                                }}
                                            >
                                                Choose a studio template
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={designSource === "customer_artwork"}
                                                className={`min-h-11 rounded-full px-4 text-sm font-medium ${designSource === "customer_artwork" ? "bg-[#7c2638] text-white" : "border border-[#d8cbbd] bg-white text-[#5c5248]"}`}
                                                onClick={() => {
                                                    setDesignSource("customer_artwork");
                                                    setDesignTemplateId("");
                                                    setTemplatePersonalizationData({});
                                                }}
                                            >
                                                Upload my artwork
                                            </button>
                                        </div>
                                    )}

                                    {designSource === "admin_template" && effectiveDesignPolicy && (
                                        <div className="space-y-4">
                                            {templatesQuery.isLoading ? (
                                                <p role="status" className="text-sm text-[#766a5e]">Loading available templates…</p>
                                            ) : templatesQuery.isError ? (
                                                <p role="alert" className="text-sm text-red-700">Studio templates could not be loaded. Refresh and try again.</p>
                                            ) : templatesQuery.data?.length ? (
                                                <>
                                                    <label className="block text-sm font-medium text-[#3d342d]">
                                                        Studio template *
                                                        <select
                                                            className="mt-1.5 min-h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3.5 text-sm"
                                                            value={designTemplateId}
                                                            onChange={(event) => {
                                                                setDesignTemplateId(event.target.value);
                                                                setTemplatePersonalizationData({});
                                                            }}
                                                            required
                                                        >
                                                            <option value="">Choose a template</option>
                                                            {templatesQuery.data.map((template) => (
                                                                <option key={template.id} value={template.id}>{template.title} · {template.code} v{template.version}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    {selectedTemplate && (
                                                        <div className="grid gap-4 rounded-2xl bg-[#fbf8f2] p-4 sm:grid-cols-[160px_1fr]">
                                                            <img src={selectedTemplate.previewUrl} alt={`${selectedTemplate.title} preview`} className="aspect-square w-full rounded-xl object-cover" />
                                                            {selectedTemplate.personalizationFields.length > 0 && (
                                                                <div className="grid content-start gap-3 sm:grid-cols-2">
                                                                    {selectedTemplate.personalizationFields.map((field) => (
                                                                        <label key={field.key} className="text-sm text-[#3d342d]">
                                                                            {field.label}{field.required ? " *" : ""}
                                                                            <Input
                                                                                className="mt-1 h-11 rounded-xl border-[#d8cbbd] bg-white"
                                                                                required={field.required}
                                                                                maxLength={2000}
                                                                                value={templatePersonalizationData[field.key] ?? ""}
                                                                                onChange={(event) => setTemplatePersonalizationData((current) => ({ ...current, [field.key]: event.target.value }))}
                                                                            />
                                                                        </label>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </>
                                            ) : (
                                                <p className="text-sm text-[#766a5e]">No approved templates are currently available for this product.</p>
                                            )}
                                        </div>
                                    )}

                                    {selectedProduct.printSpecificationOptions && (
                                        <div className="grid gap-4 border-t border-[#efe7dc] pt-4 sm:grid-cols-2">
                                            <h3 className="font-serif text-lg sm:col-span-2">Print specifications</h3>
                                            {selectedProduct.printSpecificationOptions.dimensions.length > 0 && (
                                                <label className="text-sm text-[#3d342d]">Finished size *
                                                    <select className="mt-1.5 min-h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3" required value={printSpecifications.dimensionLabel} onChange={(event) => setPrintSpecifications((current) => ({ ...current, dimensionLabel: event.target.value }))}>
                                                        <option value="">Choose a size</option>
                                                        {selectedProduct.printSpecificationOptions.dimensions.map((option) => <option key={option.label} value={option.label}>{option.label} · {option.width} × {option.height} {option.unit}</option>)}
                                                    </select>
                                                </label>
                                            )}
                                            {selectedProduct.printSpecificationOptions.paperGsmOptions.length > 0 && (
                                                <label className="text-sm text-[#3d342d]">Paper weight (GSM) *
                                                    <select className="mt-1.5 min-h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3" required value={printSpecifications.paperGsm} onChange={(event) => setPrintSpecifications((current) => ({ ...current, paperGsm: event.target.value }))}>
                                                        <option value="">Choose paper weight</option>
                                                        {selectedProduct.printSpecificationOptions.paperGsmOptions.map((value) => <option key={value} value={value}>{value} GSM</option>)}
                                                    </select>
                                                </label>
                                            )}
                                            {selectedProduct.printSpecificationOptions.finishes.length > 0 && (
                                                <label className="text-sm text-[#3d342d]">Finish *
                                                    <select className="mt-1.5 min-h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3" required value={printSpecifications.finish} onChange={(event) => setPrintSpecifications((current) => ({ ...current, finish: event.target.value }))}>
                                                        <option value="">Choose finish</option>
                                                        {selectedProduct.printSpecificationOptions.finishes.map((value) => <option key={value} value={value}>{value}</option>)}
                                                    </select>
                                                </label>
                                            )}
                                            {selectedProduct.printSpecificationOptions.bleedOptionsMm.length > 0 && (
                                                <label className="text-sm text-[#3d342d]">Bleed *
                                                    <select className="mt-1.5 min-h-11 w-full rounded-xl border border-[#d8cbbd] bg-white px-3" required value={printSpecifications.bleedMm} onChange={(event) => setPrintSpecifications((current) => ({ ...current, bleedMm: event.target.value }))}>
                                                        <option value="">Choose bleed</option>
                                                        {selectedProduct.printSpecificationOptions.bleedOptionsMm.map((value) => <option key={value} value={value}>{value} mm</option>)}
                                                    </select>
                                                </label>
                                            )}
                                            <label className="text-sm text-[#3d342d] sm:col-span-2">Bleed or margin notes
                                                <textarea className="mt-1.5 min-h-20 w-full rounded-xl border border-[#d8cbbd] bg-white px-3 py-2 text-sm" maxLength={2000} value={printSpecifications.marginNotes} onChange={(event) => setPrintSpecifications((current) => ({ ...current, marginNotes: event.target.value }))} placeholder="Optional instructions for safe text margins or trimming" />
                                            </label>
                                        </div>
                                    )}
                                </section>
                            )}

                            {/* Customer Details & Uploads */}
                            <section className="space-y-6 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-2xs sm:p-7">
                                <div className="border-b border-[#efe7dc] pb-4">
                                    <h2 className="font-serif text-2xl text-[#241e1a]">
                                        Where should we reach you?
                                    </h2>
                                    <p className="mt-1.5 text-sm text-[#6c6156]">
                                        We’ll use these details to confirm your
                                        quote and share design updates.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <div className="space-y-2">
                                        <Label className="text-[#3d342d]">
                                            Full name *
                                        </Label>
                                        <Input
                                            className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            {...register("customerName")}
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-[#3d342d]">
                                            WhatsApp / phone number *
                                        </Label>
                                        <Input
                                            className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            type="tel"
                                            autoComplete="tel"
                                            placeholder="Your phone number"
                                            {...register("phone")}
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <Label className="text-[#3d342d]">
                                            Email{" "}
                                            <span className="font-normal text-[#8a7d70]">
                                                (optional)
                                            </span>
                                        </Label>
                                        <Input
                                            className="h-11 rounded-xl border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                            type="email"
                                            autoComplete="email"
                                            placeholder="you@example.com"
                                            {...register("email")}
                                        />
                                    </div>
                                </div>

                                {/* Artwork uploads are available only for hybrid products. */}
                                {effectiveDesignPolicy === "template_or_customer_artwork" && designSource === "customer_artwork" && <div className="space-y-3 rounded-2xl border border-dashed border-[#cbb9a6] bg-[#fbf8f2] p-5 transition-colors hover:border-[#9e866f]">
                                    <div className="flex items-start gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5dace] bg-white text-[#7c2638]">
                                            <UploadCloud className="h-5 w-5" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <Label className="text-sm font-semibold text-[#241e1a]">
                                                Print-ready artwork *
                                            </Label>
                                            <p className="mt-0.5 text-xs leading-5 text-[#766a5e]">
                                                Upload your artwork for this
                                                hybrid print product. Up to 5
                                                files, 20 MB each (JPG, PNG,
                                                PDF). Use high-resolution files
                                                for clean printing.
                                            </p>
                                            {selectedProduct?.printSpecificationOptions?.minimumImageResolutionPx && (
                                                <p className="mt-1 text-xs text-[#766a5e]">
                                                    Raster images must be at least {selectedProduct.printSpecificationOptions.minimumImageResolutionPx.width} × {selectedProduct.printSpecificationOptions.minimumImageResolutionPx.height} pixels.
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <Input
                                        className="h-auto cursor-pointer border-0 bg-transparent px-0 py-1 text-xs text-[#5c5248] file:mr-3 file:cursor-pointer file:rounded-full file:border file:border-[#dfd2c3] file:bg-white file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#7c2638] file:shadow-2xs hover:file:bg-[#f5efe6] focus-visible:ring-0"
                                        type="file"
                                        multiple
                                        required
                                        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                                        {...register("attachments")}
                                    />

                                    {selectedFilesCount > 0 && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            {Array.from(attachments!).map(
                                                (file, idx) => (
                                                    <span
                                                        key={`${file.name}-${idx}`}
                                                        className="inline-flex items-center gap-1.5 rounded-full border border-[#dfd2c3] bg-white px-3 py-1 text-xs font-medium text-[#3d342d]"
                                                    >
                                                        <FileText className="h-3.5 w-3.5 text-[#7c2638]" />
                                                        <span className="max-w-[14rem] truncate">
                                                            {file.name}
                                                        </span>
                                                    </span>
                                                ),
                                            )}
                                        </div>
                                    )}
                                </div>}

                                <div className="border-t border-[#efe7dc] pt-4">
                                    <p className="mb-4 text-xs leading-5 text-[#766a5e]">
                                        Submitting creates your order request.
                                        You can review the confirmed advance
                                        amount and design proof from your order
                                        page.
                                    </p>
                                    <Button
                                        type="submit"
                                        size="lg"
                                        className="h-12 w-full rounded-full bg-[#7c2638] text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                                        disabled={isSubmitting}
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
                                                Sending your request…
                                            </>
                                        ) : (
                                            <>
                                                <span>
                                                    Submit quote request
                                                </span>
                                                <ArrowRight className="ml-2 h-4 w-4" />
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </section>
                        </div>
                    )}
                </form>
            </div>
        </main>
    );
};
