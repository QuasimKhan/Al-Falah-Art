import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { createWhatsAppLink } from "../../lib/whatsapp";
import { ProductImage } from "../../components/catalog/ProductImage";
import { PrintJobSheet, type PrintJobOrder } from "../../components/admin/PrintJobSheet";

const states = [
    "ALL",
    "PENDING_ADVANCE",
    "ARTWORK_REVIEW",
    "DESIGNING",
    "PROOF_SHARED",
    "REVISION_REQUESTED",
    "APPROVED_FOR_PRINT",
    "PRINTING",
    "QUALITY_CHECK",
    "READY_FOR_PICKUP",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "COMPLETED",
    "CANCELLED",
];

function searchableValues(value: unknown): string[] {
    if (value === null || value === undefined) return [];
    if (Array.isArray(value)) return value.flatMap(searchableValues);
    if (typeof value === "object")
        return Object.values(value as Record<string, unknown>).flatMap(
            searchableValues,
        );
    return [String(value)];
}

function normalizeSearchText(value: string) {
    return value
        .normalize("NFKC")
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}

export function AdminOrders() {
    const [state, setState] = useState("ALL");
    const [searchTerm, setSearchTerm] = useState("");
    const [proofs, setProofs] = useState<Record<string, File | undefined>>({});
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [printOrder, setPrintOrder] = useState<PrintJobOrder | null>(null);
    const queryClient = useQueryClient();
    const {
        data = [],
        isLoading,
        isError,
    } = useQuery({
        queryKey: ["admin-orders", state],
        queryFn: async () =>
            (
                await apiClient.get(
                    `/v1/admin/orders${state === "ALL" ? "" : `?state=${state}`}`,
                )
            ).data.data,
    });
    const searchIndex = useMemo(
        () =>
            data.map((order: any) => {
                const fields = searchableValues([
                    order._id,
                    order.orderNumber,
                    order.state,
                    order.quantity,
                    order.fulfillmentMode,
                    order.customerId,
                    order.productSnapshot,
                    order.priceSnapshot,
                    order.paymentSummary,
                    order.shippingAddress,
                    order.deliveryTracking,
                    order.customizationData,
                    order.attachments,
                    order.latestProof,
                    order.stateHistory,
                ]);
                const searchableText = normalizeSearchText(fields.join(" "));
                return {
                    order,
                    searchableText,
                    compactSearchableText: searchableText.replace(/\s/g, ""),
                };
            }),
        [data],
    );
    const filteredData = useMemo(() => {
        const term = normalizeSearchText(searchTerm);
        if (!term) return data;
        const compactTerm = term.replace(/\s/g, "");
        return searchIndex
            .filter(
                ({
                    searchableText,
                    compactSearchableText,
                }: {
                    searchableText: string;
                    compactSearchableText: string;
                }) =>
                    searchableText.includes(term) ||
                    compactSearchableText.includes(compactTerm),
            )
            .map(({ order }: { order: any }) => order);
    }, [data, searchIndex, searchTerm]);
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    };
    const transition = useMutation({
        mutationFn: async ({ id, toState }: { id: string; toState: string }) =>
            apiClient.patch(`/v1/admin/orders/${id}/state`, { toState }),
        onSuccess: refresh,
    });
    const proofUpload = useMutation({
        mutationFn: async ({ id, file }: { id: string; file: File }) => {
            const body = new FormData();
            body.append("proof", file);
            if (notes[id]) body.append("adminNote", notes[id]);
            return apiClient.post(`/v1/admin/orders/${id}/proofs`, body);
        },
        onSuccess: refresh,
    });
    const openProof = async (orderId: string, proofId: string) => {
        const tab = window.open("about:blank", "_blank");
        if (!tab) {
            window.alert("Allow pop-ups to open the private proof.");
            return;
        }
        tab.opener = null;
        try {
            const { data } = await apiClient.get(
                `/v1/admin/orders/${orderId}/proofs/${proofId}/url`,
            );
            tab.location.replace(data.data.url);
        } catch {
            tab.close();
            window.alert(
                "The proof could not be opened. Refresh the order queue and try again.",
            );
        }
    };
    const openAttachment = async (orderId: string, index: number) => {
        const tab = window.open("about:blank", "_blank");
        if (!tab) {
            window.alert("Allow pop-ups to open the private artwork.");
            return;
        }
        tab.opener = null;
        try {
            const { data } = await apiClient.get(
                `/v1/admin/orders/${orderId}/attachments/${index}/url`,
            );
            tab.location.replace(data.data.url);
        } catch {
            tab.close();
            window.alert("The private artwork could not be opened. Refresh the order queue and try again.");
        }
    };
    const offlinePayment = async (order: any) => {
        const defaultDue =
            order.paymentSummary?.outstandingPaise ??
            order.priceSnapshot.totalPaise;
        const amount = Number(
            window.prompt(
                "Pickup balance received in rupees",
                (defaultDue / 100).toFixed(2),
            ),
        );
        if (!Number.isFinite(amount) || amount <= 0) return;
        const method = window.prompt(
            "Payment method: cash, upi, card, or bank_transfer",
            "cash",
        );
        if (!method) return;
        await apiClient.post(`/v1/admin/orders/${order._id}/payments/offline`, {
            amountPaise: Math.round(amount * 100),
            method,
        });
        refresh();
    };
    const dispatch = async (order: any) => {
        const carrier = window.prompt("Courier name");
        const trackingNumber = window.prompt("Tracking number");
        const trackingUrl =
            window.prompt("HTTPS tracking URL (optional)") || "";
        if (!carrier || !trackingNumber) return;
        await apiClient.post(`/v1/admin/orders/${order._id}/dispatch`, {
            carrier,
            trackingNumber,
            trackingUrl,
        });
        refresh();
    };
    const complete = async (order: any) => {
        if (
            !window.confirm(
                "Confirm payment and collection/delivery are complete?",
            )
        )
            return;
        await apiClient.post(
            `/v1/admin/orders/${order._id}/complete`,
            order.fulfillmentMode === "pickup"
                ? { collectionConfirmed: true }
                : { deliveryConfirmed: true },
        );
        refresh();
    };
    return (
        <>
        <section className="space-y-5">
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b6a3e]">
                    Fulfillment
                </p>
                <h1 className="font-serif text-3xl">Order queue</h1>
            </header>

            <div className="flex gap-2 overflow-x-auto pb-2">
                {states.map((value) => (
                    <button
                        key={value}
                        onClick={() => setState(value)}
                        className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${state === value ? "border-[#7c2638] bg-[#7c2638] text-white" : "bg-white"}`}
                    >
                        {value.replaceAll("_", " ")}
                    </button>
                ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="relative block min-w-0 flex-1">
                    <span className="sr-only">Search orders</span>
                    <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a7d70]"
                    />
                    <Input
                        type="search"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder="Search by order, customer, phone, product, or details"
                        className="h-11 border-[#d8cbbd] bg-white pl-10 pr-10 focus-visible:border-[#7c2638] focus-visible:ring-[#7c2638]/20"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            aria-label="Clear order search"
                            onClick={() => setSearchTerm("")}
                            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#766a5e] hover:bg-[#f1e9de] hover:text-[#7c2638]"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </label>
                {!isLoading && !isError && (
                    <p
                        aria-live="polite"
                        className="shrink-0 text-xs text-[#766a5e]"
                    >
                        Showing {filteredData.length} of {data.length}
                    </p>
                )}
            </div>

            {isLoading && (
                <p role="status" className="py-4 text-sm text-[#766a5e]">
                    Loading orders…
                </p>
            )}
            {isError && (
                <p
                    role="alert"
                    className="rounded-xl bg-[#fff0ee] p-4 text-sm text-red-700"
                >
                    Could not load the order queue.
                </p>
            )}
            {!isLoading && !isError && filteredData.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#d5c7b8] bg-white p-8 text-center text-sm text-[#766a5e]">
                    <p>
                        {data.length === 0
                            ? "No orders in this queue."
                            : "No orders match your search."}
                    </p>
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm("")}
                            className="mt-3 font-semibold text-[#7c2638] underline"
                        >
                            Clear search and show orders
                        </button>
                    )}
                </div>
            )}

            <div className="grid gap-4">
                {filteredData.map((order: any) => {
                    const customer = order.customerId ?? {};
                    const orderUrl =
                        typeof window === "undefined"
                            ? undefined
                            : new URL(
                                  `/account/orders/${encodeURIComponent(order._id)}`,
                                  window.location.origin,
                              ).toString();
                    const whatsapp = createWhatsAppLink(
                        customer.phone || "",
                        order.orderNumber,
                        order.state,
                        "admin",
                        orderUrl,
                    );
                    const settledPaise =
                        order.paymentSummary?.settledPaise ?? 0;
                    const outstandingPaise =
                        order.paymentSummary?.outstandingPaise ??
                        order.priceSnapshot.totalPaise;
                    return (
                        <article
                            key={order._id}
                            className="min-w-0 rounded-xl border border-[#e5dace] bg-white p-4 shadow-sm sm:p-6"
                        >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                <div className="flex min-w-0 gap-3">
                                    <ProductImage
                                        src={order.productSnapshot.imageUrl}
                                        alt={order.productSnapshot.productName}
                                        className="h-20 w-20 rounded-lg sm:h-24 sm:w-24"
                                    />
                                    <div className="min-w-0">
                                        <h2 className="break-words font-serif text-xl">
                                            {order.productSnapshot.productName}
                                        </h2>
                                        <p className="mt-1 break-all text-xs text-stone-500">
                                            Product ID:{" "}
                                            {order.productSnapshot.productId}
                                        </p>
                                        <p className="mt-1 text-sm text-stone-600">
                                            {order.orderNumber} ·{" "}
                                            {order.quantity} copies
                                        </p>
                                        <p className="mt-1 break-words text-sm text-stone-600">
                                            {customer.name || "Customer"} ·{" "}
                                            {customer.phone}
                                        </p>
                                    </div>
                                </div>
                                <span className="self-start rounded-full bg-[#f7f2e9] px-3 py-1 text-xs">
                                    {order.state.replaceAll("_", " ")}
                                </span>
                            </div>

                            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
                                <p>
                                    Total ₹
                                    {(
                                        order.priceSnapshot.totalPaise / 100
                                    ).toFixed(2)}
                                </p>
                                <p>
                                    Advance ₹
                                    {(
                                        order.priceSnapshot.advancePaise / 100
                                    ).toFixed(2)}
                                </p>
                                <p>
                                    Settled ₹{(settledPaise / 100).toFixed(2)}
                                </p>
                                <p>
                                    Due ₹{(outstandingPaise / 100).toFixed(2)}
                                </p>
                            </div>

                            {order.latestProof && (
                                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-[#f7f2e9] p-3 text-sm">
                                    <span>
                                        Proof v{order.latestProof.version} ·{" "}
                                        {order.latestProof.customerDecision.replaceAll(
                                            "_",
                                            " ",
                                        )}
                                    </span>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                            void openProof(
                                                order._id,
                                                order.latestProof._id,
                                            )
                                        }
                                    >
                                        Open latest proof
                                    </Button>
                                    {order.latestProof.customerComment && (
                                        <p className="basis-full">
                                            Customer note:{" "}
                                            {order.latestProof.customerComment}
                                        </p>
                                    )}
                                </div>
                            )}
                            {order.state === "REVISION_REQUESTED" &&
                                order.stateHistory?.at(-1)?.note && (
                                    <p className="mt-3 rounded bg-amber-50 p-3 text-sm">
                                        Customer revision:{" "}
                                        {order.stateHistory.at(-1).note}
                                    </p>
                                )}

                            <div className="mt-4 flex flex-wrap gap-2">
                                {order.state === "APPROVED_FOR_PRINT" && (
                                    <Button
                                        size="sm"
                                        disabled={transition.isPending}
                                        onClick={() =>
                                            transition.mutate({
                                                id: order._id,
                                                toState: "PRINTING",
                                            })
                                        }
                                    >
                                        Start printing
                                    </Button>
                                )}
                                {order.state === "ARTWORK_REVIEW" && (
                                    <Button
                                        size="sm"
                                        disabled={transition.isPending}
                                        onClick={() =>
                                            transition.mutate({
                                                id: order._id,
                                                toState: "DESIGNING",
                                            })
                                        }
                                    >
                                        Approve artwork &amp; start design
                                    </Button>
                                )}
                                {order.state === "PRINTING" && (
                                    <Button
                                        size="sm"
                                        disabled={transition.isPending}
                                        onClick={() =>
                                            transition.mutate({
                                                id: order._id,
                                                toState: "QUALITY_CHECK",
                                            })
                                        }
                                    >
                                        Complete quality check
                                    </Button>
                                )}
                                {order.state === "QUALITY_CHECK" && (
                                    <Button
                                        size="sm"
                                        disabled={transition.isPending}
                                        onClick={() =>
                                            transition.mutate({
                                                id: order._id,
                                                toState: order.fulfillmentMode === "pickup" ? "READY_FOR_PICKUP" : "READY_FOR_DISPATCH",
                                            })
                                        }
                                    >
                                        {order.fulfillmentMode === "pickup" ? "Ready for pickup" : "Ready to dispatch"}
                                    </Button>
                                )}
                                {["DESIGNING", "REVISION_REQUESTED"].includes(
                                    order.state,
                                ) && (
                                    <form
                                        className="flex flex-wrap items-center gap-2"
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            const file = proofs[order._id];
                                            if (file)
                                                proofUpload.mutate({
                                                    id: order._id,
                                                    file,
                                                });
                                        }}
                                    >
                                        <Input
                                            type="file"
                                            accept=".pdf,image/png,image/jpeg"
                                            onChange={(event) =>
                                                setProofs((current) => ({
                                                    ...current,
                                                    [order._id]:
                                                        event.target.files?.[0],
                                                }))
                                            }
                                        />
                                        <Input
                                            className="max-w-64"
                                            placeholder="Designer note"
                                            value={notes[order._id] || ""}
                                            onChange={(event) =>
                                                setNotes((current) => ({
                                                    ...current,
                                                    [order._id]:
                                                        event.target.value,
                                                }))
                                            }
                                        />
                                        <Button
                                            type="submit"
                                            size="sm"
                                            disabled={
                                                !proofs[order._id] ||
                                                proofUpload.isPending
                                            }
                                        >
                                            Upload proof
                                        </Button>
                                    </form>
                                )}
                                {(order.state === "READY_FOR_PICKUP" ||
                                    (order.state === "READY_FOR_DISPATCH" && order.fulfillmentMode === "pickup")) &&
                                    order.fulfillmentMode === "pickup" &&
                                    outstandingPaise > 0 && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                void offlinePayment(order)
                                            }
                                        >
                                            Record pickup balance
                                        </Button>
                                    )}
                                {order.state === "READY_FOR_DISPATCH" &&
                                    order.fulfillmentMode === "courier" &&
                                    outstandingPaise <= 0 &&
                                    !order.deliveryTracking?.dispatchedAt && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => void dispatch(order)}
                                        >
                                            Dispatch courier
                                        </Button>
                                    )}
                                {((order.state === "READY_FOR_PICKUP" && order.fulfillmentMode === "pickup") ||
                                    (order.state === "READY_FOR_DISPATCH" && order.fulfillmentMode === "pickup") ||
                                    (order.state === "DISPATCHED" && order.fulfillmentMode === "courier") ||
                                    (order.state === "READY_FOR_DISPATCH" && order.fulfillmentMode === "courier" && order.deliveryTracking?.dispatchedAt)) &&
                                    outstandingPaise <= 0 && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => void complete(order)}
                                        >
                                            {order.fulfillmentMode === "pickup"
                                                ? "Confirm pickup complete"
                                                : "Confirm delivery complete"}
                                        </Button>
                                    )}
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setPrintOrder(order)}
                                >
                                    Print job sheet
                                </Button>
                                {whatsapp && (
                                    <a
                                        className="inline-flex items-center rounded-md border px-3 py-2 text-xs text-green-800"
                                        href={whatsapp}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        WhatsApp customer
                                    </a>
                                )}
                            </div>
                        </article>
                    );
                })}
            </div>
        </section>
        {printOrder && (
            <PrintJobSheet
                order={printOrder}
                onClose={() => setPrintOrder(null)}
                onOpenArtwork={(index) => void openAttachment(printOrder._id, index)}
            />
        )}
        </>
    );
}
