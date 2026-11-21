export interface OrderDraft {
    version: 1;
    type: "Wedding Card" | "Poster/Banner" | "General";
    productId: string;
    designId: string;
    quantity: number;
    deliveryMode: "Pickup" | "Delivery";
    offerCode: string;
    resumeToDetails: boolean;
}

export interface DraftStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export function getOrderDraftStorage(): DraftStorage | undefined;
export function createOrderDraft(values: object, resumeToDetails?: boolean): OrderDraft;
export function saveOrderDraft(storage: DraftStorage | undefined, values: object, resumeToDetails?: boolean): boolean;
export function readOrderDraft(storage: DraftStorage | undefined): OrderDraft | null;
export function clearOrderDraft(storage: DraftStorage | undefined): void;
