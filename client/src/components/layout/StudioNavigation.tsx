import { useLabels } from "../../lib/labels";
import { chatLink } from "../../lib/whatsapp";
import { useLayoutEffect } from "react";
import { Home, LayoutGrid, ClipboardList, User, MessageCircle } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useLanguage, useWords, type Locale } from "../../lib/studio";
export function LanguagePicker() {
    const tr = useLabels();
    const { locale, choose } = useLanguage();
    useLayoutEffect(() => {
        try {
            const lang = localStorage.getItem("afa-language");
            if (lang === "hi" || lang === "ur") choose(lang);
        } catch {
            /* optional */
        }
    }, [choose]);
    useLayoutEffect(() => {
        if (locale === "ur") delete document.documentElement.dataset.studioRtl;
    }, [locale]);
    return (
        <select
            className="min-h-11 max-w-[5rem] text-sm font-medium"
            aria-label={tr("Language")}
            value={locale}
            onChange={(e) => choose(e.target.value as Locale)}
        >
            <option lang="en" value="en">English</option>
            <option lang="hi" value="hi">हिन्दी</option>
            <option lang="ur" dir="rtl" value="ur">اردو</option>
        </select>
    );
}
export function StudioNavigation({ phone }: { phone?: string }) {
    const tr = useLabels();
    const t = useWords();
    const { pathname } = useLocation();
    // Keep the contact shortcut clear of the storefront search while scrolling.
    useLayoutEffect(() => {
        const chat = document.querySelector<HTMLElement>(".chat-link");
        if (!chat) return;
        const search = document.querySelector(".studio-search");
        if (!search) return;
        const observer = new IntersectionObserver(([entry]) => {
            chat.toggleAttribute("data-search-visible",entry.isIntersecting);
        },{rootMargin:"12px"});
        observer.observe(search);
        return () => { observer.disconnect(); chat.removeAttribute("data-search-visible"); };
    },[phone,pathname]);
    const chat = chatLink(import.meta.env.VITE_SHOP_WHATSAPP || phone);
    const links = [
        ["/", t("Home", "होम", "ہوم"), Home],
        ["/catalog", t("Catalog", "कैटलॉग", "کیٹلاگ"), LayoutGrid],
        ["/account/orders", t("Orders", "ऑर्डर", "آرڈرز"), ClipboardList],
        ["/account/profile", t("Account", "खाता", "اکاؤنٹ"), User],
    ] as const;
    if (pathname === "/enquiry" || pathname.startsWith("/products/")) return null;
    return (
        <>
            {chat && pathname !== "/cart" && !pathname.startsWith("/account") && (
                <a
                    href={chat}
                    target="_blank"
                    rel="noreferrer"
                    className="chat-link"
                >
                    <MessageCircle size={21} />
                    <span>{t("Ask the studio on WhatsApp", "WhatsApp पर स्टूडियो से पूछें", "واٹس ایپ پر اسٹوڈیو سے پوچھیں")}</span>
                </a>
            )}
            <nav aria-label={tr("Quick links")} className="dock lg:hidden">
                {links.map(([to, label, Icon]) => (
                    <NavLink key={to} to={to} end={to === "/"}>
                        <Icon size={21} strokeWidth={2} />
                        {label}
                    </NavLink>
                ))}
            </nav>
        </>
    );
}
