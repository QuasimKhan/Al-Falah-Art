import type { CatalogProduct, CheckoutSelection, SizeChoice, PrintOptions } from "../../../shared/print";
export interface OrderDraft {
    productId: string;
    quantity: number;
    deliveryMode: "Pickup" | "Delivery";
    offerCode: string;
    variant: string;
    source: CheckoutSelection["source"];
    options: PrintOptions;
    choice?: SizeChoice;
    formVersion: number;
    revision: string;
    policy: CatalogProduct["designSourcePolicy"];
}

export interface DraftStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export function getOrderDraftStorage(): DraftStorage | undefined;
export function saveOrderDraft(storage: DraftStorage | undefined, values: OrderDraft): string;
export function readOrderDraft(storage: DraftStorage | undefined, params: URLSearchParams): OrderDraft | null;
export function eligibleDraft(draft: OrderDraft | null, product: CatalogProduct): OrderDraft | null;
export function clearOrderDraft(storage: DraftStorage | undefined, nonce: string): void;
