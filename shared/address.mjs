const limits = { recipientName:120, phone:32, addressLine1:180, addressLine2:180, city:100, state:100, postalCode:20, country:80 };
const optional = new Set(["addressLine2","state"]);
const latinDigits = value => value.replace(/[०-९۰-۹٠-٩]/gu, digit =>
    String(digit.charCodeAt(0) - (digit >= "०" ? 0x966 : digit >= "۰" ? 0x6f0 : 0x660)));

// Validate before applying any defaults or persisting the snapshot. Lengths
// follow Mongoose's UTF-16 limits. Never shorten a street or recipient name.
export function deliveryAddress(input, saved = false) {
    const errors = {};
    const data = {};
    if (!input || typeof input !== "object" || Array.isArray(input))
        return { errors: { _form: "Check the form and try again." } };
    if (Object.keys(input).some(key => !Object.hasOwn(limits,key) && !(saved && key === "isDefault")))
        errors._form = "Check the form and try again.";
    if (saved && input.isDefault !== undefined && typeof input.isDefault !== "boolean")
        errors.isDefault = "Choose yes or no.";
    for (const [key, max] of Object.entries(limits)) {
        const raw = key === "country" && input.country === undefined ? "India" : input[key];
        if (raw === undefined && optional.has(key)) continue;
        if (typeof raw !== "string") { errors[key] = "Enter text for this field."; continue; }
        const value = raw.trim();
        if (!optional.has(key) && !value) errors[key] = "This field is required.";
        else if (value.length > max) errors[key] = "Enter no more than " + max + " characters.";
        else if (/[\u0000-\u001f\u007f]/u.test(value)) errors[key] = "Check this field.";
        else data[key] = value;
    }
    const india = /^(?:india|in|भारत|بھارت|ہندوستان)$/iu.test(data.country);
    if (india) data.country = "India";
    if (data.phone) {
        let phone = latinDigits(data.phone).replace(/[ ().-]/g,"");
        if (india && /^(?:\+?91|0)?[1-9]\d{9}$/.test(phone)) phone = "+91" + phone.slice(-10);
        if (!/^\+[1-9]\d{6,14}$/.test(phone) || (phone.startsWith("+91") && !/^\+91[1-9]\d{9}$/.test(phone)))
            errors.phone = "Enter a 10-digit Indian number or include the international prefix (+).";
        else data.phone = phone;
    }
    if (data.postalCode) {
        const code = latinDigits(data.postalCode);
        if (india) {
            if (!/^[1-9]\d{2} ?\d{3}$/.test(code)) errors.postalCode = "Enter a valid six-digit PIN.";
            else data.postalCode = code.replace(" ", "");
        } else if (!/^[\p{L}\p{N}][\p{L}\p{N} -]*[\p{L}\p{N}]$/u.test(code))
            errors.postalCode = "Enter a valid postal code.";
        else data.postalCode = code;
    }
    return Object.keys(errors).length ? { errors } : { data };
}
