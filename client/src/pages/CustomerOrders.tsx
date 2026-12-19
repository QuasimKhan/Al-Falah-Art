import {useLiveOrders} from "../lib/liveOrders";
import {stateLabel} from "../lib/studio";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../lib/axios";
import { googleSignInUrl } from "../lib/auth";
import { useAuthStore } from "../store/useAuthStore";
import { ProductImage } from "../components/catalog/ProductImage";
import { Loader2 } from "lucide-react";

interface CustomerOrder {
    _id: string;
    orderNumber: string;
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
    const {
        user,
        isAuthenticated: authenticated,
        isLoading: authLoading,
    } = useAuthStore();
    useLiveOrders(authenticated);
    const {
        data = [],
        isLoading,
        isError,
    } = useQuery<CustomerOrder[]>({
        queryKey: ["my-orders", user?.id],
        enabled: authenticated && !authLoading && Boolean(user?.id),
        queryFn: async () => (await apiClient.get("/v1/orders/me")).data.data,
    });
    const preference=useQuery({enabled:authenticated,queryKey:['email-preference',user?.id],queryFn:async()=>(await apiClient.get('/v1/mail/preference')).data.data});
    if (authLoading)
        return (
            <div
                role="status"
                className="flex min-h-[50vh] items-center justify-center text-[#7c2638]"
            >
                <Loader2 className="h-7 w-7 animate-spin" />
            </div>
        );
    if (!authenticated)
        return (
            <section className="mx-auto max-w-xl p-10 text-center">
                <h1 className="font-serif text-3xl">Your orders</h1>
                <p className="my-4 text-stone-600">
                    Sign in with Google to view your print orders and proofs.
                </p>
                <a
                    href={googleSignInUrl("/account/orders")}
                    className="inline-flex rounded-md bg-[#7c2638] px-4 py-2 text-white"
                >
                    Continue with Google
                </a>
            </section>
        );
    return (
        <section className="mx-auto max-w-5xl space-y-5 px-4 py-10">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-xs uppercase tracking-widest text-[#8b6a3e]">
                        Customer dashboard
                    </p>
                    <h1 className="font-serif text-3xl">Your orders</h1>
                </div>
                <Link
                    to="/catalog"
                    className="rounded-md border px-3 py-2 text-sm"
                >
                    Browse prints
                </Link>
            </header>
            {preference.data?.emailOptIn&&<a className="underline" href={apiClient.defaults.baseURL+'/v1/mail/unsubscribe/'+preference.data.token}>Unsubscribe from promotional emails</a>}
            {isLoading && <p role="status">Loading orders…</p>}
            {isError && (
                <p role="alert" className="text-red-700">
                    Orders could not be loaded. Please refresh and try again.
                </p>
            )}
            {!isLoading && !isError && data.length === 0 && (
                <div className="rounded-xl border bg-white p-8 text-center">
                    <p>You have not placed an order yet.</p>
                    <Link
                        to="/catalog"
                        className="mt-4 inline-flex rounded-md bg-[#7c2638] px-4 py-2 text-white"
                    >
                        Explore the catalog
                    </Link>
                </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
                {data.map((order: CustomerOrder) => (
                    <article
                        key={order._id}
                        className="flex min-w-0 gap-4 rounded-xl border border-[#e5dace] bg-white p-4 shadow-sm sm:p-5"
                    >
                        <ProductImage
                            src={order.productSnapshot.imageUrl}
                            alt={order.productSnapshot.productName}
                            className="h-24 w-24 rounded-lg sm:h-28 sm:w-28"
                        />
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <h2 className="min-w-0 wrap-break-word font-serif text-lg sm:text-xl">
                                    {order.productSnapshot.productName}
                                </h2>
                                <span className="h-fit shrink-0 rounded-full bg-[#f7f2e9] px-2 py-1 text-xs">
                                    {stateLabel(order.state)}
                                </span>
                            </div>
                            <p className="mt-2 text-sm text-stone-600">
                                {order.orderNumber} · {order.quantity} copies
                            </p>
                            <p className="mt-2 font-semibold">
                                ₹
                                {(order.priceSnapshot.totalPaise / 100).toFixed(
                                    2,
                                )}
                            </p>
                            <Link
                                to={`/account/orders/${order._id}`}
                                className="mt-3 inline-flex text-sm font-semibold text-[#7c2638] underline"
                            >
                                View order and proofs
                            </Link>
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}
