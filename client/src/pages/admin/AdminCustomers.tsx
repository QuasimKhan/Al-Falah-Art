import { displayAmount } from "../../components/admin/displayAmount";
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
                <p className="text-xs uppercase tracking-widest text-warning">Customer relationships</p>
                <h1 className="font-serif text-3xl">Customers & activity</h1>
            </header>
            {metricsError && (
                <p role="alert" className="text-sm text-red-700">
                    Monthly metrics are temporarily unavailable.
                </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                <article className="rounded-xl border bg-white p-4">
                    <p className="text-sm text-muted-foreground">Orders created (IST) · {metrics?.month ?? month}</p>
                    <p className="mt-1 text-2xl font-semibold">{metrics?.ordersCreated ?? "—"}</p>
                </article>
                <article className="rounded-xl border bg-white p-4">
                    <p className="text-sm text-muted-foreground">Net settled (IST) · {metrics?.month ?? month} · orders and enquiries</p>
                    <p className="mt-1 text-2xl font-semibold">
                        {displayAmount(metrics?.settledRevenuePaise)}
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
            <div className="customer-records rounded-xl border bg-card">
                {!isLoading && !isError && (
                    <>
                        {customers.length > 0 && <table className="w-full text-start text-sm">
                            <caption className="sr-only">Customers and outstanding balances</caption>
                            <thead className="bg-secondary">
                                <tr>
                                    <th scope="col" className="p-3">Customer</th>
                                    <th scope="col" className="p-3">Phone</th>
                                    <th scope="col" className="p-3">Orders</th>
                                    <th scope="col" className="p-3">Settled</th>
                                    <th scope="col" className="p-3">Due</th>
                                    <th scope="col" className="p-3">Addresses</th>
                                </tr>
                            </thead>
                            <tbody>
                                {customers.map(
                                    (customer) => (
                                        <tr key={customer._id} className="border-t">
                                            <td data-label="Customer" className="p-3">
                                                <Link
                                                    className="inline-block min-h-6 font-medium text-primary underline underline-offset-4"
                                                    to={`/admin/customers/${customer._id}`}
                                                >
                                                    <bdi>{customer.name}</bdi>
                                                </Link>
                                                <p className="text-xs text-muted-foreground"><bdi>{customer.email}</bdi></p>
                                            </td>
                                            <td data-label="Phone" className="p-3"><bdi dir="ltr">{customer.phone || "—"}</bdi></td>
                                            <td data-label="Orders" className="p-3">{customer.orderCount}</td>
                                            <td data-label="Settled" className="p-3">
                                                {displayAmount(customer.settledPaise)}
                                            </td>
                                            <td data-label="Due" className="p-3">
                                                {customer.paymentReview ? "Under review" : displayAmount(customer.duesPaise)}
                                            </td>
                                            <td data-label="Addresses" className="p-3">{customer.addressCount ?? 0}</td>
                                        </tr>
                                    ),
                                )}
                            </tbody>
                        </table>}
                        {customers.length === 0 && (
                            <p className="p-5 text-center text-muted-foreground">No customer records found.</p>
                        )}
                    </>
                )}
            </div>
            {more}
        </section>
    );
}
