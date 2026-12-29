import { pollEvery } from "../../lib/requestPolicy";
import { refreshViews } from "../../lib/refresh";
import { useLiveOrders } from "../../lib/liveOrders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Box, PackagePlus, Printer } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { formatRupees } from "../../lib/catalog";
import { queues } from "../../lib/workQueues";
import { messageFor, stateLabel } from "../../lib/studio";

interface RefundReview {
    id: string;
    job: string;
    stage?: string;
    orderId?: string;
    paymentId?: string;
    refundId?: string;
    issue?: string;
    amountPaise?: number;
    canRecollect?: boolean;
    pendingIds?: string[];
}

function RefundAction({ item }: { item: RefundReview }) {
    const cache = useQueryClient();
    const decision = useMutation({
        mutationFn: (values: { choice: string; reason: string }) =>
            apiClient.post("/v1/admin/orders/" + item.id + "/recover", {
                kind: "reversal", refundId: item.refundId, amountPaise: item.amountPaise, ...values,
            }),
        onSuccess: async () => {
            await refreshViews(cache, "orders");
        },
    });
    const cancellation = item.stage && ["CANCELLATION_REQUESTED", "REFUND_PENDING"].includes(item.stage);
    const amount = formatRupees(item.amountPaise ?? 0);
    return (
        <article className="border-t py-3 space-y-2 break-words">
            <h3>{item.orderId
                ? <Link className="underline" to={"/admin/orders?q=" + item.orderId}>{item.job}</Link>
                : <Link className="underline" to={"/admin/enquiry/" + item.job}>Enquiry {item.job}</Link>} · {item.stage}</h3>
            <p>Payment {item.paymentId} {item.refundId && "· Refund " + item.refundId + " · " + amount}</p>
            {!!item.pendingIds?.length && <p>Refund references · {item.pendingIds.join(", ")}</p>}
            {item.issue ? <p role="status">{item.issue}. Collection is blocked during verification.</p>
                : cancellation ? <p>Finish the full cancellation from the order.</p>
                : <form className="space-y-2" onSubmit={event => {
                    event.preventDefault();
                    if (decision.isPending || decision.isSuccess) return;
                    const data = new FormData(event.currentTarget);
                    const choice = String(data.get("choice"));
                    const reason = String(data.get("reason")).trim();
                    const action = choice === "waive" ? "Waive" : "Allow collection of";
                    if (reason && confirm(action + " " + amount + " on " + item.job + "? This decision is final."))
                        decision.mutate({ choice, reason });
                }}>
                    <p>Check the original receipt and the provider refund. Neither option moves money.</p>
                    <label>Outcome
                        <select name="choice" defaultValue="" required>
                            <option value="" disabled>Choose a decision</option>
                            <option value="waive">Waive {amount}</option>
                            {item.canRecollect && <option value="recollect">Allow collection of {amount} at checkout</option>}
                        </select>
                    </label>
                    <label>Reason <input name="reason" required maxLength={500} pattern=".*\S.*" /></label>
                    <button className="secondary" disabled={decision.isPending || decision.isSuccess}>Record decision</button>
                    {decision.isError && <p role="alert">{messageFor(decision.error)}</p>}
                </form>}
        </article>
    );
}

interface Operations {
    refunds?: RefundReview[];
    states: Record<string, number>;
    outbox?: Array<{ id: string; stream: string; event: string | number; attempts: number }>;
    delayedChecks?: Array<{ _id: string; orderId?: string; enquiryId?: string; pollFailures: number; pollError: string }>;
    revenue: number;
    paymentReviewCount?: number;
    paymentReviewIds?: string[];
    stock: number;
    issues: Array<{ _id: string; paymentId: string; amountPaise: number; reason: string; orderId?: string; enquiryId?: string }>;
    emails: Array<{ _id: string; subject: string }>;
    expiredAdvances?: Array<{ _id: string }>;
    holds: Array<{ _id: string; orderId: string }>;
}
export function Dashboard() {
    const cache = useQueryClient();
    const query = useQuery({
        queryKey: ["operations"],
        queryFn: async () => (await apiClient.get("/v1/admin/orders/operations")).data.data as Operations,
        refetchInterval: pollEvery(30000),
    });
    useLiveOrders();
    const recent = useQuery({
        queryKey: ["admin-orders", "", "", 1],
        queryFn: async () =>
            (await apiClient.get("/v1/admin/orders")).data as {
                data: Array<{
                    _id: string;
                    orderNumber: string;
                    state: string;
                    productSnapshot: { productName: string };
                    quantity: number;
                }>;
            },
    });
    const recover = useMutation({
        mutationFn: async ({ id, kind, stream, event }: { id: string; kind: string; stream?: string; event?: string | number }) =>
            apiClient.post("/v1/admin/orders/" + id + "/recover", { kind, stream, event }),
        onSuccess: () => refreshViews(cache, "orders"),
    });
    const data = query.data;
    if (!data)
        return (
            <div className="workroom">
                {query.isError ? (
                    <button onClick={() => query.refetch()}>Could not load dashboard. Retry</button>
                ) : (
                    "Loading dashboard…"
                )}
            </div>
        );
    const tasks = [
        ...(data.delayedChecks ?? []).map(i => ({ id: i._id, order: i.orderId ?? "", enquiry: i.enquiryId, kind: "check",
            title: "Provider " + i.pollError + " check delayed · " + i.pollFailures + " attempts" })),
        ...(data.outbox ?? []).map(i => ({ ...i, kind: "outbox",
            title: "Update scheduling failed · " + i.stream + " · " + i.attempts + " attempts",
            enquiry: i.stream === "enquiries" ? i.id : undefined, order: i.stream === "enquiries" ? "" : i.id })),
        ...data.issues.map((i) => ({
            id: i._id,
            kind: "capture", enquiry: i.enquiryId,
            title: i.reason + " · " + i.paymentId + " · " + formatRupees(i.amountPaise),
            order: i.orderId,
        })),
        ...(data.expiredAdvances ?? []).map(i => ({
            id: i._id, kind: "expiry", title: "Unpaid order release failed", order: i._id,
        })),
        ...data.holds.map((i) => ({
            id: i._id,
            kind: "stock",
            title: "Stock release failed",
            order: i.orderId,
        })),
        ...data.emails.map((i) => ({ id: i._id, kind: "email", title: i.subject, order: "" })),
    ];
    const counts = queues.map(([name, states]) => ({
        name,
        states,
        count: states.split(",").reduce((n, s) => n + (data.states[s] || 0), 0),
    }));
    const openJobs = counts.slice(0, -1).reduce((n, q) => n + q.count, 0);
    return (
        <div className="workroom">
            <header className="flex justify-between flex-wrap gap-3 items-center">
                <div>
                    <h1>Work queues</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {openJobs} open {openJobs === 1 ? "order" : "orders"}
                    </p>
                </div>
                <div className="text-sm text-muted-foreground">
                    Settled · all time
                    <strong className="block text-xl text-stone-900">{Number.isFinite(data.revenue) ? <bdi className="amount">{formatRupees(data.revenue)}</bdi> : "—"}</strong>
                </div>
            </header>
            {Boolean(data.paymentReviewCount) && (
                <details className="panel break-all">
                    <summary>Receipts excluded pending review ({data.paymentReviewCount})</summary>
                    <p>Check the payment IDs against the original jobs and provider records before collecting again.</p>
                    <p>{data.paymentReviewIds?.join(", ")}</p>
                </details>
            )}
            <div className="queue-list">
                {counts.map(({ name, states, count }) => (
                    <Link key={name} to={"/admin/orders?state=" + states} data-empty={!count}>
                        <strong>{count}</strong>
                        <span>{name}</span>
                        <ArrowUpRight size={16} />
                    </Link>
                ))}
            </div>
            <nav aria-label="Catalog shortcuts" className="admin-shortcuts">
                <Link to="/admin/orders?queue=legacy">Legacy enquiries</Link>
                <Link to="/admin/catalog?add=1">
                    <PackagePlus size={18} />
                    Add product
                </Link>
                <Link to="/admin/catalog?tab=print">
                    <Printer size={18} />
                    Print setup
                </Link>
                <Link to="/admin/catalog?tab=stock">
                    <Box size={18} />
                    {data.stock ? data.stock + " low stock" : "Stock"}
                </Link>
            </nav>
            {!!data.refunds?.length && (
                <section className="panel">
                    <h2>Refunds under review</h2>
                    {data.refunds.map(item => <RefundAction key={item.id + ":" + item.refundId} item={item} />)}
                </section>
            )}
            {tasks.length > 0 && (
                <section className="panel">
                    <h2>Needs attention</h2>
                    {!!data.issues.length && (
                        <p>
                            Check unexpected captures in Razorpay. Issue a full refund there, then verify it
                            here.
                        </p>
                    )}
                    {tasks.map((t, index) => (
                        <div className="work-actions justify-between border-t pt-3" key={t.kind + t.id + index}>
                            <span>{t.title}</span>
                            {"enquiry" in t && t.enquiry && (
                                <Link className="underline" to={"/admin/enquiry/" + t.enquiry}>View enquiry</Link>
                            )}
                            {t.order && (
                                <Link className="underline" to={"/admin/orders?q=" + t.order}>
                                    View order
                                </Link>
                            )}
                            <button
                                disabled={recover.isPending}
                                className="secondary"
                                onClick={() => recover.mutate(t)}
                            >
                                {t.kind === "capture" ? "Verify refund" : "Retry " + t.kind}
                            </button>
                        </div>
                    ))}
                    {recover.isError && <p role="alert">{messageFor(recover.error)}</p>}
                </section>
            )}
            <section className="panel">
                <h2>Latest orders</h2>
                {recent.isError && (
                    <button onClick={() => void recent.refetch()}>Could not load orders. Retry</button>
                )}
                {recent.data && !recent.data.data.length && <p>New orders will appear here.</p>}
                {recent.data?.data.slice(0, 5).map((o) => (
                    <Link
                        className="price-row text-sm border-b border-stone-200 pb-3"
                        key={o._id}
                        to={"/admin/orders?q=" + o._id}
                    >
                        <span>
                            <small className="block text-muted-foreground">{o.orderNumber}</small>
                            {o.productSnapshot.productName} × {o.quantity}
                        </span>
                        <strong className="text-right text-xs text-primary">{stateLabel(o.state)}</strong>
                    </Link>
                ))}
                <Link to="/admin/orders" className="primary">
                    All orders
                </Link>
            </section>
        </div>
    );
}
