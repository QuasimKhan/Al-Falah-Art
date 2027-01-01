import { schedulePrompt } from '../lib/promptQueue';
import { track } from '../lib/activity';
import { useEffect, useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Modal } from './ui/Modal';
import { apiClient } from '../lib/axios';
import { googleSignInUrl } from '../lib/auth';
import { useAuthStore } from '../store/useAuthStore';
import { messageFor, useWords } from '../lib/studio';
import type { CatalogProduct } from '../lib/catalog';
type Prompt = {
    _id: string;
    productSnapshot: { productId: string; productName: string };
    reviewPromptDismissedAt?: string;
    reviewSnoozeUntil?: string;
};
type Review = {
    _id: string;
    productId: string;
    title: string;
    rating: number;
    body: string;
    status: string;
    mediaUrls: string[];
    featured: boolean;
    adminReply?: { body: string };
    helpfulCount: number;
};
function useEligible() {
    const user = useAuthStore((s) => s.user);
    return useQuery({
        queryKey: ['review-prompts', user?.id],
        enabled: !!user,
        queryFn: async ({ signal }) =>
            (await apiClient.get('/v1/reviews/prompts', { signal })).data.data as Prompt[],
    });
}
function ReviewForm({ order, edit, done }: { order?: Prompt; edit?: Review; done?: () => void }) {
    const [rating, rate] = useState(edit?.rating || 0),
        [body, comment] = useState(edit?.body || ''),
        [notice, say] = useState(''),
        [busy, wait] = useState(false);
    const [photo, setPhoto] = useState<File>();
    const cache = useQueryClient(),
        lock = useRef(false),
        t = useWords();
    async function submit(remove = false) {
        if (lock.current) return;
        lock.current = true;
        wait(true);
        say('');
        try {
            const mediaUrls: string[] = [];
            if (photo && !edit) {
                const f = new FormData();
                f.append('image', photo);
                mediaUrls.push((await apiClient.post('/v1/reviews/media', f)).data.data.imageUrl);
            }
            if (edit) {
                if (remove) await apiClient.delete('/v1/reviews/' + edit._id);
                else await apiClient.patch('/v1/reviews/' + edit._id, { rating, body, title: edit.title });
            } else {
                await apiClient.post('/v1/reviews', { orderId: order?._id, rating, body, mediaUrls });
                track('review_submitted', { productId: order?.productSnapshot.productId });
            }
            done?.();
            say(t('Saved', 'सहेजा गया', 'محفوظ ہو گیا'));
            await cache.invalidateQueries({
                predicate: (q) => /review|catalog-product/.test(String(q.queryKey[0])),
            });
        } catch (err) {
            say(messageFor(err));
        } finally {
            lock.current = false;
            wait(false);
        }
    }
    return (
        <div className="space-y-3 py-3">
            <div dir="ltr" className="flex">
                {[1, 2, 3, 4, 5].map((n) => (
                    <button
                        key={n}
                        className="size-11 text-3xl text-primary"
                        aria-label={n + ' / 5'}
                        aria-pressed={rating === n}
                        onClick={() => rate(n)}
                    >
                        {n <= rating ? '★' : '☆'}
                    </button>
                ))}
            </div>
            <textarea
                className="commerce-input"
                dir="auto"
                maxLength={1000}
                aria-label={t('Comment', 'टिप्पणी', 'تبصرہ')}
                placeholder={t('How was your order?', 'ऑर्डर कैसा था?', 'آرڈر کیسا تھا؟')}
                value={body}
                onChange={(e) => comment(e.target.value)}
            />
            {!edit && !done && (
                <label className="block">
                    {t('Optional public photo', 'वैकल्पिक सार्वजनिक फ़ोटो', 'اختیاری عوامی تصویر')}
                    <input
                        className="block max-w-full"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => setPhoto(e.target.files?.[0])}
                    />
                </label>
            )}
            <button className="commerce-action" disabled={!rating || busy} onClick={() => void submit()}>
                {t('Save review', 'समीक्षा सहेजें', 'تبصرہ محفوظ کریں')}
            </button>
            {edit && (
                <button className="underline p-3" disabled={busy} onClick={() => void submit(true)}>
                    {t('Delete', 'हटाएँ', 'حذف کریں')}
                </button>
            )}
            <p role="status">{notice}</p>
        </div>
    );
}
export function ReviewPrompt() {
    const { data, refetch } = useEligible(),
        t = useWords();
    const [current, select] = useState<Prompt>(),
        [notice, say] = useState(''),
        [stop, hide] = useState(false);
    const lock = useRef(false);
    useEffect(() => {
        if (stop || !data?.length) return;
        const next = data.find(
            (p) =>
                !p.reviewPromptDismissedAt &&
                (!p.reviewSnoozeUntil || Date.parse(p.reviewSnoozeUntil) < Date.now()),
        );
        if (!next) return;
        let release: (() => void) | undefined;
        const timer = setTimeout(() => {
            release = schedulePrompt(() => select(next));
        }, 3000);
        return () => {
            clearTimeout(timer);
            release?.();
        };
    }, [data, stop]);
    async function defer(dismiss: boolean) {
        if (!current || lock.current) return;
        lock.current = true;
        try {
            await apiClient.post('/v1/reviews/prompts/' + current._id, { dismiss });
            hide(true);
            void refetch();
        } catch (err) {
            say(messageFor(err));
        } finally {
            lock.current = false;
        }
    }
    if (!current || stop) return null;
    return (
        <Modal open title={current.productSnapshot.productName} onClose={() => hide(true)}>
            <ReviewForm
                key={current._id}
                order={current}
                done={() => {
                    void refetch().then(() => select(undefined));
                }}
            />
            <button className="p-3 underline" onClick={() => void defer(false)}>
                {t('Remind me later', 'बाद में याद दिलाएँ', 'بعد میں یاد دلائیں')}
            </button>
            <button className="p-3 underline" onClick={() => void defer(true)}>
                {t('Don’t ask again for this order', 'इस ऑर्डर के लिए दोबारा न पूछें', 'اس آرڈر کے لیے پھر نہ پوچھیں')}
            </button>
            <p role="alert">{notice}</p>
        </Modal>
    );
}
export function Reviews({ p }: { p: CatalogProduct }) {
    const [params] = useSearchParams(),
        user = useAuthStore((s) => s.user),
        t = useWords();
    const [sort, sortBy] = useState('recent'),
        [page, go] = useState(1),
        [notice, say] = useState('');
    const lock = useRef(false);
    const prompts = useEligible();
    const mine = useQuery({
        queryKey: ['reviews-mine', user?.id],
        enabled: !!user,
        queryFn: async () => (await apiClient.get('/v1/reviews/mine')).data.data as Review[],
    });
    const list = useQuery({
        queryKey: ['reviews', p.id, sort, page],
        queryFn: async ({ signal }) =>
            (await apiClient.get('/v1/reviews/product/' + p.id, { params: { sort, page }, signal })).data as {
                data: Review[];
                more: boolean;
            },
    });
    useEffect(() => {
        if (params.get('reviews') === '1') document.getElementById('reviews')?.scrollIntoView();
    }, [params]);
    const order = prompts.data?.find((row) => row.productSnapshot.productId === p.id);
    async function vote(id: string, kind: string) {
        if (lock.current) return;
        lock.current = true;
        try {
            await apiClient.post('/v1/reviews/' + id + '/vote', { kind });
            say(t('Thank you', 'धन्यवाद', 'شکریہ'));
            await list.refetch();
        } catch (e) {
            say(messageFor(e));
        } finally {
            lock.current = false;
        }
    }
    return (
        <section id="reviews" className="scroll-mt-24 mx-auto max-w-4xl px-5 py-10 space-y-5">
            <h2 className="font-serif text-3xl">{t('Customer reviews', 'ग्राहक समीक्षाएँ', 'خریداروں کے تبصرے')}</h2>
            {!!p.ratingCount && (
                <div>
                    <strong>
                        ★ {p.ratingAvg?.toFixed(1)} ({p.ratingCount})
                    </strong>
                    {[5, 4, 3, 2, 1].map((n) => (
                        <div key={n}>
                            {n} ★{' '}
                            <progress
                                className="accent-primary"
                                max={p.ratingCount}
                                value={p.ratingDistribution?.[n] || 0}
                            />{' '}
                            {p.ratingDistribution?.[n] || 0}
                        </div>
                    ))}
                </div>
            )}
            {!user ? (
                <a
                    className="underline block py-3"
                    href={googleSignInUrl('/products/' + encodeURIComponent(p.slug) + '?reviews=1')}
                >
                    {t('Sign in to review a purchase', 'समीक्षा लिखने के लिए साइन इन करें', 'تبصرے کے لیے سائن ان کریں')}
                </a>
            ) : (
                order && <ReviewForm order={order} />
            )}
            {mine.data
                ?.filter((r) => r.productId === p.id)
                .map((r) => (
                    <details key={r._id}>
                        <summary>
                            {t('Edit my review', 'समीक्षा बदलें', 'تبصرہ تبدیل کریں')} · {r.status}
                        </summary>
                        <ReviewForm edit={r} />
                    </details>
                ))}
            <select
                className="commerce-input max-w-xs"
                aria-label="Sort reviews"
                value={sort}
                onChange={(e) => {
                    sortBy(e.target.value);
                    go(1);
                }}
            >
                {['recent', 'highest', 'lowest', 'helpful', 'verified'].map((s, i) => (
                    <option key={s} value={s}>
                        {
                            [
                                t('Most recent', 'नवीनतम', 'تازہ ترین'),
                                t('Highest', 'सबसे अधिक', 'زیادہ'),
                                t('Lowest', 'सबसे कम', 'کم'),
                                t('Most helpful', 'सबसे उपयोगी', 'مفید ترین'),
                                t('Verified only', 'केवल सत्यापित', 'صرف تصدیق شدہ'),
                            ][i]
                        }
                    </option>
                ))}
            </select>
            {list.isError && (
                <button className="underline" onClick={() => void list.refetch()}>
                    {t('Retry', 'पुनः प्रयास', 'دوبارہ کوشش')}
                </button>
            )}
            {list.data?.data.map((r) => (
                <article className="border-t py-5 break-words" key={r._id}>
                    <strong>
                        {'★'.repeat(r.rating)} · {t('Verified purchase', 'सत्यापित खरीद', 'تصدیق شدہ خریداری')}{' '}
                        {r.featured && ' · Featured'}
                    </strong>
                    <h3 dir="auto">{r.title}</h3>
                    <p dir="auto">{r.body}</p>
                    {r.mediaUrls?.map((src) => (
                        <img key={src} alt="" src={src} loading="lazy" width={144} height={144} />
                    ))}
                    {r.adminReply?.body && (
                        <blockquote className="bg-card p-4 border-s-2" dir="auto">
                            {r.adminReply.body}
                        </blockquote>
                    )}
                    {user && (
                        <>
                            <button className="underline p-3" onClick={() => void vote(r._id, 'helpful')}>
                                {t('Helpful', 'उपयोगी', 'مفید')} ({r.helpfulCount})
                            </button>
                            <button className="underline p-3" onClick={() => void vote(r._id, 'flag')}>
                                {t('Report', 'रिपोर्ट', 'رپورٹ')}
                            </button>
                        </>
                    )}
                </article>
            ))}
            <p role="status">{notice}</p>
            {page > 1 && (
                <button className="p-3" onClick={() => go(page - 1)}>
                    ←
                </button>
            )}
            {list.data?.more && (
                <button className="p-3" onClick={() => go(page + 1)}>
                    →
                </button>
            )}
        </section>
    );
}
