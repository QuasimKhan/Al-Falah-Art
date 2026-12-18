import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { Button } from "../components/ui/button";
import { useAuthStore } from "../store/useAuthStore";
import { createWhatsAppLink } from "../lib/whatsapp";
import { getStorefrontContent } from "../lib/catalog";
import { googleSignInUrl } from "../lib/auth";
import { ProductImage } from "../components/catalog/ProductImage";
import { AccessDenied } from "../components/auth/AccessDenied";
import { Loader2 } from "lucide-react";

declare global { interface Window { Razorpay?: new (options: any) => { open: () => void; on: (event: string, callback: () => void) => void } } }

const orderStateLabels: Record<string, string> = {
    PENDING_ADVANCE: "Order placed · advance due",
    ARTWORK_REVIEW: "Artwork review",
    DESIGNING: "Design in progress",
    PROOF_SHARED: "Proof ready for review",
    REVISION_REQUESTED: "Revision requested",
    APPROVED_FOR_PRINT: "Proof approved",
    PRINTING: "In press",
    QUALITY_CHECK: "Quality check",
    READY_FOR_PICKUP: "Ready for pickup",
    READY_FOR_DISPATCH: "Ready to dispatch",
    DISPATCHED: "Dispatched",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
};

function OrderTimeline({ order }: {
    order: {
        state: string;
        createdAt: string;
        stateHistory?: Array<{ toState: string; occurredAt?: string; note?: string }>;
    };
}) {
    const history = order.stateHistory?.length
        ? order.stateHistory
        : [{ toState: order.state, occurredAt: order.createdAt }];
    return (
        <section className="rounded-xl border bg-white p-5">
            <h2 className="font-serif text-xl">Order timeline</h2>
            <ol className="mt-4 space-y-4">
                {history.map((event: { toState: string; occurredAt?: string; note?: string }, index: number) => (
                    <li key={`${event.toState}-${event.occurredAt ?? index}`} className="relative flex gap-3">
                        <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${index === history.length - 1 ? "bg-[#7c2638]" : "bg-[#d5c7b8]"}`} />
                        <div className="min-w-0">
                            <p className="font-medium">{orderStateLabels[event.toState] ?? event.toState.replaceAll("_", " ")}</p>
                            {event.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-600">{event.note}</p>}
                            {event.occurredAt && <time className="mt-1 block text-xs text-stone-500" dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString("en-IN")}</time>}
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}

export function CustomerOrderDetail() {
    const { id = "" } = useParams(); const queryClient = useQueryClient(); const { user, isAuthenticated, isLoading: authLoading } = useAuthStore(); const [comment, setComment] = useState("");
    const query = useQuery({ queryKey: ["order", user?.id, id], enabled: !authLoading && isAuthenticated && Boolean(user?.id && id), queryFn: async () => (await apiClient.get(`/v1/orders/${id}`)).data.data, refetchInterval: 20000 });
    const storefront = useQuery({ queryKey: ["storefront-content"], queryFn: getStorefrontContent, staleTime: 60000 });
    const proofsQuery = useQuery({ queryKey: ["order-proofs", user?.id, id], queryFn: async () => (await apiClient.get(`/v1/orders/${id}/proofs`)).data.data, enabled: Boolean(query.data), refetchInterval: 20000 });
    const decision = useMutation({ mutationFn: async ({ proofId, decision: value }: { proofId: string; decision: string }) => apiClient.patch(`/v1/orders/${id}/proofs/${proofId}/decision`, { decision: value, comment }), onSuccess: () => { setComment(""); void queryClient.invalidateQueries({ queryKey: ["order", user?.id, id] }); void queryClient.invalidateQueries({ queryKey: ["order-proofs", user?.id, id] }); } });
    const openProof = async (proofId: string) => {
        const tab = window.open("about:blank", "_blank");
        if (!tab) { alert("Allow pop-ups to open the private proof."); return; }
        tab.opener = null;
        try { const response = await apiClient.get(`/v1/orders/${id}/proofs/${proofId}/url`); tab.location.replace(response.data.data.url); }
        catch { tab.close(); alert("This proof could not be opened. Refresh and try again."); }
    };
    const pay = async (purpose: "advance" | "balance") => {
        const scriptReady = window.Razorpay || await new Promise<boolean>((resolve) => { const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js"; script.onload = () => resolve(true); script.onerror = () => resolve(false); document.body.appendChild(script); });
        if (!scriptReady || !window.Razorpay) { alert("Payment checkout could not load. Try again."); return; }
        let payment: { keyId: string; orderId: string; amount: number; currency: string };
        try {
            payment = (await apiClient.post(`/v1/orders/${id}/payments`, { purpose }, {
                headers: { "Idempotency-Key": crypto.randomUUID() },
            })).data.data;
        } catch (error) {
            const message = (error as { response?: { data?: { message?: string } } })
                ?.response?.data?.message;
            alert(message || "Payment checkout could not be started. Try again.");
            return;
        }
        const checkout = new window.Razorpay({ key: payment.keyId, order_id: payment.orderId, amount: payment.amount, currency: payment.currency, name: "Al-Falah Art", description: `${purpose} · ${query.data?.orderNumber}`, theme: { color: "#7c2638" }, handler: () => { window.setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["order", user?.id, id] }), 2500); } });
        checkout.on("payment.failed", () => alert("Payment was not completed.")); checkout.open();
    };
    if (authLoading) return <div role="status" className="flex min-h-[50vh] items-center justify-center text-[#7c2638]"><Loader2 className="h-7 w-7 animate-spin" /></div>;
    if (!isAuthenticated) return <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center"><h1 className="font-serif text-3xl text-[#332921]">Sign in to view this order</h1><p className="mt-3 text-sm leading-6 text-[#766a5e]">Use the Google account that placed the order to view its details, payment status, and proofs.</p><a className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-5 text-sm font-semibold text-white" href={googleSignInUrl(`/account/orders/${id}`)}>Continue with Google</a><Link to="/account/orders" className="mt-4 text-sm font-medium text-[#7c2638] underline">All orders</Link></section>;
    if (query.isLoading) return <div role="status" className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-[#766a5e]"><Loader2 className="h-5 w-5 animate-spin text-[#7c2638]" />Loading order…</div>;
    if (query.isError || !query.data) {
        const status = (query.error as { response?: { status?: number } } | null)?.response?.status;
        if (status === 401) return <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center"><h1 className="font-serif text-3xl text-[#332921]">Sign in required</h1><p className="mt-3 text-sm leading-6 text-[#766a5e]">Your session has expired. Sign in with the Google account that placed this order.</p><a className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-5 text-sm font-semibold text-white" href={googleSignInUrl(`/account/orders/${id}`)}>Continue with Google</a></section>;
        if (status === 403 || status === 404 || (!query.isError && !query.data)) return <AccessDenied title="Not authorized to view this order" message="This order is not linked to the signed-in account, or it is no longer available." backTo="/account/orders" backLabel="Back to my orders" />;
        return <p role="alert" className="mx-auto max-w-xl px-5 py-12 text-center text-sm text-[#9b293b]">We couldn’t load this order. Please refresh and try again.</p>;
    }
    const order = query.data; const latestProof = proofsQuery.data?.[0];
    const wa = createWhatsAppLink(import.meta.env.VITE_SHOP_WHATSAPP || storefront.data?.shop?.phone || "", order.orderNumber, order.state, "customer");
    const balanceReady = order.state === "READY_FOR_PICKUP" || order.state === "READY_FOR_DISPATCH";
    return (
        <section className="mx-auto max-w-4xl space-y-6 px-4 py-10">
            <Link to="/account/orders" className="text-sm text-[#7c2638] underline">← All orders</Link>
            <header className="flex flex-col gap-4 rounded-xl bg-[#332721] p-5 text-white sm:flex-row sm:items-center sm:p-6">
                <ProductImage src={order.productSnapshot.imageUrl} alt={order.productSnapshot.productName} className="h-28 w-28 rounded-lg sm:h-32 sm:w-32" />
                <div className="min-w-0">
                    <p className="text-sm text-[#d8b879]">{order.orderNumber}</p>
                    <h1 className="mt-1 break-words font-serif text-2xl sm:text-3xl">{order.productSnapshot.productName}</h1>
                    <p className="mt-2">{orderStateLabels[order.state] ?? order.state.replaceAll("_", " ")} · {order.quantity} copies</p>
                    {order.state === "CANCELLED" && <p className="mt-2 text-sm text-[#f3c8c8]">This order was cancelled and its inventory hold was released.</p>}
                    <p className="mt-1 break-all text-xs text-[#e4d6c8]">Product ID: {order.productSnapshot.productId}</p>
                </div>
            </header>

            <OrderTimeline order={order} />

            <div className="grid gap-5 sm:grid-cols-2">
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">Payment summary</h2>
                    <p className="mt-3">Total: ₹{(order.priceSnapshot.totalPaise / 100).toFixed(2)}</p>
                    <p>Settled: ₹{((order.paymentSummary?.settledPaise ?? 0) / 100).toFixed(2)}</p>
                    <p>Outstanding: ₹{((order.paymentSummary?.outstandingPaise ?? order.priceSnapshot.balancePaise) / 100).toFixed(2)}</p>
                    {order.state === "PENDING_ADVANCE" && order.priceSnapshot.advancePaise > 0 && (
                        <Button className="mt-4 w-full" onClick={() => void pay("advance")}>Pay advance securely</Button>
                    )}
                    {balanceReady && (order.paymentSummary?.outstandingPaise ?? order.priceSnapshot.balancePaise) > 0 && (
                        <Button className="mt-4 w-full" onClick={() => void pay("balance")}>Pay outstanding balance</Button>
                    )}
                </article>
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">Delivery</h2>
                    <p className="mt-3">{order.fulfillmentMode === "pickup" ? "Shop pickup" : "Courier delivery"}</p>
                    {order.deliveryTracking && (
                        <p className="mt-2 text-sm">
                            {order.deliveryTracking.carrier}: {order.deliveryTracking.trackingNumber}
                            {order.deliveryTracking.trackingUrl && <a className="ml-2 underline" href={order.deliveryTracking.trackingUrl} target="_blank" rel="noreferrer">Track parcel</a>}
                        </p>
                    )}
                    {wa && <a className="mt-4 inline-flex text-sm text-green-800 underline" href={wa} target="_blank" rel="noreferrer">Chat with the studio on WhatsApp</a>}
                </article>
            </div>

            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-serif text-xl">Design proofs</h2>
                {proofsQuery.isLoading && <p role="status" className="mt-3 text-sm text-stone-600">Loading proofs…</p>}
                {proofsQuery.isError && <p role="alert" className="mt-3 text-sm text-red-700">Proofs could not be loaded. Refresh to try again.</p>}
                {!proofsQuery.isLoading && !proofsQuery.isError && !proofsQuery.data?.length && <p className="mt-3 text-sm text-stone-600">The designer will add your proof here after the artwork review.</p>}
                <div className="mt-4 space-y-3">
                    {proofsQuery.data?.map((proof: any) => (
                        <article key={proof._id} className="rounded-lg border p-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="font-medium">Proof version {proof.version} · {proof.customerDecision.replaceAll("_", " ")}</p>
                                <Button variant="outline" onClick={() => void openProof(proof._id)}>Open private proof</Button>
                            </div>
                            {proof.adminNote && <p className="mt-2 text-sm">Designer note: {proof.adminNote}</p>}
                            {proof.customerComment && <p className="mt-2 text-sm">Your note: {proof.customerComment}</p>}
                        </article>
                    ))}
                </div>
                {latestProof?.customerDecision === "pending" && order.state === "PROOF_SHARED" && (
                    <div className="mt-5 space-y-3 border-t pt-4">
                        <label className="block text-sm font-medium">Revision notes (required to request changes)
                            <textarea className="mt-1 min-h-24 w-full rounded border p-3" value={comment} onChange={(event) => setComment(event.target.value)} dir="auto" />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <Button variant="outline" disabled={!comment.trim() || decision.isPending} onClick={() => decision.mutate({ proofId: latestProof._id, decision: "changes_requested" })}>Request changes</Button>
                            <Button disabled={decision.isPending} onClick={() => decision.mutate({ proofId: latestProof._id, decision: "approved" })}>Approve for print</Button>
                        </div>
                    </div>
                )}
            </section>
            {user && <p className="text-xs text-stone-500">Signed in as {user.email}. Order updates refresh automatically.</p>}
        </section>
    );
}
