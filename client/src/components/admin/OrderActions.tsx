import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
import { messageFor, stateLabel } from "../../lib/studio";
import { formatRupees } from "../../lib/catalog";
const base = (import.meta.env.VITE_API_URL || "http://localhost:5000/api") + "/v1/records/export?";
export function ExportPanel({ state, payment }: { state: string; payment: string }) {
    const [from, start] = useState(""),
        [to, end] = useState("");
    const url = base + new URLSearchParams({ state, payment, from, to });
    return (
        <details className="panel">
            <summary className="cursor-pointer">Download order history</summary>
            <p>
                Uses the selected queue and payment filters, across all pages. Dates use Indian time. Limit
                500 orders.
            </p>
            <div className="flex flex-wrap items-end gap-3">
                <label>
                    From
                    <input type="date" value={from} onChange={(e) => start(e.target.value)} />
                </label>
                <label>
                    Through
                    <input type="date" min={from} value={to} onChange={(e) => end(e.target.value)} />
                </label>
                <a href={url + "&format=pdf"} className="secondary" target="_blank" rel="noreferrer">
                    Download PDF
                </a>
                <a href={url + "&format=csv"} className="secondary" target="_blank" rel="noreferrer">
                    Download CSV
                </a>
            </div>
        </details>
    );
}
type Job = {
    legacy?: boolean;
    _id: string;
    __v: number;
    trackingToken: string;
    orderNumber: string;
    state: string;
    fulfillmentMode: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    customerId?: { phone?: string };
    paymentSummary: { outstandingPaise: number };
};
export function ContactActions({ job }: { job: Job }) {
    const [lang, setLang] = useState("en"),
        [notice, say] = useState("");
    const cache = useQueryClient();
    const raw = (job.customerId?.phone || "").replace(/[^0-9]/g, "").replace(/^0/, "");
    const phone = /^[0-9]{10,15}$/.test(raw) ? (raw.length === 10 ? "91" : "") + raw : "";
    const link = job.trackingToken ? location.origin + "/track/" + encodeURIComponent(job.trackingToken) : "";
    const info = [
        job.orderNumber,
        stateLabel(job.state),
        formatRupees(job.paymentSummary.outstandingPaise),
        job.estimatedDeliveryDate || job.estimatedReadyDate || "—",
    ];
    const labels =
        lang === "hi"
            ? ["नमस्ते! ऑर्डर", "स्थिति", "बाकी", "अनुमानित तारीख"]
            : lang === "ur"
              ? ["السلام علیکم! آرڈر", "حالت", "بقایا", "متوقع تاریخ"]
              : ["Salaam! Order", "Status", "Remaining", "Estimated date"];
    const text = labels
        .map((v, i) => v + " " + info[i])
        .concat(link)
        .join("\n");
    return (
        <details className="my-3">
            <summary className="cursor-pointer py-2 font-semibold">Contact, dates and records</summary>
            <div className="work-actions">
                <select aria-label="Message language" value={lang} onChange={(e) => setLang(e.target.value)}>
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                    <option value="ur">اردو</option>
                </select>
                {phone ? (
                    <>
                        <a className="secondary" href={"tel:+" + phone}>
                            Call
                        </a>
                        {link && (
                            <a
                                className="secondary"
                                href={"https://wa.me/" + phone + "?text=" + encodeURIComponent(text)}
                                target="_blank"
                                rel="noreferrer"
                            >
                                WhatsApp
                            </a>
                        )}
                    </>
                ) : (
                    <span>No valid phone number</span>
                )}
                {link ? (
                    <button
                        className="secondary"
                        onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(link);
                                say("Copied");
                            } catch {
                                say(link);
                            }
                        }}
                    >
                        Copy tracking link
                    </button>
                ) : (
                    <span>Tracking link unavailable</span>
                )}
                <a className="secondary" href={base + "id=" + job._id + "&format=pdf"}>
                    Order PDF
                </a>
                <a className="secondary" href={base + "id=" + job._id + "&format=csv"}>
                    CSV
                </a>
            </div>
            {![
                "COMPLETED",
                "CANCELLED",
                "DISPATCHED",
                "CANCELLATION_REQUESTED",
                "REFUNDED",
                "REFUND_PENDING",
                "Completed",
                "Cancelled",
                "Out for Delivery",
            ].includes(job.state) && (
                <form
                    key={job.__v}
                    className="flex flex-wrap gap-2 items-end my-3"
                    onSubmit={async (e) => {
                        e.preventDefault();
                        const body = {
                            ...Object.fromEntries(new FormData(e.currentTarget)),
                            version: job.__v,
                            legacy: job.legacy,
                        };
                        if (
                            !confirm(
                                "Update promised dates for " + job.orderNumber + " and notify the customer?",
                            )
                        )
                            return;
                        try {
                            await apiClient.patch("/v1/records/" + job._id + "/dates", body);
                            say("Updated");
                        } catch (err) {
                            say(messageFor(err));
                        }
                        void cache.invalidateQueries({
                            queryKey: job.legacy ? ["admin-enquiry", job._id] : ["admin-orders"],
                        });
                    }}
                >
                    <label>
                        Ready by
                        <input name="ready" type="date" defaultValue={job.estimatedReadyDate} required />
                    </label>
                    {job.fulfillmentMode === "courier" && (
                        <label>
                            Delivery by
                            <input
                                name="delivery"
                                type="date"
                                defaultValue={job.estimatedDeliveryDate}
                                required
                            />
                        </label>
                    )}
                    <label>
                        Reason
                        <input name="reason" dir="auto" required maxLength={500} />
                    </label>
                    <button className="secondary">Update dates</button>
                </form>
            )}
            <p className="break-all select-all" role="status">
                {notice}
            </p>
        </details>
    );
}
