import { apiBase } from "../lib/axios";
import { formatRupees } from "../lib/catalog";

type RecordSummary = {
    state?: string;
    status?: string;
    trackingToken?: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    printChoice?: { label: string; basis: string };
    paymentStatus?: string;
    amountPaid?: number;
    balanceDue?: number;
    paymentSummary?: { settledPaise: number; outstandingPaise: number };
    priceSnapshot?: { totalPaise: number; deliveryChargePaise?: number };
    pricingSnapshot?: { totalPayable: number; deliveryCharge?: number };
    fulfillmentMode?: string;
    deliveryMode?: string;
    transactionHistory?: {
        at: string;
        reference: string;
        method: string;
        amountPaise: number;
        status: string;
    }[];
};
export function PaymentSummary({ order }: { order: RecordSummary }) {
    const closed = ["CANCELLED", "REFUNDED", "REFUND_PENDING", "REFUND PENDING", "Cancelled"].includes(order.state || order.status || "");
    const pickup = order.fulfillmentMode === "pickup" || order.deliveryMode === "Pickup";
    const charge =
        order.priceSnapshot?.deliveryChargePaise ??
        Math.round((order.pricingSnapshot?.deliveryCharge ?? 0) * 100);
    const total =
        order.priceSnapshot?.totalPaise ?? Math.round((order.pricingSnapshot?.totalPayable ?? 0) * 100);
    const paid = order.amountPaid ?? order.paymentSummary?.settledPaise ?? 0;
    const due = order.balanceDue ?? order.paymentSummary?.outstandingPaise ?? Math.max(0, total - paid);
    return (
        <section
            className="my-3 min-w-0 rounded-xl bg-stone-50 p-3 text-sm text-stone-800"
            aria-label="Payment summary"
        >
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <span>{pickup ? "Shop Pickup: Free (₹0)" : "Home Delivery · " + formatRupees(charge)}</span>
                <strong
                    className={
                        "rounded-full px-3 py-1 " +
                        (order.paymentStatus === "Fully Paid"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-950")
                    }
                >
                    {closed ? (order.state || order.status)?.replaceAll("_"," ") : order.paymentStatus || "Checking payment"}
                </strong>
            </div>
            <dl className="flex flex-wrap justify-between gap-2 py-3 tabular-nums">
                {Object.entries({ Total: total, Paid: paid, Remaining: due }).map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd className="font-semibold">{formatRupees(value)}</dd>
                    </div>
                ))}
            </dl>
            {order.printChoice && (
                <p dir="auto">
                    {order.printChoice.label} · {order.printChoice.basis}
                </p>
            )}
            {!closed && order.estimatedReadyDate && (
                <p>
                    Ready by {order.estimatedReadyDate}
                    {order.estimatedDeliveryDate && " · Delivery by " + order.estimatedDeliveryDate}
                </p>
            )}
            <details>
                <summary className="cursor-pointer py-2">
                    Transaction History ({order.transactionHistory?.length ?? 0})
                </summary>
                {order.transactionHistory?.map((p, i) => (
                    <div className="border-t py-2 break-all" key={i}>
                        <strong>
                            {formatRupees(p.amountPaise)} · {p.status}
                        </strong>{" "}
                        · {p.method}
                        <br />
                        {p.reference}
                        <br />
                        {new Date(p.at).toLocaleString("en-IN")}
                    </div>
                ))}
            </details>
            {order.trackingToken && <ReceiptLinks token={order.trackingToken} />}
        </section>
    );
}

export function ReceiptLinks({ token }: { token: string }) {
    const url =
        apiBase +
        "/v1/records/receipt/" +
        encodeURIComponent(token);
    return (
        <div className="flex flex-wrap gap-3 underline my-2">
            <a target="_blank" rel="noreferrer" href={url}>
                View &amp; print receipt
            </a>
            <a target="_blank" rel="noreferrer" href={url + "?format=pdf"}>
                Download PDF
            </a>
        </div>
    );
}
