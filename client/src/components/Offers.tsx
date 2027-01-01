import { schedulePrompt } from '../lib/promptQueue';
import { track } from '../lib/activity';
import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Modal } from './ui/Modal';
import { apiClient } from '../lib/axios';
import { canShow, dismissed, type LivePromo, type Promo } from '../lib/promotions';
import { useAuthStore } from '../store/useAuthStore';
import { useLanguage } from '../lib/studio';

export function OfferArt({ p }: { p: Promo }) {
    const l = useLanguage((s) => s.locale);
    return (
        <div
            className={
                'rounded-xl overflow-hidden ' +
                (p.theme === 'wine' ? 'bg-inverse text-white' : 'bg-background text-foreground')
            }
        >
            {p.imageUrl && (
                <picture>
                    {p.mobileImage && <source media="(max-width:640px)" srcSet={p.mobileImage} />}
                    <img alt="" className="aspect-[2/1] w-full object-cover" src={p.imageUrl} />
                </picture>
            )}
            <div className="p-5 space-y-3">
                <small>{p.badge[l]}</small>
                <p className="text-lg">{p.subtitle[l]}</p>
                <span className="inline-flex min-h-11 items-center underline">{p.cta[l]} →</span>
            </div>
        </div>
    );
}
export function Offers() {
    const { pathname } = useLocation(),
        session = useAuthStore((s) => s.session),
        locale = useLanguage((s) => s.locale);
    const [offer, setOffer] = useState<LivePromo>(),
        [closed, setClosed] = useState(false);
    const { data } = useQuery({
        queryKey: ['promotions'],
        enabled: pathname === '/' || pathname === '/catalog',
        queryFn: async ({ signal }) => (await apiClient.get('/v1/promotions', { signal })).data.data as LivePromo[],
    });
    useEffect(() => {
        if (!data?.length || closed || !['guest', 'active'].includes(session)) return;
        let release: (() => void) | undefined;
        const check = () => {
            if (release || window.scrollY <= 0) return;
            const depth = (100 * scrollY) / Math.max(1, document.documentElement.scrollHeight - innerHeight);
            const selected = data.find(
                (p) => canShow(p, pathname, innerWidth <= 768, session === 'active', depth) && !dismissed(p),
            );
            if (selected)
                release = schedulePrompt(() => {
                    if (
                        !canShow(selected, pathname, innerWidth <= 768, session === 'active', 100) ||
                        dismissed(selected)
                    )
                        return setClosed(true);
                    track('promo_impression', { promoId: selected.id });
                    setOffer(selected);
                });
        };
        window.addEventListener('scroll', check, { passive: true });
        return () => {
            release?.();
            window.removeEventListener('scroll', check);
        };
    }, [data, pathname, session, closed]);
    useEffect(() => {
        if (!offer) return;
        let timer: ReturnType<typeof setTimeout>;
        function scheduleExpiry(until: number) {
            const remaining = until - Date.now();
            timer = setTimeout(
                () => (remaining > 2147483647 ? scheduleExpiry(until) : setClosed(true)),
                Math.max(0, Math.min(remaining, 2147483647)),
            );
        }
        scheduleExpiry(Date.parse(offer.endsAt));
        return () => clearTimeout(timer);
    }, [offer]);
    if (!offer || closed) return null;
    const close = (clicked = false) => {
        track(clicked ? 'promo_click' : 'promo_dismiss', { promoId: offer.id });
        dismissed(offer, true);
        setClosed(true);
    };
    const bundle = ['combo', 'buy-get'].includes(offer.kind);
    return (
        <Modal
            open
            onClose={close}
            closeLabel="Close offer"
            title={offer.title[locale]}
            size="sm"
            className={'offer ' + offer.layout}
        >
            <Link
                className="block"
                onClick={() => close(true)}
                to={bundle ? '/cart?bundle=' + offer.id : offer.target}
            >
                <OfferArt p={offer} />
            </Link>
        </Modal>
    );
}
