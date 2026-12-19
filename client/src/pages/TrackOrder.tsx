import { stateLabel } from "../lib/studio";
import { LinkedFile } from "../components/ArtworkPreview";
import { verifyCheckout } from "../lib/payment";
import { PaymentSummary } from "../components/PaymentSummary";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { Button } from "../components/ui/button";
import { Loader2, CheckCircle, Clock, CreditCard } from "lucide-react";
import { useEffect, useState } from "react";

export const TrackOrder = () => {
    const [message, setMessage] = useState("");
    const [checked, setChecked] = useState(false);
    const [busy, setBusy] = useState(false);
    const { trackingToken } = useParams();
    const queryClient = useQueryClient();

    // Load Razorpay Script dynamically
    useEffect(() => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.async = true;
        document.body.appendChild(script);
        return () => script.remove();
    }, []);

    const {
        data: order,
        isLoading,
        isError,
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
                : 4500,
    });

    const approveMutation = useMutation({
        mutationFn: async () => {
            return await apiClient.patch(`/v1/enquiries/track/${trackingToken}/approve`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({
                queryKey: ["track-order", trackingToken],
            });
        },
    });

    const handlePayment = async () => {
        if (busy) return;
        setBusy(true);
        setMessage("");
        try {
            // 1. Create order on backend
            const res = await apiClient.post("/v1/payments/create-order", {
                trackingToken,
            });
            const { orderId, amount, currency, keyId } = res.data.data;

            // 2. Configure Razorpay Checkout
            const options = {
                key: keyId,
                amount: amount,
                currency: currency,
                name: order.shopName || "Print studio",
                description: `Order payment`,
                order_id: orderId,
                handler: async (response: Record<string, string>) => {
                    setMessage(
                        await verifyCheckout(
                            queryClient,
                            ["track-order", trackingToken],
                            response,
                            trackingToken,
                        ),
                    );
                    setBusy(false);
                },
                prefill: {
                    name: "Customer", // In a real app, populate from order data if you included customer details in the track API
                    contact: "",
                },
                modal: { ondismiss: () => setBusy(false) },
                theme: {
                    color: "#7c2638",
                },
            };

            // 3. Open Checkout
            const rzp = new window.Razorpay!(options);
            rzp.on("payment.failed", function () {
                setBusy(false);
                setMessage("Payment failed. Please try again.");
            });
            rzp.open();
        } catch (error) {
            setBusy(false);
            setMessage("Failed to initialize payment. Please try again.");
            console.error(error);
        }
    };

    if (isLoading)
        return (
            <div className="py-20 flex justify-center">
                <Loader2 className="animate-spin h-8 w-8 text-blue-600" />
            </div>
        );
    if (isError || !order)
        return <div className="py-20 text-center text-red-500 font-bold">Invalid Tracking Link</div>;

    return (
        <div className="max-w-4xl mx-auto px-4 py-6 pb-24">
            {message && order.status === "Awaiting Payment" && <p role="status">{message}</p>}
            <div className="bg-white border rounded-lg shadow-sm overflow-hidden">
                {/* Header */}
                <div className="bg-[#492130] text-white p-5">
                    <div className="flex flex-wrap gap-3 justify-between items-center">
                        <div>
                            <h1 className="text-3xl font-serif">Order Tracking</h1>
                            <p className="text-white/80 text-sm mt-1">
                                Order {order.orderNumber || order._id}
                            </p>
                        </div>
                        <div className="bg-white/10 px-4 py-2 rounded text-sm font-semibold flex items-center gap-2">
                            <Clock className="w-4 h-4" />{" "}
                            {order.orderNumber ? stateLabel(order.status.replaceAll(" ", "_")) : order.status}
                        </div>
                    </div>
                </div>

                <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Left: Order Summary */}
                    <div className="space-y-4">
                        <h3 className="font-bold text-lg border-b pb-2">Order Summary</h3>
                        <p className="text-sm">
                            <strong>Product:</strong> {order.productId?.name}
                        </p>
                        <p className="text-sm">
                            <strong>Quantity:</strong> {order.quantity}
                        </p>
                        <PaymentSummary order={{ ...order, trackingToken }} />
                    </div>

                    {/* Right: Actions / Status */}
                    <div className="space-y-4">
                        <h3 className="font-bold text-lg border-b pb-2">Order updates</h3>
                        {order.orderNumber && (
                            <a className="secondary" href="/account/orders">
                                {order.balanceDue > 0
                                    ? "Sign in to review proofs and manage payments"
                                    : "View your order and proofs"}
                            </a>
                        )}

                        {order.status === "Content/Design Approved" && (
                            <div className="panel">
                                {order.designProofUrl ? (
                                    <>
                                        <LinkedFile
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
                                                checked={checked}
                                                onChange={(e) => setChecked(e.target.checked)}
                                            />
                                            I checked spelling, names, dates and layout.
                                        </label>
                                    </>
                                ) : (
                                    <p>Please ask the studio to share a proof.</p>
                                )}
                                {approveMutation.isError && (
                                    <p role="alert">Approval failed. Refresh and check the proof.</p>
                                )}
                                <Button
                                    className="w-full"
                                    onClick={() => approveMutation.mutate()}
                                    disabled={!checked || !order.designProofUrl || approveMutation.isPending}
                                >
                                    {approveMutation.isPending ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : (
                                        <CheckCircle className="w-4 h-4 mr-2" />
                                    )}
                                    Confirm & Lock Design
                                </Button>
                            </div>
                        )}

                        {order.status === "Awaiting Payment" && order.balanceDue > 0 && (
                            <div className="bg-white border border-gray-200 shadow-sm p-6 rounded-lg space-y-4 text-center">
                                <div className="h-12 w-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <CreditCard className="h-6 w-6" />
                                </div>
                                <h4 className="font-bold text-gray-900">Payment Required</h4>
                                <p className="text-sm text-gray-500 mb-4">
                                    {order.amountPaid ? "Pay the remaining balance" : "Payment due"} · ₹
                                    {(
                                        Math.max(
                                            0,
                                            Math.round(order.pricingSnapshot.advanceRequired * 100) -
                                                order.amountPaid,
                                        ) / 100 || order.balanceDue / 100
                                    ).toFixed(2)}
                                </p>
                                <Button
                                    disabled={busy || order.verificationPending}
                                    onClick={handlePayment}
                                    className="w-full bg-[#7c2638] hover:bg-[#492130] text-white font-semibold shadow-md"
                                >
                                    {order.verificationPending
                                        ? "Checking your payment…"
                                        : "Pay Securely via Razorpay"}
                                </Button>
                                <div className="flex items-center justify-center mt-4 space-x-2 text-xs text-gray-400">
                                    <span>💳 Secure Encrypted Checkout</span>
                                </div>
                            </div>
                        )}

                        {order.status === "Payment Confirmed" && (
                            <div className="bg-green-50 border border-green-200 p-6 rounded-lg text-center">
                                <CheckCircle className="h-10 w-10 text-green-600 mx-auto mb-2" />
                                <h4 className="font-bold text-green-900">Payment Confirmed!</h4>
                                <p className="text-sm text-green-700">
                                    Your order is now moving into production.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
