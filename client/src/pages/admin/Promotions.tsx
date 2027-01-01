import { getProductPage, getCategories, formatRupees } from '../../lib/catalog';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../lib/axios';
import { messageFor } from '../../lib/studio';
import type { Promo } from '../../lib/promotions';
import { OfferArt } from '../../components/Offers';
import { Modal } from '../../components/ui/Modal';
const blank = { en: '', hi: '', ur: '' };
const initial: Promo = {
    title: blank,
    subtitle: blank,
    badge: blank,
    cta: blank,
    active: false,
    priority: 0,
    startsAt: '',
    endsAt: '',
    kind: 'product',
    products: [],
    category: '',
    minimum: 1,
    mode: 'percent',
    value: 1,
    cap: null,
    globalLimit: null,
    userLimit: null,
    allowStackWithOfferPrice: false,
    allowStackWithCoupon: false,
    layout: 'floating-bottom-card',
    frequency: 'session',
    theme: 'wine',
    audience: 'all',
    device: 'both',
    route: 'both',
    threshold: 25,
    target: '/catalog',
    imageUrl: '',
    mobileImage: '',
};
type Entry = { id: string; version: number; rule: Promo; uses: number };
const options = {
    kind: ['product', 'category', 'threshold', 'combo', 'buy-get', 'quantity'],
    mode: ['percent', 'flat', 'bundle'],
    layout: ['floating-bottom-card', 'centered-promo-modal', 'corner-offer-drawer'],
    frequency: ['session', 'day', 'week', 'forever'],
    theme: ['wine', 'paper'],
    audience: ['all', 'guests', 'logged-in'],
    device: ['mobile', 'desktop', 'both'],
    route: ['both', 'home', 'catalog'],
};
export default function Promotions() {
    const [p, set] = useState(initial),
        [editing, edit] = useState<Entry>(),
        [preview, show] = useState(false),
        [busy, wait] = useState(false),
        [notice, say] = useState('');
    const [search, setSearch] = useState('');
    const products = useQuery({
        queryKey: ['offer-products', search],
        queryFn: ({ signal }) => getProductPage({ search, limit: 25 }, signal),
    });
    const categories = useQuery({ queryKey: ['offer-categories'], queryFn: getCategories });
    const price = useQuery({
        queryKey: ['offer-preview', p],
        enabled: preview,
        retry: false,
        staleTime: 0,
        queryFn: async ({ signal }) =>
            (await apiClient.post('/v1/admin/promotions/preview', p, { signal })).data.data as {
                items: string[];
                before: number;
                after: number;
            },
    });
    const lock = useRef(false);
    const list = useQuery({
        queryKey: ['admin-promos'],
        queryFn: async () => (await apiClient.get('/v1/admin/promotions')).data.data as Entry[],
    });
    const change = (v: Partial<Promo>) => set((s) => ({ ...s, ...v }));
    async function save(file?: File, field?: string) {
        if (lock.current) return;
        lock.current = true;
        wait(true);
        say('');
        try {
            if (file && field) {
                const data = new FormData();
                data.append('image', file);
                change({ [field]: (await apiClient.post('/v1/admin/catalog/uploads', data)).data.data.imageUrl });
                return;
            }
            await apiClient.post('/v1/admin/promotions', { id: editing?.id, version: editing?.version, rule: p });
            await list.refetch();
            set(initial);
            edit(undefined);
            say('Offer saved.');
        } catch (err) {
            say(messageFor(err));
        } finally {
            lock.current = false;
            wait(false);
        }
    }
    return (
        <div className="p-5 space-y-6 max-w-6xl mx-auto">
            <h1 className="text-4xl font-serif">Promotions</h1>
            <div className="flex gap-3 flex-wrap">
                {list.data?.map((row) => (
                    <button
                        className="underline p-2"
                        key={row.id}
                        onClick={() => {
                            edit(row);
                            set(row.rule);
                        }}
                    >
                        {row.rule.title.en} · {row.uses} uses
                    </button>
                ))}
                <button
                    className="underline p-2"
                    onClick={() => {
                        set(initial);
                        edit(undefined);
                    }}
                >
                    New offer
                </button>
            </div>
            <form
                className="space-y-5"
                onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                }}
            >
                <p>
                    Use UTC for dates and paise for amounts. Minimum means cart value for thresholds, units for
                    quantity offers and units of the first product per free second item for buy-get.
                </p>
                <fieldset className="commerce-fields" disabled={busy}>
                    {(['active', 'allowStackWithOfferPrice', 'allowStackWithCoupon'] as const).map((k, i) => (
                        <label key={k}>
                            <input
                                type="checkbox"
                                checked={p[k]}
                                onChange={(e) => change({ [k]: e.target.checked })}
                            />{' '}
                            {['Active', 'Combine with offer prices', 'Combine with coupons'][i]}
                        </label>
                    ))}
                    {Object.entries(options).map(([k, choices]) => (
                        <label className="capitalize" key={k}>
                            {k}
                            <select
                                value={p[k as keyof typeof options]}
                                onChange={(e) => change({ [k]: e.target.value })}
                            >
                                {choices.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                    {(['startsAt', 'endsAt'] as const).map((k) => (
                        <label key={k}>
                            {k === 'startsAt' ? 'Start' : 'End'} (UTC)
                            <input
                                type="datetime-local"
                                required
                                value={p[k].slice(0, 16)}
                                onChange={(e) =>
                                    change({
                                        [k]: e.target.value ? new Date(e.target.value + 'Z').toISOString() : '',
                                    })
                                }
                            />
                        </label>
                    ))}
                    {(
                        ['priority', 'threshold', 'minimum', 'value', 'cap', 'globalLimit', 'userLimit'] as const
                    ).map((k, i) => (
                        <label key={k}>
                            {
                                [
                                    'Priority',
                                    'Scroll %',
                                    'Minimum',
                                    'Discount % or amount',
                                    'Discount cap',
                                    'Total uses',
                                    'Uses per buyer',
                                ][i]
                            }
                            <input
                                type="number"
                                min={k === 'priority' ? 0 : 1}
                                required={i < 4}
                                value={p[k] ?? ''}
                                onChange={(e) => change({ [k]: e.target.value ? +e.target.value : null })}
                            />
                        </label>
                    ))}
                    <label>
                        Find a product
                        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </label>
                    <label>
                        Attach product
                        <select value="" onChange={(e) => change({ products: [...p.products, e.target.value] })}>
                            <option disabled value="">
                                Select a product
                            </option>
                            {products.data?.items.map((item) => (
                                <option key={item.id} disabled={p.products.includes(item.id)} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Product IDs in bundle order, comma separated
                        <input
                            value={p.products.join(',')}
                            onChange={(e) =>
                                change({
                                    products: e.target.value
                                        ? e.target.value.split(',').map((id) => id.trim())
                                        : [],
                                })
                            }
                        />
                    </label>
                    <label>
                        Category
                        <select value={p.category} onChange={(e) => change({ category: e.target.value })}>
                            <option value="">None</option>
                            {categories.data?.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Destination
                        <input required value={p.target} onChange={(e) => change({ target: e.target.value })} />
                    </label>
                    {(['imageUrl', 'mobileImage'] as const).map((k) => (
                        <label key={k}>
                            {k === 'imageUrl' ? 'Desktop' : 'Mobile'} image
                            <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void save(f, k);
                                }}
                            />
                        </label>
                    ))}
                </fieldset>
                {(['title', 'subtitle', 'badge', 'cta'] as const).map((k) => (
                    <div className="commerce-fields" key={k}>
                        {(['en', 'hi', 'ur'] as const).map((l) => (
                            <label key={l} className="capitalize">
                                {k} ({l})
                                <input
                                    dir="auto"
                                    required
                                    maxLength={70}
                                    value={p[k][l]}
                                    onChange={(e) => change({ [k]: { ...p[k], [l]: e.target.value } })}
                                />
                            </label>
                        ))}
                    </div>
                ))}
                <p role="status">{notice}</p>
                <button className="commerce-action" disabled={busy}>
                    Save offer
                </button>
                <button className="underline p-3" type="button" onClick={() => show(true)}>
                    Preview
                </button>
            </form>
            <Modal open={preview} onClose={() => show(false)} title={p.title.en}>
                <OfferArt p={p} />
                {price.error && (
                    <p role="alert">Complete the offer to check its price. {messageFor(price.error)}</p>
                )}
                {price.data && (
                    <div className="p-4">
                        <p>{price.data.items.join(' + ')}</p>
                        {price.data.before > price.data.after ? (
                            <p>
                                <s>{formatRupees(price.data.before)}</s> →{' '}
                                <strong>{formatRupees(price.data.after)}</strong>
                            </p>
                        ) : (
                            <p>No discount at these quantities.</p>
                        )}
                        <small>Sample at the start date, before shipping and payment fees.</small>
                    </div>
                )}
            </Modal>
        </div>
    );
}
