import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { apiClient } from "../lib/axios";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../components/ui/select";
import {
    Loader2,
    CheckCircle2,
    ArrowRight,
    IndianRupee,
    Calculator,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../store/useAuthStore";
import { googleSignInUrl } from "../lib/auth";
import { requiresCustomerAuthentication } from "../lib/access.js";
import { clearOrderDraft, getOrderDraftStorage, readOrderDraft, saveOrderDraft } from "../lib/orderDraft.js";
import type { OrderDraft } from "../lib/orderDraft.js";
import { FormSchemaRenderer } from "../components/forms/FormSchemaRenderer.js";
import { DirectionalInput, DirectionalTextarea } from "../components/forms/DirectionalInput";
import { ProductImage } from "../components/catalog/ProductImage";
import type { CatalogFormField } from "../lib/catalog";

// Interface for Product API response
interface Product {
    id: string;
    name: string;
    imageUrl?: string;
    category: { id: string; slug: string; name: string; formSchemaVersion: number; formSchema: CatalogFormField[] };
}

type PrintType = "Wedding Card" | "Poster/Banner" | "General";

function printTypeForProduct(product?: Product): PrintType {
    const category = `${product?.category.slug ?? ""} ${product?.category.name ?? ""} ${product?.name ?? ""}`.toLocaleLowerCase();
    if (/wedding|shaadi|shadi|nikah|invitation/.test(category)) return "Wedding Card";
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
    shippingAddress?: { addressLine1: string; addressLine2?: string; city: string; state?: string; postalCode: string; country?: string };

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

export const Enquiry = () => {
    const [searchParams] = useSearchParams();
    const selectedProductFromLink = searchParams.get("productId") ?? "";
    const [restoredDraft] = useState<OrderDraft | null>(() =>
        readOrderDraft(getOrderDraftStorage()),
    );
    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [isCalculating, setIsCalculating] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pricingDetails, setPricingDetails] =
        useState<PricingSnapshot | null>(null);
    const [successToken, setSuccessToken] = useState<string | null>(null);
    const [customFieldValues, setCustomFieldValues] = useState<Record<string, unknown>>({});
    const [textDirections, setTextDirections] = useState<Record<string, "auto" | "ltr" | "rtl">>({});
    const directionFor = (key: string) => textDirections[key] ?? "auto";
    const [priceError, setPriceError] = useState<string | null>(null);
    const [needsSignIn, setNeedsSignIn] = useState(false);
    const [expiredSignIn, setExpiredSignIn] = useState(false);
    const [draftStorageError, setDraftStorageError] = useState(false);
    const [isRestoringDraft, setIsRestoringDraft] = useState(false);
    const [draftWasRestored, setDraftWasRestored] = useState(false);
    const { isAuthenticated, isLoading: isAuthLoading } = useAuthStore();

    const { register, handleSubmit, control, setValue, getValues, reset } =
        useForm<EnquiryFormValues>({
            defaultValues: {
                type: restoredDraft?.type ?? "Wedding Card",
                productId: restoredDraft?.productId || selectedProductFromLink,
                quantity: restoredDraft?.quantity ?? 100,
                deliveryMode: restoredDraft?.deliveryMode ?? "Pickup",
                shippingAddress: { addressLine1: "", addressLine2: "", city: "", state: "", postalCode: "", country: "India" },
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

    // Reset pricing if core variables change
    useEffect(() => {
        setPricingDetails(null);
        setPriceError(null);
    }, [quantity, deliveryMode, productId, offerCode]);

    useEffect(() => {
        setCustomFieldValues({});
    }, [productId]);

    // 1. DYNAMIC API FETCH INSTEAD OF MOCKS
    const { data: products, isLoading: isLoadingProducts, isError: isProductsError } = useQuery({
        queryKey: ["products"],
        queryFn: async () => {
            const res = await apiClient.get("/v1/catalog/products");
            return res.data.data as Product[];
        },
    });
    const selectedProduct = products?.find((product) => product.id === productId);
    const selectedType = printTypeForProduct(selectedProduct);
    const customFormFields = selectedProduct?.category.formSchema ?? [];

    const calculatePrice = async () => {
        const vals = getValues();
        if (!vals.productId || !vals.quantity || !selectedProduct) {
            setPriceError(
                "Choose an available product and enter a valid quantity before calculating your estimate.",
            );
            return;
        }

        setIsCalculating(true);
        setPriceError(null);
        try {
            const res = await apiClient.post("/v1/orders/estimate", {
                productId: vals.productId,
                quantity: vals.quantity,
                fulfillmentMode: vals.deliveryMode === "Delivery" ? "courier" : "pickup",
                couponCode: vals.offerCode,
            });
            setPricingDetails(priceInRupees(res.data.data));
        } catch (error: any) {
            setPriceError(
                error.response?.data?.message || "Failed to calculate price.",
            );
            setPricingDetails(null);
        } finally {
            setIsCalculating(false);
        }
    };

    useEffect(() => {
        if (!restoredDraft?.resumeToDetails || isAuthLoading) return;
        if (!isAuthenticated) {
            setNeedsSignIn(true);
            return;
        }

        let isCurrent = true;
        setIsRestoringDraft(true);
        apiClient.post("/v1/orders/estimate", {
            productId: restoredDraft.productId,
            quantity: restoredDraft.quantity,
            fulfillmentMode: restoredDraft.deliveryMode === "Delivery" ? "courier" : "pickup",
            couponCode: restoredDraft.offerCode,
        }).then((res) => {
            if (!isCurrent) return;
            setPricingDetails(priceInRupees(res.data.data));
            setStep(2);
            setDraftWasRestored(true);
            setNeedsSignIn(false);
            clearOrderDraft(getOrderDraftStorage());
        }).catch((error: any) => {
            if (!isCurrent) return;
            setPriceError(error.response?.data?.message || "Please review your product selection and calculate the price again.");
        }).finally(() => {
            if (isCurrent) setIsRestoringDraft(false);
        });

        return () => { isCurrent = false; };
    }, [restoredDraft, isAuthLoading, isAuthenticated]);

    useEffect(() => {
        if (!isAuthLoading && !isAuthenticated && restoredDraft?.resumeToDetails) {
            setNeedsSignIn(true);
        }
    }, [restoredDraft, isAuthLoading, isAuthenticated]);

    const proceedToDetails = () => {
        setDraftStorageError(false);
        setExpiredSignIn(false);
        if (requiresCustomerAuthentication("customize", isAuthenticated)) {
            const saved = saveOrderDraft(
                getOrderDraftStorage(),
                getValues(),
                true,
            );
            setDraftStorageError(!saved);
            setNeedsSignIn(true);
            return;
        }

        setNeedsSignIn(false);
        setStep(2);
    };

    const onSubmit = async (data: any) => {
        if (requiresCustomerAuthentication("submit", isAuthenticated)) {
            saveOrderDraft(getOrderDraftStorage(), data, true);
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
            formData.append("fulfillmentMode", data.deliveryMode === "Delivery" ? "courier" : "pickup");
            if (data.deliveryMode === "Delivery") formData.append("shippingAddress", JSON.stringify({ ...data.shippingAddress, recipientName: data.customerName, phone: data.phone, country: data.shippingAddress?.country || "India" }));
            if (data.offerCode) formData.append("couponCode", data.offerCode);

            // Group content fields securely into JSON
            const {
                customerName,
                phone,
                email,
                type,
                productId,
                quantity,
                deliveryMode,
                offerCode,
                attachments,
                ...dynamicContent
            } = data;

            const curatedContent = printTypeForProduct(selectedProduct) === "Wedding Card"
                ? (({ eventType, groomName, groomFather, printBrideName, brideName, brideFather, eventDate, eventTime, venue, rsvpWording, programBaratTime, programNikahTime, programRukhsatiTime, programWalimaTime, relativesNames, additionalContent }) => ({ eventType, groomName, groomFather, printBrideName, brideName, brideFather, eventDate, eventTime, venue, rsvpWording, programBaratTime, programNikahTime, programRukhsatiTime, programWalimaTime, relativesNames, additionalContent }))(dynamicContent)
                : printTypeForProduct(selectedProduct) === "Poster/Banner"
                    ? (({ posterSize, mainHeading, textContent }) => ({ posterSize, mainHeading, textContent }))(dynamicContent)
                    : {};
            formData.append("customizationData", JSON.stringify({ ...curatedContent, categoryFields: customFieldValues, textDirections }));
            formData.append("formSchemaVersion", String(selectedProduct?.category.formSchemaVersion ?? 1));

            if (attachments && attachments.length > 0) {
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
        } catch (error) {
            const status = (error as { response?: { status?: number } })?.response?.status;
            if (status === 401) {
                saveOrderDraft(getOrderDraftStorage(), data, true);
                setExpiredSignIn(true);
                setNeedsSignIn(true);
            } else {
                console.error("Submission failed", error);
                alert("Failed to submit enquiry. Please try again.");
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    if (step === 3 && successToken) {
        return (
            <main className="min-h-[70vh] bg-[#fbf8f2] px-4 py-12 sm:py-20">
                <section className="mx-auto max-w-xl rounded-3xl border border-[#e5dace] bg-white p-6 text-center shadow-xl shadow-[#392c22]/5 sm:p-10">
                    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#e9f2e8] text-[#47734d]"><CheckCircle2 className="h-9 w-9" /></span>
                    <p className="mt-6 text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">Al-Falah Art</p>
                    <h1 className="mt-2 font-serif text-3xl text-[#332921] sm:text-4xl">Your request is in</h1>
                    <p className="mt-3 text-sm leading-6 text-[#766a5e]">We’ve saved your order. Open it to review the advance payment and follow design updates.</p>
                    <div className="my-6 rounded-2xl bg-[#f7f2e9] p-5 text-left">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#8c624a]">Order ID</p>
                        <p className="mt-2 break-all font-mono text-lg font-semibold text-[#332921]">{successToken}</p>
                    </div>
                    <Link to={`/account/orders/${successToken}`} className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white transition hover:bg-[#64202f]">Open order & payment details</Link>
                    <p className="mt-4 text-xs leading-5 text-[#8a7d70]">Your proof, payment status, and pickup or delivery information will appear on this order page.</p>
                </section>
            </main>
        );
    }

    return (
        <main className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f]">
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
            <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">Custom print studio</p><h1 className="mt-2 font-serif text-4xl sm:text-5xl">Request a quote</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-[#766a5e]">Choose the product and quantity to see an estimate, then share the details for your print order.</p></div>
                <Link to="/catalog" className="inline-flex min-h-10 items-center text-sm font-semibold text-[#7c2638] hover:underline">Browse products <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </header>

            <nav aria-label="Quote request steps" className="mb-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-[#e5dace] bg-white shadow-sm">
                {[{ number: 1, title: "Choose product", subtitle: "Quantity & estimate" }, { number: 2, title: "Add details", subtitle: "Content & contact" }].map(({ number, title, subtitle }) => <div key={number} aria-current={step === number ? "step" : undefined} className={`flex items-center gap-3 p-4 sm:px-6 ${step === number ? "bg-[#f7f2e9]" : "bg-white"}`}><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${step >= number ? "bg-[#7c2638] text-white" : "bg-[#eee8df] text-[#766a5e]"}`}>{step > number ? <CheckCircle2 className="h-5 w-5" /> : number}</span><span className="min-w-0"><strong className={`block text-sm ${step === number ? "text-[#7c2638]" : "text-[#4f463d]"}`}>{title}</strong><span className="hidden text-xs text-[#8a7d70] sm:block">{subtitle}</span></span></div>)}
            </nav>

            {draftWasRestored && (
                <p role="status" className="mb-6 rounded-xl border border-[#cbdcc8] bg-[#edf5eb] p-4 text-sm text-[#365c3a]">
                    Your product and quantity were restored. Add the remaining order details below.
                </p>
            )}

            {needsSignIn && (
                <section role="status" className="mb-6 space-y-3 rounded-2xl border border-[#e5d4ac] bg-[#fff9e9] p-5 text-sm text-[#57452b] shadow-sm">
                    <p className="font-semibold">Sign in with Google to continue your quote.</p>
                    {expiredSignIn ? (
                        <p>Keep this page open so your typed details and selected files stay in this tab. Sign in in a new tab, then return here and submit again.</p>
                    ) : (
                        <p>We’ll restore your product, quantity, delivery choice, and offer code after sign-in. Add your event details, address, and files once you return.</p>
                    )}
                    {draftStorageError && !expiredSignIn && (
                        <p>This browser could not save the selection. You can still sign in, then choose the product again.</p>
                    )}
                    <a
                        href={googleSignInUrl("/enquiry")}
                        target={expiredSignIn ? "_blank" : undefined}
                        rel={expiredSignIn ? "noreferrer" : undefined}
                        className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-5 py-2.5 font-semibold text-white transition hover:bg-[#64202f]"
                    >
                        Continue with Google
                    </a>
                </section>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                {/* STEP 1: CONFIGURATION & PRICING */}
                {step === 1 && (
                    <section className="space-y-6 rounded-3xl border border-[#e5dace] bg-white p-5 shadow-xl shadow-[#392c22]/5 sm:p-8">
                        <div className="border-b border-[#eee6dc] pb-4"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8c624a]">Step 1 · Product & quantity</p><h2 className="mt-1 font-serif text-2xl text-[#332921] sm:text-3xl">Choose what you’d like printed</h2><p className="mt-2 text-sm text-[#766a5e]">Your estimate updates when you change the product, quantity, delivery, or offer code.</p></div>

                        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                            <div className="space-y-2">
                                <Label className="text-[#493d33]">Choose a product *</Label>
                                <Select
                                    value={productId || undefined}
                                    onValueChange={(val) => {
                                        if (typeof val === "string") {
                                            setValue("productId", val);
                                        }
                                    }}
                                    disabled={isLoadingProducts}
                                >
                                    <SelectTrigger className="h-11 w-full border-[#d8cbbd] bg-white text-[#332921] focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20">
                                        <SelectValue
                                            placeholder={
                                                isLoadingProducts
                                                    ? "Loading products..."
                                                    : "Select a product"
                                            }
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {products?.map((p) => (
                                            <SelectItem
                                                key={p.id}
                                                value={p.id}
                                            >
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {isProductsError && <p role="alert" className="text-xs text-[#9b293b]">Products could not be loaded. Refresh the page before requesting a quote.</p>}
                            </div>

                            <div className="space-y-2">
                                <Label className="text-[#493d33]">Quantity *</Label>
                                <Input
                                    className="h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                    type="number"
                                    min="1"
                                    {...register("quantity", {
                                        valueAsNumber: true,
                                    })}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label className="text-[#493d33]">How would you like to receive it? *</Label>
                                <Select
                                    onValueChange={(val) => {
                                        if (val) {
                                            setValue("deliveryMode", val);
                                        }
                                    }}
                                    defaultValue={deliveryMode}
                                >
                                    <SelectTrigger className="h-11 w-full border-[#d8cbbd] bg-white text-[#332921] focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Pickup">
                                            Shop Pickup (Free)
                                        </SelectItem>
                                        <SelectItem value="Delivery">
                                            Home Delivery (Charges Apply)
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        {selectedProduct && <div className="flex items-center gap-4 rounded-2xl border border-[#e5dace] bg-[#fbf8f2] p-4">
                            <ProductImage src={selectedProduct.imageUrl} alt={selectedProduct.name} className="h-24 w-24 rounded-xl sm:h-28 sm:w-28" />
                            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-[#8c624a]">{selectedProduct.category.name}</p><h3 className="mt-1 break-words font-serif text-xl text-[#332921]">{selectedProduct.name}</h3><p className="mt-1 break-all text-xs text-[#766a5e]">Product ID: {selectedProduct.id}</p></div>
                        </div>}
                        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"><label className="text-sm font-medium text-[#493d33]">Offer code <span className="font-normal text-[#8a7d70]">(optional)</span><Input className="mt-2 h-11 border-[#d8cbbd] bg-white uppercase focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" placeholder="Enter a promo code" {...register("offerCode")} /></label><p className="pb-2 text-xs text-[#8a7d70]">Any valid discount will be included in your estimate.</p></div>

                        <Button
                            type="button"
                            onClick={calculatePrice}
                            disabled={isCalculating || !productId || !selectedProduct}
                            className="h-12 w-full rounded-full bg-[#7c2638] text-white hover:bg-[#64202f]"
                        >
                            {isCalculating ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                                <Calculator className="mr-2 h-4 w-4" />
                            )}
                            Calculate Estimated Price
                        </Button>

                        {priceError && (
                            <p role="alert" className="rounded-xl bg-[#fff0ee] p-3 text-sm font-medium text-[#9b293b]">
                                {priceError}
                            </p>
                        )}

                        {pricingDetails && (
                            <div className="mt-4 rounded-2xl border border-[#e5dace] bg-[#fbf8f2] p-5 sm:p-6">
                                <h3 className="mb-4 flex items-center font-serif text-xl text-[#332921]">
                                    <IndianRupee className="mr-1 h-5 w-5 text-[#7c2638]" />{" "}
                                    Your estimate
                                </h3>
                                <div className="space-y-3 text-sm text-[#625950]">
                                    <div className="flex justify-between">
                                        <span>Unit Price:</span>{" "}
                                        <span>
                                            ₹
                                            {pricingDetails.unitPrice.toFixed(
                                                2,
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>Subtotal ({quantity} pcs):</span>{" "}
                                        <span>
                                            ₹
                                            {pricingDetails.subtotal.toFixed(2)}
                                        </span>
                                    </div>
                                    {pricingDetails.discount > 0 && (
                                        <div className="flex justify-between text-green-600">
                                            <span>Discount applied:</span>{" "}
                                            <span>
                                                - ₹
                                                {pricingDetails.discount.toFixed(
                                                    2,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                    {pricingDetails.deliveryCharge > 0 && (
                                        <div className="flex justify-between">
                                            <span>Delivery Charge:</span>{" "}
                                            <span>
                                                ₹
                                                {pricingDetails.deliveryCharge.toFixed(
                                                    2,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                    {pricingDetails.platformFee > 0 && (
                                        <div className="flex justify-between">
                                            <span>Platform/Handling Fee:</span>{" "}
                                            <span>
                                                ₹
                                                {pricingDetails.platformFee.toFixed(
                                                    2,
                                                )}
                                            </span>
                                        </div>
                                    )}
                                    <div className="mt-3 flex justify-between border-t border-[#e5dace] pt-3 text-lg font-bold text-[#332921]">
                                        <span>Total Amount:</span>{" "}
                                        <span>
                                            ₹
                                            {pricingDetails.totalPayable.toFixed(
                                                2,
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between gap-4 font-semibold text-[#7c2638]">
                                        <span>Advance to begin design:</span>{" "}
                                        <span>
                                            ₹
                                            {pricingDetails.advanceRequired.toFixed(
                                                2,
                                            )}
                                        </span>
                                    </div>
                                </div>
                                <p className="mt-4 text-xs leading-5 text-[#8a7d70]">This estimate uses the selected quantity and delivery. The studio will confirm details before printing.</p>

                                <Button
                                    type="button"
                                    onClick={proceedToDetails}
                                    disabled={isAuthLoading || isRestoringDraft}
                                    className="mt-6 h-12 w-full rounded-full bg-[#7c2638] text-white hover:bg-[#64202f]"
                                >
                                    {isRestoringDraft ? "Restoring your request…" : isAuthLoading ? "Checking sign-in…" : "Continue to order details"}{" "}
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </Button>
                            </div>
                        )}
                    </section>
                )}

                {/* STEP 2: CONTENT & CONTACT DETAILS */}
                {step === 2 && (
                    <div className="space-y-6">
                        <div className="flex flex-col gap-4 rounded-2xl bg-[#332721] p-4 text-white shadow-lg shadow-[#392c22]/10 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                            <div className="flex min-w-0 items-center gap-4">
                                {selectedProduct && <ProductImage src={selectedProduct.imageUrl} alt={selectedProduct.name} className="h-20 w-20 rounded-xl" />}
                                <div className="min-w-0"><p className="text-xs text-[#d8b879]">QUOTE ESTIMATE · {quantity} copies</p><p className="mt-1 truncate font-serif text-xl">{selectedProduct?.name || "Selected print"}</p><p className="mt-1 text-sm text-[#e3d9cc]">Estimated total · ₹{pricingDetails?.totalPayable.toFixed(2)}</p></div>
                            </div>
                            <Button type="button" variant="outline" onClick={() => setStep(1)} className="min-h-10 shrink-0 rounded-full border-white/30 bg-white/5 px-4 text-white hover:bg-white/15 hover:text-white">Change selection</Button>
                        </div>
                        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8c624a]">Step 2 · Order details</p><h2 className="mt-1 font-serif text-2xl text-[#332921] sm:text-3xl">Tell us how to make it yours</h2><p className="mt-2 text-sm text-[#766a5e]">Add the wording, event details, and a way for the studio to contact you.</p></div>

                        {deliveryMode === "Delivery" && <fieldset className="grid gap-4 rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6"><legend className="px-2 font-serif text-xl text-[#332921]">Delivery address</legend><div className="sm:col-span-2"><Label className="text-[#493d33]">Street address *</Label><Input className="mt-2 h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" {...register("shippingAddress.addressLine1")} required /></div><div className="sm:col-span-2"><Label className="text-[#493d33]">Apartment or landmark <span className="font-normal text-[#8a7d70]">(optional)</span></Label><Input className="mt-2 h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" {...register("shippingAddress.addressLine2")} /></div><div><Label className="text-[#493d33]">City *</Label><Input className="mt-2 h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" {...register("shippingAddress.city")} required /></div><div><Label className="text-[#493d33]">State <span className="font-normal text-[#8a7d70]">(optional)</span></Label><Input className="mt-2 h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" {...register("shippingAddress.state")} /></div><div><Label className="text-[#493d33]">Postal code *</Label><Input className="mt-2 h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" {...register("shippingAddress.postalCode")} required /></div></fieldset>}

                        {customFormFields.length > 0 && <section className="rounded-xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6"><h2 className="mb-4 border-b border-[#eee6dc] pb-3 font-serif text-xl text-[#332921]">Additional print details</h2><FormSchemaRenderer version={selectedProduct?.category.formSchemaVersion} fields={customFormFields} values={customFieldValues} directionOverrides={textDirections} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} onChange={(key, value) => setCustomFieldValues((current) => ({ ...current, [key]: value }))} /></section>}

                        {/* Wedding Card Specific Structured Fields */}
                        {selectedType === "Wedding Card" && (
                            <section className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6">
                                <h2 className="mb-5 border-b border-[#eee6dc] pb-3 font-serif text-2xl text-[#332921]">Wedding invitation details</h2>
                                <p className="mb-6 rounded-lg bg-[#f7f2e9] p-3 text-xs leading-5 text-[#695d51]">Write in English, Hindi, Urdu, or mix languages. On mobile, switch your keyboard language as needed. Use each field’s direction menu to set right-to-left or left-to-right layout.</p>
                                <div className="space-y-4">
                                    <label className="block max-w-sm text-sm font-medium text-[#493d33]">Event type *<select className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5" value={eventType} onChange={(event) => setValue("eventType", event.target.value)}><option value="Nikah">Nikah</option><option value="Walima">Walima</option><option value="Both">Both</option></select></label>
                                    <div className="grid gap-4 sm:grid-cols-2"><DirectionalInput label="Groom’s full name" registration={register("groomName")} required direction={directionFor("groomName")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /><DirectionalInput label="Groom’s father’s name" registration={register("groomFather")} required direction={directionFor("groomFather")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /></div>
                                    <div className="rounded-xl border border-[#eee6dc] p-4">
                                        <label className="flex items-center gap-3 text-sm font-semibold text-[#493d33]"><input type="checkbox" checked={printBrideName} onChange={(event) => { setValue("printBrideName", event.target.checked); if (!event.target.checked) setValue("brideName", ""); }} className="h-4 w-4 accent-[#7c2638]" />Include Bride’s Name?</label>
                                        <p className="mt-2 text-xs text-[#766a5e]">When off, the invitation uses only “D/o [father’s name]” for the bride.</p>
                                        <div className="mt-4 grid gap-4 sm:grid-cols-2">{printBrideName && <DirectionalInput label="Bride’s full name" registration={register("brideName")} required direction={directionFor("brideName")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} />}<DirectionalInput label="Bride’s father’s name" registration={register("brideFather")} required direction={directionFor("brideFather")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /></div>
                                    </div>
                                    <div className="grid gap-4 sm:grid-cols-2"><DirectionalInput label="Event date" type="date" registration={register("eventDate")} required /><DirectionalInput label="Event time" type="time" registration={register("eventTime")} required /><DirectionalTextarea label="Venue and address" registration={register("venue")} required direction={directionFor("venue")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /></div>
                                    <div className="rounded-xl bg-[#f7f2e9] p-4"><h3 className="font-medium text-[#493d33]">Program schedule <span className="font-normal text-[#8a7d70]">(optional)</span></h3><div className="mt-3 grid gap-4 sm:grid-cols-2"><DirectionalInput label="Barat time" type="time" registration={register("programBaratTime")} /><DirectionalInput label="Nikah time" type="time" registration={register("programNikahTime")} /><DirectionalInput label="Rukhsati time" type="time" registration={register("programRukhsatiTime")} /><DirectionalInput label="Walima time" type="time" registration={register("programWalimaTime")} /></div></div>
                                    <label className="block max-w-sm text-sm font-medium text-[#493d33]">RSVP wording<select className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5" {...register("rsvpWording")}><option value="Muntazir">Muntazir</option><option value="Azeezan">Azeezan</option></select></label>
                                    <DirectionalTextarea label="Relatives’ names" registration={register("relativesNames")} placeholder="Add names to include on the invitation" direction={directionFor("relativesNames")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} />
                                    <DirectionalTextarea label="Other program notes" registration={register("additionalContent")} placeholder="Any other wording or instructions" direction={directionFor("additionalContent")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} />
                                </div>
                            </section>
                        )}

                        {/* Poster / General Fallback Fields */}
                        {selectedType === "Poster/Banner" && (
                            <section className="rounded-xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6"><h2 className="mb-4 border-b border-[#eee6dc] pb-3 font-serif text-2xl text-[#332921]">Poster & pamphlet content</h2><p className="mb-5 text-xs leading-5 text-[#766a5e]">Enter your text in English, Hindi, Urdu, or a mix. Switch your phone keyboard language to type in another script.</p><label className="block max-w-xl text-sm font-medium text-[#493d33]">Choose a familiar size<select className="mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5" {...register("posterSize")}><option>Small Handbill (Notebook Size / A5)</option><option>Standard Wall Poster (A3)</option><option>Large Shop Poster (A2)</option><option>Door/Event Banner</option></select></label><div className="mt-4 space-y-4"><DirectionalInput label="Main heading or title" registration={register("mainHeading")} direction={directionFor("mainHeading")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /><DirectionalTextarea label="Complete text content" registration={register("textContent")} required direction={directionFor("textContent")} onDirectionChange={(key, direction) => setTextDirections((current) => ({ ...current, [key]: direction }))} /></div></section>
                        )}

                        {/* Customer Details & Uploads */}
                        <section className="space-y-6 rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6">
                            <div className="border-b border-[#eee6dc] pb-4"><h2 className="font-serif text-2xl text-[#332921]">Where should we reach you?</h2><p className="mt-2 text-sm text-[#766a5e]">We’ll use these details to confirm your quote and share design updates.</p></div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="text-[#493d33]">Full name *</Label>
                                    <Input
                                        className="h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                        {...register("customerName")}
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[#493d33]">WhatsApp / phone number *</Label>
                                    <Input className="h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20" type="tel" autoComplete="tel" placeholder="Your phone number" {...register("phone")} required />
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <Label className="text-[#493d33]">Email <span className="font-normal text-[#8a7d70]">(optional)</span></Label>
                                    <Input
                                        className="h-11 border-[#d8cbbd] bg-white focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                                        type="email"
                                        autoComplete="email"
                                        placeholder="you@example.com"
                                        {...register("email")}
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 rounded-xl border border-dashed border-[#d5c7b8] bg-[#fbf8f2] p-4">
                                <Label className="text-[#493d33]">Reference images or logos <span className="font-normal text-[#8a7d70]">(optional)</span></Label>
                                <Input
                                    className="h-auto border-0 bg-transparent px-0 py-1 file:mr-3 file:rounded-full file:bg-[#efe5d8] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#5f5145] focus-visible:ring-0"
                                    type="file"
                                    multiple
                                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                                    {...register("attachments")}
                                />
                                <p className="text-xs leading-5 text-[#8a7d70]">
                                    Add a reference sketch or logo to help us understand your idea. Up to 5 files, 20 MB each.
                                </p>
                            </div>

                            <p className="text-xs leading-5 text-[#8a7d70]">Submitting creates your order request. You can review the confirmed advance amount and design proof from your order page.</p>
                            <Button
                                type="submit"
                                size="lg"
                                className="mt-2 h-12 w-full rounded-full bg-[#7c2638] text-white hover:bg-[#64202f]"
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
                                        Sending your request…
                                    </>
                                ) : (
                                    "Submit quote request"
                                )}
                            </Button>
                        </section>
                    </div>
                )}
            </form>
        </div>
        </main>
    );
};
