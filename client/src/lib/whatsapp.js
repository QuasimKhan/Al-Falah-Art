import { orderMessage } from "./orderMessages.js";
// Local input uses India's national format. Other regions require a leading +.
export function phoneDigits(value) {
    if (typeof value !== "string") return "";
    const text = value.trim();
    if (!/^\+?[0-9 ().-]+$/.test(text)) return "";
    let digits = text.replace(/\D/g, "");
    if (!text.startsWith("+")) {
        if (/^0[1-9]\d{9}$/.test(digits)) digits = digits.slice(1);
        if (/^[1-9]\d{9}$/.test(digits)) digits = "91" + digits;
        if (!/^91[1-9]\d{9}$/.test(digits)) return "";
    }
    if (digits.startsWith("91") && !/^91[1-9]\d{9}$/.test(digits)) return "";
    return /^[1-9]\d{9,14}$/.test(digits) ? digits : "";
}

export function callLink(phone) {
    const digits = phoneDigits(phone);
    return digits ? "tel:+" + digits : undefined;
}

export function chatLink(phone, message) {
    const digits = phoneDigits(phone);
    if (!digits) return undefined;
    return "https://wa.me/" + digits + (message ? "?" + new URLSearchParams({ text: message }) : "");
}

export function createWhatsAppLink(phone, orderNumber, status, role, orderUrl, locale) {
    const message = orderMessage({ orderNumber, status, role, link: orderUrl, locale });
    return chatLink(phone, message) ?? null;
}
