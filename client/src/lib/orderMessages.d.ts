import type { Locale } from "./studio";
export function stateLabel(value: string, locale?: Locale): string;
export function isolate(value: string | number): string;
export function localDate(value: string, locale?: Locale, time?: boolean): string;
export function orderMessage(fields: {
    orderNumber: string;
    status: string;
    role: "customer" | "admin";
    locale?: Locale;
    link?: string;
    outstandingPaise?: number;
    paymentReview?: boolean;
    date?: string;
}): string;
