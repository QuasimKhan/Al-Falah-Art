import { ExportPanel } from "../../components/admin/OrderActions";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { enquiryStates } from "../../../../shared/returnPath.mjs";
import { apiClient } from "../../lib/axios";
import { messageFor } from "../../lib/studio";

type Row = {
    _id: string; status: string; quantity: number;
    customerId?: { name: string }; productId?: { name: string };
    recordSnapshot?: { customer?: { name: string }; product?: string };
};

export function LegacyQueue() {
    const [params, setParams] = useSearchParams();
    const q = params.get("q") ?? "";
    const status = params.get("status") ?? "";
    const payment = params.get("payment") ?? "";
    const page = Number(params.get("page") || 1);
    const filters = { q, status, payment, page };
    const query = useQuery({
        queryKey: ["admin-enquiries", filters],
        queryFn: async ({ signal }) => (await apiClient.get("/v1/enquiries/admin", { params: filters, signal }))
            .data as { data: Row[]; pagination: { hasMore: boolean } },
    });
    const url = (number: number) => new URLSearchParams({ queue: "legacy", q, payment, status, page: String(number) });
    return <section className="workroom">
        <header><Link className="underline" to="/admin/orders">Orders</Link><h1>Legacy enquiries</h1></header>
        <ExportPanel legacy state={status} payment={payment} q={q} />
        <form key={params.toString()} className="flex flex-wrap items-end gap-3" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setParams({ queue: "legacy", q: String(data.get("q")).trim(), status: String(data.get("status")),
                payment: String(data.get("payment")) });
        }}>
            <label>Customer, product or ID<input name="q" type="search" maxLength={100} defaultValue={q} /></label>
            <label>Stage<select name="status" defaultValue={status}>
                <option value="">All stages</option>{enquiryStates.map(item => <option key={item}>{item}</option>)}
            </select></label>
            <label>Payment<select name="payment" defaultValue={payment}>
                <option value="">Any payment</option>
                {["Unpaid", "Advance Paid", "Partially Paid", "Fully Paid"].map(item => <option key={item}>{item}</option>)}
            </select></label>
            <button className="primary">Search</button>
            <Link to="/admin/orders?queue=legacy" className="underline">Reset</Link>
        </form>
        {query.isPending ? <p role="status">Loading enquiries…</p> : query.isError ?
            <p role="alert">{messageFor(query.error)} <button className="secondary" onClick={() => void query.refetch()}>Retry</button></p>
            : !query.data.data.length ? <p role="status">No enquiries found.</p>
            : query.data.data.map(row => <article key={row._id}>
                <Link className="underline" to={"/admin/enquiry/" + row._id + "?" + url(page)}>
                    <bdi>{row.recordSnapshot?.customer?.name || row.customerId?.name || "Customer unavailable"}</bdi>
                    {" · "}<bdi>{row.recordSnapshot?.product || row.productId?.name || "Print unavailable"}</bdi> × {row.quantity}
                </Link>
                <p>{row.status} · {row._id}</p>
            </article>)}
        <nav aria-label="Enquiry pages" className="flex items-center gap-3">
            <button className="secondary" disabled={!(page > 1)} onClick={() => setParams(url(page - 1))}>Previous</button>
            Page {page}
            <button className="secondary" disabled={!query.data?.pagination.hasMore} onClick={() => setParams(url(page + 1))}>Next</button>
        </nav>
    </section>;
}
