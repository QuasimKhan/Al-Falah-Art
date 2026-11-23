export function createWhatsAppLink(phone, orderNumber, status, role, orderUrl) {
    let digits = phone.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("0"))
        digits = digits.slice(1);
    if (digits.length === 10) digits = `91${digits}`;
    if (!digits) return null;
    const message =
        role === "customer"
            ? `Salaam! Al-Falah Art, I’m asking about order ${orderNumber} (current status: ${status}).`
            : `Salaam from Al-Falah Art. Your order ${orderNumber} is now ${status}.${orderUrl ? ` View your order: ${orderUrl}` : " Please reply if you need help."}`;
    return `https://wa.me/${digits}?${new URLSearchParams({ text: message }).toString()}`;
}
