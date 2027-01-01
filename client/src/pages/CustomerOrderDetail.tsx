import {track} from '../lib/activity'
import { pollEvery } from "../lib/requestPolicy";
import { localDate } from "../lib/orderMessages";
import { useLabels } from "../lib/labels";
import { carrierDestination } from "../../../shared/carrier.mjs";
import { permanentFailure, refreshViews } from "../lib/refresh";
import { runCheckout } from "../lib/checkout";
import { FilePicker, PrivateFile, type FileInfo } from "../components/ArtworkPreview";
import { useLiveOrders } from "../lib/liveOrders";
import { verifyCheckout } from "../lib/payment";
import { PaymentSummary } from "../components/PaymentSummary";
import { messageFor, stateLabel, useLanguage } from "../lib/studio";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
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
import { ArrowLeft, Loader2 } from "lucide-react";

function OrderTimeline({
    order,
}: {
    order: {
        state: string;
        createdAt: string;
        stateHistory?: Array<{ toState: string; occurredAt?: string; note?: string }>;
    };
}) {
    const tr = useLabels();
    const { locale } = useLanguage();
    const history = order.stateHistory?.length
        ? order.stateHistory
        : [{ toState: order.state, occurredAt: order.createdAt }];
    return (
        <section className="rounded-xl border bg-white p-5 order-2">
            <h2 className="font-serif text-xl">{tr("Order timeline")}</h2>
            <ol className="mt-4 space-y-4">
                {history.map(
                    (event: { toState: string; occurredAt?: string; note?: string }, index: number) => (
                        <li
                            key={`${event.toState}-${event.occurredAt ?? index}`}
                            className="relative flex gap-3"
                        >
                            <span
                                className={`mt-1 h-3 w-3 shrink-0 rounded-full ${index === history.length - 1 ? "bg-primary" : "bg-border"}`}
                            />
                            <div className="min-w-0">
                                <p className="font-medium">
                                    {stateLabel(event.toState, locale)}
                                </p>
                                {event.note && (
                                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                                        {event.note}
                                    </p>
                                )}
                                {event.occurredAt && (
                                    <time
                                        className="mt-1 block text-xs text-muted-foreground"
                                        dateTime={event.occurredAt}
                                    >
                                        <bdi>{localDate(event.occurredAt, locale, true)}</bdi>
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
    const tr = useLabels();
    const { locale } = useLanguage();
    const { id = "" } = useParams();
    const queryClient = useQueryClient();
    const { user, isAuthenticated, session, isLoading: authLoading } = useAuthStore();
    useLiveOrders(isAuthenticated);
    const [revision, setRevision] = useState({ proofId: "", text: "" });
    const query = useQuery({
        queryKey: ["order", user?.id, id],
        enabled: !authLoading && isAuthenticated && Boolean(user?.id && id),
        queryFn: async () => (await apiClient.get(`/v1/orders/${id}`)).data.data,
        refetchInterval: pollEvery(4500),
    });
    const storefront = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60000,
    });
    const proofsQuery = useQuery({
        queryKey: ["order-proofs", user?.id, id],
        queryFn: async () => (await apiClient.get(`/v1/orders/${id}/proofs`)).data.data,
        enabled: Boolean(query.data) && query.data?.fulfillmentType !== "READY_TO_SHIP" && !permanentFailure(query.error),
        refetchInterval: pollEvery(20000),
    });
    const currentId = proofsQuery.data?.[0]?._id;
    const comment = revision.proofId === currentId ? revision.text : "";
    const [checked, setChecked] = useState("");
    const deciding = useRef(false);
    const decision = useMutation({
        mutationFn: async ({ proofId, ...payload }: { proofId: string; decision: string; comment?: string }) =>
            apiClient.patch(`/v1/orders/${id}/proofs/${proofId}/decision`, payload),
        onSuccess: () => {
            setRevision({ proofId: "", text: "" });
            setChecked("");
            return refreshViews(queryClient, "orders", user?.id);
        },
        onError: async error => {
            if (isAxiosError(error) && error.response?.status === 409) {
                setChecked("");
                await proofsQuery.refetch();
            }
        },
        onSettled: () => { deciding.current = false; },
    });
    // Both buttons act on the same version. Block a second intent even
    // before the pending state has rendered.
    function decide(proofId: string, value: "approved" | "changes_requested") {
        if (deciding.current || decision.isPending || proofsQuery.isError) return;
        const note = comment.trim();
        if (proofId !== currentId || (value === "approved" ? checked !== proofId || !!note : !note)) return;
        deciding.current = true;
        decision.mutate({ proofId, decision: value, ...(note ? { comment: note } : {}) });
    }
    const [verifying, setVerifying] = useState("");
    const [notice, setNotice] = useState("");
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
            void refreshViews(queryClient, "orders", user?.id);
        },
    });
    const pay = async (purpose: "advance" | "balance") => {
        setNotice("");
        track("payment_initiated");setPaying(true);
        try {
            const outcome=await runCheckout({
                scope: [user?.id, id, purpose].join(":"),
                name: query.data?.recordSnapshot?.shop?.shopName || tr("Print studio"),
                description: `${tr(purpose)} · ${query.data?.orderNumber}`,
                onInterrupted: () => query.refetch(),
                prepare: async () => {
                    const latest = await query.refetch({ throwOnError: true });
                    if (latest.data?.state !== query.data?.state || latest.data?.paymentReview ||
                        latest.data?.verificationPending || latest.data?.paymentRetryAllowed === false ||
                        !(latest.data?.balanceDue > 0) || latest.data?.balanceDue !== query.data?.balanceDue)
                        throw Error("The payment status changed. Review the order before paying.");
                    return (await apiClient.post(`/v1/orders/${id}/payments`, { purpose }, {
                        headers: { "Idempotency-Key": (attempt.current ||= crypto.randomUUID()) },
                    })).data.data;
                },
                verify: async response => {
                    setVerifying(query.data?.state);
                    try {
                        return await verifyCheckout(queryClient, ["order", user?.id, id], response);
                    } finally {
                        setVerifying("");
                        attempt.current = "";
                    }
                },
            });
            if(outcome.startsWith("Payment failed"))track("payment_failed");setNotice(outcome);
        } catch (error) {
            if ((error as { response?: { status: number } }).response?.status === 409) attempt.current = "";
            setNotice(messageFor(error, "Payment checkout could not be started. Try again."));
        } finally {
            setPaying(false);
        }
    };
    if (!user && session === "offline")
        return <section className="p-6" role="status">{tr("Waiting for a connection to check your account.")}</section>;
    if (authLoading)
        return (
            <div role="status" className="flex min-h-[50vh] items-center justify-center text-primary">
                <Loader2 className="h-7 w-7 animate-spin" />
            </div>
        );
    if (!isAuthenticated)
        return (
            <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
                <h1 className="font-serif text-3xl text-foreground">{tr("Sign in to view this order")}</h1>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    {tr("Use the Google account that placed the order to view its details, payment status, and proofs.")}</p>
                <a
                    className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white"
                    href={googleSignInUrl(`/account/orders/${id}`)}
                >
                    {tr("Continue with Google")}</a>
                <Link to="/account/orders" className="mt-4 text-sm font-medium text-primary underline">
                    {tr("All orders")}</Link>
            </section>
        );
    if (query.isLoading)
        return (
            <div
                role="status"
                className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-muted-foreground"
            >
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                {tr("Loading order…")}</div>
        );
    if (query.isError || !query.data) {
        const status = (query.error as { response?: { status?: number } } | null)?.response?.status;
        if (status === 401)
            return (
                <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
                    <h1 className="font-serif text-3xl text-foreground">{tr("Sign in required")}</h1>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        {tr("Your session has expired. Sign in with the Google account that placed this order.")}</p>
                    <a
                        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-white"
                        href={googleSignInUrl(`/account/orders/${id}`)}
                    >
                        {tr("Continue with Google")}</a>
                </section>
            );
        if (status === 403 || status === 404 || (!query.isError && !query.data))
            return (
                <AccessDenied
                    title={tr("Not authorized to view this order")}
                    message={tr("This order is not linked to the signed-in account, or it is no longer available.")}
                    backTo="/account/orders"
                    backLabel={tr("Back to my orders")}
                />
            );
        return (
            <p role="alert" className="mx-auto max-w-xl px-5 py-12 text-center text-sm text-destructive">
                {tr("We couldn’t load this order. Please refresh and try again.")}
                <button className="underline min-h-11 px-3" disabled={query.isFetching}
                    onClick={() => void query.refetch()}>{tr("Retry")}</button></p>
        );
    }
    const order = query.data;
    const latestProof = proofsQuery.data?.[0];
    const wa = createWhatsAppLink(
        import.meta.env.VITE_SHOP_WHATSAPP || storefront.data?.shop?.phone || "",
        order.orderNumber,
        order.state,
        "customer", undefined, locale,
    );
    const balanceReady = order.state === "READY_FOR_PICKUP" || order.state === "READY_FOR_DISPATCH";
    return (
        <section className="mx-auto max-w-4xl flex flex-col gap-5 px-4 py-10">
            <Link to="/account/orders" className="text-sm text-primary underline">
                <ArrowLeft size={16} className="inline-block rtl:rotate-180" aria-hidden="true" /> {tr("All orders")}
            </Link>
            <header className="flex flex-col gap-4 rounded-xl bg-inverse p-5 text-white sm:flex-row sm:items-center sm:p-6">
                {order.productSnapshot.imageUrl && (
                    <ProductImage
                        src={order.productSnapshot.imageUrl}
                        alt={order.productSnapshot.productName}
                        className="h-28 w-28 rounded-lg sm:h-32 sm:w-32"
                    />
                )}
                <div className="min-w-0">
                    <p className="text-sm text-inverse-secondary"><bdi dir="ltr">{order.orderNumber}</bdi></p>
                    <h1 className="mt-1 break-words font-serif text-2xl sm:text-3xl">
                        <bdi>{order.productSnapshot.productName}</bdi>
                    </h1>
                    <p className="mt-2">
                        {stateLabel(order.state, locale)} · {order.quantity} {order.fulfillmentType === "READY_TO_SHIP" ? "" : tr("copies")}</p>
                    {order.state === "CANCELLED" && (
                        <p className="mt-2 text-sm text-muted-foreground">
                            {tr("This order was cancelled and its inventory hold was released.")}</p>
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
                        {tr(order.fulfillmentType === "READY_TO_SHIP" ? "Order again" : "Order this print again")}</Link>
                </div>
            </header>

            {order.reviewedCaptureRefunded && !order.paymentReview && (
                <p role="status">{tr("The extra or unmatched payment was refunded. Check the remaining balance before paying.")}</p>
            )}
            {(verifying === order.state || order.verificationPending) && (
                    <p role="status">
                        {tr("Waiting for payment verification. Status refreshes automatically. Contact the studio if this continues.")}</p>
                )}
            {notice && <p role="status">{tr(notice, "Check the order status before retrying.")}</p>}
            {update.isError && <p role="alert">{tr(messageFor(update.error), "Check the form and try again.")}</p>}
            {order.state === "ARTWORK_CHANGES_REQUIRED" && (
                <form
                    className="panel"
                    onSubmit={(e) => {
                        e.preventDefault();
                        update.mutate({ kind: "artwork", body: new FormData(e.currentTarget) });
                    }}
                >
                    <h2>{tr("Send corrected artwork")}</h2>
                    {update.isPending && <progress max={100} value={progress} aria-label={tr("Artwork upload")} />}
                    <p>{order.stateHistory.at(-1)?.note}</p>
                    <label>
                        {tr("One PDF, JPG, PNG or WebP up to 20 MiB")}<FilePicker
                            name="artwork"
                            type="file"
                            required
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                        />
                    </label>
                    <button className="primary" disabled={update.isPending}>
                        {tr("Upload correction")}</button>
                </form>
            )}
            {order.state === "REFUND_PENDING" && (
                <p>{tr("Cancellation accepted. The studio will verify your refund with the payment provider.")}</p>
            )}
            {order.paymentReview && (
                <p role="status">
                    {tr("Your payment is under review. Please wait for the studio before paying again.")}</p>
            )}
            {order.holdExpiresAt && (
                <p>{tr("Advance payment due by")} <bdi>{localDate(order.holdExpiresAt, locale, true)}</bdi></p>
            )}
            {order.checkoutActive && order.balanceDue > 0 && (
                <p>
                    {tr("Checkout started. If you already paid, wait for verification. Otherwise you can resume checkout below.")}</p>
            )}

            {order.fulfillmentType!=="READY_TO_SHIP" && <section className={order.state === "PROOF_SHARED" ? "panel border-warning" : "panel order-1"}>
                <h2 className="font-serif text-xl">{tr("Design proofs")}</h2>
                {proofsQuery.isLoading && (
                    <p role="status" className="mt-3 text-sm text-muted-foreground">
                        {tr("Loading proofs…")}</p>
                )}
                {proofsQuery.isError && (
                    <p role="alert" className="mt-3 text-sm text-red-700">
                        {tr("Proofs could not be loaded. Refresh to try again.")}</p>
                )}
                {!proofsQuery.isLoading && !proofsQuery.isError && !proofsQuery.data?.length && (
                    <p className="mt-3 text-sm text-muted-foreground">
                        {tr("The designer will add your proof here after the artwork review.")}</p>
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
                                        {tr("Proof version")} {proof.version} ·{" "}
                                        {tr(proof.customerDecision.replaceAll("_", " "))}
                                    </p>
                                    <PrivateFile
                                        file={proof}
                                        path={"/v1/orders/" + id + "/proofs/" + proof._id}
                                    />
                                </div>
                                {proof.adminNote && (
                                    <p className="mt-2 text-sm">{tr("Designer note:")} {proof.adminNote}</p>
                                )}
                                {proof.customerComment && (
                                    <p className="mt-2 text-sm">{tr("Your note:")} {proof.customerComment}</p>
                                )}
                            </article>
                        ),
                    )}
                </div>
                {decision.isError && <p role="alert">{tr(messageFor(decision.error), "Check the form and try again.")}</p>}
                {latestProof?.customerDecision === "pending" && order.state === "PROOF_SHARED" && (
                    <div className="mt-5 space-y-3 border-t pt-4">
                        <label className="block text-sm font-medium">
                            {tr("Revision notes (required to request changes)")}<textarea
                                className="mt-1 min-h-24 w-full rounded border p-3"
                                value={comment}
                                readOnly={decision.isPending}
                                maxLength={4000}
                                onChange={(event) => {
                                    setRevision({ proofId: latestProof._id, text: event.target.value });
                                    if (event.target.value.trim()) setChecked("");
                                }}
                                dir="auto"
                            />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <Button
                                variant="outline"
                                disabled={!comment.trim() || proofsQuery.isError}
                                pending={decision.isPending}
                                onClick={() => decide(latestProof._id, "changes_requested")}
                            >
                                {tr("Request changes")}</Button>
                            {comment.trim() && <p className="w-full text-sm">{tr("Clear revision notes to approve this proof.")}</p>}
                            <label className="flex w-full gap-3 items-center">
                                <input
                                    type="checkbox"
                                    className="size-6 shrink-0 accent-primary"
                                    disabled={decision.isPending || !!comment.trim() || proofsQuery.isError}
                                    checked={checked === latestProof._id}
                                    onChange={(e) => setChecked(e.target.checked ? latestProof._id : "")}
                                />
                                {tr("I checked spelling, names, dates and layout on this version.")}</label>
                            <Button
                                disabled={!!comment.trim() || checked !== latestProof._id || proofsQuery.isError}
                                pending={decision.isPending}
                                onClick={() => decide(latestProof._id, "approved")}
                            >
                                {tr("Approve for print")}</Button>
                        </div>
                    </div>
                )}
            </section>}
            <div className="grid gap-5 sm:grid-cols-2">
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">{tr("Payment summary")}</h2>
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
                                    order.paymentRetryAllowed === false ||
                                    verifying === order.state
                                }
                                onClick={() => void pay("advance")}
                            >
                                {tr("Pay advance securely")} · <bdi dir="ltr">₹{(order.priceSnapshot.advancePaise / 100).toFixed(2)}</bdi>
                            </Button>
                        )}
                    {balanceReady && !order.feeBreakdownSnapshot?.offlineBalance &&
                        (order.paymentSummary?.outstandingPaise ?? order.priceSnapshot.balancePaise) > 0 && (
                            <Button
                                className="mt-4 w-full min-h-12"
                                disabled={
                                    paying ||
                                    order.verificationPending ||
                                    order.paymentReview ||
                                    order.paymentRetryAllowed === false ||
                                    verifying === order.state
                                }
                                onClick={() => void pay("balance")}
                            >
                                {tr("Pay outstanding balance")}</Button>
                        )}
                </article>
                <article className="rounded-xl border bg-white p-5">
                    <h2 className="font-serif text-xl">{tr("Delivery")}</h2>
                    <p className="mt-3">
                        {order.fulfillmentMode === "pickup" ? tr("Shop pickup") : tr("Courier delivery")}
                    </p>
                    {order.deliveryTracking?.trackingNumber && (
                        <p className="mt-2 text-sm">
                            {order.deliveryTracking.carrier}: <bdi dir="ltr">{order.deliveryTracking.trackingNumber}</bdi>
                            {carrierDestination(order.deliveryTracking.trackingUrl) && (
                                <a
                                    className="ml-2 underline"
                                    href={carrierDestination(order.deliveryTracking.trackingUrl) ?? undefined}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {tr("Track parcel")}</a>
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
                            {tr("Chat with the studio on WhatsApp")}</a>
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
                    <summary>{tr("Request cancellation")}</summary>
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
                            {tr("Tell the studio why you want to cancel")}<textarea dir="auto" name="note" required maxLength={1000} />
                        </label>
                        <button className="secondary mt-3" disabled={update.isPending}>
                            {tr("Stop production and request cancellation")}</button>
                    </form>
                </details>
            )}
            <OrderTimeline order={order} />
            {user && (
                <p className="order-3 text-xs text-muted-foreground">
                    {tr("Signed in as")} <bdi dir="ltr">{user.email}</bdi>{tr(". Order updates refresh automatically.")}</p>
            )}
        </section>
    );
}
