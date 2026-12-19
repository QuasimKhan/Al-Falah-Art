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
    tiers: Array<{ minQty: number; maxQty: number | null; unitPricePaise: number }>;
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
    choice?: SizeChoice;
    productId: string;
    quantity: number;
    fulfillmentMode: 'pickup' | 'courier';
    couponCode?: string;
}
export interface Quote {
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
    expectedRevision?: string;
    expectedTotalPaise: number;
    expectedAdvancePaise: number;
    printType: string;
    formSchemaVersion: number;
    designSelection: CheckoutSelection;
    printSpecifications: PrintOptions;
    customizationData: Record<string, unknown>;
    shippingAddress?: Record<string, string>;
}
