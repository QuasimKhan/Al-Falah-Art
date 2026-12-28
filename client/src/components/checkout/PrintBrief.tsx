import { useLabels } from "../../lib/labels";
import { useLanguage, useWords } from "../../lib/studio";
import { FormSchemaRenderer } from "../forms/FormSchemaRenderer";
import type { CatalogProduct } from "../../lib/catalog";

type Direction = "auto" | "ltr" | "rtl";
export interface Brief {
    copy: Record<string, string | boolean>;
    fields: Record<string, unknown>;
    directions: Record<string, Direction>;
}
import { sizes } from "../../lib/printSizes";
export function PrintBrief({
    product,
    brief,
    set,
    printReady, issues,
}: {
    issues: Record<string, string>;
    printReady: boolean;
    product: CatalogProduct;
    brief: Brief;
    set: (value: Brief) => void;
}) {
    const tr = useLabels();
    const { copy, fields, directions } = brief;
    const { locale } = useLanguage();
    const t = useWords();
    const direction = (key: string, value: Direction) =>
        set({ ...brief, directions: { ...directions, [key]: value } });
    const update = (key: string, value: string) => set({ ...brief, copy: { ...copy, [key]: value } });
    const input = (key: string, label: string, type = "text", required = true) => {
        const text = ["text", "textarea"].includes(type);
        const props = {
            id: key,
            "aria-invalid": !!issues[key],
            "aria-describedby": issues[key] ? key + "-error" : undefined,
            value: String(copy[key] ?? ""),
            required,
            dir: directions[key] || "auto",
            maxLength:
                key === "mainHeading" ? 500 : key === "venue" ? 2000 : key === "textContent" ? 20000 : type === "textarea" ? 8000 : 240,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                update(key, e.target.value),
        };
        return (
            <div key={key} className="brief-input">
                <div className="flex items-center justify-between gap-2">
                    <label htmlFor={key}>
                        {tr(label)}
                        {required ? " *" : ""}
                    </label>
                    {text && (
                        <select
                            aria-label={label + " text direction"}
                            value={props.dir}
                            onChange={(e) => direction(key, e.target.value as Direction)}
                        >
                            <option value="auto">{tr("Auto")}</option>
                            <option value="rtl">{tr("RTL")}</option>
                            <option value="ltr">{tr("LTR")}</option>
                        </select>
                    )}
                </div>
                {type === "textarea" ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
                {issues[key] && <p id={key + "-error"} role="alert">{tr(issues[key], "Check this field.")}</p>}
            </div>
        );
    };
    const select = (key: string, label: string, options: string[]) => (
        <label>
            {tr(label)}
            <select id={key} aria-invalid={!!issues[key]} aria-describedby={issues[key] ? key + "-error" : undefined}
                value={String(copy[key] || options[0])} onChange={(e) => update(key, e.target.value)}>
                {options.map((o) => (
                    <option key={o} value={o}>{tr(o)}</option>
                ))}
            </select>
            {issues[key] && <span id={key + "-error"} role="alert">{tr(issues[key], "Check this field.")}</span>}
        </label>
    );
    return (
        <>
            {!printReady && product.category.briefType === "Wedding Card" && (
                <section className="panel">
                    <h2>{t("Your invitation", "आपका निमंत्रण", "آپ کا دعوت نامہ")}</h2>
                    <p>
                        {t(
                            "Type in English, Hindi or Urdu. Set reading direction beside each field.",
                            "हिन्दी, अंग्रेज़ी या उर्दू में लिखें।",
                            "اردو، ہندی یا انگریزی میں لکھیں۔",
                        )}
                    </p>
                    {select("eventType", t("Event", "समारोह", "تقریب"), ["Nikah", "Walima", "Both"])}
                    {input("groomName", t("Groom’s name", "दूल्हे का नाम", "دولہا کا نام"))}
                    {input("groomFather", t("Groom’s father", "दूल्हे के पिता", "دولہا کے والد"))}
                    <label className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            checked={Boolean(copy.printBrideName)}
                            onChange={(e) => {
                                const next = { ...copy, printBrideName: e.target.checked };
                                if (!e.target.checked) Reflect.deleteProperty(next, "brideName");
                                set({ ...brief, copy: next });
                            }}
                        />
                        {t("Include bride’s name", "दुल्हन का नाम शामिल करें", "دلہن کا نام شامل کریں")}
                    </label>
                    {copy.printBrideName &&
                        input("brideName", t("Bride’s name", "दुल्हन का नाम", "دلہن کا نام"))}
                    {input("brideFather", t("Bride’s father", "दुल्हन के पिता", "دلہن کے والد"))}
                    {input("eventDate", t("Date", "तारीख़", "تاریخ"), "date")}
                    {input("eventTime", t("Time", "समय", "وقت"), "time")}
                    {input("venue", t("Venue", "स्थान", "مقام"), "textarea")}
                    {select("rsvpWording", "RSVP", ["Muntazir", "Azeezan"])}
                    <details>
                        <summary>{tr("Programme & family details")}</summary>
                        {["Barat", "Nikah", "Rukhsati", "Walima"].map((name) =>
                            input("program" + name + "Time", name, "time", false),
                        )}
                        {input("relativesNames", "Family names", "textarea", false)}
                        {input("additionalContent", "Additional wording", "textarea", false)}
                    </details>
                </section>
            )}
            {!printReady && product.category.briefType === "Poster/Banner" && (
                <section className="panel">
                    <h2>{t("Poster wording", "पोस्टर का विवरण", "پوسٹر کا متن")}</h2>
                    {!product.printVariants?.length && select("posterSize", "Poster size", sizes)}
                    {input("mainHeading", t("Heading", "शीर्षक", "عنوان"), "text", false)}
                    {input("textContent", t("Complete text", "पूरा विवरण", "مکمل متن"), "textarea")}
                </section>
            )}
            {Boolean(product.category.formSchema?.length) && (
                <section className="panel">
                    <h2>{tr("Print details")}</h2>
                    <FormSchemaRenderer
                        fields={product.category.formSchema}
                        errors={Object.fromEntries(product.category.formSchema.map(field => [field.key, issues["custom-" + field.key] && tr(issues["custom-" + field.key], "Check this field.")]))}
                        values={fields}
                        locale={locale}
                        version={product.category.formSchemaVersion}
                        onChange={(key, value) => set({ ...brief, fields: { ...fields, [key]: value } })}
                        directionOverrides={directions}
                        onDirectionChange={direction}
                    />
                </section>
            )}
        </>
    );
}
export function CopyPreview({
    brief,
    personalization,
}: {
    brief: Brief;
    personalization: Record<string, string>;
}) {
    const tr = useLabels();
    const t = useWords();
    if (
        !Object.values({ ...brief.copy, ...brief.fields, ...personalization }).some(
            (value) => value !== "" && typeof value !== "boolean",
        )
    )
        return null;
    return (
        <section className="panel">
            <h2>{t("Check your wording", "अपनी लिखावट जाँचें", "متن کی جانچ کریں")}</h2>
            <p>{tr("Content preview only. You’ll receive a separate design proof for approval.")}</p>
            <div className="paper-preview">
                {Object.entries({ ...brief.copy, ...brief.fields, ...personalization }).map(
                    ([key, value]) =>
                        value !== "" &&
                        typeof value !== "boolean" && (
                            <div
                                className="whitespace-pre-wrap wrap-anywhere"
                                key={key}
                                dir={brief.directions[key] || "auto"}
                            >
                                {String(value)}
                            </div>
                        ),
                )}
            </div>
        </section>
    );
}
