import React from "react";

function localizedLabel(value, locale) {
    if (typeof value === "string") return value;
    return value?.[locale]?.trim() || value?.en?.trim() || value?.hi?.trim() || value?.ur?.trim() || "Custom field";
}

const inputClass = "mt-1 w-full rounded-lg border border-[#d8cbbd] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10";

export function FormSchemaRenderer({ fields = [], values = {}, onChange = () => {}, errors = {}, locale = "en", version = 1, directionOverrides = {}, onDirectionChange = () => {} }) {
    return React.createElement("div", { className: "space-y-4", "data-form-schema-version": version }, fields.map((field) => {
        const id = `custom-${field.key}`;
        const word = (en, hi, ur) => locale === "hi" ? hi : locale === "ur" ? ur : en;
        const title = localizedLabel(field.label, locale);
        const direction = directionOverrides[field.key] || field.direction || "auto";
        const common = {
            id,
            name: field.key,
            dir: ["number","date","time"].includes(field.type) ? "ltr" : direction,
            required: Boolean(field.required),
            "aria-invalid": Boolean(errors[field.key]),
            "aria-describedby": errors[field.key] ? `${id}-error` : undefined,
            className: inputClass,
        };
        let control;
        const update = (event) => onChange(field.key, event.currentTarget.value);

        if (field.type === "textarea") {
            control = React.createElement("textarea", { ...common, rows: 3, minLength: field.minLength, maxLength: field.maxLength, value: values[field.key] ?? "", onChange: update });
        } else if (field.type === "select") {
            control = React.createElement("select", { ...common, value: values[field.key] ?? "", onChange: update }, [
                React.createElement("option", { key: "", value: "" }, word("Choose an option", "विकल्प चुनें", "منتخب کریں")),
                ...(field.options || []).map((option) => React.createElement("option", { key: option.value, value: option.value }, localizedLabel(option.label, locale))),
            ]);
        } else if (field.type === "checkbox" && field.required) {
            const labels = locale === "hi" ? ["चुनें", "हाँ", "नहीं"] : locale === "ur" ?
                ["منتخب کریں", "ہاں", "نہیں"] : ["Choose an answer", "Yes", "No"];
            control = React.createElement("select", { ...common,
                value: typeof values[field.key] === "boolean" ? String(values[field.key]) : "",
                onChange: event => {
                    const answer = event.currentTarget.value;
                    onChange(field.key, answer === "" ? undefined : answer === "true");
                },
            }, ["", "true", "false"].map((value, i) => React.createElement("option", { key: value, value }, labels[i])));
        } else if (field.type === "checkbox") {
            control = React.createElement("input", { ...common, type: "checkbox", checked: Boolean(values[field.key]), className: "h-4 w-4 accent-[#7c2638]", onChange: (event) => onChange(field.key, event.currentTarget.checked) });
        } else {
            const type = field.type === "number" || field.type === "date" || field.type === "time" ? field.type : "text";
            control = React.createElement("input", {
                ...common,
                type,
                minLength: type === "text" ? field.minLength : undefined,
                maxLength: type === "text" ? field.maxLength : undefined,
                min: type === "number" ? field.minimum : undefined,
                max: type === "number" ? field.maximum : undefined,
                step: type === "number" ? "any" : undefined,
                value: values[field.key] ?? "",
                onChange: (event) => onChange(field.key, type === "number" ? (event.currentTarget.value === "" ? "" : Number(event.currentTarget.value)) : event.currentTarget.value),
            });
        }

        const directionControl = ["text", "textarea"].includes(field.type)
            ? React.createElement("select", {
                "aria-label": `${title} ${word("text direction", "पाठ की दिशा", "تحریر کی سمت")}`,
                value: direction,
                onChange: (event) => onDirectionChange(field.key, event.currentTarget.value),
                className: "rounded border border-[#d8cbbd] bg-white px-1.5 py-1 text-xs font-normal",
            }, [React.createElement("option", { key: "auto", value: "auto" }, word("Auto", "अपने आप", "خودکار")), React.createElement("option", { key: "ltr", value: "ltr" }, word("Left to right", "बाएँ से दाएँ", "بائیں سے دائیں")), React.createElement("option", { key: "rtl", value: "rtl" }, word("Right to left", "दाएँ से बाएँ", "دائیں سے بائیں"))])
            : null;
        const fieldLabel = field.type === "checkbox" && !field.required
            ? React.createElement("label", { htmlFor: id, className: "flex items-center gap-3 text-sm" }, control, React.createElement("span", null, title, field.required ? " *" : ""))
            : React.createElement("div", null,
                React.createElement("div", { className: "mb-1 flex flex-wrap items-center justify-between gap-2" },
                    React.createElement("label", { htmlFor: id, className: "text-sm font-medium text-[#493d33]" }, title, field.required ? " *" : ""),
                    directionControl,
                ),
                control,
            );
        const error = errors[field.key] ? React.createElement("p", { id: `${id}-error`, role: "alert", className: "mt-1 text-xs text-[#9b293b]" }, errors[field.key]) : null;
        return React.createElement("div", { key: field.key, dir: direction }, fieldLabel, error);
    }));
}

export function compatibleAnswers(previous, current, answers) {
    return Object.fromEntries(current.flatMap(field => {
        const old = previous.find(item => item.key === field.key);
        if (old?.type !== field.type || !Object.hasOwn(answers, field.key)) return [];
        const value = answers[field.key];
        if (field.type === "select" && !field.options?.some(o => o.value === value)) return [];
        return [[field.key, value]];
    }));
}

export function focusIssue(form, issues) {
    if (!form) return;
    const field = Array.from(form.elements).find(control => control.id && Object.hasOwn(issues, control.id));
    if (!field) return;
    const details = field.closest("details");
    if (details) details.open = true;
    field.focus();
}
