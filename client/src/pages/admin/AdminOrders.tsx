import { pollEvery } from "../../lib/requestPolicy";
import { useDialog } from "../../components/ui/useDialog";
import { carrierDestination } from "../../../../shared/carrier.mjs";
import { refreshViews } from "../../lib/refresh";
import { forgetReference, pendingReference, recordCounterPayment, recoverReference } from "../../lib/submissionReference";
import { getOrderDraftStorage } from "../../lib/orderDraft";
import { rupeesToPaise } from "../../lib/paise.js";
import { FilePicker, PrivateFile, type FileInfo } from "../../components/ArtworkPreview";
import { orderContact } from "../../lib/orderContact";
import { useLiveOrders } from "../../lib/liveOrders";
import { PaymentSummary } from "../../components/PaymentSummary";
import { useState } from "react";
import { LegacyQueue } from "./LegacyQueue";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
import { ContactActions, ExportPanel } from "../../components/admin/OrderActions";
import { formatRupees } from "../../lib/catalog";
import { stateLabel, messageFor } from "../../lib/studio";
import { queues } from "../../lib/workQueues";
import { PrintJobSheet, type PrintJobOrder } from "../../components/admin/PrintJobSheet";

type Job = PrintJobOrder & {
    fulfillmentType?: string;
    paymentReview?: boolean;
    hasReceipt?: boolean;
    trackingToken: string;
    __v: number;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    paymentSummary: { settledPaise: number; outstandingPaise: number };
    latestProof?: FileInfo & {
        _id: string;
        version: number;
        customerDecision: string;
        customerComment?: string;
    };
    deliveryTracking?: { carrier: string; trackingNumber: string };
    refundReferences?: string[];
    stockVariant?: string;
};
type Action = { order: Job; kind: string; title: string };
const base = "/v1/admin/orders";
function nextAction(order: Job): [string, string] | undefined {
    const { state, paymentSummary, fulfillmentMode, latestProof } = order;
    if (order.paymentReview && ["READY_FOR_PICKUP", "READY_FOR_DISPATCH", "DISPATCHED"].includes(state))
        return;
    switch (state) {
        case "ARTWORK_REVIEW":
            return ["DESIGNING", "Start design"];
        case "REVISION_REQUESTED":
        case "DESIGNING":
            return ["proof", "Share proof"];
        case "PROOF_SHARED":
            if (latestProof?.customerDecision !== "pending") return ["DESIGNING", "Restore design step"];
            break;
        case "APPROVED_FOR_PRINT":
            return ["PRINTING", "Start printing"];
        case "PRINTING":
            return ["QUALITY_CHECK", "Start quality check"];
        case "CONFIRMED":
        case "QUALITY_CHECK":
            return fulfillmentMode === "pickup"
                ? ["READY_FOR_PICKUP", "Ready for pickup"]
                : ["READY_FOR_DISPATCH", "Ready for dispatch"];
        case "READY_FOR_DISPATCH":
            if (fulfillmentMode === "courier")
                return !paymentSummary.outstandingPaise ? ["dispatch", "Dispatch parcel"] : undefined;
            return paymentSummary.outstandingPaise
                ? ["payment", "Record payment"]
                : ["complete", "Confirm pickup"];
        case "READY_FOR_PICKUP":
            return paymentSummary.outstandingPaise
                ? ["payment", "Record payment"]
                : ["complete", "Confirm pickup"];

        case "DISPATCHED":
            return ["complete", "Confirm delivery"];
        case "CANCELLATION_REQUESTED":
            return order.hasReceipt || paymentSummary.settledPaise
                ? ["REFUND_PENDING", "Accept and prepare refund"]
                : ["CANCELLED", "Accept cancellation"];
        case "REFUND_PENDING":
            return ["refund", "Verify refund"];
    }
}
export function AdminOrders() {
    useLiveOrders();
    const [params] = useSearchParams();
    return params.get("queue") === "legacy" ? <LegacyQueue /> : <ProductionQueue />;
}

function ProductionQueue() {
    const [params, setParams] = useSearchParams();
    const payment = params.get("payment") || "";
    const state = params.get("state") || "",
        q = params.get("q") || "",
        page = Math.max(1, Number(params.get("page")) || 1);
    const [print, setPrint] = useState<Job>();
    const [action, setAction] = useState<Action>();
    const [error, setError] = useState("");
    const query = useQuery({
        queryKey: ["admin-orders", state, q, page, payment],
        queryFn: async () =>
            (await apiClient.get(base, { params: { state, q, page, payment } })).data as {
                data: Job[];
                pagination: { hasMore: boolean };
            },
        refetchInterval: pollEvery(4500),
    });
    const open = async (path: string, download = false) => {
        setError("");
        const tab = window.open("about:blank", "_blank");
        if (!tab) return setError("Allow popups to open private artwork.");
        tab.opener = null;
        try {
            tab.location.replace(
                (await apiClient.get(base + path + "/url?download=" + (download ? 1 : 0))).data.data.url,
            );
        } catch (err) {
            tab.close();
            setError(messageFor(err));
            setPrint(undefined);
        }
    };
    return (
        <section className="workroom">
            <header>
                <p className="eyebrow">Production</p>
                <h1>Orders</h1>
                <Link className="underline" to="/admin/orders?queue=legacy">Legacy enquiries</Link>
            </header>
            <ExportPanel state={state} payment={payment} q={q} />
            <form
                className="flex flex-wrap gap-3 items-end"
                onSubmit={(e) => {
                    e.preventDefault();
                    setParams({ q: String(new FormData(e.currentTarget).get("q")).trim(), state, payment });
                }}
            >
                <label className="grow">
                    Find an order
                    <input
                        key={q}
                        name="q"
                        defaultValue={q}
                        maxLength={100}
                        type="search"
                        placeholder="Name, phone, order or tracking number"
                    />
                </label>
                <label>
                    Payment
                    <select
                        value={payment}
                        onChange={(e) => setParams({ state, q, payment: e.target.value })}
                    >
                        <option value="">Any payment</option>
                        {["Unpaid", "Advance Paid", "Partially Paid", "Fully Paid"].map((v) => (
                            <option key={v}>{v}</option>
                        ))}
                    </select>
                </label>
                <label className="max-w-full">
                    Queue
                    <select value={state} onChange={(e) => setParams({ q, payment, state: e.target.value })}>
                        <option value="">All orders</option>
                        {queues.map(([name, value]) => (
                            <optgroup key={name} label={name}>
                                <option value={value}>{name}</option>
                                {value.split(",").map((s) => (
                                    <option value={s} key={s}>
                                        {stateLabel(s)}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </label>
                <button className="primary">Search</button>
            </form>
            {query.isLoading && <p role="status">Loading work queue…</p>}
            {query.isError && <button onClick={() => query.refetch()}>Couldn’t load orders. Retry</button>}
            {error && <p role="alert">{error}</p>}
            {query.data && !query.data.data.length && <p>No orders found in this queue.</p>}
            {query.data?.data.map((order) => {
                const {
                    latestProof: proof,
                    deliveryTracking: tracking,
                    paymentSummary: money,
                } = order;
                const customer = orderContact(order);
                const next = nextAction(order);
                const act = (kind: string, title: string) => setAction({ order, kind, title });
                return (
                    <article key={order._id} className="panel order-card">
                        <div className="flex justify-between flex-wrap gap-3">
                            <div>
                                <p className="text-sm">
                                    {order.orderNumber} · {order.fulfillmentType === "READY_TO_SHIP" ? "Ready to ship" : "Custom print"} ·{" "}
                                    {new Date(order.createdAt).toLocaleDateString("en-IN")}
                                </p>
                                <h2>
                                    {order.productSnapshot.productName} × {order.quantity}
                                </h2>
                                <p>
                                    <bdi>{customer?.name}</bdi> · <bdi>{customer?.phone}</bdi> · {order.fulfillmentMode}{" "}
                                    {order.stockVariant !== "default" && order.stockVariant}
                                </p>
                            </div>
                            <div>
                                <strong className="inline-block text-sm text-primary px-2 py-1 bg-danger-surface rounded-md">{stateLabel(order.state)}</strong>
                                <p>
                                    {formatRupees(money.settledPaise)} received ·{" "}
                                    {formatRupees(money.outstandingPaise)} due
                                </p>
                            </div>
                        </div>
                        <PaymentSummary order={order} />
                        <ContactActions job={order} />
                        {order.stateHistory.at(-1)?.note && (
                            <p dir="auto">{order.stateHistory.at(-1)?.note}</p>
                        )}
                        {tracking?.trackingNumber && (
                            <p>
                                {tracking.carrier} · {tracking.trackingNumber}
                            </p>
                        )}
                        {proof && (
                            <div>
                                <p>
                                    Proof v{proof.version} · {proof.customerDecision.replaceAll("_", " ")}
                                </p>
                                <PrivateFile
                                    file={proof}
                                    path={base + "/" + order._id + "/proofs/" + proof._id}
                                />
                                <p dir="auto">{proof.customerComment}</p>
                            </div>
                        )}
                        {order.state === "REFUND_PENDING" && (
                            <p>
                                Check existing refunds in Razorpay before issuing any remaining refund.{" "}
                                {order.refundReferences?.join(", ")} Verify the full cancellation once processed.
                            </p>
                        )}
                        <div className="work-actions">
                            {order.designSourceSnapshot?.source === "admin_template" && (
                                <button
                                    className="secondary"
                                    onClick={() => open("/" + order._id + "/template")}
                                >
                                    Private template
                                </button>
                            )}
                            {next && (
                                <button className="primary" onClick={() => act(...next)}>
                                    {next[1]}
                                </button>
                            )}
                            {order.fulfillmentType !== "READY_TO_SHIP" && <button className="secondary" onClick={() => setPrint(order)}>
                                Job sheet
                            </button>}
                            {order.state === "ARTWORK_REVIEW" &&
                                order.designSourceSnapshot?.source === "customer_artwork" && (
                                    <button
                                        className="secondary"
                                        onClick={() => act("ARTWORK_CHANGES_REQUIRED", "Request new artwork")}
                                    >
                                        Request new artwork
                                    </button>
                                )}
                            {[
                                "ARTWORK_REVIEW",
                                "ARTWORK_CHANGES_REQUIRED",
                                "DESIGNING",
                                "PROOF_SHARED",
                                "REVISION_REQUESTED",
                                "APPROVED_FOR_PRINT",
                                "PENDING_ADVANCE",
                            ].includes(order.state) && (
                                <button
                                    className="min-h-12 underline text-sm"
                                    onClick={() =>
                                        act(
                                            order.state === "PENDING_ADVANCE"
                                                ? "CANCELLED"
                                                : "CANCELLATION_REQUESTED",
                                            "Stop and cancel order",
                                        )
                                    }
                                >
                                    Cancel order
                                </button>
                            )}
                        </div>
                    </article>
                );
            })}
            <div className="work-actions">
                <button
                    className="secondary"
                    disabled={page <= 1}
                    onClick={() => setParams({ q, state, payment, page: String(page - 1) })}
                >
                    Previous
                </button>
                Page {page}
                <button
                    className="secondary"
                    disabled={!query.data?.pagination?.hasMore}
                    onClick={() => {
                        setParams({ q, state, payment, page: String(page + 1) });
                        window.scrollTo(0, 0);
                    }}
                >
                    Next
                </button>
            </div>
            {print && <PrintJobSheet order={query.data?.data.find(job=>job._id === print._id) ?? print} onClose={() => setPrint(undefined)} />}
            {action && <ActionSheet {...action} close={() => setAction(undefined)} />}
        </section>
    );
}

function ActionSheet({ order, kind, title, close }: Action & { close: () => void }) {
    const dialog = useDialog();
    const [progress, setProgress] = useState(0);
    const cache = useQueryClient();
    const path = base + "/" + order._id;
    const scope = "counter:" + order._id;
    const storage = getOrderDraftStorage();
    const [key, setKey] = useState(() => kind === "payment" ? pendingReference(storage, scope) : null);
    const receipt = useQuery({
        queryKey: ["counter-receipt", order._id, key],
        enabled: Boolean(key),
        retry: false,
        queryFn: () => recoverReference(apiClient, path + "/payments/offline", key!),
    });
    const checking = Boolean(key && (receipt.isFetching || receipt.isError || receipt.isPending || receipt.data));
    const save = useMutation({
        mutationFn: async (form: FormData) => {
            const data = Object.fromEntries(form);
            switch (kind) {
                case "payment":
                    return recordCounterPayment(apiClient, storage, order._id, {
                        amountPaise: rupeesToPaise(Number(data.amount)), method: String(data.method),
                    });
                case "proof":
                    return apiClient.post(path + "/proofs", form, {
                        onUploadProgress: (e) => setProgress(Math.round((e.progress || 0) * 100)),
                    });
                case "dispatch":
                    return apiClient.post(path + "/dispatch", data);
                case "complete":
                    return apiClient.post(
                        path + "/complete",
                        order.fulfillmentMode === "pickup"
                            ? { collectionConfirmed: true }
                            : { deliveryConfirmed: true },
                    );
                case "refund":
                    return apiClient.post(path + "/recover", { kind });
                default:
                    return apiClient.patch(path + "/state", {
                        toState: kind,
                        note: data.note,
                        version: order.__v,
                    });
            }
        },
        onError: () => {
            if (kind === "payment") {
                setKey(pendingReference(storage, scope));
                if (key) void receipt.refetch();
            }
        },
        onSuccess: async () => {
            await refreshViews(cache, "orders");
            close();
        },
    });
    return (
        <dialog
            className="form-sheet"
            ref={dialog}
            aria-label={title}
            onCancel={(e) => {
                e.preventDefault();
                if (!save.isPending) close();
            }}
        >
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!checking && !save.isPending) save.mutate(new FormData(e.currentTarget));
                }}
            >
                <header>
                    <p className="eyebrow">{order.orderNumber}</p>
                    <h2>{title}</h2>
                </header>
                <p>
                    {order.productSnapshot.productName} × {order.quantity} · {orderContact(order)?.name}
                </p>
                {kind === "payment" ? (
                    <>
                        {key && receipt.isFetching && <p role="status">Checking the last receipt…</p>}
                        {key && receipt.isError && (
                            <p role="alert">Could not check the receipt. Do not collect again.
                                <button type="button" onClick={() => void receipt.refetch()}>Retry check</button>
                            </p>
                        )}
                        {key && receipt.data && (
                            <section className="panel">
                                <p role="status">Already recorded · {formatRupees(receipt.data.amountPaise)} · {receipt.data.method}</p>
                                <p>Receipt {receipt.data.id}</p>
                                <button type="button" className="secondary" onClick={() => {
                                    if (!confirm("Record a separate payment received from this customer?")) return;
                                    forgetReference(storage, scope, key);
                                    setKey(null);
                                    save.reset();
                                }}>Start a separate payment</button>
                            </section>
                        )}
                        <label>
                            Received in rupees
                            <input
                                required
                                name="amount"
                                type="number"
                                disabled={checking}
                                inputMode="decimal"
                                max={order.paymentSummary.outstandingPaise / 100}
                                defaultValue={order.paymentSummary.outstandingPaise / 100}
                                min=".01"
                                step=".01"
                            />
                        </label>
                        <label>
                            Payment method
                            <select name="method" disabled={checking}>
                                <option value="cash">Cash</option>
                                <option value="upi">UPI</option>
                                <option value="card">Card</option>
                                <option value="bank_transfer">Bank transfer</option>
                            </select>
                        </label>
                    </>
                ) : kind === "dispatch" ? (
                    <>
                        <label>
                            Courier
                            <input name="carrier" required maxLength={100} />
                        </label>
                        <label>
                            Tracking number
                            <input required name="trackingNumber" maxLength={120} />
                        </label>
                        <label>
                            Tracking link (optional)
                            <input name="trackingUrl" type="url" maxLength={2048} placeholder="https://…"
                                onInput={({ currentTarget: input }) => input.setCustomValidity(
                                    carrierDestination(input.value) === null ? "Enter a valid HTTPS address without credentials." : "")} />
                        </label>
                    </>
                ) : kind === "proof" ? (
                    <>
                        <label>
                            Private proof · up to 20 MiB
                            <FilePicker
                                required
                                name="proof"
                                type="file"
                                accept="application/pdf,image/png,image/jpeg,image/webp"
                            />
                        </label>
                        <label>
                            Message to customer
                            <textarea dir="auto" name="adminNote" maxLength={1000} />
                        </label>
                        {save.isPending && <progress aria-label="Proof upload" value={progress} max={100} />}
                    </>
                ) : kind === "refund" ? (
                    <p>
                        Verify full refunds for {order.refundReferences?.join(", ")}. This check does not send
                        money.
                    </p>
                ) : kind === "complete" ? (
                    <label className="flex gap-3">
                        <input required type="checkbox" />
                        The customer received this order.
                    </label>
                ) : (
                    <label>
                        Note for customer
                        <textarea
                            name="note"
                            maxLength={1000}
                            required={[
                                "CANCELLATION_REQUESTED",
                                "ARTWORK_CHANGES_REQUIRED",
                                "CANCELLED",
                            ].includes(kind)}
                        />
                    </label>
                )}
                {save.isError && !receipt.data && <p role="alert">{messageFor(save.error)}</p>}
                <div className="work-actions">
                    <button className="primary" disabled={save.isPending || checking}>
                        {save.isPending ? "Saving…" : title}
                    </button>
                    <button className="secondary" disabled={save.isPending} type="button" onClick={close}>
                        Go back
                    </button>
                </div>
            </form>
        </dialog>
    );
}
