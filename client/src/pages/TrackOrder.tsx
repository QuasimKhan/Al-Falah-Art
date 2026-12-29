import { pollEvery, responseStatus } from "../lib/requestPolicy";
import { useLabels } from "../lib/labels";
import { runCheckout } from "../lib/checkout";
import { rupeesToPaise } from "../lib/paise.js";
import { messageFor, stateLabel, useLanguage } from "../lib/studio";
import { LinkedFile } from "../components/ArtworkPreview";
import { verifyCheckout } from "../lib/payment";
import { PaymentSummary } from "../components/PaymentSummary";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { Button } from "../components/ui/button";
import { Loader2, CheckCircle, Clock, CreditCard } from "lucide-react";
import { useState } from "react";

export const TrackOrder = () => {
    const tr = useLabels();
    const { locale } = useLanguage();
    const [message, setMessage] = useState("");
    const [checked, setChecked] = useState("");
    const [request, setRequest] = useState({ key: "", note: "" });
    const [busy, setBusy] = useState(false);
    const { trackingToken } = useParams();
    const queryClient = useQueryClient();

    const {
        data: order,
        refetch,
        isLoading,
        isError, error, isFetching,
    } = useQuery({
        queryKey: ["track-order", trackingToken],
        queryFn: async () => {
            const res = await apiClient.get(`/v1/enquiries/track/${trackingToken}`);
            return res.data.data;
        },
        retry: false,
        refetchInterval: (query) =>
            ["COMPLETED", "CANCELLED", "REFUNDED", "Completed", "Cancelled"].includes(
                query.state.data?.status,
            )
                ? false
                : pollEvery(4500)(query),
    });

    const proofKey = order?._id + ":" + order?.proofVersion;
    const note = request.key === proofKey ? request.note : "";
    const decision = useMutation({
        mutationFn: ({ action, proofVersion, note }: { action: "approve" | "revision"; proofVersion: number; note?: string }) =>
            apiClient.patch(`/v1/enquiries/track/${trackingToken}/${action}`, { proofVersion, note }),
        onSettled: async () => {
            setChecked("");
            await queryClient.invalidateQueries({ queryKey: ["track-order", trackingToken] });
        },
    });

    const handlePayment = async () => {
        if (busy || order?.paymentReview || order?.verificationPending || order?.paymentRetryAllowed === false) return;
        setBusy(true);
        setMessage("");
        try {
            setMessage(await runCheckout({
                scope: "tracking:" + trackingToken,
                name: order.shopName || tr("Print studio"),
                description: tr("Order payment"),
                onInterrupted: () => refetch(),
                prepare: async () => {
                    const latest = await refetch({ throwOnError: true });
                    if (latest.data?.status !== "Awaiting Payment" || latest.data?.verificationPending ||
                        latest.data?.paymentReview || latest.data?.paymentRetryAllowed === false ||
                        !(latest.data?.balanceDue > 0) || latest.data?.balanceDue !== order.balanceDue)
                        throw Error("The payment status changed. Review the order before paying.");
                    return (await apiClient.post("/v1/payments/create-order", { trackingToken })).data.data;
                },
                verify: response => verifyCheckout(queryClient, ["track-order", trackingToken], response, trackingToken),
            }));
        } catch (error) {
            setMessage(messageFor(error, "Could not start payment. Check the status before retrying."));
        } finally {
            setBusy(false);
        }
    };

    if (isLoading)
        return (
            <div className="py-20 flex justify-center">
                <Loader2 className="animate-spin h-8 w-8 text-blue-600" />
            </div>
        );
    if (isError || !order) {
        const invalid = [400, 404, 410].includes(responseStatus(error) ?? 0);
        return (
            <section className="py-20 text-center space-y-4" role="alert">
                <h1>{invalid ? tr("Invalid Tracking Link") : tr("We couldn’t load this order. Please refresh and try again.")}</h1>
                {!invalid && <Button pending={isFetching} onClick={() => void refetch()}>{tr("Retry")}</Button>}
            </section>
        );
    }

    return (
        <div className="max-w-4xl mx-auto px-4 py-6 pb-24">
            {message && order.status === "Awaiting Payment" && <p role="status">{tr(message, "Check the order status before retrying.")}</p>}
            <div className="bg-white border rounded-lg overflow-hidden">
                {/* Header */}
                <div className="bg-inverse text-white p-5">
                    <div className="flex flex-wrap gap-3 justify-between items-center">
                        <div>
                            <h1 className="text-3xl font-serif">{tr("Order Tracking")}</h1>
                            <p className="text-white/80 text-sm mt-1">
                                {tr("Order")} <bdi dir="ltr">{order.orderNumber || order._id}</bdi>
                            </p>
                        </div>
                        <div className="bg-white/10 px-4 py-2 rounded text-sm font-semibold flex items-center gap-2">
                            <Clock className="w-4 h-4" />{" "}
                            {stateLabel(order.status, locale)}
                        </div>
                    </div>
                </div>

                <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Left: Order Summary */}
                    <div className="space-y-4">
                        <h3 className="font-bold text-lg border-b pb-2">{tr("Order Summary")}</h3>
                        <p className="text-sm">
                            <strong>{tr("Product:")}</strong> {order.productId?.name}
                        </p>
                        <p className="text-sm">
                            <strong>{tr("Quantity:")}</strong> {order.quantity}
                        </p>
                        <PaymentSummary order={{ ...order, trackingToken }} />
                    </div>

                    {/* Right: Actions / Status */}
                    <div className="space-y-4">
                        <h3 className="font-bold text-lg border-b pb-2">{tr("Order updates")}</h3>
                        {order.orderNumber && (
                            <a className="secondary" href="/account/orders">
                                {order.balanceDue > 0
                                    ? tr("Sign in to review proofs and manage payments")
                                    : tr("View your order and proofs")}
                            </a>
                        )}

                        {order.status === "Content/Design Approved" && (
                            <div className="panel">
                                {order.designProofUrl ? (
                                    <>
                                        <h4>{tr("Proof version")} {order.proofVersion}</h4>
                                        <LinkedFile key={proofKey}
                                            url={order.designProofUrl}
                                            download={order.proofDownload}
                                            mime={order.proofType}
                                            refresh={() =>
                                                void queryClient.invalidateQueries({
                                                    queryKey: ["track-order", trackingToken],
                                                })
                                            }
                                        />
                                        <label className="flex gap-3">
                                            <input
                                                type="checkbox"
                                                checked={checked === proofKey}
                                                onChange={(e) => setChecked(e.target.checked ? proofKey : "")}
                                            />
                                            {tr("I checked spelling, names, dates and layout.")}</label>
                                    </>
                                ) : (
                                    <p>{tr("Please ask the studio to share a proof.")}</p>
                                )}
                                {order.designProofUrl && (
                                    <div className="space-y-2 py-3">
                                        <label>{tr("Describe any changes")}<textarea className="block w-full border p-2" maxLength={2000} dir="auto"
                                                value={note} onChange={event => setRequest({ key: proofKey, note: event.target.value })} />
                                        </label>
                                        <Button disabled={decision.isPending || !note.trim()}
                                            onClick={() => decision.mutate({ action: "revision", proofVersion: order.proofVersion, note: note.trim() })}>
                                            {tr("Request changes")}</Button>
                                    </div>
                                )}
                                {decision.isError && (
                                    <p role="alert">{tr("Could not save your decision. Review the latest proof and try again.")}</p>
                                )}
                                <Button
                                    className="w-full"
                                    onClick={() => decision.mutate({ action: "approve", proofVersion: order.proofVersion })}
                                    disabled={checked !== proofKey || !!note.trim() || !order.designProofUrl || decision.isPending}
                                >
                                    {decision.isPending ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : (
                                        <CheckCircle className="w-4 h-4 mr-2" />
                                    )}
                                    {tr("Confirm & Lock Design")}</Button>
                            </div>
                        )}

                        {order.reviewedCaptureRefunded && !order.paymentReview && (
                            <p role="status">{tr("The extra or unmatched payment was refunded. Any remaining balance is shown below.")}</p>
                        )}
                        {order.verificationPending && <p role="status">{tr("Checking payment. Please wait before paying again.")}</p>}
                        {!order.paymentReview && order.status === "Awaiting Payment" && order.balanceDue > 0 && (
                            <div className="bg-white border border-gray-200 p-6 rounded-lg space-y-4 text-center">
                                <div className="h-12 w-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <CreditCard className="h-6 w-6" />
                                </div>
                                <h4 className="font-bold text-gray-900">{tr("Payment Required")}</h4>
                                <p className="text-sm text-gray-500 mb-4">
                                    {order.amountPaid ? tr("Pay the remaining balance") : tr("Payment due")} · <bdi dir="ltr">₹
                                    {(
                                        Math.max(
                                            0,
                                            rupeesToPaise(order.pricingSnapshot.advanceRequired) -
                                                order.amountPaid,
                                        ) / 100 || order.balanceDue / 100
                                    ).toFixed(2)}</bdi>
                                </p>
                                <Button
                                    disabled={busy || order.verificationPending || order.paymentRetryAllowed === false}
                                    onClick={handlePayment}
                                    className="w-full bg-primary hover:bg-inverse text-white font-semibold shadow-md"
                                >
                                    {order.verificationPending
                                        ? tr("Checking your payment…")
                                        : tr("Pay Securely via Razorpay")}
                                </Button>
                                <div className="flex items-center justify-center mt-4 space-x-2 text-xs text-gray-400">
                                    <span>{tr("💳 Secure Encrypted Checkout").replace("💳", "").trim()}</span>
                                </div>
                            </div>
                        )}

                        {!order.paymentReview && order.status === "Payment Confirmed" && (
                            <div className="bg-green-50 border border-green-200 p-6 rounded-lg text-center">
                                <CheckCircle className="h-10 w-10 text-green-600 mx-auto mb-2" />
                                <h4 className="font-bold text-green-900">{tr("Payment Confirmed!")}</h4>
                                <p className="text-sm text-green-700">
                                    {tr("Your order is now moving into production.")}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
