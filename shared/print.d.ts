/** Wire types shared by Express handlers and the storefront. Monetary units are paise. */
export interface PrintVariant {
    id: string;
    label: string;
    reference: string;
    width: number;
    height: number;
    unit: 'inch' | 'ft';
    quality?: string;
    gsm?: number;
    backing?: string;
    finish?: string;
    color?: string;
    stockKey: string;
    tiers: PricingSlab[];
    sharedRatesFrom?: string;
}
export interface CustomSizing {
    method: 'area' | 'sheet';
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    rotate: boolean;
}
export interface SizeChoice {
    variantId: string;
    width?: number;
    height?: number;
    unit?: 'inch' | 'ft';
}
export interface EstimateRequest {
    offlineBalance?:boolean;
    stockVariant?: string;
    choice?: SizeChoice;
    productId: string;
    quantity: number;
    fulfillmentMode: 'pickup' | 'courier';
    couponCode?: string;
}
export type LocalText = {en:string;hi:string;ur:string};
export interface FeeConfig {
    enabled:boolean; label:LocalText; feeMode:'ABSORB'|'ADDITIVE_PERCENT'|'GROSS_UP'|'FLAT'|'HYBRID';
    percentBps:number; gstOnFeePercentBps:number; flatFeePaise:number; minFeePaise:number;
    maxFeePaise:number|null; appliesToOnlineOnly:boolean; partialInstallmentBehavior:'EACH'|'ADVANCE_ONLY';
    refundable:boolean;
}
export interface FeeSnapshot {
    subtotalPaise:number;discountPaise:number;shippingPaise:number;taxPaise:number;
    platformFeeBasePaise:number;platformFeeGstPaise:number;platformFeeTotalPaise:number;
    grandTotalPaise:number;feeConfigVersion:string;label:LocalText;refundable:boolean;
    advanceTotalPaise?:number;advanceFeePaise:number;balanceFeePaise:number;onlineOnly:boolean;offlineBalance:boolean;
    percentBps:number;gstOnFeePercentBps:number;
}
export interface Quote {
    feeBreakdownSnapshot?:FeeSnapshot;
    compareAtPaise?:number;
    offerLabel?:LocalText;
    promotionGroupSize?:number;
    promotionVersion?:number;
    promotionId?:string;
    promotionDiscountPaise?:number;
    revision?: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    printChoice?: { label: string; stockKey: string; basis: string; variantId: string; ratePaise: number };
    unitPricePaise: number;
    subtotalPaise: number;
    discountPaise: number;
    deliveryChargePaise: number;
    platformFeePaise: number;
    totalPaise: number;
    advancePaise: number;
    balancePaise: number;
}
export interface CheckoutSelection {
    source: 'admin_template' | 'customer_artwork' | 'studio_request';
    templateId?: string;
    personalizationData?: Record<string, string>;
}
export interface PrintOptions {
    dimensionLabel: string;
    paperGsm: string;
    finish: string;
    bleedMm: string;
    marginNotes: string;
}
export interface CatalogPage<T> {
    items: T[];
    nextCursor: string | null;
    hasMore: boolean;
}
export interface Submission extends EstimateRequest {
    emailOptIn?: boolean;
    contactName: string;
    phone: string;
    email: string;
    stockVariant: string;
    expectedRevision: string;
    expectedTotalPaise: number;
    expectedAdvancePaise: number;
    printType: string;
    formSchemaVersion: number;
    designSelection: CheckoutSelection;
    printSpecifications: PrintOptions;
    customizationData: Record<string, unknown>;
    shippingAddress?: Record<string, string>;
}

export interface CatalogMetadata {
    title: string;
    description: string;
    canonicalUrl: string;
}

export interface CatalogCategory {
    localizedDescription?: Partial<Record<"hi" | "en" | "ur", string>>;
    formSchemaVersion: number;
    formSchema: CatalogFormField[];
    localizedName?: Partial<Record<"hi" | "en" | "ur", string>>;
    id: string;
    slug: string;
    name: string;
    imageUrl?: string;
    briefType?: "Wedding Card" | "Poster/Banner" | "General";
    printFamily?: "card" | "poster_banner" | "custom_print" | "unclassified";
    designSourcePolicy?:
    | "admin_template_only"
    | "template_or_customer_artwork"
    | "studio_or_customer_artwork";
    description?: string;
    isActive?: boolean;
    metadata: CatalogMetadata;
}

export interface PricingSlab {
    minQty: number;
    maxQty: number | null;
    unitPricePaise: number;
}

export interface CatalogFormField {
    key: string;
    label: string | { en?: string; hi?: string; ur?: string };
    type: "text" | "textarea" | "number" | "date" | "time" | "select" | "checkbox";
    required?: boolean;
    direction?: "auto" | "ltr" | "rtl";
    options?: Array<{ value: string; label: string | { en?: string; hi?: string; ur?: string } }>;
    minLength?: number;
    maxLength?: number;
    minimum?: number;
    maximum?: number;
}

export interface CatalogProduct {
    fulfillmentType?:'READY_TO_SHIP'|'PRINT_CUSTOM';
    requiresArtwork?:boolean;
    requiresProofApproval?:boolean;
    sku?:string;
    compareAtPaise?:number;
    offerLabel?:LocalText;
    ratingAvg?:number;ratingCount?:number;ratingDistribution?:Record<string,number>;
    shippingWeightGrams?: number;
    gallery?: string[];
    printVariants?: PrintVariant[];
    customSizing?: CustomSizing;
    estimatedDays?: number;
    localizedName?: CatalogCategory["localizedName"];
    localizedDescription?: CatalogCategory["localizedName"];
    id: string;
    slug: string;
    name: string;
    description: string;
    sizeLabel?: string;
    imageUrl?: string;
    isActive?: boolean;
    designSourcePolicy?:
    | "admin_template_only"
    | "template_or_customer_artwork"
    | "studio_or_customer_artwork";
    printSpecificationOptions?: {
        dimensions: Array<{ label: string; width: number; height: number; unit: "mm" | "cm" | "in" }>;
        paperGsmOptions: number[];
        finishes: string[];
        bleedOptionsMm: number[];
        minimumImageResolutionPx?: { width: number; height: number };
    };
    category: Pick<
        CatalogCategory,
        "id" | "slug" | "name" | "localizedName" | "briefType" | "printFamily" | "designSourcePolicy"
    > & { formSchemaVersion: number; formSchema: CatalogFormField[] };
    variants?: Array<{ key: string; available: number }>;
    pricingSlabs: PricingSlab[];
    metadata: CatalogMetadata;
}
