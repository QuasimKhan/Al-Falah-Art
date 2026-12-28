// undefined means optional and absent. null means supplied but unsafe.
export function carrierDestination(input) {
    if (input === undefined) return undefined;
    if (typeof input !== "string") return null;
    const value = input.trim();
    if (!value) return undefined;
    if (value.length > 2048 || !/^https:\/\/[^/?#]/i.test(value) ||
        /[\s\\\p{Cc}]|%(?![0-9a-f]{2})/iu.test(value) || value.slice(8).split(/[/?#]/, 1)[0].includes("@")) return null;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : null;
    } catch { return null; }
}
