const states = {
    "PENDING_ADVANCE": ["Advance due","अग्रिम भुगतान बाकी","پیشگی ادائیگی باقی"],
    "CONFIRMED": ["Confirmed","पुष्टि हुई","تصدیق ہو گئی"],
    "ARTWORK_REVIEW": ["Artwork review","फ़ाइल की जाँच","فائل کی جانچ"],
    "DESIGNING": ["Design in progress","डिज़ाइन बन रहा है","ڈیزائن بن رہا ہے"],
    "PROOF_SHARED": ["Review your proof","प्रूफ़ जाँचें","پروف دیکھیں"],
    "REVISION_REQUESTED": ["Revision requested","बदलाव का अनुरोध","تبدیلی کی درخواست"],
    "APPROVED_FOR_PRINT": ["Approved for print","छपाई की मंज़ूरी मिली","چھپائی کی منظوری ملی"],
    "PRINTING": ["In press","छपाई जारी है","چھپائی جاری ہے"],
    "QUALITY_CHECK": ["Quality check","गुणवत्ता की जाँच","معیار کی جانچ"],
    "READY_FOR_PICKUP": ["Ready for pickup","ले जाने के लिए तैयार","وصولی کے لیے تیار"],
    "READY_FOR_DISPATCH": ["Ready to dispatch","भेजने के लिए तैयार","بھیجنے کے لیے تیار"],
    "DISPATCHED": ["On the way","रास्ते में है","راستے میں ہے"],
    "COMPLETED": ["Completed","पूरा हुआ","مکمل"],
    "CANCELLED": ["Cancelled","रद्द हुआ","منسوخ"],
    "ARTWORK_CHANGES_REQUIRED": ["Updated artwork needed","नई फ़ाइल चाहिए","نئی فائل درکار ہے"],
    "CANCELLATION_REQUESTED": ["Cancellation requested","रद्द करने का अनुरोध","منسوخی کی درخواست"],
    "REFUND_PENDING": ["Refund pending","रिफ़ंड लंबित","رقم کی واپسی زیر التوا"],
    "REFUNDED": ["Refunded","राशि वापस की गई","رقم واپس کر دی گئی"],
    "SUBMITTED": ["Submitted","जमा किया गया","جمع ہو گیا"],
    "UNDER_REVIEW": ["Under review","जाँच जारी है","جانچ جاری ہے"],
    "REVISED_BY_CUSTOMER": ["Updated by customer","ग्राहक ने बदलाव किया","گاہک نے تبدیل کیا"],
    "CONTENT/DESIGN_APPROVED": ["Content/design approved","सामग्री या डिज़ाइन मंज़ूर","مواد یا ڈیزائن منظور"],
    "AWAITING_PAYMENT": ["Awaiting payment","भुगतान का इंतज़ार","ادائیگی کا انتظار"],
    "PAYMENT_CONFIRMED": ["Payment confirmed","भुगतान की पुष्टि हुई","ادائیگی کی تصدیق ہو گئی"],
    "IN_PRODUCTION": ["In production","काम जारी है","کام جاری ہے"],
    "OUT_FOR_DELIVERY": ["Out for delivery","डिलीवरी के लिए निकला","ترسیل کے لیے روانہ"],
    "PAYMENT_UNDER_REVIEW": ["Payment under review","भुगतान की जाँच जारी है","ادائیگی کی جانچ جاری ہے"],
    "UNKNOWN": ["Contact the studio for an update","स्थिति के लिए स्टूडियो से संपर्क करें","صورتحال جاننے کے لیے اسٹوڈیو سے رابطہ کریں"],
};

const localeIndex = locale => locale === "ur" ? 2 : locale === "hi" ? 1 : 0;
export function stateLabel(value, locale = "en") {
    const key = value.trim().replaceAll(" ", "_").toUpperCase();
    return (Object.hasOwn(states, key) ? states[key] : states.UNKNOWN)[localeIndex(locale)];
}

export const isolate = value => "\u2068" + value + "\u2069";
export function localDate(value, locale = "en", time = false) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString(locale + "-IN", {
        dateStyle: "medium", ...(time && { timeStyle: "short" }), timeZone: "Asia/Kolkata",
    });
}

export function orderMessage({ orderNumber, status, role, locale = "en", link, outstandingPaise, paymentReview, date }) {
    const i = localeIndex(locale);
    const preamble = role === "customer"
        ? ["Salaam! Al-Falah Art, I’m asking about order", "नमस्ते! अल-फ़लाह आर्ट, मेरे ऑर्डर के बारे में बताएँ", "السلام علیکم! الفلاح آرٹ، میرے آرڈر کے بارے میں بتائیں"]
        : ["Salaam! Order", "नमस्ते! ऑर्डर", "السلام علیکم! آرڈر"];
    const lines = [
        preamble[i] + " " + isolate(orderNumber),
        ["Status", "स्थिति", "حالت"][i] + " · " + stateLabel(status, locale),
    ];
    if (paymentReview) lines.push(stateLabel("PAYMENT_UNDER_REVIEW", locale));
    else if (Number.isSafeInteger(outstandingPaise) && outstandingPaise >= 0) {
        const amount = new Intl.NumberFormat(locale + "-IN", { style: "currency", currency: "INR" }).format(outstandingPaise / 100);
        lines.push(["Remaining", "बाकी", "بقایا"][i] + " · " + isolate(amount));
    }
    if (date) lines.push(["Estimated date", "अनुमानित तारीख", "متوقع تاریخ"][i] + " · " + isolate(localDate(date, locale)));
    if (link) lines.push(link);
    return lines.join("\n");
}
