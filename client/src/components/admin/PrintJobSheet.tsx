import { useEffect, useRef } from "react";
import { orderContact } from "../../lib/orderContact";
import { createPortal } from "react-dom";
import { stateLabel } from "../../lib/studio";
import { formatRupees as money } from "../../lib/catalog";
import { PrivateFile } from "../ArtworkPreview";
import { X } from "lucide-react";
import { Button } from "../ui/button";

export type PrintJobOrder = {
    _id: string;
    recordSnapshot?: {
        shop: { shopName?: string; shopPhone?: string; shopLogoUrl?: string };
        customer: { name?: string; phone?: string; email?: string };
    };
    paymentSummary: { settledPaise: number; outstandingPaise: number };
    latestProof?: { version: number; customerDecision: string };
    stockVariant?: string;
    formSnapshot?: {
        fields?: Array<{ key: string; label: string | { en?: string; hi?: string; ur?: string } }>;
    };
    orderNumber: string;
    state: string;
    createdAt: string;
    printChoice?: { label: string; basis: string };
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    quantity: number;
    fulfillmentMode: "pickup" | "courier";
    shippingWeightGrams?: number;
    productSnapshot: {
        productName: string;
        categoryName: string;
        sizeLabel?: string;
    };
    customerId?: { name?: string; phone?: string; email?: string };
    designSourceSnapshot?: {
        source: "admin_template" | "customer_artwork" | "studio_request";
        template?: { title: string; code: string; version: number };
        personalizationData?: Record<string, string>;
    };
    printSpecificationsSnapshot?: {
        dimension?: { label: string; width: number; height: number; unit: string };
        paperGsm?: number;
        finish?: string;
        bleedMm?: number;
        marginNotes?: string;
    };
    customizationData: Record<string, unknown>;
    attachments: Array<{ originalName: string; mimeType: string; sizeBytes: number }>;
    shippingAddress?: Record<string, string>;
    priceSnapshot: { totalPaise: number; advancePaise: number; balancePaise: number };
    stateHistory: Array<{ toState: string; note?: string; occurredAt: string }>;
};

function readableValue(value: unknown): string {
    if (value === null || value === undefined || value === "") return "—";
    if (Array.isArray(value)) return value.map(readableValue).join(", ");
    if (typeof value === "object") {
        return Object.entries(value as Record<string, unknown>)
            .map(([key, entry]) => `${key}: ${readableValue(entry)}`)
            .join("; ");
    }
    if (typeof value === "boolean") return value ? "Yes" : "No";
    return String(value);
}

export function PrintJobSheet({ order, onClose }: { order: PrintJobOrder; onClose: () => void }) {
    const specifications = order.printSpecificationsSnapshot;

    const shop = order.recordSnapshot?.shop;
    const customer = orderContact(order);
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const node = dialog.current!;
        node.showModal();
        return () => node.close();
    }, []);
    const { categoryFields, textDirections, ...brief } = order.customizationData ?? {};
    const savedLabels = new Map(
        order.formSnapshot?.fields?.map((field) => [
            field.key,
            typeof field.label === "string"
                ? field.label
                : field.label?.en || field.label?.hi || field.label?.ur,
        ]),
    );
    const custom = categoryFields && typeof categoryFields === "object" ? Object.entries(categoryFields) : [];
    const values = [...Object.entries(brief), ...custom].filter(([, value]) => value != null && value !== "");
    return createPortal(
        <>
            <style>{`
                #print-job-sheet-backdrop{max-height:96dvh;width:min(96vw,820px);max-width:100%;margin:auto;border-radius:14px;color:#302326}
                #print-job-sheet-backdrop::backdrop{background:#211a1ba6}
                #print-job-sheet{overflow-wrap:anywhere}
                #print-job-sheet h3{color:#74293c;border-bottom:1px solid #d8cdca;padding-bottom:4px;margin-bottom:8px}
                #print-job-sheet dd{white-space:pre-wrap}
                @media print {
                    @page { size:A4; margin:14mm; }
                    body > :not(#print-job-sheet-backdrop),.print-job-actions,.file-preview{display:none!important}
                    html,body,#print-job-sheet-backdrop,#print-job-sheet{position:static!important;display:block!important;overflow:visible!important;width:100%!important;height:auto!important;max-height:none!important;max-width:none!important;padding:0!important;margin:0!important;background:white!important;box-shadow:none!important}
                    #print-job-sheet-backdrop::backdrop{display:none}
                    #print-job-sheet .job-content{font:10pt/1.5 var(--font-sans)}
                    #print-job-sheet section{margin-block:10pt}
                    #print-job-sheet h3{break-after:avoid}
                    #print-job-sheet :is(dl > div,li,.job-header,.job-checks){break-inside:avoid}
                    #print-job-sheet .job-files{display:block}
                }
            `}</style>
            <dialog
                ref={dialog}
                onCancel={onClose}
                aria-labelledby="print-job-title"
                id="print-job-sheet-backdrop"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
            >
                <article id="print-job-sheet" className="bg-white p-4 sm:p-8">
                    <header className="print-job-actions mb-4 flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-widest text-[#8c624a]">
                                Production copy
                            </p>
                            <h2 className="mt-1 font-serif text-2xl" id="print-job-title">
                                Print job sheet
                            </h2>
                        </div>
                        <div className="flex shrink-0 gap-2">
                            <Button type="button" onClick={() => window.print()}>
                                Print
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                aria-label="Close print job sheet"
                                onClick={onClose}
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    </header>

                    <div className="job-content space-y-5 text-sm text-[#332921]">
                        <div className="job-header border-t-4 border-[#79253a] pt-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <strong dir="auto" className="text-xl">
                                    {shop?.shopName || "Al-Falah Art"}
                                </strong>
                                <p>{shop?.shopPhone}</p>
                            </div>
                            <div>
                                <strong>Production job sheet</strong>
                                <p>{order.fulfillmentMode === "pickup" ? "Shop pickup" : "Home delivery"}</p>
                            </div>
                        </div>
                        <section className="grid gap-3 border-b pb-5 sm:grid-cols-2">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-[#766a5e]">Order</p>
                                <p className="mt-1 text-lg font-semibold">{order.orderNumber}</p>
                                <p>
                                    {new Date(order.createdAt).toLocaleString("en-IN", {
                                        timeZone: "Asia/Kolkata",
                                    }) + " IST"}
                                </p>
                                <p>
                                    {stateLabel(order.state)} · {order.quantity}{" "}
                                    {order.quantity === 1 ? "copy" : "copies"}
                                </p>
                            </div>
                            <div>
                                <p className="text-xs uppercase tracking-wide text-[#766a5e]">Customer</p>
                                <p className="mt-1 font-semibold">{customer?.name || "Customer"}</p>
                                <p>{customer?.phone || "—"}</p>
                                <p>{customer?.email || "—"}</p>
                            </div>
                        </section>

                        <section>
                            <h3 className="font-semibold">Product and design</h3>
                            <p className="mt-1">
                                {order.productSnapshot.productName} · {order.productSnapshot.categoryName}
                            </p>
                            {order.productSnapshot.sizeLabel && (
                                <p>Product size: {order.productSnapshot.sizeLabel}</p>
                            )}
                            <p dir="auto">
                                {order.printChoice?.label} {order.printChoice?.basis}
                            </p>
                            <p>
                                {order.estimatedReadyDate && "Ready by " + order.estimatedReadyDate}
                                {order.estimatedDeliveryDate &&
                                    " · Delivery by " + order.estimatedDeliveryDate}
                            </p>
                            <p>
                                Source:{" "}
                                {order.designSourceSnapshot?.source === "studio_request"
                                    ? "Studio design request"
                                    : order.designSourceSnapshot?.source === "admin_template"
                                      ? "Admin template"
                                      : "Customer artwork"}
                            </p>
                            <p>
                                <strong>Proof</strong>{" "}
                                {order.latestProof
                                    ? "v" +
                                      order.latestProof.version +
                                      " · " +
                                      order.latestProof.customerDecision.replaceAll("_", " ")
                                    : "No proof recorded"}
                            </p>
                            {order.stockVariant && order.stockVariant !== "default" && (
                                <p>Stock · {order.stockVariant}</p>
                            )}
                            {order.designSourceSnapshot?.template && (
                                <p>
                                    Template: {order.designSourceSnapshot.template.title} (
                                    {order.designSourceSnapshot.template.code}, v
                                    {order.designSourceSnapshot.template.version})
                                </p>
                            )}
                            {Object.keys(order.designSourceSnapshot?.personalizationData ?? {}).length >
                                0 && (
                                <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                    {Object.entries(
                                        order.designSourceSnapshot?.personalizationData ?? {},
                                    ).map(([key, value]) => (
                                        <div key={key}>
                                            <dt className="inline font-medium">{key}: </dt>
                                            <dd className="inline">{value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </section>

                        {specifications &&
                            Object.values(specifications).some((v) => v != null && v !== "") && (
                                <section>
                                    <h3 className="font-semibold">Print specifications</h3>
                                    <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                        <div>
                                            <dt className="inline font-medium">Dimensions: </dt>
                                            <dd className="inline">
                                                {specifications?.dimension
                                                    ? `${specifications.dimension.label} (${specifications.dimension.width} × ${specifications.dimension.height} ${specifications.dimension.unit})`
                                                    : "—"}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="inline font-medium">Paper: </dt>
                                            <dd className="inline">
                                                {specifications?.paperGsm
                                                    ? `${specifications.paperGsm} GSM`
                                                    : "—"}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="inline font-medium">Finish: </dt>
                                            <dd className="inline">{specifications?.finish || "—"}</dd>
                                        </div>
                                        <div>
                                            <dt className="inline font-medium">Bleed: </dt>
                                            <dd className="inline">
                                                {specifications?.bleedMm === undefined
                                                    ? "—"
                                                    : `${specifications.bleedMm} mm`}
                                            </dd>
                                        </div>
                                    </dl>
                                    {specifications?.marginNotes && (
                                        <p className="mt-2">
                                            <span className="font-medium">Margin notes: </span>
                                            {specifications.marginNotes}
                                        </p>
                                    )}
                                </section>
                            )}

                        {!!values.length && (
                            <section>
                                <h3 className="font-semibold">Customer brief and custom text</h3>
                                <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                                    {values.map(([key, value], index) => {
                                        const direction = (
                                            textDirections as Record<string, string> | undefined
                                        )?.[key];
                                        return (
                                            <div key={index} className="break-words">
                                                <dt className="font-medium">
                                                    {savedLabels.get(key) ||
                                                        key
                                                            .replaceAll(/([A-Z])/g, " $1")
                                                            .replaceAll("_", " ")}
                                                </dt>
                                                <dd
                                                    dir={
                                                        direction === "rtl" || direction === "ltr"
                                                            ? direction
                                                            : "auto"
                                                    }
                                                >
                                                    {readableValue(value)}
                                                </dd>
                                            </div>
                                        );
                                    })}
                                </dl>
                            </section>
                        )}

                        <section>
                            <h3 className="font-semibold">Artwork files</h3>
                            {order.attachments.length === 0 && (
                                <p className="mt-1">No customer-uploaded artwork.</p>
                            )}
                            <ul className="mt-2 space-y-2">
                                {order.attachments.map((file, index) => (
                                    <li
                                        key={`${file.originalName}-${index}`}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                    >
                                        <span className="job-files hidden">
                                            {index + 1}. {file.originalName}
                                        </span>
                                        <div className="file-preview">
                                            <PrivateFile
                                                file={file}
                                                path={
                                                    "/v1/admin/orders/" + order._id + "/attachments/" + index
                                                }
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {order.fulfillmentMode === "courier" && (
                            <section>
                                <h3 className="font-semibold">Courier delivery</h3>
                                {order.shippingAddress && (
                                    <p className="mt-1">
                                        {[
                                            "recipientName",
                                            "phone",
                                            "addressLine1",
                                            "addressLine2",
                                            "city",
                                            "state",
                                            "postalCode",
                                            "country",
                                        ]
                                            .map((k) => order.shippingAddress?.[k])
                                            .filter(Boolean)
                                            .join(", ")}
                                    </p>
                                )}
                                {order.shippingWeightGrams && (
                                    <p>Shipping weight: {order.shippingWeightGrams} g</p>
                                )}
                            </section>
                        )}

                        <section className="grid gap-3 border-t pt-4 sm:grid-cols-3">
                            <p>
                                Total: <strong>{money(order.priceSnapshot.totalPaise)}</strong>
                            </p>
                            <p>
                                Paid: <strong>{money(order.paymentSummary.settledPaise)}</strong>
                            </p>
                            <p>
                                Remaining: <strong>{money(order.paymentSummary.outstandingPaise)}</strong>
                            </p>
                        </section>
                        <section className="job-checks border-t pt-4">
                            <h3 className="font-semibold">Production checks</h3>
                            <p>
                                □ Proof approved &ensp; □ Stock checked &ensp; □ Print checked &ensp; □ Packed
                            </p>
                            <p className="mt-4">Checked by __________________ &ensp; Date ______________</p>
                        </section>
                    </div>
                </article>
            </dialog>
        </>,
        document.body,
    );
}
