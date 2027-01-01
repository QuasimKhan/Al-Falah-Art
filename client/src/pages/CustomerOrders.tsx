import { useLabels } from "../lib/labels";
import {useLiveOrders} from "../lib/liveOrders";
import {stateLabel, useLanguage} from "../lib/studio";
import {useState} from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { googleSignInUrl } from "../lib/auth";
import { useAuthStore } from "../store/useAuthStore";
import { ProductImage } from "../components/catalog/ProductImage";
import { Loader2 } from "lucide-react";

interface CustomerOrder {
    fulfillmentType?:string;
    _id: string;
    orderNumber: string;
    paymentSummary: { settledPaise: number; outstandingPaise: number };
    paymentReview: boolean;
    quantity: number;
    state: string;
    productSnapshot: {
        productId: string;
        productName: string;
        imageUrl?: string;
    };
    priceSnapshot: {
        totalPaise: number;
    };
}

export function CustomerOrders() {
    const [page,setPage] = useState(1);
    const tr = useLabels();
    const { locale } = useLanguage();
    const {
        user,
        isAuthenticated: authenticated,
        session,
        isLoading: authLoading,
    } = useAuthStore();
    useLiveOrders(authenticated);
    const {
        data = [],
        isLoading,
        isError,
    } = useQuery<CustomerOrder[]>({
        queryKey: ["my-orders", user?.id,page],
        enabled: authenticated && !authLoading && Boolean(user?.id),
        queryFn: async () => (await apiClient.get("/v1/orders/me",{params:page>1?{page}:undefined})).data.data,
    });
    const preference=useQuery({enabled:authenticated,queryKey:['email-preference',user?.id],queryFn:async()=>(await apiClient.get('/v1/mail/preference')).data.data});
    if (!user && session === "offline")
        return <section className="p-6" role="status">{tr("Waiting for a connection to check your account.")}</section>;
    if (authLoading)
        return (
            <div
                role="status"
                className="flex min-h-[50vh] items-center justify-center text-primary"
            >
                <Loader2 className="h-7 w-7 animate-spin" />
            </div>
        );
    if (!authenticated)
        return (
            <section className="mx-auto max-w-xl p-10 text-center">
                <h1 className="font-serif text-3xl">{tr("Your orders")}</h1>
                <p className="my-4 text-muted-foreground">
                    {tr("Sign in with Google to view your print orders and proofs.")}</p>
                <a
                    href={googleSignInUrl("/account/orders")}
                    className="inline-flex rounded-md bg-primary px-4 py-2 text-white"
                >
                    {tr("Continue with Google")}</a>
            </section>
        );
    return (
        <section className="mx-auto max-w-5xl space-y-5 px-4 py-10">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-xs uppercase tracking-widest text-warning">
                        {tr("Customer dashboard")}</p>
                    <h1 className="font-serif text-3xl">{tr("Your orders")}</h1>
                </div>
                <Link
                    to="/catalog"
                    className="rounded-md border px-3 py-2 text-sm"
                >
                    {tr("Browse prints")}</Link>
            </header>
            {preference.data?.emailOptIn&&<a className="underline" href={apiClient.defaults.baseURL+'/v1/mail/unsubscribe/'+preference.data.token}>{tr("Unsubscribe from promotional emails")}</a>}
            {isLoading && <p role="status">{tr("Loading orders…")}</p>}
            {isError && (
                <p role="alert" className="text-red-700">
                    {tr("Orders could not be loaded. Please refresh and try again.")}</p>
            )}
            {!isLoading && !isError && data.length === 0 && (
                <div className="rounded-xl border bg-white p-8 text-center">
                    <p>{tr("You have not placed an order yet.")}</p>
                    <Link
                        to="/catalog"
                        className="mt-4 inline-flex rounded-md bg-primary px-4 py-2 text-white"
                    >
                        {tr("Explore the catalog")}</Link>
                </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
                {data.map((order: CustomerOrder) => (
                    <article
                        key={order._id}
                        className="flex min-w-0 gap-4 rounded-xl border border-border bg-white p-4 sm:p-5"
                    >
                        <ProductImage
                            src={order.productSnapshot.imageUrl}
                            alt={order.productSnapshot.productName}
                            className="h-24 w-24 rounded-lg sm:h-28 sm:w-28"
                        />
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <h2 className="min-w-0 wrap-break-word font-serif text-lg sm:text-xl">
                                    <bdi>{order.productSnapshot.productName}</bdi>
                                </h2>
                                <span className="h-fit shrink-0 rounded-full bg-secondary px-2 py-1 text-xs">
                                    {stateLabel(order.state, locale)}
                                </span>
                            </div>
                            <p className="mt-2 text-sm text-muted-foreground">
                                <bdi dir="ltr">{order.orderNumber}</bdi> · {order.quantity} {order.fulfillmentType==="READY_TO_SHIP" ? "" : tr("copies")}</p>
                            <p className="mt-2 font-semibold">
                                <bdi dir="ltr">₹{(order.priceSnapshot.totalPaise / 100).toFixed(2)}</bdi>
                            </p>
                            <p className="mt-1 text-sm text-stone-700">
                                {tr("Paid")} <bdi dir="ltr">₹{(order.paymentSummary.settledPaise / 100).toFixed(2)}</bdi> ·{" "}
                                {order.paymentReview ? tr("Payment under review") :
                                    <>{tr("Remaining")} <bdi dir="ltr">₹{(order.paymentSummary.outstandingPaise / 100).toFixed(2)}</bdi></>}
                            </p>
                            <Link
                                to={`/account/orders/${order._id}`}
                                className="mt-3 inline-flex text-sm font-semibold text-primary underline"
                            >
                                {order.fulfillmentType==="READY_TO_SHIP" ? tr("View order") : tr("View order and proofs")}</Link>
                        </div>
                    </article>
                ))}
            </div>
            {page>1 && <button className="p-3 underline" onClick={()=>setPage(page-1)}>← {tr("Previous")}</button>}
            {data.length===40 && <button className="p-3 underline" onClick={()=>setPage(page+1)}>{tr("Next")} →</button>}
        </section>
    );
}
