import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
export function AdminCustomerProfile() {
    const { id = "" } = useParams();
    const { data, isLoading, isError } = useQuery({
        queryKey: ["admin-customer", id],
        queryFn: async () => (await apiClient.get(`/v1/admin/customers/${id}`)).data.data,
    });
    if (isLoading) return <p role="status">Loading customer…</p>;
    if (isError || !data)
        return (
            <p role="alert" className="text-red-700">
                Customer profile unavailable.
            </p>
        );
    return (
        <section className="space-y-5">
            <Link className="text-sm text-[#7c2638] underline" to="/admin/customers">
                ← Customers
            </Link>
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b6a3e]">Customer profile</p>
                <h1 className="font-serif text-3xl">{data.customer.name}</h1>
                <p className="text-sm text-stone-600">
                    {data.customer.phone} · {data.customer.email}
                </p>
            </header>
            <div className="grid gap-4 sm:grid-cols-3">
                <Metric title="Orders" value={String(data.orders.length)} />
                <Metric title="Settled spend" value={`₹${(data.settledPaise / 100).toFixed(2)}`} />
                <Metric title="Outstanding dues" value={data.paymentReview ? "Under review" : `₹${(data.duesPaise / 100).toFixed(2)}`} />
            </div>
            <section className="rounded-xl border bg-white p-5">
                <h2 className="font-serif text-xl">Saved addresses</h2>
                {data.customer.addresses?.length ? (
                    data.customer.addresses.map((address: Record<string, string>) => (
                        <p key={address._id} className="mt-3 rounded border p-3 text-sm">
                            {address.recipientName} · {address.phone}
                            <br />
                            {address.addressLine1} {address.addressLine2}, {address.city}, {address.state}{" "}
                            {address.postalCode}, {address.country}
                            {address.isDefault && <strong className="ml-2">Default</strong>}
                        </p>
                    ))
                ) : (
                    <p className="mt-2 text-sm text-stone-500">No saved addresses.</p>
                )}
            </section>
            <section className="overflow-x-auto rounded-xl border bg-white p-5">
                <h2 className="mb-3 font-serif text-xl">Order history</h2>
                <table className="w-full min-w-[600px] text-left text-sm">
                    <thead>
                        <tr className="border-b text-stone-500">
                            <th className="p-2">Order</th>
                            <th className="p-2">Product</th>
                            <th className="p-2">Date</th>
                            <th className="p-2">Status</th>
                            <th className="p-2">Total</th>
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
                                    <td className="p-2">{order.orderNumber}</td>
                                    <td className="p-2">{order.productSnapshot.productName}</td>
                                    <td className="p-2">{new Date(order.createdAt).toLocaleDateString()}</td>
                                    <td className="p-2">{order.state}</td>
                                    <td className="p-2">
                                        ₹{(order.priceSnapshot.totalPaise / 100).toFixed(2)}
                                    </td>
                                </tr>
                            ),
                        )}
                    </tbody>
                </table>
            </section>
        </section>
    );
}
function Metric({ title, value }: { title: string; value: string }) {
    return (
        <article className="rounded-xl border bg-white p-4">
            <p className="text-sm text-stone-500">{title}</p>
            <p className="mt-1 text-xl font-semibold">{value}</p>
        </article>
    );
}
