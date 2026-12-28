// Offline preview only. No database imports, credentials, write mode or mutation API.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const fields = ["name", "localizedName.en", "imageUrl"];
const titles = new Map([
    ["Election Poster", "Election posters"], ["Premium Card", "Premium cards"], ["Potli", "Potli bags"],
    ["Poster 1", "Samajwadi Party Campaign Poster"],
]);
const value = (row, field) => (field === "localizedName.en" ? row.localizedName?.en : row[field]) ?? null;

export function contentPreview(records, manifest) {
    if (!Array.isArray(records) || !Array.isArray(manifest)) throw Error("Supply two arrays");
    const results = manifest.map(entry => {
        const { resource, id, expectedVersion, before, proposed } = entry;
        const skip = reason => ({ resource, id, reason, changes: [] });
        if (entry.reviewed !== true || !["category", "product"].includes(resource) ||
            !/^[0-9a-f]{24}$/.test(id) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
            !before || !proposed || typeof before.name !== "string" || !before.name.trim() ||
            !fields.every(field => Object.hasOwn(before, field)) ||
            !Object.keys(proposed).length || Object.keys(proposed).some(field => !fields.includes(field)))
            return skip("incomplete review");
        const same = item => item.id === id && item.resource === resource;
        const matches = records.filter(same);
        if (!matches.length) return skip("missing");
        if (matches.length !== 1 || manifest.filter(same).length !== 1) return skip("ambiguous");
        const row = matches[0];
        const title = titles.get(before.name) ||
            (before.name.startsWith("Epics Embroidered Bridal Potli Batwa Bags") ? "Embroidered Bridal Potli Bags" : null);
        const product = before.name === "Poster 1" || title === "Embroidered Bridal Potli Bags";
        if (!title || product !== (resource === "product")) return skip("unexpected target");
        if (records.some(other => other !== row && other.resource === resource &&
            [other.name, other.localizedName?.en].some(label => label === before.name || label === title))) return skip("ambiguous");
        if (proposed.name !== undefined || proposed["localizedName.en"] !== undefined) {
            const english = before["localizedName.en"];
            if (proposed.name !== title || (english && english !== before.name && english !== title) ||
                (english ? proposed["localizedName.en"] !== title : Object.hasOwn(proposed, "localizedName.en")))
                return skip("unapproved English fields");
        }
        if (product && (!before.imageUrl || entry.verifiedImage !== before.imageUrl ||
            (before.name === "Poster 1" && entry.confirmedParty !== "Samajwadi Party")))
            return skip("unverified artwork");
        if (Object.hasOwn(proposed, "imageUrl")) {
            const fallback = proposed.imageUrl === null && entry.useInvitationFallback === true &&
                !entry.approvedCover && !!before.imageUrl && row.briefType === "Wedding Card" &&
                !records.some(p => p.resource === "product" && p.categoryId === id && p.isActive && p.imageUrl);
            const replacement = typeof proposed.imageUrl === "string" && !entry.useInvitationFallback &&
                proposed.imageUrl === entry.approvedCover && URL.canParse(proposed.imageUrl) &&
                new URL(proposed.imageUrl).protocol === "https:";
            if (before.name !== "Premium Card" || !(fallback || replacement)) return skip("unverified cover");
        }
        const changes = Object.entries(proposed).filter(([field, after]) => value(row, field) !== after)
            .map(([field, after]) => ({ field, before: value(row, field), after }));
        if (!changes.length) return skip("already correct");
        if (row.__v !== expectedVersion || fields.some(field => value(row, field) !== before[field]))
            return skip("changed");
        return { resource, id, expectedVersion, changes };
    });
    const proposed = results.filter(result => result.changes.length).length;
    return { counts: { proposed, skipped: results.length - proposed, mutations: 0 }, results };
}

// Reconstruct only the changes that actually passed the original review.
// The caller must still review the preview against current admin data.
export function rollbackPreview(original, manifest, current) {
    const approved = contentPreview(original, manifest);
    return approved.results.map(({ resource, id, changes, expectedVersion }) => {
        const matches = current.filter(row => row.resource === resource && row.id === id);
        const skip = reason => ({ resource, id, reason, changes: [] });
        if (!changes.length || matches.length !== 1) return skip("missing or ambiguous review");
        const row = matches[0];
        if (!Number.isSafeInteger(row.__v) || row.__v <= expectedVersion) return skip("stale version");
        if (!changes.every(({field,after}) => value(row,field) === after))
            return skip("edited since publication");
        return { resource, id, expectedVersion: row.__v,
            changes: changes.map(({field,before,after}) => ({field,before:after,after:before})) };
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const paths = process.argv.slice(2);
    if (paths.length !== 2 || paths.some(path => path.startsWith("-"))) throw Error("Expected records.json and reviewed-manifest.json");
    const [records, manifest] = await Promise.all(paths.map(async path => JSON.parse(await readFile(path, "utf8"))));
    console.log(JSON.stringify(contentPreview(records, manifest), null, 2));
}
