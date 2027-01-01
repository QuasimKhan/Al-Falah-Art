import { Saving } from "./checkout/PriceDetails";
import { localDate, stateLabel } from "../lib/orderMessages";
import { useLanguage } from "../lib/studio";
import { useLabels } from "../lib/labels";
import { rupeesToPaise } from "../lib/paise.js";
import { apiBase } from "../lib/axios";
import { formatRupees } from "../lib/catalog";

type RecordSummary = {
    feeBreakdownSnapshot?:import('../../../shared/print').FeeSnapshot;
    state?: string;
    status?: string;
    trackingToken?: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    printChoice?: { label: string; basis: string };
    paymentStatus?: string;
    paymentReview?: boolean;
    waivedPaise?: number;
    amountPaid?: number;
    balanceDue?: number;
    paymentSummary?: { settledPaise: number; outstandingPaise: number };
    productSnapshot?: {compareAtPaise?: number; offerLabel?:import("../../../shared/print").LocalText;productName?:string};
    priceSnapshot?: { unitPricePaise?:number;totalPaise: number; deliveryChargePaise?: number };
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
    const tr = useLabels();
    const { locale } = useLanguage();
    const closed = ["CANCELLED", "REFUNDED", "REFUND_PENDING", "REFUND PENDING", "Cancelled"].includes(order.state || order.status || "");
    const pickup = order.fulfillmentMode === "pickup" || order.deliveryMode === "Pickup";
    const charge =
        order.priceSnapshot?.deliveryChargePaise ??
        rupeesToPaise(order.pricingSnapshot?.deliveryCharge ?? 0);
    const total =
        order.priceSnapshot?.totalPaise ?? rupeesToPaise(order.pricingSnapshot?.totalPayable ?? 0);
    const paid = order.amountPaid ?? order.paymentSummary?.settledPaise ?? 0;
    const due = order.balanceDue ?? order.paymentSummary?.outstandingPaise ?? Math.max(0, total - paid);
    return (
        <section
            className="my-3 min-w-0 rounded-xl bg-stone-50 p-3 text-sm text-stone-800"
            aria-label={tr("Payment summary")}
        >
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <span>{pickup ? tr("Shop Pickup: Free (₹0)") : <>{tr("Home Delivery")} · <bdi dir="ltr">{formatRupees(charge)}</bdi></>}</span>
                <strong
                    className={
                        "rounded-full px-3 py-1 " +
                        (order.paymentStatus === "Fully Paid"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-950")
                    }
                >
                    {closed ? stateLabel(order.state || order.status || "", locale) : tr(order.paymentStatus || "Checking payment")}
                </strong>
            </div>
            {order.paymentReview && <p role="alert">{tr("Payment under review. Do not pay or collect again.")}</p>}
            {order.priceSnapshot?.unitPricePaise !== undefined && <Saving price={order.priceSnapshot.unitPricePaise} before={order.productSnapshot?.compareAtPaise} label={order.productSnapshot?.offerLabel} />}
            {order.feeBreakdownSnapshot && <p>{order.feeBreakdownSnapshot.label[locale]} · {formatRupees(order.feeBreakdownSnapshot.platformFeeTotalPaise)} {order.feeBreakdownSnapshot.offlineBalance && tr("Pay balance at the shop")}</p>}
            <dl className="flex flex-wrap justify-between gap-2 py-3 tabular-nums">
                {Object.entries({ Total: total, Paid: paid,
                    ...(order.waivedPaise ? { Waived: order.waivedPaise } : {}),
                    [order.paymentReview ? tr("Under review") : tr("Remaining")]: due }).map(([label, value]) => (
                    <div key={label}>
                        <dt>{tr(label)}</dt>
                        <dd className="font-semibold"><bdi dir="ltr">{formatRupees(value)}</bdi></dd>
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
                    {tr("Ready by")} <bdi>{localDate(order.estimatedReadyDate, locale)}</bdi>
                    {order.estimatedDeliveryDate && <> · {tr("Delivery by")} <bdi>{localDate(order.estimatedDeliveryDate, locale)}</bdi></>}
                </p>
            )}
            <details>
                <summary className="cursor-pointer py-2">
                    {tr("Transaction History (")}{order.transactionHistory?.length ?? 0})
                </summary>
                {order.transactionHistory?.map((p, i) => (
                    <div className="border-t py-2 break-all" key={i}>
                        <strong>
                            <bdi dir="ltr">{formatRupees(p.amountPaise)}</bdi> · {tr(p.status.toLowerCase())}
                        </strong>{" "}
                        · {p.method}
                        <br />
                        <bdi dir="ltr">{p.reference}</bdi>
                        <br />
                        <bdi>{localDate(p.at, locale, true)}</bdi>
                    </div>
                ))}
            </details>
            {order.trackingToken && <ReceiptLinks token={order.trackingToken} />}
        </section>
    );
}

export function ReceiptLinks({ token }: { token: string }) {
    const tr = useLabels();
    const url =
        apiBase +
        "/v1/records/receipt/" +
        encodeURIComponent(token);
    return (
        <div className="flex flex-wrap gap-3 underline my-2">
            <a target="_blank" rel="noreferrer" href={url}>
                {tr("View & print receipt")}</a>
            <a target="_blank" rel="noreferrer" href={url + "?format=pdf"}>
                {tr("Download PDF")}</a>
        </div>
    );
}
