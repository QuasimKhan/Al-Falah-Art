const supported = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export function selectArtwork(input) {
    const files = Array.from(input ?? []);
    const invalid = files.length > 5 || files.some(
        file => !supported.has(file.type) || file.size <= 0 || file.size > 20 * 1024 * 1024,
    );
    return { files: invalid ? [] : files, invalid };
}

export function appendArtwork(form, files) {
    const selection = selectArtwork(files);
    if (!selection.files.length) return false;
    for (const file of selection.files) form.append("attachments", file);
    return true;
}
