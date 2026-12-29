import { displayAmount } from "../../components/admin/displayAmount";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
export function AdminCustomerProfile() {
    const { id = "" } = useParams();
    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ["admin-customer", id],
        queryFn: async () => (await apiClient.get(`/v1/admin/customers/${id}`)).data.data,
    });
    if (isLoading) return <p role="status">Loading customer…</p>;
    if (isError || !data)
        return (
            <p role="alert" className="text-red-700">
                Customer profile unavailable. <button className="underline" onClick={() => void refetch()}>Retry</button>
            </p>
        );
    return (
        <section className="space-y-5">
            <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-primary underline" to="/admin/customers">
                <ArrowLeft aria-hidden="true" size={16} className="rtl:rotate-180" /> Customers
            </Link>
            <header>
                <p className="text-xs uppercase tracking-widest text-warning">Customer profile</p>
                <h1 className="font-serif text-3xl"><bdi>{data.customer.name}</bdi></h1>
                <p className="text-sm text-muted-foreground">
                    <bdi dir="ltr">{data.customer.phone || "—"}</bdi> · <bdi>{data.customer.email}</bdi>
                </p>
            </header>
            <div className="grid gap-4 sm:grid-cols-3">
                <Metric title="Orders" value={String(data.orders.length)} />
                <Metric title="Settled spend" value={displayAmount(data.settledPaise)} />
                <Metric title="Outstanding dues" value={data.paymentReview ? "Under review" : displayAmount(data.duesPaise)} />
            </div>
            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-serif text-xl">Saved addresses</h2>
                {data.customer.addresses?.length ? (
                    data.customer.addresses.map((address: Record<string, string>) => (
                        <p key={address._id} className="mt-3 rounded border p-3 text-sm">
                            <bdi>{address.recipientName}</bdi> · <bdi dir="ltr">{address.phone}</bdi>
                            <br />
                            {address.addressLine1} {address.addressLine2}, {address.city}, {address.state}{" "}
                            {address.postalCode}, {address.country}
                            {address.isDefault && <strong className="ms-2">Default</strong>}
                        </p>
                    ))
                ) : (
                    <p className="mt-2 text-sm text-muted-foreground">No saved addresses.</p>
                )}
            </section>
            <section className="customer-records rounded-xl border bg-card p-5">
                <h2 className="mb-3 font-serif text-xl">Order history</h2>
                {data.orders.length === 0 ? <p role="status">No orders yet.</p> : <table className="w-full text-start text-sm">
                    <caption className="sr-only">Customer order history</caption>
                    <thead>
                        <tr className="border-b text-muted-foreground">
                            <th scope="col" className="p-2">Order</th>
                            <th scope="col" className="p-2">Product</th>
                            <th scope="col" className="p-2">Date</th>
                            <th scope="col" className="p-2">Status</th>
                            <th scope="col" className="p-2">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.orders.map(
                            (order: {
                                _id: string;
                                createdAt: string;
                                state: string;
                                orderNumber: string;
                                priceSnapshot: { totalPaise: number };
                                productSnapshot: { productName: string };
                            }) => (
                                <tr key={order._id} className="border-b">
                                    <td data-label="Order" className="p-2"><bdi dir="ltr">{order.orderNumber || "—"}</bdi></td>
                                    <td data-label="Product" className="p-2"><bdi>{order.productSnapshot?.productName || "—"}</bdi></td>
                                    <td data-label="Date" className="p-2">{new Date(order.createdAt).toLocaleDateString()}</td>
                                    <td data-label="Status" className="p-2">{order.state}</td>
                                    <td data-label="Total" className="p-2">
                                        {displayAmount(order.priceSnapshot?.totalPaise)}
                                    </td>
                                </tr>
                            ),
                        )}
                    </tbody>
                </table>}
            </section>
        </section>
    );
}
function Metric({ title, value }: { title: string; value: string }) {
    return (
        <article className="rounded-xl border bg-white p-4">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-1 text-xl font-semibold">{value}</p>
        </article>
    );
}
