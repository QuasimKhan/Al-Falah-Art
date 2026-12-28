import test from "node:test";
import assert from "node:assert/strict";
import { contentPreview, rollbackPreview } from "./contentPreview.mjs";
import { records, manifest, examples } from "./contentFixtures.mjs";

test("offline review limits all five titles and one cover to reviewed records and exact English fields", () => {
    const sibling = { ...records[3], name: records[3].name + " silver", localizedName: {}, id: "e".repeat(24) };
    const potli = { resource: "product", name: "Potli", id: "f".repeat(24) };
    const rows = [...records, sibling, potli];
    const original = structuredClone(rows);
    const report = contentPreview(rows, manifest);
    assert.deepEqual(rows, original);
    assert.deepEqual(report.counts, { proposed: 5, skipped: 0, mutations: 0 });
    const edited = structuredClone(rows);
    for (const [i, result] of report.results.entries()) {
        assert.equal(result.id, records[i].id);
        const row = edited[i];
        for (const { field, after } of result.changes) {
            if (field === "localizedName.en") row.localizedName.en = after;
            else row[field] = after;
        }
        row.__v++;
        assert.equal(row.localizedName.en || row.name, examples[i][1]);
        assert.equal(row.slug, records[i].slug);
        assert.equal(row.formSchemaVersion, 7);
        assert.equal(row.localizedName.ur, "نام");
    }
    assert.deepEqual(edited.slice(5), [sibling, potli]);
    assert.equal(contentPreview(edited, manifest).counts.proposed, 0);
});

test("missing, ambiguous, changed, partial and unverified inputs fail closed", () => {
    const [item] = records;
    const reason = (data, entry = manifest[0]) => contentPreview(data, [entry]).results[0].reason;
    assert.equal(reason([]), "missing");
    assert.equal(reason([item, item]), "ambiguous");
    assert.equal(reason([{ ...item, __v: 9 }]), "changed");
    assert.equal(reason([{ ...item, name: "Replaced" }]), "changed");
    assert.equal(reason(records, { ...manifest[4], confirmedParty: "unconfirmed" }), "unverified artwork");
    assert.equal(reason(records, { ...manifest[4], verifiedImage: null }), "unverified artwork");
    assert.equal(reason([...records, { ...records[4], id: "d".repeat(24) }], manifest[4]), "ambiguous");
    assert.equal(reason(records, { ...manifest[3], before: { ...manifest[3].before, name: "Epics Embroidered Bridal Potli Batwa Bags...", "localizedName.en": "Epics Embroidered Bridal Potli Batwa Bags..." } }), "changed");
    assert.equal(reason(records, { ...manifest[1], approvedCover: null }), "unverified cover");
});

test("a reviewed invitation fallback requires an eligible category with no product image", () => {
    const row = { ...records[1], briefType: "Wedding Card", imageUrl: "https://example.test/incorrect.jpg" };
    const item = { ...manifest[1], before: { ...manifest[1].before, imageUrl: row.imageUrl },
        approvedCover: undefined, proposed: { ...manifest[1].proposed, imageUrl: null }, useInvitationFallback: true };
    const product = { resource: "product", categoryId: row.id, isActive: true, imageUrl: "other.jpg" };
    const preview = (rows, action = item) => contentPreview(rows, [action]).results[0];
    assert.equal(preview([row], { ...item, useInvitationFallback: false }).reason, "unverified cover");
    assert.equal(preview([{ ...row, briefType: "General" }]).reason, "unverified cover");
    assert.equal(preview([row, product]).reason, "unverified cover");
    assert.equal(preview([row], { ...item, approvedCover: row.imageUrl }).reason, "unverified cover");
    const report = preview([row]);
    assert.deepEqual(report.changes.at(-1), { field: "imageUrl", before: row.imageUrl, after: null });
    const published = { ...row, name: item.proposed.name, localizedName: {en:item.proposed.name}, __v: row.__v+1 };
    delete published.imageUrl;
    assert.equal(preview([published]).reason, "already correct");
    assert.equal(rollbackPreview([row], [item], [published])[0].changes.at(-1).after, row.imageUrl);
});

test("disposable rollback uses the fresh version, protects subsequent edits and never changes public data", () => {
    function simulate(rows, preview) {
        const copy = structuredClone(rows);
        for (const item of preview) {
            const row = copy.find(x => x.resource === item.resource && x.id === item.id);
            assert.equal(row.__v, item.expectedVersion);
            for (const {field,before,after} of item.changes) {
                const object = field === "localizedName.en" ? row.localizedName : row;
                const key = field === "localizedName.en" ? "en" : field;
                assert.equal(object[key], before);
                object[key] = after;
            }
            row.__v++;
        }
        return copy;
    }
    const published = simulate(records,contentPreview(records,manifest).results);
    assert.equal(contentPreview(published,manifest).counts.proposed,0);
    const changed = structuredClone(published);
    changed[1].imageUrl = "/different";
    changed[1].__v++;
    changed[2].__v = records[2].__v;
    const conflict = rollbackPreview(records,manifest,changed);
    assert.deepEqual(conflict[1].changes,[]);
    assert.deepEqual(conflict[2].changes,[]);
    published[0].localizedName.hi = "नया";
    published[0].__v++;
    const plan = rollbackPreview(records,manifest,published);
    assert.equal(plan[0].expectedVersion,10);
    const restored = simulate(published,plan);
    const expected = structuredClone(records);
    expected[0].localizedName.hi = "नया";
    for (const [i,row] of restored.entries())
        assert.deepEqual(row,{ ...expected[i], __v:published[i].__v+1 });
    assert.ok(rollbackPreview(records,manifest,restored).every(p => !p.changes.length));
    assert.ok(contentPreview(restored,manifest).results.every(p => p.reason === "changed"));
    const renewed = manifest.map((item,i) => ({...item,expectedVersion:restored[i].__v}));
    assert.equal(contentPreview(restored,renewed).counts.proposed,5);
});
