import { useLiveOrders } from "../../lib/liveOrders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Box, PackagePlus, Printer } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { formatRupees } from "../../lib/catalog";
import { queues } from "../../lib/workQueues";
import { messageFor, stateLabel } from "../../lib/studio";

interface Operations {
    states: Record<string, number>;
    revenue: number;
    stock: number;
    issues: Array<{ _id: string; paymentId: string; amountPaise: number; reason: string; orderId?: string }>;
    emails: Array<{ _id: string; subject: string }>;
    holds: Array<{ _id: string; orderId: string }>;
}
export function Dashboard() {
    const cache = useQueryClient();
    const query = useQuery({
        queryKey: ["operations"],
        queryFn: async () => (await apiClient.get("/v1/admin/orders/operations")).data.data as Operations,
        refetchInterval: 30000,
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
        mutationFn: async ({ id, kind }: { id: string; kind: string }) =>
            apiClient.post("/v1/admin/orders/" + id + "/recover", { kind }),
        onSuccess: () => cache.invalidateQueries({ queryKey: ["operations"] }),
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
        ...data.issues.map((i) => ({
            id: i._id,
            kind: "capture",
            title: i.reason + " · " + i.paymentId + " · " + formatRupees(i.amountPaise),
            order: i.orderId,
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
                    <p className="mt-1 text-sm text-stone-600">
                        {openJobs} open {openJobs === 1 ? "order" : "orders"}
                    </p>
                </div>
                <div className="text-sm text-stone-600">
                    Settled · all time
                    <strong className="block text-xl text-stone-900">{formatRupees(data.revenue)}</strong>
                </div>
            </header>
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
            {tasks.length > 0 && (
                <section className="panel">
                    <h2>Needs attention</h2>
                    {!!data.issues.length && (
                        <p>
                            Check unexpected captures in Razorpay. Issue a full refund there, then verify it
                            here.
                        </p>
                    )}
                    {tasks.map((t) => (
                        <div className="work-actions justify-between border-t pt-3" key={t.id}>
                            <span>{t.title}</span>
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
                            <small className="block text-stone-500">{o.orderNumber}</small>
                            {o.productSnapshot.productName} × {o.quantity}
                        </span>
                        <strong className="text-right text-xs text-[#79253a]">{stateLabel(o.state)}</strong>
                    </Link>
                ))}
                <Link to="/admin/orders" className="primary">
                    All orders
                </Link>
            </section>
        </div>
    );
}
