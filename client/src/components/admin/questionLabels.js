export function labelText(field, language) {
    if (typeof field.label === "string") return language === "en" ? field.label : "";
    return field.label[language] ?? "";
}

export function editLabel(field, language, value) {
    if (typeof field.label === "string" && language === "en") return { ...field, label: value };
    const label = typeof field.label === "string" ? { en: field.label } : { ...field.label };
    if (value) label[language] = value;
    else delete label[language];
    return { ...field, label };
}

export function hasLabel(field) {
    return ["en", "hi", "ur"].some(language => labelText(field, language).trim());
}

export function changeInheritance(fields, inherit, confirmDiscard) {
    if (!inherit) return fields ?? [];
    if (fields && !confirmDiscard()) return fields;
    return undefined;
}
