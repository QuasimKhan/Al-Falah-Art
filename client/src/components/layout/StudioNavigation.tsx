import { useEffect } from "react";
import { Home, LayoutGrid, ClipboardList, User, MessageCircle } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useLanguage, useWords, type Locale } from "../../lib/studio";
export function LanguagePicker() {
    const { locale, choose } = useLanguage();
    useEffect(() => {
        try {
            const lang = localStorage.getItem("afa-language");
            if (lang === "hi" || lang === "ur") choose(lang);
        } catch {
            /* optional */
        }
    }, [choose]);
    return (
        <select
            className="min-h-11 max-w-[5rem] text-sm font-medium"
            aria-label="Language"
            value={locale}
            onChange={(e) => choose(e.target.value as Locale)}
        >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="ur">اردو</option>
        </select>
    );
}
export function StudioNavigation({ phone }: { phone?: string }) {
    const t = useWords();
    const { pathname } = useLocation();
    const digits = phone?.replace(/\D/g, "");
    const links = [
        ["/", t("Home", "होम", "ہوم"), Home],
        ["/catalog", t("Catalog", "कैटलॉग", "کیٹلاگ"), LayoutGrid],
        ["/account/orders", t("Orders", "ऑर्डर", "آرڈرز"), ClipboardList],
        ["/account/profile", t("Account", "खाता", "اکاؤنٹ"), User],
    ] as const;
    if (pathname === "/enquiry" || pathname.startsWith("/products/")) return null;
    return (
        <>
            {digits && !pathname.startsWith("/account") && (
                <a
                    href={"https://wa.me/" + (digits.length === 10 ? "91" : "") + digits}
                    target="_blank"
                    rel="noreferrer"
                    className="chat-link"
                    aria-label="Ask the studio on WhatsApp"
                >
                    <MessageCircle size={21} />
                    <span className="hidden sm:inline">Chat with us</span>
                </a>
            )}
            <nav aria-label="Quick links" className="dock lg:hidden">
                {links.map(([to, label, Icon]) => (
                    <NavLink key={to} to={to} end={to === "/"}>
                        <Icon size={21} strokeWidth={1.65} />
                        {label}
                    </NavLink>
                ))}
            </nav>
        </>
    );
}
