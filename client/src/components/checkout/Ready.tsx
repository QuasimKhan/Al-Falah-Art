import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCart } from '../../lib/cart';
import { apiClient } from '../../lib/axios';
import { useWords, useLanguage, messageFor } from '../../lib/studio';
import { localized } from '../../lib/labels';
import { formatRupees, type CatalogProduct } from '../../lib/catalog';
import { ProductImage } from '../catalog/ProductImage';
import { Charges } from './PriceDetails';
import type { Quote } from '../../../../shared/print';
export function Ready({ p }: { p: CatalogProduct }) {
    const { locale } = useLanguage(),
        t = useWords(),
        nav = useNavigate();
    const [qty, setQty] = useState(p.pricingSlabs[0].minQty);
    const [stock, setStock] = useState(p.variants?.[0]?.key || 'default');
    const [notice, setNotice] = useState('');
    const payload = { productId: p.id, quantity: qty, stockVariant: stock, fulfillmentMode: 'pickup' as const };
    const {
        data: q,
        error,
        isFetching,
    } = useQuery({
        queryKey: ['quote', payload],
        queryFn: async ({ signal }) =>
            (await apiClient.post('/v1/orders/estimate', payload, { signal })).data.data as Quote,
        enabled: qty > 0,
    });
    const name = localized(p.localizedName, p.name, locale);
    const add = (buy: boolean) => {
        if (!useCart.getState().add({ name, payload, files: [] }))
            return setNotice(t('Your cart is full', 'कार्ट भर गया है', 'کارٹ بھر گیا ہے'));
        if (buy) nav('/cart');
        else setNotice(t('Added to cart', 'कार्ट में जोड़ा गया', 'کارٹ میں شامل کر دیا'));
    };
    const available = p.variants?.some((v) => v.key === stock && v.available >= qty);
    return (
        <section className="mx-auto max-w-5xl p-5 md:py-14 grid gap-8 md:grid-cols-2">
            <ProductImage priority src={p.imageUrl} alt={name} className="aspect-square rounded-xl" />
            <div className="space-y-4 self-center">
                <span className="text-primary font-semibold">
                    {t('Ready to ship', 'भेजने के लिए तैयार', 'ترسیل کے لیے تیار')}
                </span>
                <h1 dir="auto" className="font-serif text-4xl">
                    {name}
                </h1>
                <p dir="auto">{localized(p.localizedDescription, p.description, locale)}</p>
                {!!p.variants?.length && (
                    <select
                        className="commerce-input"
                        aria-label="SKU"
                        value={stock}
                        onChange={(e) => {
                            setStock(e.target.value);
                            setNotice('');
                        }}
                    >
                        {p.variants.map((v) => (
                            <option key={v.key}>{v.key}</option>
                        ))}
                    </select>
                )}
                <label>
                    {t('Quantity', 'मात्रा', 'تعداد')}
                    <input
                        className="commerce-input"
                        type="number"
                        min={1}
                        value={qty || ''}
                        onChange={(e) => {
                            setQty(+e.target.value);
                            setNotice('');
                        }}
                    />
                </label>
                {q && (
                    <>
                        <strong className="text-2xl tabular-nums">{formatRupees(q.totalPaise)}</strong>
                        <Charges quote={q} />
                        <p>
                            {t('Ready by', 'तैयार होने की तारीख', 'تیاری کی تاریخ')} <bdi>{q.estimatedReadyDate}</bdi>
                        </p>
                    </>
                )}
                {error && <p role="alert">{messageFor(error)}</p>}
                {!available && (
                    <p>{t('Unavailable for this quantity', 'इस मात्रा में उपलब्ध नहीं', 'اس مقدار میں دستیاب نہیں')}</p>
                )}
                <div className="flex gap-3 flex-wrap">
                    <button
                        className="commerce-action"
                        disabled={!available || !q || isFetching || !!notice}
                        onClick={() => add(false)}
                    >
                        {t('Add to cart', 'कार्ट में डालें', 'کارٹ میں ڈالیں')}
                    </button>
                    <button
                        className="underline p-3"
                        disabled={!available || !q || isFetching}
                        onClick={() => (notice ? nav('/cart') : add(true))}
                    >
                        {t('Buy now', 'अभी खरीदें', 'ابھی خریدیں')}
                    </button>
                </div>
                {notice && (
                    <Link to="/cart" className="underline" role="status">
                        {notice} →
                    </Link>
                )}
            </div>
        </section>
    );
}
