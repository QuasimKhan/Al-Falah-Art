import { FilePicker, PrivateFile, type FileInfo } from "../components/ArtworkPreview";
import { useLiveOrders } from "../lib/liveOrders";
import { verifyCheckout } from "../lib/payment";
import { PaymentSummary } from "../components/PaymentSummary";
import { messageFor, stateLabel } from "../lib/studio";
import { useRef, useState } from "react";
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

declare global {
    interface Window {
        Razorpay?: new (options: Record<string, unknown>) => {
            open: () => void;
            on: (event: string, callback: () => void) => void;
        };
    }
}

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

function OrderTimeline({
    order,
}: {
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
        <section className="rounded-xl border bg-white p-5 order-2">
            <h2 className="font-serif text-xl">Order timeline</h2>
            <ol className="mt-4 space-y-4">
                {history.map(
                    (event: { toState: string; occurredAt?: string; note?: string }, index: number) => (
                        <li
                            key={`${event.toState}-${event.occurredAt ?? index}`}
                            className="relative flex gap-3"
                        >
                            <span
                                className={`mt-1 h-3 w-3 shrink-0 rounded-full ${index === history.length - 1 ? "bg-[#7c2638]" : "bg-[#d5c7b8]"}`}
                            />
                            <div className="min-w-0">
                                <p className="font-medium">
                                    {orderStateLabels[event.toState] ?? stateLabel(event.toState)}
                                </p>
                                {event.note && (
                                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-600">
                                        {event.note}
                                    </p>
                                )}
                                {event.occurredAt && (
                                    <time
                                        className="mt-1 block text-xs text-stone-500"
                                        dateTime={event.occurredAt}
                                    >
                                        {new Date(event.occurredAt).toLocaleString("en-IN")}
                                    </time>
                                )}
                            </div>
                        </li>
                    ),
                )}
            </ol>
        </section>
    );
}

export function CustomerOrderDetail() {
    const { id = "" } = useParams();
    const queryClient = useQueryClient();
    const { user, isAuthenticated, isLoading: authLoading } = useAuthStore();
    useLiveOrders(isAuthenticated);
    const [comment, setComment] = useState("");
    const query = useQuery({
        queryKey: ["order", user?.id, id],
        enabled: !authLoading && isAuthenticated && Boolean(user?.id && id),
        queryFn: async () => (await apiClient.get(`/v1/orders/${id}`)).data.data,
        refetchInterval: 4500,
    });
    const storefront = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60000,
    });
    const proofsQuery = useQuery({
        queryKey: ["order-proofs", user?.id, id],
        queryFn: async () => (await apiClient.get(`/v1/orders/${id}/proofs`)).data.data,
        enabled: Boolean(query.data),
        refetchInterval: 20000,
    });
    const decision = useMutation({
        mutationFn: async ({ proofId, decision: value }: { proofId: string; decision: string }) =>
            apiClient.patch(`/v1/orders/${id}/proofs/${proofId}/decision`, { decision: value, comment }),
        onSuccess: () => {
            setComment("");
            void queryClient.invalidateQueries({ queryKey: ["order", user?.id, id] });
            void queryClient.invalidateQueries({ queryKey: ["order-proofs", user?.id, id] });
        },
    });
    const [verifying, setVerifying] = useState("");
    const [notice, setNotice] = useState("");
    const [checked, setChecked] = useState("");
    const [paying, setPaying] = useState(false);
    const attempt = useRef("");
    const [progress, upload] = useState(0);
    const update = useMutation({
        onMutate: () => upload(0),
        mutationFn: async ({ kind, body }: { kind: string; body: FormData | { note: string } }) =>
            apiClient.post("/v1/orders/" + id + "/" + kind, body, {
                onUploadProgress: (e) => upload(Math.round((e.progress || 0) * 100)),
            }),
        onSuccess: () => {
            void query.refetch();
            void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
        },
    });
    const pay = async (purpose: "advance" | "balance") => {
        setNotice("");
        setPaying(true);
        const scriptReady =
            window.Razorpay ||
            (await new Promise<boolean>((resolve) => {
                const script = document.createElement("script");
                script.src = "https://checkout.razorpay.com/v1/checkout.js";
                script.onload = () => resolve(true);
                script.onerror = () => resolve(false);
                document.body.appendChild(script);
            }));
        if (!scriptReady || !window.Razorpay) {
            setPaying(false);
            setNotice("Payment checkout could not load. Try again.");
            return;
        }
        let payment: { keyId: string; orderId: string; amount: number; currency: string };
        try {
            payment = (
                await apiClient.post(
                    `/v1/orders/${id}/payments`,
                    { purpose },
                    {
                        headers: { "Idempotency-Key": (attempt.current ||= crypto.randomUUID()) },
                    },
                )
            ).data.data;
        } catch (error) {
            setPaying(false);
            if ((error as { response?: { status: number } }).response?.status === 409) attempt.current = "";
            const message = (error as { response?: { data?: { message?: string } } })?.response?.data
                ?.message;
            setNotice(message || "Payment checkout could not be started. Try again.");
            return;
        }
        try {
            const checkout = new window.Razorpay({
                modal: { ondismiss: () => setPaying(false) },
                key: payment.keyId,
                order_id: payment.orderId,
                amount: payment.amount,
                currency: payment.currency,
                name: query.data?.recordSnapshot?.shop?.shopName || "Print studio",
                description: `${purpose} · ${query.data?.orderNumber}`,
                theme: { color: "#7c2638" },
                handler: async (response: Record<string, string>) => {
                    setVerifying(query.data?.state);
                    setNotice(await verifyCheckout(queryClient, ["order", user?.id, id], response));
                    setVerifying("");
                    setPaying(false);
                    attempt.current = "";
                },
            });
            checkout.on("payment.failed", () => {
                setPaying(false);
                attempt.current = "";
                setNotice("Payment was not completed. Check your payment status before retrying.");
            });
            checkout.open();
        } catch {
            setPaying(false);
            setNotice("Unable to open checkout. Please try again.");
        }
    };
    if (authLoading)
        return (
            <div role="status" className="flex min-h-[50vh] items-center justify-center text-[#7c2638]">
                <Loader2 className="h-7 w-7 animate-spin" />
            </div>
        );
    if (!isAuthenticated)
        return (
            <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
                <h1 className="font-serif text-3xl text-[#332921]">Sign in to view this order</h1>
                <p className="mt-3 text-sm leading-6 text-[#766a5e]">
                    Use the Google account that placed the order to view its details, payment status, and
                    proofs.
                </p>
                <a
                    className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-5 text-sm font-semibold text-white"
                    href={googleSignInUrl(`/account/orders/${id}`)}
                >
                    Continue with Google
                </a>
                <Link to="/account/orders" className="mt-4 text-sm font-medium text-[#7c2638] underline">
                    All orders
                </Link>
            </section>
        );
    if (query.isLoading)
        return (
            <div
                role="status"
                className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-[#766a5e]"
            >
                <Loader2 className="h-5 w-5 animate-spin text-[#7c2638]" />
                Loading order…
            </div>
        );
    if (query.isError || !query.data) {
        const status = (query.error as { response?: { status?: number } } | null)?.response?.status;
        if (status === 401)
            return (
                <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
                    <h1 className="font-serif text-3xl text-[#332921]">Sign in required</h1>
                    <p className="mt-3 text-sm leading-6 text-[#766a5e]">
                        Your session has expired. Sign in with the Google account that placed this order.
                    </p>
                    <a
                        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-5 text-sm font-semibold text-white"
                        href={googleSignInUrl(`/account/orders/${id}`)}
                    >
                        Continue with Google
                    </a>
                </section>
            );
        if (status === 403 || status === 404 || (!query.isError && !query.data))
            return (
                <AccessDenied
                    title="Not authorized to view this order"
                    message="This order is not linked to the signed-in account, or it is no longer available."
                    backTo="/account/orders"
                    backLabel="Back to my orders"
                />
            );
        return (
            <p role="alert" className="mx-auto max-w-xl px-5 py-12 text-center text-sm text-[#9b293b]">
                We couldn’t load this order. Please refresh and try again.
            </p>
        );
    }
    const order = query.data;
    const latestProof = proofsQuery.data?.[0];
    const wa = createWhatsAppLink(
        import.meta.env.VITE_SHOP_WHATSAPP || storefront.data?.shop?.phone || "",
        order.orderNumber,
        order.state,
        "customer",
    );
    const balanceReady = order.state === "READY_FOR_PICKUP" || order.state === "READY_FOR_DISPATCH";
    return (
        <section className="mx-auto max-w-4xl flex flex-col gap-5 px-4 py-10">
            <Link to="/account/orders" className="text-sm text-[#7c2638] underline">
                ← All orders
            </Link>
            <header className="flex flex-col gap-4 rounded-xl bg-[#332721] p-5 text-white sm:flex-row sm:items-center sm:p-6">
                {order.productSnapshot.imageUrl && (
                    <ProductImage
                        src={order.productSnapshot.imageUrl}
                        alt={order.productSnapshot.productName}
                        className="h-28 w-28 rounded-lg sm:h-32 sm:w-32"
                    />
                )}
                <div className="min-w-0">
                    <p className="text-sm text-[#d8b879]">{order.orderNumber}</p>
                    <h1 className="mt-1 break-words font-serif text-2xl sm:text-3xl">
                        {order.productSnapshot.productName}
                    </h1>
                    <p className="mt-2">
                        {orderStateLabels[order.state] ?? stateLabel(order.state)} · {order.quantity} copies
                    </p>
                    {order.state === "CANCELLED" && (
                        <p className="mt-2 text-sm text-[#f3c8c8]">
                            This order was cancelled and its inventory hold was released.
                        </p>
                    )}
                    <Link
                        className="mt-3 inline-block underline"
                        to={
                            "/enquiry?productId=" +
                            order.productSnapshot.productId +
                            "&quantity=" +
                            order.quantity
                        }
                    >
                        Order this print again
                    </Link>
                </div>
            </header>

            {(verifying === order.state || order.verificationPending) &&
                order.paymentSummary?.outstandingPaise > 0 && (
                    <p role="status">
                        Waiting for payment verification. Status refreshes automatically. Contact the studio
                        if this continues.
                    </p>
                )}
            {notice && <p role="status">{notice}</p>}
            {update.isError && <p role="alert">{messageFor(update.error)}</p>}
            {order.state === "ARTWORK_CHANGES_REQUIRED" && (
                <form
                    className="panel"
                    onSubmit={(e) => {
                        e.preventDefault();
                        update.mutate({ kind: "artwork", body: new FormData(e.currentTarget) });
                    }}
                >
                    <h2>Send corrected artwork</h2>
                    {update.isPending && <progress max={100} value={progress} aria-label="Artwork upload" />}
                    <p>{order.stateHistory.at(-1)?.note}</p>
                    <label>
                        One PDF, JPG, PNG or WebP up to 20 MB
                        <FilePicker
                            name="artwork"
                            type="file"
                            required
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                        />
                    </label>
                    <button className="primary" disabled={update.isPending}>
                        Upload correction
                    </button>
                </form>
            )}
            {order.state === "REFUND_PENDING" && (
                <p>Cancellation accepted. The studio will verify your refund with the payment provider.</p>
            )}
            {order.paymentReview && (
                <p role="status">
                    Your payment is under review. Please wait for the studio before paying again.
                </p>
            )}
            {order.holdExpiresAt && (
                <p>Stock reserved until {new Date(order.holdExpiresAt).toLocaleString("en-IN")}</p>
            )}
            {order.checkoutActive && order.balanceDue > 0 && (
                <p>
                    Checkout started. If you already paid, wait for verification. Otherwise you can resume
                    checkout below.
                </p>
            )}

            <section className={order.state === "PROOF_SHARED" ? "panel border-[#b88b58]" : "panel order-1"}>
                <h2 className="font-serif text-xl">Design proofs</h2>
                {proofsQuery.isLoading && (
                    <p role="status" className="mt-3 text-sm text-stone-600">
                        Loading proofs…
                    </p>
                )}
                {proofsQuery.isError && (
                    <p role="alert" className="mt-3 text-sm text-red-700">
                        Proofs could not be loaded. Refresh to try again.
                    </p>
                )}
                {!proofsQuery.isLoading && !proofsQuery.isError && !proofsQuery.data?.length && (
                    <p className="mt-3 text-sm text-stone-600">
                        The designer will add your proof here after the artwork review.
                    </p>
                )}
                <div className="mt-4 space-y-3">
                    {proofsQuery.data?.map(
                        (
                            proof: FileInfo & {
                                _id: string;
                                version: number;
                                customerDecision: string;
                                customerComment?: string;
                                adminNote?: string;
                            },
                        ) => (
                            <article key={proof._id} className="rounded-lg border p-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p className="font-medium">
                                        Proof version {proof.version} ·{" "}
                                        {proof.customerDecision.replaceAll("_", " ")}
                                    </p>
                                    <PrivateFile
                                        file={proof}
                                        path={"/v1/orders/" + id + "/proofs/" + proof._id}
                                    />
                                </div>
                                {proof.adminNote && (
                                    <p className="mt-2 text-sm">Designer note: {proof.adminNote}</p>
                                )}
                                {proof.customerComment && (
                                    <p className="mt-2 text-sm">Your note: {proof.customerComment}</p>
                                )}
                            </article>
                        ),
                    )}
                </div>
                {decision.isError && <p role="alert">{messageFor(decision.error)}</p>}
                {latestProof?.customerDecision === "pending" && order.state === "PROOF_SHARED" && (
                    <div className="mt-5 space-y-3 border-t pt-4">
                        <label className="block text-sm font-medium">
                            Revision notes (required to request changes)
                            <textarea
                                className="mt-1 min-h-24 w-full rounded border p-3"
                                value={comment}
                                onChange={(event) => setComment(event.target.value)}
                                dir="auto"
                            />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <Button
                                variant="outline"
                                disabled={!comment.trim() || decision.isPending}
                                onClick={() =>
                                    decision.mutate({
                                        proofId: latestProof._id,
                                        decision: "changes_requested",
                                    })
                                }
                            >
                                Request changes
                            </Button>
                            <label className="flex w-full gap-3 items-center">
                                <input
                                    type="checkbox"
                                    className="size-5"
                                    checked={checked === latestProof._id}
                                    onChange={(e) => setChecked(e.target.checked ? latestProof._id : "")}
                                />
                                I checked spelling, names, dates and layout on this version.
                            </label>
                            <Button
                                disabled={decision.isPending || checked !== latestProof._id}
                                onClick={() =>
                                    decision.mutate({ proofId: latestProof._id, decision: "approved" })
                                }
                            >
                                Approve for print
                            </Button>
                        </div>
                    </div>
                )}
            </section>
            <div className="grid gap-5 sm:grid-cols-2">
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">Payment summary</h2>
                    <PaymentSummary order={order} />
                    {order.attachments?.map((file: FileInfo, i: number) => (
                        <PrivateFile key={i} file={file} path={"/v1/orders/" + id + "/attachments/" + i} />
                    ))}
                    {order.state === "PENDING_ADVANCE" &&
                        order.priceSnapshot.advancePaise > (order.amountPaid ?? 0) &&
                        order.balanceDue !== 0 && (
                            <Button
                                className="mt-4 w-full min-h-12"
                                disabled={
                                    paying ||
                                    order.verificationPending ||
                                    order.paymentReview ||
                                    verifying === order.state
                                }
                                onClick={() => void pay("advance")}
                            >
                                Pay advance securely · ₹{(order.priceSnapshot.advancePaise / 100).toFixed(2)}
                            </Button>
                        )}
                    {balanceReady &&
                        (order.paymentSummary?.outstandingPaise ?? order.priceSnapshot.balancePaise) > 0 && (
                            <Button
                                className="mt-4 w-full min-h-12"
                                disabled={
                                    paying ||
                                    order.verificationPending ||
                                    order.paymentReview ||
                                    verifying === order.state
                                }
                                onClick={() => void pay("balance")}
                            >
                                Pay outstanding balance
                            </Button>
                        )}
                </article>
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">Delivery</h2>
                    <p className="mt-3">
                        {order.fulfillmentMode === "pickup" ? "Shop pickup" : "Courier delivery"}
                    </p>
                    {order.deliveryTracking?.trackingNumber && (
                        <p className="mt-2 text-sm">
                            {order.deliveryTracking.carrier}: {order.deliveryTracking.trackingNumber}
                            {order.deliveryTracking.trackingUrl && (
                                <a
                                    className="ml-2 underline"
                                    href={order.deliveryTracking.trackingUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Track parcel
                                </a>
                            )}
                        </p>
                    )}
                    {wa && (
                        <a
                            className="mt-4 inline-flex text-sm text-green-800 underline"
                            href={wa}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Chat with the studio on WhatsApp
                        </a>
                    )}
                </article>
            </div>

            {[
                "ARTWORK_REVIEW",
                "ARTWORK_CHANGES_REQUIRED",
                "DESIGNING",
                "PROOF_SHARED",
                "REVISION_REQUESTED",
                "APPROVED_FOR_PRINT",
            ].includes(order.state) && (
                <details className="panel">
                    <summary>Request cancellation</summary>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            update.mutate({
                                kind: "cancel",
                                body: { note: String(new FormData(e.currentTarget).get("note")) },
                            });
                        }}
                    >
                        <label>
                            Tell the studio why you want to cancel
                            <textarea name="note" required maxLength={1000} />
                        </label>
                        <button className="secondary mt-3" disabled={update.isPending}>
                            Stop production and request cancellation
                        </button>
                    </form>
                </details>
            )}
            <OrderTimeline order={order} />
            {user && (
                <p className="order-3 text-xs text-stone-500">
                    Signed in as {user.email}. Order updates refresh automatically.
                </p>
            )}
        </section>
    );
}
