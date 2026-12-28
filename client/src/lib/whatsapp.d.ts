export function phoneDigits(phone?: string): string;
export function chatLink(phone?: string, message?: string): string | undefined;
export function callLink(phone?: string): string | undefined;
export declare function createWhatsAppLink(phone: string, orderNumber: string, status: string, role: "customer" | "admin", orderUrl?: string, locale?: import("./studio").Locale): string | null;
