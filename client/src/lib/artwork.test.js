import test from "node:test";
import assert from "node:assert/strict";
import { appendArtwork, selectArtwork } from "./artwork.js";

test("an invalid replacement clears all attachments before review or submission", async () => {
    const a = new File(["previous"], "a.pdf", { type: "application/pdf" });
    const b = new File(["new"], "b.png", { type: "image/png" });
    const empty = new File([], "empty.pdf", { type: "application/pdf" });
    const tooLarge = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "oversize.png", { type: "image/png" });
    for (const replacement of [[a, empty], [tooLarge], Array(6).fill(b), [new File(["x"], "bad.txt")]]) {
        let selection = selectArtwork([a]);
        assert.deepEqual(selection.files, [a]);
        selection = selectArtwork(replacement);
        assert(selection.invalid);
        assert.deepEqual(selection.files, []);
        const form = new FormData();
        assert.equal(appendArtwork(form, selection.files), false);
        assert.deepEqual(form.getAll("attachments"), []);
        assert.equal(appendArtwork(form, selectArtwork([b]).files), true);
        const parts = form.getAll("attachments");
        assert.equal(parts.length, 1);
        assert.equal(parts[0].name, "b.png");
        assert.equal(await parts[0].text(), "new");
    }
});
