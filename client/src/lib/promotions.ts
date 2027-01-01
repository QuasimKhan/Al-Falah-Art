import type { LocalText } from '../../../shared/print';
export type Promo = {
    title: LocalText;
    subtitle: LocalText;
    badge: LocalText;
    cta: LocalText;
    active: boolean;
    priority: number;
    startsAt: string;
    endsAt: string;
    kind: string;
    products: string[];
    category: string;
    minimum: number;
    mode: string;
    value: number;
    cap: number | null;
    globalLimit: number | null;
    userLimit: number | null;
    allowStackWithOfferPrice: boolean;
    allowStackWithCoupon: boolean;
    layout: string;
    frequency: string;
    theme: string;
    audience: string;
    device: string;
    route: string;
    threshold: number;
    target: string;
    imageUrl: string;
    mobileImage: string;
};
export type LivePromo = Promo & { id: string; updatedAt: string };
export function revision(p: LivePromo) {
    return 'offer:' + p.id + ':' + p.updatedAt;
}
export function dismissed(p: LivePromo, write = false) {
    try {
        const store = p.frequency === 'session' ? sessionStorage : localStorage;
        const key = revision(p);
        if (write) store.setItem(key, String(Date.now()));
        const at = Number(store.getItem(key));
        return at > 0 && Date.now() - at < ({ day: 86400000, week: 604800000 }[p.frequency] ?? Infinity);
    } catch {
        return false;
    }
}
export function canShow(p: LivePromo, path: string, mobile: boolean, user: boolean, depth: number) {
    return (
        p.active &&
        (path === '/' || path === '/catalog') &&
        (p.route === 'both' || p.route === (path === '/' ? 'home' : 'catalog')) &&
        (p.device === 'both' || p.device === (mobile ? 'mobile' : 'desktop')) &&
        (p.audience === 'all' || p.audience === (user ? 'logged-in' : 'guests')) &&
        p.threshold <= depth &&
        Date.parse(p.startsAt) <= Date.now() &&
        Date.parse(p.endsAt) > Date.now()
    );
}
