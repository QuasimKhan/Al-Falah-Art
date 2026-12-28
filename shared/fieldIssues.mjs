export function answerIssue(field, value) {
    if (value == null || (typeof value === "string" && !value.trim()))
        return field.required ? "This field is required." : null;
    switch (field.type) {
        case "text":
        case "textarea":
            if (typeof value !== "string") return "Enter text for this field.";
            if (value.trim().length < field.minLength) return "Enter at least " + field.minLength + " characters.";
            if (value.length > field.maxLength) return "Enter no more than " + field.maxLength + " characters.";
            break;
        case "number":
            if (!Number.isFinite(value)) return "Enter a valid number.";
            if (value < field.minimum) return "Enter a number of at least " + field.minimum + ".";
            if (value > field.maximum) return "Enter a number of at most " + field.maximum + ".";
            break;
        case "date": {
            if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000"))
                return "Enter a valid date.";
            const date = new Date(value + "T00:00:00Z");
            if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
                return "Enter a valid date.";
            break;
        }
        case "time":
            if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return "Enter a valid time.";
            break;
        case "select":
            if (typeof value !== "string" || !field.options?.some(item => item.value === value))
                return "Choose one of the listed options.";
            break;
        case "checkbox":
            if (typeof value !== "boolean") return "Choose yes or no.";
            break;
    }
    return null;
}

export function answerIssues(fields, answers) {
    return Object.fromEntries(fields.flatMap(field => {
        const issue = answerIssue(field, Object.hasOwn(answers, field.key) ? answers[field.key] : undefined);
        return issue ? [["custom-" + field.key, issue]] : [];
    }));
}
