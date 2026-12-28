import { callLink, chatLink } from "../../lib/whatsapp";
import { refreshViews } from "../../lib/refresh";
import { confirmedTrackingLink, contactRecipient, orderContact, type ContactJob } from "../../lib/orderContact";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, apiBase } from "../../lib/axios";
import { messageFor, type Locale } from "../../lib/studio";
import { orderMessage } from "../../lib/orderMessages";
const base = apiBase + "/v1/records/export?";
export function ExportPanel({ state, payment, q, legacy = false }: {
    state: string; payment: string; q: string; legacy?: boolean;
}) {
    const [from, start] = useState("");
    const [to, end] = useState("");
    const [all, setAll] = useState(false);
    const [open, setOpen] = useState(false);
    const scope = all ? "all" : legacy ? "enquiries" : "orders";
    const input = new URLSearchParams({ scope, from, to, ...(!all && { state, payment, q }) }).toString();
    const invalid = !!from && !!to && from > to;
    const preview = useQuery({
        queryKey: ["admin-export", input],
        enabled: open && !invalid,
        queryFn: async ({ signal }) => (await apiClient.get("/v1/records/export?" + input + "&preview=1", { signal }))
            .data.data as { count: number; selection: string; overLimit: boolean },
        staleTime: 0, retry: false,
    });
    return (
        <details className="panel" onToggle={event => setOpen(event.currentTarget.open)}>
            <summary className="cursor-pointer">Download order history</summary>
            <label>Include
                <select value={all ? "all" : "current"} onChange={event => setAll(event.target.value === "all")}>
                    <option value="current">Current {legacy ? "enquiry" : "order"} results · all pages</option>
                    <option value="all">All history · orders and legacy enquiries</option>
                </select>
            </label>
            <p>{all ? "Ignores search, stage and payment filters." :
                [q && "Search “" + q + "”", state || "All stages", payment || "Any payment"].filter(Boolean).join(" · ")}</p>
            <p>Created dates in Indian time. Up to 500 records.</p>
            <div className="flex flex-wrap items-end gap-3">
                <label>From<input type="date" value={from} onChange={e => start(e.target.value)} /></label>
                <label>Through<input type="date" min={from} value={to} onChange={e => end(e.target.value)} /></label>
                <button type="button" className="secondary" disabled={invalid || preview.isFetching}
                    onClick={() => void preview.refetch()}>Refresh preview</button>
            </div>
            {invalid ? <p role="alert">Choose an end date on or after the start date.</p>
                : preview.isError ? <p role="alert">{messageFor(preview.error)}</p>
                : !preview.data || preview.isFetching ? <p role="status">Counting records…</p>
                : preview.data.overLimit ? <p role="alert">More than 500 records. Choose a shorter range.</p>
                : !preview.data.count ? <p role="status">No matching records.</p>
                : <div className="work-actions">
                    <p role="status">{preview.data.count} matching records</p>
                    {["print", "pdf", "csv"].map(format =>
                        <a key={format} href={base + input + "&selection=" + preview.data.selection + "&format=" + format}
                            className="secondary" target="_blank" rel="noreferrer">
                            {format === "print" ? "Print" : "Download " + format.toUpperCase()}
                        </a>)}
                </div>}
        </details>
    );
}
type Job = ContactJob & {
    legacy?: boolean;
    paymentReview?: boolean;
    _id: string;
    __v: number;
    trackingToken: string;
    orderNumber: string;
    state: string;
    fulfillmentMode: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    paymentSummary: { outstandingPaise: number };
};
export function ContactActions({ job }: { job: Job }) {
    const recipient = contactRecipient(job);
    const identity = JSON.stringify([job._id, orderContact(job), job.customerId, job.trackingToken]);
    return <ContactPanel key={identity} job={job} {...recipient} />;
}

function ContactPanel({ job, phone, conflict }: { job: Job; phone: string; conflict: boolean }) {
    const [confirmed, setConfirmed] = useState(false);
    const [lang, setLang] = useState<Locale>("en"),
        [notice, say] = useState<string | null>("");
    const cache = useQueryClient();
    const renew = useMutation({
        mutationFn: () => apiClient.post("/v1/records/" + job._id + "/renew", {
            legacy: Boolean(job.legacy), expectedVersion: job.__v ?? 0,
        }),
        onSettled: async () => {
            await cache.cancelQueries({ queryKey: job.legacy ? ["admin-enquiry", job._id] : ["admin-orders"] });
            await refreshViews(cache, "orders");
        },
    });
    const link = confirmedTrackingLink(job, confirmed && renew.isIdle, location.origin);
    const text = orderMessage({
        orderNumber: job.orderNumber, status: job.state, role: "admin", locale: lang, link,
        paymentReview: Boolean(job.paymentReview), outstandingPaise: job.paymentSummary.outstandingPaise,
        date: job.estimatedDeliveryDate || job.estimatedReadyDate,
    });
    return (
        <details className="my-3">
            <summary className="cursor-pointer py-2 font-semibold">Contact, dates and records</summary>
            {phone ? (
                <>
                    {conflict && <p role="alert">The current customer profile differs from this order. Check the original recipient before sharing.</p>}
                    <label className="flex gap-2 items-center my-2">
                        <input type="checkbox" checked={confirmed} onChange={(event) => {
                            setConfirmed(event.target.checked);
                            say("");
                        }} />
                        <span>Confirm recipient for <bdi>{job.orderNumber}</bdi> — <bdi>{orderContact(job)?.name}</bdi> <bdi>+{phone}</bdi></span>
                    </label>
                </>
            ) : <p>No valid phone number saved on this order. Verify the original contact before sharing.</p>}
            <div className="work-actions">
                <select aria-label="Message language" value={lang} onChange={(e) => setLang(e.target.value as Locale)}>
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                    <option value="ur">اردو</option>
                </select>
                {confirmed && phone && (
                    <>
                        <a className="secondary" href={callLink("+" + phone)}>
                            Call
                        </a>
                        {renew.isIdle && (
                            <a
                                className="secondary"
                                href={chatLink("+" + phone, text)}
                                target="_blank"
                                rel="noreferrer"
                            >
                                WhatsApp
                            </a>
                        )}
                    </>
                )}
                {link && (
                    <button
                        className="secondary"
                        onClick={async () => {
                            try {
                                await navigator.clipboard.writeText(link);
                                say("Copied");
                            } catch {
                                say(null);
                            }
                        }}
                    >
                        Copy tracking link
                    </button>
                )}
                {!job.trackingToken && <span>Tracking link unavailable</span>}
                <button type="button" className="secondary" disabled={renew.isPending || renew.isSuccess}
                    onClick={() => {
                        if (!window.confirm("Renew the link for " + job.orderNumber +
                            "? All previous tracking and receipt links will stop working immediately. No message will be sent.")) return;
                        setConfirmed(false);
                        say("");
                        renew.mutate();
                    }}>
                    {renew.isPending ? "Renewing…" : "Renew tracking link"}
                </button>
                {renew.isError && <p role="alert">{messageFor(renew.error)} Refresh before sharing a link.</p>}
                {renew.isSuccess && <p role="status">Link renewed. Refresh this record before sharing again.</p>}
                <a className="secondary" href={base + "scope=" + (job.legacy ? "enquiries" : "orders") + "&id=" + job._id + "&format=pdf"}>
                    Order PDF
                </a>
                <a className="secondary" href={base + "scope=" + (job.legacy ? "enquiries" : "orders") + "&id=" + job._id + "&format=csv"}>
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
                        void refreshViews(cache, "orders");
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
                {notice ?? link}
            </p>
        </details>
    );
}
