import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../lib/axios';
import { csvCell } from '../../lib/report';
import { formatRupees as rs } from '../../lib/catalog';
import { chatLink } from '../../lib/whatsapp';
import { messageFor } from '../../lib/studio';
import { Modal } from '../../components/ui/Modal';

type Row = Record<string, string | number>;
type Report = {
    kpi: Record<string, number>;
    previous: Record<string, number>;
    proofs: number;
    packing: number;
    trend: Record<string, number>;
    items: Row[];
    promos: Row[];
    searches: Row[];
    missed: Row[];
    funnel: Row[];
};
type User = {
    _id: string;
    __v: number;
    name: string;
    email: string;
    isActive: boolean;
    role: string;
    ltv: number;
    purchases: number;
    internalNotes?: string;
    suspensionReason?: string;
    assistance?: string;
};
type Profile = {
    user: User;
    phone?: string;
    addressCount: number;
    totals?: { ltv: number; count: number };
    orders: { orderNumber: string; state: string; amountPaid: number; balanceDue: number }[];
    payments: { amountPaise: number; status: string; reversals?: { amountPaise: number }[] }[];
    reviews: { rating: number; body: string; status: string }[];
    events: { at: string; name: string; productId?: string; promoId?: string; term?: string }[];
};
function useRead<T>(url: string, params: Record<string, string | number> = {}) {
    return useQuery({
        queryKey: ['admin-insights', url, params],
        queryFn: async ({ signal }) => (await apiClient.get('/v1/admin/' + url, { signal, params })).data.data as T,
    });
}
function heading(k: string) {
    return k
        .replace(/Paise$/, ' (INR)')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^./, (c) => c.toUpperCase());
}
function format(k: string, value: string | number) {
    return k.endsWith('Paise') ? rs(Number(value)) : value;
}
function Table({ title, rows }: { title: string; rows: Row[] }) {
    const fields = Object.keys(rows[0] ?? {});
    return (
        <section className="py-4">
            <h2 className="text-2xl font-serif mb-3">{title}</h2>
            {!rows.length ? (
                <p>No matching records.</p>
            ) : (
                <div className="overflow-auto">
                    <table className="text-start w-full bg-card tabular-nums text-sm">
                        <thead>
                            <tr>
                                {fields.map((k) => (
                                    <th key={k} className="text-start p-3">
                                        {heading(k)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r, i) => (
                                <tr key={i} className="border-t">
                                    {fields.map((k) => (
                                        <td key={k} className="p-3">
                                            {format(k, r[k])}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
function ProfilePanel({ id, close, updated }: { id: string; close: () => void; updated: () => void }) {
    const { data: d, error } = useRead<Profile>('users/' + id);
    const lock = useRef(false),
        [notice, say] = useState('');
    const chat = chatLink(d?.phone);
    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!d || lock.current) return;
        lock.current = true;
        const data = new FormData(e.currentTarget);
        try {
            await apiClient.patch('/v1/admin/users/' + id, {
                ...Object.fromEntries(data),
                version: d.user.__v,
                isActive: data.has('isActive'),
            });
            updated();
            close();
        } catch (e) {
            say(messageFor(e));
        } finally {
            lock.current = false;
        }
    }
    return (
        <Modal open onClose={close} title={d?.user.name ?? 'Account'} size="lg">
            {error && <p role="alert">{messageFor(error)}</p>}
            {d && (
                <>
                    <p>
                        Lifetime paid {rs(d.totals?.ltv ?? 0)} · {d.totals?.count ?? 0} orders · {d.addressCount}{' '}
                        addresses
                    </p>
                    <a className="underline inline-block py-3" href={'mailto:' + d.user.email}>
                        {d.user.email}
                    </a>{' '}
                    {chat && (
                        <a className="underline p-3" href={chat}>
                            WhatsApp
                        </a>
                    )}
                    <form onSubmit={save} className="space-y-3">
                        <label>
                            <input type="checkbox" name="isActive" defaultChecked={d.user.isActive} /> Active
                            account
                        </label>
                        <label className="block">
                            Suspension reason
                            <input
                                name="suspensionReason"
                                className="commerce-input"
                                defaultValue={d.user.suspensionReason}
                            />
                        </label>
                        <label>
                            Private notes
                            <textarea
                                name="internalNotes"
                                className="commerce-input"
                                defaultValue={d.user.internalNotes}
                            />
                        </label>
                        <label>
                            Customer assistance note
                            <textarea
                                name="assistance"
                                className="commerce-input"
                                defaultValue={d.user.assistance}
                            />
                        </label>
                        <p role="alert">{notice}</p>
                        <button className="commerce-action">Save account</button>
                    </form>
                    <Table
                        title="Recent orders"
                        rows={d.orders.map((o) => ({
                            reference: o.orderNumber,
                            status: o.state,
                            paidPaise: o.amountPaid ?? 0,
                            duePaise: o.balanceDue ?? 0,
                        }))}
                    />
                    <Table
                        title="Payments"
                        rows={d.payments.map((p) => ({
                            amountPaise: p.amountPaise,
                            status: p.status,
                            refundPaise: p.reversals?.reduce((n, v) => n + v.amountPaise, 0) || 0,
                        }))}
                    />
                    <Table
                        title="Reviews"
                        rows={d.reviews.map((r) => ({ rating: r.rating, body: r.body, status: r.status }))}
                    />
                    <Table
                        title="Recent activity"
                        rows={d.events.map((e) => ({
                            at: new Date(e.at).toLocaleString(),
                            event: e.name,
                            detail: e.productId || e.promoId || e.term || '',
                        }))}
                    />
                </>
            )}
        </Modal>
    );
}
function People({ audit }: { audit: boolean }) {
    const [page, go] = useState(1),
        [segment, select] = useState('all'),
        [q, search] = useState(''),
        [id, open] = useState('');
    const list = useRead<User[] | Row[]>(audit ? 'audit' : 'users', audit ? { page } : { page, segment, q });
    return (
        <section className="space-y-4">
            {!audit && (
                <form
                    className="commerce-fields"
                    onSubmit={(e) => {
                        e.preventDefault();
                        search(String(new FormData(e.currentTarget).get('q') || ''));
                        go(1);
                    }}
                >
                    <input aria-label="Search accounts" name="q" placeholder="Name or email" maxLength={80} />
                    <select
                        aria-label="Segment"
                        value={segment}
                        onChange={(e) => {
                            select(e.target.value);
                            go(1);
                        }}
                    >
                        {['all', 'top', 'repeat', 'new', 'abandoned', 'pending', 'suspended'].map((s, i) => (
                            <option key={s} value={s}>
                                {
                                    [
                                        'All accounts',
                                        'Top spenders',
                                        'Repeat buyers',
                                        'New signups',
                                        'Abandoned cart signals',
                                        'Pending payment',
                                        'Suspended',
                                    ][i]
                                }
                            </option>
                        ))}
                    </select>
                    <button className="commerce-action">Search</button>
                </form>
            )}
            {list.error && <p role="alert">{messageFor(list.error)}</p>}
            {audit ? (
                <Table
                    title="Audit history"
                    rows={((list.data ?? []) as Row[]).map((r) => ({
                        at: r.at,
                        actor: r.actor,
                        action: r.action,
                        target: r.target || '',
                        status: r.status || 'Started',
                        requestId: r.requestId,
                    }))}
                />
            ) : (
                (list.data as User[] | undefined)?.map((u) => (
                    <button
                        className="flex w-full justify-between flex-wrap gap-3 p-4 bg-card rounded-xl text-start border wrap-anywhere"
                        key={u._id}
                        onClick={() => open(u._id)}
                    >
                        <span>
                            {u.name} · {u.email}
                        </span>
                        <span>
                            {u.isActive ? u.role : 'Suspended'} · {u.purchases} paid · {rs(u.ltv)}
                        </span>
                    </button>
                ))
            )}
            {page > 1 && (
                <button className="p-3 underline" onClick={() => go(page - 1)}>
                    Previous
                </button>
            )}
            {list.data?.length === 25 && (
                <button className="underline p-3" onClick={() => go(page + 1)}>
                    Next
                </button>
            )}
            {id && <ProfilePanel id={id} close={() => open('')} updated={() => void list.refetch()} />}
        </section>
    );
}
function day(ago: number) {
    return new Date(Date.now() + 19800000 - ago * 86400000).toISOString().slice(0, 10);
}
function Analytics() {
    const [range, select] = useState({ from: day(29), to: day(0) });
    const { data: d, error, isLoading } = useRead<Report>('analytics', range);
    const sections = d
        ? {
              Products: d.items,
              Promotions: d.promos,
              Searches: d.searches,
              'Zero results': d.missed,
              Funnel: d.funnel,
          }
        : {};
    function download() {
        if (!d) return;
        const rows: unknown[][] = [
            ['Period', range.from, range.to],
            ['Metric', 'Current', 'Previous'],
            ...Object.keys(d.kpi).map((k) => [k, d.kpi[k], d.previous[k]]),
        ];
        for (const [name, data] of Object.entries(sections) as [string, Row[]][]) {
            if (!data?.length) continue;
            const fields = Object.keys(data[0]);
            rows.push([], [name], fields, ...data.map((r) => fields.map((k) => r[k])));
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(
            new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
        );
        a.download = 'studio-' + range.from + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    const max = Math.max(1, ...Object.values(d?.trend ?? {}).map(Math.abs));
    return (
        <div>
            <div className="flex gap-3 flex-wrap items-end print:hidden">
                {[7, 30, 90].map((n) => (
                    <button
                        className="underline p-3"
                        key={n}
                        onClick={() => select({ from: day(n - 1), to: day(0) })}
                    >
                        {n} days
                    </button>
                ))}
                {(['from', 'to'] as const).map((k) => (
                    <label key={k}>
                        {heading(k)}
                        <input
                            className="commerce-input"
                            type="date"
                            value={range[k]}
                            onChange={(e) => select({ ...range, [k]: e.target.value })}
                        />
                    </label>
                ))}
                <button className="commerce-action" onClick={download}>
                    CSV
                </button>
                <button className="p-3 underline" onClick={() => window.print()}>
                    Print
                </button>
            </div>
            {error && <p role="alert">{messageFor(error)}</p>}
            {isLoading && <p role="status">Loading report…</p>}
            {d && (
                <>
                    <p className="py-4">
                        {range.from} – {range.to} IST · Compared with the preceding period
                    </p>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                        {Object.entries(d.kpi).map(([k, v]) => (
                            <article key={k} className="bg-card border p-4 rounded-xl wrap-anywhere">
                                <span className="text-sm">{heading(k)}</span>
                                <strong className="block tabular-nums text-xl">{format(k, v)}</strong>
                                <small>
                                    Previous {d.previous[k] === undefined ? '—' : format(k, d.previous[k])}
                                </small>
                            </article>
                        ))}
                    </div>
                    <p className="my-5">
                        {d.proofs} pending proofs · {d.packing} ready to pack or hand over
                    </p>
                    <h2 className="text-2xl font-serif">Daily receipts less refunds</h2>
                    <div className="flex gap-1 h-36 items-end overflow-x-auto">
                        {Object.entries(d.trend)
                            .sort()
                            .map(([day, n]) => (
                                <div
                                    key={day}
                                    className="flex-1 bg-primary min-w-2"
                                    title={day + ' · ' + rs(n)}
                                    style={{
                                        height: (Math.abs(n) * 100) / max + '%',
                                        backgroundColor: n < 0 ? 'var(--warning)' : undefined,
                                    }}
                                />
                            ))}
                    </div>
                    <p className="my-4 text-sm">
                        Gross reflects receipts. Net deducts refunds and estimated gateway costs. Product sales use
                        order dates and paid amounts. Orders count checkouts. Repeat buyers have multiple paid
                        checkouts. Session conversion counts visits with a browser-confirmed payment and appears
                        only with available visits inside the raw retention window. Browser activity can be
                        incomplete. Product list shows up to 250 active items.
                    </p>
                    {Object.entries(sections).map(([title, rows]) => (
                        <Table title={title} rows={rows} key={title} />
                    ))}
                </>
            )}
        </div>
    );
}
export default function Insights() {
    const [tab, select] = useState('Analytics');
    return (
        <section className="insights max-w-7xl mx-auto p-4 sm:p-7 space-y-6">
            <h1 className="font-serif text-4xl">Studio insights</h1>
            <div className="flex flex-wrap gap-2 print:hidden">
                {['Analytics', 'Accounts', 'Audit log'].map((s) => (
                    <button
                        key={s}
                        onClick={() => select(s)}
                        className={tab === s ? 'commerce-action' : 'p-3 underline'}
                    >
                        {s}
                    </button>
                ))}
            </div>
            {tab === 'Analytics' ? <Analytics /> : <People key={tab} audit={tab === 'Audit log'} />}
        </section>
    );
}
