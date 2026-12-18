import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, ClipboardList, IndianRupee, PackageCheck, Palette, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { ProductImage } from "../../components/catalog/ProductImage";
import { apiClient } from "../../lib/axios";

interface AdminOrder {
    _id: string;
    orderNumber: string;
    state: string;
    quantity: number;
    createdAt: string;
    productSnapshot: { productName: string; imageUrl?: string };
    customerId?: { name?: string; phone?: string };
    priceSnapshot: { totalPaise: number };
    paymentSummary?: { settledPaise?: number };
}

const money = (paise: number) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
}).format(paise / 100);

const readableState = (state: string) => state.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

const stateStyle = (state: string) => {
    if (state === "PENDING_ADVANCE") return "bg-[#fff4dd] text-[#8a5b16]";
    if (["ARTWORK_REVIEW", "PROOF_SHARED", "REVISION_REQUESTED", "QUALITY_CHECK"].includes(state)) return "bg-[#f4e6ed] text-[#7c2638]";
    if (["READY_FOR_PICKUP", "READY_FOR_DISPATCH", "DISPATCHED"].includes(state)) return "bg-[#e8f1e6] text-[#416648]";
    return "bg-[#eee9e2] text-[#5f554b]";
};

export const Dashboard = () => {
    const { data: orders = [], isLoading, isError } = useQuery<AdminOrder[]>({
        queryKey: ["admin-orders", "ALL"],
        queryFn: async () => {
            const response = await apiClient.get("/v1/admin/orders");
            return response.data.data;
        },
    });

    const awaitingAdvance = orders.filter((order) => order.state === "PENDING_ADVANCE").length;
    const proofReview = orders.filter((order) => ["ARTWORK_REVIEW", "PROOF_SHARED", "REVISION_REQUESTED", "QUALITY_CHECK"].includes(order.state)).length;
    const readyToDispatch = orders.filter((order) => ["READY_FOR_PICKUP", "READY_FOR_DISPATCH", "DISPATCHED"].includes(order.state)).length;
    const paymentsReceived = orders.reduce((sum, order) => sum + (order.paymentSummary?.settledPaise ?? 0), 0);
    const recentOrders = orders.slice(0, 6);

    const metrics = [
        { label: "Orders on file", value: isLoading || isError ? "—" : orders.length.toLocaleString("en-IN"), detail: "Across all order stages", icon: ClipboardList, tint: "bg-[#f1e8dc] text-[#7c2638]" },
        { label: "Awaiting advance", value: isLoading || isError ? "—" : awaitingAdvance.toLocaleString("en-IN"), detail: "Payment needed to begin design", icon: IndianRupee, tint: "bg-[#fff2d9] text-[#93651d]" },
        { label: "Artwork & production checks", value: isLoading || isError ? "—" : proofReview.toLocaleString("en-IN"), detail: "Artwork review, proofs, revisions, and quality checks", icon: Palette, tint: "bg-[#f3e5eb] text-[#7c2638]" },
        { label: "Ready / on route", value: isLoading || isError ? "—" : readyToDispatch.toLocaleString("en-IN"), detail: "Pickup-ready and courier orders", icon: PackageCheck, tint: "bg-[#e7f0e5] text-[#416648]" },
    ];

    return (
        <section className="space-y-7">
            <header className="relative overflow-hidden rounded-3xl bg-[#332721] p-6 text-white shadow-xl shadow-[#392c22]/10 sm:p-8 lg:p-10">
                <div className="absolute -right-14 -top-20 h-64 w-64 rounded-full border border-[#d8b879]/20" />
                <div className="absolute -right-2 -top-8 h-44 w-44 rounded-full border border-[#d8b879]/20" />
                <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                    <div className="max-w-2xl">
                        <p className="inline-flex items-center gap-2 rounded-full border border-[#d8b879]/30 bg-white/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e5c996]"><Sparkles className="h-3.5 w-3.5" />Your studio at a glance</p>
                        <h2 className="mt-4 font-serif text-3xl leading-tight sm:text-4xl lg:text-5xl">Good work, clearly in motion.</h2>
                        <p className="mt-3 max-w-xl text-sm leading-6 text-[#e0d5c8]">Keep orders moving from the first advance to the finished print. Your latest activity and next steps are here.</p>
                    </div>
                    <Link to="/admin/orders" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#f6ead7] px-5 text-sm font-semibold text-[#622031] transition hover:bg-white">Open order queue <ArrowRight className="h-4 w-4" /></Link>
                </div>
            </header>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {metrics.map(({ label, value, detail, icon: Icon, tint }) => (
                    <article key={label} className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                        <div className="flex items-start justify-between gap-3"><span className="text-sm font-medium text-[#766a5e]">{label}</span><span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="h-5 w-5" /></span></div>
                        <p className="mt-5 font-serif text-3xl text-[#332921]">{value}</p>
                        <p className="mt-1 text-xs leading-5 text-[#8a7d70]">{detail}</p>
                    </article>
                ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(17rem,.8fr)]">
                <section className="overflow-hidden rounded-2xl border border-[#e5dace] bg-white shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee6dc] px-5 py-5 sm:px-6">
                        <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">Latest activity</p><h3 className="mt-1 font-serif text-2xl text-[#332921]">Recent orders</h3></div>
                        <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] hover:underline">View queue <ArrowRight className="h-4 w-4" /></Link>
                    </div>

                    {isLoading && <div role="status" className="space-y-3 p-5 sm:p-6">{[0, 1, 2].map((item) => <div key={item} className="h-[4.5rem] animate-pulse rounded-xl bg-[#f5f0e8]" />)}</div>}
                    {isError && <p role="alert" className="m-5 rounded-xl bg-[#fff0ee] p-4 text-sm text-[#9b293b] sm:m-6">The order dashboard could not be loaded. Please refresh to try again.</p>}
                    {!isLoading && !isError && recentOrders.length === 0 && <div className="px-6 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5eee4] text-[#7c2638]"><ClipboardList className="h-6 w-6" /></span><p className="mt-4 font-serif text-xl text-[#332921]">No orders yet</p><p className="mt-1 text-sm text-[#766a5e]">New customer orders will appear here.</p></div>}

                    {!isLoading && !isError && recentOrders.length > 0 && <div className="divide-y divide-[#eee6dc]">
                        {recentOrders.map((order) => (
                            <Link key={order._id} to="/admin/orders" className="flex min-w-0 items-center gap-3 px-4 py-4 transition hover:bg-[#fbf8f2] sm:gap-4 sm:px-6">
                                <ProductImage src={order.productSnapshot?.imageUrl} alt={order.productSnapshot?.productName || "Print product"} className="h-14 w-14 shrink-0 rounded-xl sm:h-16 sm:w-16" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2"><p className="truncate font-medium text-[#332921]">{order.productSnapshot?.productName || "Print order"}</p><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${stateStyle(order.state)}`}>{readableState(order.state)}</span></div>
                                    <p className="mt-1 truncate text-xs text-[#766a5e]">{order.orderNumber} · {order.customerId?.name || "Customer"} · {order.quantity} copies</p>
                                </div>
                                <div className="hidden shrink-0 text-right sm:block"><p className="text-sm font-semibold text-[#332921]">{money(order.priceSnapshot?.totalPaise ?? 0)}</p><p className="mt-1 text-[11px] text-[#8a7d70]">{order.createdAt ? new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}</p></div>
                                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#a4917d]" />
                            </Link>
                        ))}
                    </div>}
                </section>

                <aside className="space-y-5">
                    <article className="rounded-2xl border border-[#e5dace] bg-white p-5 shadow-sm sm:p-6">
                        <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">Cash flow</p><h3 className="mt-1 font-serif text-2xl text-[#332921]">Payments received</h3></div><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e7f0e5] text-[#416648]"><IndianRupee className="h-5 w-5" /></span></div>
                        <p className="mt-5 font-serif text-3xl text-[#332921]">{isLoading || isError ? "—" : money(paymentsReceived)}</p>
                        <p className="mt-1 text-xs text-[#8a7d70]">Verified payments across customer orders</p>
                        <Link to="/admin/orders" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] hover:underline">Review order payments <ArrowRight className="h-4 w-4" /></Link>
                    </article>

                    <article className="rounded-2xl border border-[#e5dace] bg-[#f1e9de] p-5 sm:p-6">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8c624a]">Studio shortcuts</p>
                        <h3 className="mt-1 font-serif text-2xl text-[#332921]">Pick up where you left off</h3>
                        <div className="mt-4 grid gap-2">
                            <Link to="/admin/orders" className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#e2d6c9] bg-white px-4 text-sm font-medium text-[#4b4037] transition hover:border-[#b98f71] hover:text-[#7c2638]">Manage orders <ArrowRight className="h-4 w-4" /></Link>
                            <Link to="/admin/catalog" className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#e2d6c9] bg-white px-4 text-sm font-medium text-[#4b4037] transition hover:border-[#b98f71] hover:text-[#7c2638]">Update products & pricing <ArrowRight className="h-4 w-4" /></Link>
                            <Link to="/admin/customers" className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#e2d6c9] bg-white px-4 text-sm font-medium text-[#4b4037] transition hover:border-[#b98f71] hover:text-[#7c2638]">Find a customer <ArrowRight className="h-4 w-4" /></Link>
                        </div>
                    </article>
                </aside>
            </div>
        </section>
    );
};
