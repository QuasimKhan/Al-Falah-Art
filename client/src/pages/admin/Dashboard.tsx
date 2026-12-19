import {useLiveOrders} from "../../lib/liveOrders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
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
    return (
        <div className="workroom">
            <header className="flex justify-between flex-wrap gap-4 items-center">
                <div>
                    <p className="eyebrow">Studio dashboard</p>
                    <h1>Work queues</h1>
                </div>
                <div>
                    Settled revenue · all time
                    <strong className="block text-2xl">{formatRupees(data.revenue)}</strong>
                </div>
            </header>
            <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
                {queues.map(([name, states]) => (
                    <Link
                        key={name}
                        to={"/admin/orders?state=" + states}
                        className="rounded-2xl p-4 bg-white border border-[#e9ded0] hover:border-[#7c2638]"
                    >
                        <span className="flex justify-between items-center mb-2 text-[#7c2638]">
                            <strong className="text-3xl">
                                {states.split(",").reduce((n, s) => n + (data.states[s] || 0), 0)}
                            </strong>
                            <ArrowUpRight size={18} />
                        </span>
                        {name}
                    </Link>
                ))}
            </div>
            <Link className="secondary" to="/admin/catalog?tab=print">
                {data.stock} stock variants at 10 units or fewer →
            </Link>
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
                {recent.data?.data.slice(0, 5).map((o) => (
                    <Link className="price-row" key={o._id} to={"/admin/orders?q=" + o._id}>
                        <span>
                            {o.orderNumber} · {o.productSnapshot.productName} × {o.quantity}
                        </span>
                        <strong>{stateLabel(o.state)}</strong>
                    </Link>
                ))}
                <Link to="/admin/orders" className="primary">
                    All orders
                </Link>
            </section>
        </div>
    );
}
