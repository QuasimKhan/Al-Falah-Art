// Synthetic identities and artwork references. Never use as a live manifest.
export const examples = [
    ["Election Poster", "Election posters"],
    ["Premium Card", "Premium cards"],
    ["Potli", "Potli bags"],
    ["Epics Embroidered Bridal Potli Batwa Bags – sample gold", "Embroidered Bridal Potli Bags"],
    ["Poster 1", "Samajwadi Party Campaign Poster"],
];
export const records = examples.map(([name], i) => ({
    resource: i < 3 ? "category" : "product", id: (i+1).toString().repeat(24), __v: 8,
    name, localizedName: { ...(i !== 2 && { en: name }), hi: "नाम", ur: "نام" },
    slug: "unchanged-" + i, imageUrl: i < 3 ? null : "/fixture/art-" + i, formSchemaVersion: 7,
}));
export const manifest = records.map(({ resource, id, name, localizedName, imageUrl, __v }, i) => ({
    resource, id, expectedVersion: __v, reviewed: true,
    before: { name, "localizedName.en": localizedName.en ?? null, imageUrl },
    proposed: { name: examples[i][1], ...(localizedName.en && { "localizedName.en": examples[i][1] }),
        ...(i === 1 && { imageUrl: "https://approved.example/cover" }) },
    ...(i === 1 && { approvedCover: "https://approved.example/cover" }),
    ...(i >= 3 && { verifiedImage: imageUrl }),
    ...(i === 4 && { confirmedParty: "Samajwadi Party" }),
}));
