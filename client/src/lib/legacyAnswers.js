function label(value, fallback) {
    return typeof value === "string" ? value : value?.en || value?.hi || value?.ur || fallback;
}

export function answerRows(data, snapshot) {
    const rows = [];
    const fields = new Map((snapshot?.fields || []).map(field => [field.key, field]));
    const directions = data?.textDirections || {};
    function visit(input, parent = "") {
        for (const [key, value] of Object.entries(input ?? {})) {
            if (!parent && key === "textDirections") continue;
            const path = parent ? parent + "." + key : key;
            if (value && typeof value === "object") {
                visit(value, path);
                continue;
            }
            const field = parent === "categoryFields" ? fields.get(key) : undefined;
            const option = field?.options?.find(item => item.value === value);
            const direction = directions[path] || directions[key] || field?.direction;
            rows.push({
                path, title: label(field?.label, path.replace(/([A-Z])/g, " $1").trim()),
                text: label(option?.label, String(value ?? "—")),
                dir: ["rtl", "ltr"].includes(direction) ? direction : "auto",
            });
        }
    }
    visit(data);
    return rows;
}
