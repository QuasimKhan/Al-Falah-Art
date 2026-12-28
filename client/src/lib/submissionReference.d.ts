import type { DraftStorage } from "./orderDraft";
import type { AxiosInstance } from "axios";
type Receipt = { id: string; amountPaise: number; method: string; verifiedAt?: string };
export function pendingReference(storage: DraftStorage | undefined, scope: string, now?: number): string | null;
export function reserveReference(storage: DraftStorage | undefined, scope: string, now?: number): string;
export function forgetReference(storage: DraftStorage | undefined, scope: string, key: string): void;
export function recoverReference<T extends { id: string } = Receipt>(api: AxiosInstance, path: string, key: string): Promise<T | null>;
export function recordCounterPayment(api: AxiosInstance, storage: DraftStorage | undefined, orderId: string,
    body: { amountPaise: number; method: string }): Promise<Receipt>;
export type SubmissionResult = { id: string; orderNumber: string; state: string };
export function submitOrderOnce(api: AxiosInstance, storage: DraftStorage | undefined, scope: string,
    form: FormData, onUploadProgress: (event: import("axios").AxiosProgressEvent) => void):
    Promise<{ recovered: boolean; order: SubmissionResult; key: string }>;
