import { businessMonth } from "../../../../shared/businessTime.mjs";
import { useAdminList } from "../../components/admin/useAdminList";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../lib/axios";
import { Input } from "../../components/ui/input";
export function AdminCustomers() {
    const [search, setSearch] = useState("");
    const { data: customers, more, isLoading, isError } = useAdminList<{
        _id: string; name: string; phone: string; email: string; settledPaise: number; duesPaise: number;
        paymentReview?: boolean; orderCount: number; addressCount?: number;
    }>("admin-customers", "/v1/admin/customers", { q: search.trim() });
    const month = businessMonth();
    const { data: metrics, isError: metricsError } = useQuery({
        queryKey: ["admin-metrics", month],
        queryFn: async () => (await apiClient.get(`/v1/admin/metrics?month=${month}`)).data.data,
    });
    return (
        <section className="space-y-5">
            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b6a3e]">Customer relationships</p>
                <h1 className="font-serif text-3xl">Customers & activity</h1>
            </header>
            {metricsError && (
                <p role="alert" className="text-sm text-red-700">
                    Monthly metrics are temporarily unavailable.
                </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                <article className="rounded-xl border bg-white p-4">
                    <p className="text-sm text-stone-500">Orders created (IST) · {metrics?.month ?? month}</p>
                    <p className="mt-1 text-2xl font-semibold">{metrics?.ordersCreated ?? "—"}</p>
                </article>
                <article className="rounded-xl border bg-white p-4">
                    <p className="text-sm text-stone-500">Net settled (IST) · {metrics?.month ?? month} · orders and enquiries</p>
                    <p className="mt-1 text-2xl font-semibold">
                        {metrics ? "₹" + (metrics.settledRevenuePaise / 100).toFixed(2) : "—"}
                    </p>
                    {Boolean(metrics?.paymentReviewCount) && <p>Excluded for review · {metrics.paymentReviewCount}</p>}
                </article>
            </div>
            <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search customer name, phone, or email"
                maxLength={100}
                aria-label="Search customers"
            />
            <div className="overflow-x-auto rounded-xl border bg-white">
                {!isLoading && !isError && (
                    <>
                        <table className="w-full min-w-[680px] text-left text-sm">
                            <thead className="bg-[#f7f2e9]">
                                <tr>
                                    <th className="p-3">Customer</th>
                                    <th className="p-3">Phone</th>
                                    <th className="p-3">Orders</th>
                                    <th className="p-3">Settled</th>
                                    <th className="p-3">Due</th>
                                    <th className="p-3">Addresses</th>
                                </tr>
                            </thead>
                            <tbody>
                                {customers.map(
                                    (customer) => (
                                        <tr key={customer._id} className="border-t">
                                            <td className="p-3">
                                                <Link
                                                    className="font-medium text-[#7c2638] underline"
                                                    to={`/admin/customers/${customer._id}`}
                                                >
                                                    {customer.name}
                                                </Link>
                                                <p className="text-xs text-stone-500">{customer.email}</p>
                                            </td>
                                            <td className="p-3">{customer.phone}</td>
                                            <td className="p-3">{customer.orderCount}</td>
                                            <td className="p-3">
                                                ₹{(customer.settledPaise / 100).toFixed(2)}
                                            </td>
                                            <td className="p-3">
                                                {customer.paymentReview ? "Under review" : "₹" + (customer.duesPaise / 100).toFixed(2)}
                                            </td>
                                            <td className="p-3">{customer.addressCount ?? 0}</td>
                                        </tr>
                                    ),
                                )}
                            </tbody>
                        </table>
                        {customers.length === 0 && (
                            <p className="p-5 text-center text-stone-500">No customer records found.</p>
                        )}
                    </>
                )}
            </div>
            {more}
        </section>
    );
}
