import { getOrderDraftStorage } from '../lib/orderDraft';
import { pendingReference, reserveReference, recoverReference, forgetReference } from '../lib/submissionReference';
import { track } from '../lib/activity';
import { useState, useRef, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCart } from '../lib/cart';
import { useAuthStore } from '../store/useAuthStore';
import { apiClient } from '../lib/axios';
import { googleSignInUrl } from '../lib/auth';
import { useWords, messageFor } from '../lib/studio';
import { formatRupees as rs } from '../lib/catalog';
import { Charges } from '../components/checkout/PriceDetails';
import type { Quote } from '../../../shared/print';
export default function Cart() {
    const t = useWords(),
        { lines, replace } = useCart(),
        user = useAuthStore((s) => s.user);
    const nav = useNavigate(),
        cache = useQueryClient();
    const [courier, setCourier] = useState(false),
        [offline, setOffline] = useState(false);
    const [busy, setBusy] = useState(false),
        [error, setError] = useState('');
    const lock = useRef(false);
    const items = lines.map(({ payload }) => ({
        productId: payload.productId,
        quantity: payload.quantity,
        choice: payload.choice,
        stockVariant: payload.stockVariant,
        couponCode: payload.couponCode,
        fulfillmentMode: courier ? 'courier' : 'pickup',
        offlineBalance: offline,
    }));
    const quote = useQuery({
        queryKey: ['cart', user?.id, items],
        enabled: !!items.length && !lines.some((l) => l.owner && l.owner !== user?.id),
        staleTime: 0,
        retry: false,
        queryFn: async ({ signal }) =>
            (await apiClient.post('/v1/cart/estimate', { items }, { signal })).data.data as {
                revision: string;
                lines: Quote[];
            },
    });
    const q = quote.data;
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!user || !q || lock.current || quote.isFetching || quote.isError) return;
        lock.current = true;
        setBusy(true);
        setError('');
        try {
            const { contactName, phone, ...address } = Object.fromEntries(new FormData(e.currentTarget));
            const form = new FormData();
            form.append('revision', q.revision);
            form.append(
                'items',
                JSON.stringify(
                    lines.map((l, i) => ({
                        ...l.payload,
                        ...items[i],
                        contactName,
                        phone,
                        email: user!.email,
                        fileCount: l.files.length,
                        shippingAddress: courier
                            ? { ...address, recipientName: contactName, phone, country: 'India' }
                            : undefined,
                    })),
                ),
            );
            for (const l of lines) for (const f of l.files) form.append('attachments', f);
            const scope = 'cart:' + user.id;
            const storage = getOrderDraftStorage();
            const pending = pendingReference(storage, scope);
            if (pending && (await recoverReference(apiClient, '/v1/orders/submission', pending))) {
                forgetReference(storage, scope, pending);
                replace([]);
                void cache.invalidateQueries({ queryKey: ['my-orders'] });
                nav('/account/orders', { replace: true });
                return;
            }
            const key = pending || reserveReference(storage, scope);
            const orders = (await apiClient.post('/v1/cart', form, { headers: { 'Idempotency-Key': key } })).data
                .data;
            if (!Array.isArray(orders) || orders.length !== lines.length || orders.some((o) => !o?.id))
                throw Error('Check order history before submitting again.');
            forgetReference(storage, scope, key);
            replace([]);
            void cache.invalidateQueries({ queryKey: ['my-orders'] });
            nav(orders.length === 1 ? '/account/orders/' + orders[0].id : '/account/orders', { replace: true });
        } catch (err) {
            setError(messageFor(err));
            void quote.refetch();
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }
    const [params] = useSearchParams();
    const bundleId = params.get('bundle');
    const bundle = useQuery({
        queryKey: ['bundle', bundleId],
        enabled: !!bundleId && /^[a-f0-9]{24}$/.test(bundleId),
        queryFn: async () =>
            (await apiClient.get('/v1/promotions/' + bundleId + '/bundle')).data.data as {
                id: string;
                slug: string;
                name: string;
                quantity: number;
                type: string;
            }[],
    });
    if (bundleId && !/^[a-f0-9]{24}$/.test(bundleId))
        return (
            <Link className="block underline p-6" to="/cart">
                {t('Invalid offer. View cart', 'ऑफ़र अमान्य है। कार्ट देखें', 'آفر درست نہیں۔ کارٹ دیکھیں')}
            </Link>
        );
    if (bundleId)
        return (
            <section className="mx-auto max-w-2xl p-8 space-y-6">
                <h1 className="font-serif text-4xl">
                    {t('Build your bundle', 'अपना कॉम्बो बनाएँ', 'اپنا کومبو بنائیں')}
                </h1>
                {error && <p role="alert">{error}</p>}
                {bundle.error && <p role="alert">{messageFor(bundle.error)}</p>}
                {bundle.data?.map((p) => (
                    <p key={p.id}>
                        <Link className="underline py-3" to={'/products/' + p.slug}>
                            {p.name} →
                        </Link>
                    </p>
                ))}
                {bundle.data?.length && bundle.data.every((p) => p.type === 'READY_TO_SHIP') ? (
                    <button
                        className="commerce-action"
                        onClick={() => {
                            if (lines.length + bundle.data.length > 10)
                                return setError(t('Your cart is full', 'कार्ट भर गया है', 'کارٹ بھر گیا ہے'));
                            for (const item of bundle.data) track('add_to_cart', { productId: item.id });
                            replace([
                                ...lines,
                                ...bundle.data.map((p) => ({
                                    name: p.name,
                                    payload: {
                                        productId: p.id,
                                        quantity: p.quantity,
                                        fulfillmentMode: 'pickup' as const,
                                        stockVariant: 'default',
                                    },
                                    files: [],
                                })),
                            ]);
                            nav('/cart', { replace: true });
                        }}
                    >
                        {t('Add bundle and check price', 'कॉम्बो जोड़ें और कीमत देखें', 'کومبو شامل کریں اور قیمت دیکھیں')}
                    </button>
                ) : null}
                <Link className="block underline" to="/cart">
                    {t('Your cart', 'आपका कार्ट', 'آپ کا کارٹ')}
                </Link>
            </section>
        );
    const heading = t('Your cart', 'आपका कार्ट', 'آپ کا کارٹ');
    if (!lines.length)
        return (
            <section className="mx-auto max-w-3xl p-10">
                <h1 className="font-serif text-4xl">{heading}</h1>
                <Link className="underline" to="/catalog">
                    {t('Browse catalog', 'कैटलॉग देखें', 'کیٹلاگ دیکھیں')}
                </Link>
            </section>
        );
    if (lines.some((l) => l.owner && l.owner !== user?.id))
        return (
            <button className="p-5 underline" onClick={() => replace(lines.filter((l) => !l.owner))}>
                {t('Clear private items from another session', 'दूसरे सत्र की निजी वस्तुएँ हटाएँ', 'دوسرے سیشن کی نجی اشیا ہٹائیں')}
            </button>
        );
    return (
        <form className="mx-auto max-w-3xl p-5 space-y-5" onSubmit={submit}>
            <h1 className="font-serif text-4xl">{heading}</h1>
            {user?.assistance && (
                <p className="bg-card p-4" dir="auto">
                    {user.assistance}
                </p>
            )}
            <p>
                {t(
                    'Items are dispatched and paid separately. Keep this tab open for custom artwork.',
                    'हर वस्तु का भुगतान और डिलीवरी अलग है। डिज़ाइन के लिए टैब खुला रखें।',
                    'ہر شے کی ادائیگی اور ترسیل الگ ہے۔ ڈیزائن کے لیے ٹیب کھلا رکھیں۔',
                )}
            </p>
            {q?.lines.some((line) => line.promotionGroupSize) && (
                <p className="bg-card rounded-lg p-3">
                    {t(
                        'Pay each advance in this offer before packing or printing. Free items expire with the offer order.',
                        'पैकिंग या प्रिंट से पहले ऑफ़र की हर अग्रिम राशि दें। ऑर्डर रद्द होने पर मुफ़्त वस्तु भी रद्द होगी।',
                        'پیکنگ یا پرنٹ سے پہلے آفر کی ہر پیشگی رقم ادا کریں۔ آرڈر منسوخ ہونے پر مفت چیز بھی منسوخ ہوگی۔',
                    )}
                </p>
            )}
            <fieldset disabled={busy} className="space-y-3 min-w-0">
                {lines.map((l, i) => {
                    const p = q?.lines[i];
                    return (
                        <article key={i} className="bg-card rounded-xl border p-5 space-y-2">
                            <div className="flex justify-between items-center gap-3">
                                <h2 dir="auto" className="text-xl font-serif">
                                    {l.name} × {l.payload.quantity}
                                </h2>
                                <button
                                    type="button"
                                    className="underline p-3"
                                    onClick={() => {
                                        track('remove_from_cart', { productId: l.payload.productId });
                                        replace(lines.filter((x) => x !== l));
                                    }}
                                >
                                    {t('Remove', 'हटाएँ', 'ہٹائیں')}
                                </button>
                            </div>
                            <p>
                                {l.owner
                                    ? t(
                                          'Custom print · proof required',
                                          'कस्टम प्रिंट · प्रूफ़ ज़रूरी',
                                          'کسٹم پرنٹ · پروف ضروری',
                                      )
                                    : t('Ready to ship', 'भेजने को तैयार', 'ترسیل کے لیے تیار')}
                            </p>
                            {p && (
                                <>
                                    <p>
                                        {rs(p.subtotalPaise)} − {rs(p.discountPaise)} +{' '}
                                        {t('Shipping', 'डिलीवरी', 'ترسیل')} {rs(p.deliveryChargePaise)}
                                    </p>
                                    <Charges quote={p} />
                                    <strong>{rs(p.totalPaise)}</strong> · {t('Advance', 'अग्रिम', 'پیشگی')}{' '}
                                    {rs(p.advancePaise)} ·{' '}
                                    <bdi>{p.estimatedDeliveryDate || p.estimatedReadyDate}</bdi>
                                </>
                            )}
                        </article>
                    );
                })}
                <label className="block py-2">
                    <input
                        type="checkbox"
                        checked={courier}
                        onChange={(e) => {
                            setCourier(e.target.checked);
                            setOffline(false);
                        }}
                    />{' '}
                    {t(
                        'Deliver by courier instead of shop pickup',
                        'दुकान से लेने की जगह कूरियर',
                        'دکان سے لینے کی جگہ کورئیر',
                    )}
                </label>
                {!courier && (
                    <label className="block py-2">
                        <input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} />{' '}
                        {t('Pay balance at pickup', 'शेष राशि दुकान पर दें', 'باقی رقم دکان پر ادا کریں')}
                    </label>
                )}
                {user && (
                    <div className="commerce-fields">
                        {[
                            ['contactName', t('Name', 'नाम', 'نام')],
                            ['phone', t('Phone', 'फ़ोन', 'فون')],
                            ...(courier
                                ? [
                                      ['addressLine1', t('Street address', 'पता', 'پتہ')],
                                      ['city', t('City', 'शहर', 'شہر')],
                                      ['state', t('State', 'राज्य', 'ریاست')],
                                      ['postalCode', t('PIN code', 'पिन कोड', 'پن کوڈ')],
                                  ]
                                : []),
                        ].map(([name, label]) => (
                            <label key={name}>
                                {label}
                                <input
                                    name={name}
                                    required
                                    defaultValue={name === 'contactName' ? user.name : ''}
                                />
                            </label>
                        ))}
                    </div>
                )}
            </fieldset>
            {quote.isFetching && <p role="status">{t('Updating price…', 'कीमत की गणना…', 'قیمت کا حساب…')}</p>}
            {(error || quote.error) && (
                <p role="alert">
                    {error || messageFor(quote.error)}{' '}
                    <button type="button" onClick={() => void quote.refetch()}>
                        {t('Retry', 'फिर कोशिश करें', 'دوبارہ کوشش کریں')}
                    </button>
                </p>
            )}
            {q && (
                <p className="text-xl font-semibold">
                    {t('Total', 'कुल', 'کل')} {rs(q.lines.reduce((n, l) => n + l.totalPaise, 0))}
                </p>
            )}
            {user ? (
                <button disabled={!q || busy || quote.isFetching || quote.isError} className="commerce-action">
                    {t('Place order', 'ऑर्डर दें', 'آرڈر دیں')}
                </button>
            ) : (
                <a className="commerce-action" href={googleSignInUrl('/cart')}>
                    {t('Sign in to order', 'ऑर्डर के लिए साइन इन करें', 'آرڈر کے لیے سائن ان کریں')}
                </a>
            )}
        </form>
    );
}
