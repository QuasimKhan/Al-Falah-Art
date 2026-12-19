import { PrivateFile } from "../ArtworkPreview";
import { X } from "lucide-react";
import { Button } from "../ui/button";

export type PrintJobOrder = {
    _id: string;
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
    return String(value);
}

function money(paise: number) {
    return `₹${(paise / 100).toFixed(2)}`;
}

export function PrintJobSheet({ order, onClose }: { order: PrintJobOrder; onClose: () => void }) {
    const specifications = order.printSpecificationsSnapshot;

    return (
        <>
            <style>{`
                @media print {
                    body * { visibility: hidden !important; }
                    #print-job-sheet, #print-job-sheet * { visibility: visible !important; }
                    #print-job-sheet-backdrop { position: static !important; padding: 0 !important; background: white !important; }
                    #print-job-sheet { position: fixed !important; inset: 0 !important; width: 100% !important; max-height: none !important; overflow: visible !important; margin: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
                    .print-job-actions { display: none !important; }
                }
            `}</style>
            <div
                id="print-job-sheet-backdrop"
                className="fixed inset-0 z-[100] overflow-y-auto bg-black/50 p-3 sm:p-6"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
            >
                <article
                    id="print-job-sheet"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="print-job-title"
                    className="mx-auto max-h-[92vh] max-w-3xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl sm:p-8"
                >
                    <header className="print-job-actions mb-6 flex items-start justify-between gap-4 border-b pb-4">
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

                    <div className="space-y-6 text-sm text-[#332921]">
                        <section className="grid gap-3 border-b pb-5 sm:grid-cols-2">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-[#766a5e]">Order</p>
                                <p className="mt-1 text-lg font-semibold">{order.orderNumber}</p>
                                <p>{new Date(order.createdAt).toLocaleString("en-IN")}</p>
                                <p>
                                    {order.state.replaceAll("_", " ")} · {order.quantity} copies
                                </p>
                            </div>
                            <div>
                                <p className="text-xs uppercase tracking-wide text-[#766a5e]">Customer</p>
                                <p className="mt-1 font-semibold">{order.customerId?.name || "Customer"}</p>
                                <p>{order.customerId?.phone || "—"}</p>
                                <p>{order.customerId?.email || "—"}</p>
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
                                Ready {order.estimatedReadyDate} {order.estimatedDeliveryDate}
                            </p>
                            <p>
                                Source:{" "}
                                {order.designSourceSnapshot?.source === "studio_request"
                                    ? "Studio design request"
                                    : order.designSourceSnapshot?.source === "admin_template"
                                      ? "Admin template"
                                      : "Customer artwork"}
                            </p>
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
                                        {specifications?.paperGsm ? `${specifications.paperGsm} GSM` : "—"}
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

                        <section>
                            <h3 className="font-semibold">Customer brief and custom text</h3>
                            <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                                {Object.entries(order.customizationData ?? {}).map(([key, value]) => (
                                    <div key={key} className="break-words">
                                        <dt className="font-medium">{key.replaceAll(/([A-Z])/g, " $1")}</dt>
                                        <dd>{readableValue(value)}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>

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
                                        <PrivateFile
                                            file={file}
                                            path={"/v1/admin/orders/" + order._id + "/attachments/" + index}
                                        />
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {order.fulfillmentMode === "courier" && (
                            <section>
                                <h3 className="font-semibold">Courier delivery</h3>
                                {order.shippingAddress && (
                                    <p className="mt-1">{readableValue(order.shippingAddress)}</p>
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
                                Advance: <strong>{money(order.priceSnapshot.advancePaise)}</strong>
                            </p>
                            <p>
                                Balance: <strong>{money(order.priceSnapshot.balancePaise)}</strong>
                            </p>
                        </section>
                    </div>
                </article>
            </div>
        </>
    );
}
