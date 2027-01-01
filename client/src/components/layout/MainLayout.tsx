import {track,flush} from '../../lib/activity'
import {ReviewPrompt} from '../Reviews'
import {Offers} from '../Offers'
import { useShellInsets } from "./useShellInsets";
import { useLanguage } from "../../lib/studio";
import { useLabels } from "../../lib/labels";
import { callLink } from "../../lib/whatsapp";
import { shopPages } from "../../lib/shopPages";
import { StudioNavigation } from "./StudioNavigation";
import { useEffect, useLayoutEffect } from "react";
import { Link, useLocation, Outlet, useSearchParams } from "react-router-dom";
import { Navbar } from "./Navbar";
import { useAuthStore } from "../../store/useAuthStore";
import { apiClient } from "../../lib/axios";
import { useQuery } from "@tanstack/react-query";
import { getStorefrontContent } from "../../lib/catalog";
import { SITE_VERSION } from "../../lib/catalogPresentation";

export const MainLayout = () => {
    useShellInsets();
    const tr = useLabels();
    const { locale } = useLanguage();
    const direction = locale === "ur" ? "rtl" : "ltr";
    const location = useLocation();
    useLayoutEffect(() => {
        const html = document.documentElement;
        const previous = [html.lang, html.dir];
        html.lang = locale;
        html.dir = direction;
        return () => { [html.lang, html.dir] = previous; };
    }, [locale, direction]);
    useEffect(()=>{
        track('page_view')
        if(location.pathname==='/cart')track('checkout_started')
        const click=(e:MouseEvent)=>{if(e.target instanceof Element&&e.target.closest('a[href^="https://wa.me/"]'))track('whatsapp_click')}
        const leave=()=>flush(true)
        document.addEventListener('click',click);window.addEventListener('pagehide',leave)
        return ()=>{document.removeEventListener('click',click);window.removeEventListener('pagehide',leave)}
    },[location.pathname])
    const checkAuth = useAuthStore((state) => state.checkAuth);
    const [searchParams] = useSearchParams();
    const signInFailed = searchParams.get("auth") === "failed";
    const { data: content } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60_000,
    });

    const call = callLink(content?.shop?.phone);
    useEffect(() => {
        void checkAuth(apiClient);
    }, [checkAuth]);

    return (
        <div lang={locale} dir={direction} data-shop-name={content?.shop?.name} className="shop-shell min-h-screen flex flex-col">
            <a className="skip-link" href="#content">
                {locale === "hi" ? "मुख्य सामग्री पर जाएँ" : locale === "ur" ? "مرکزی مواد پر جائیں" : "Skip to content"}
            </a>
            <Navbar key={location.key} name={content?.shop?.name} logo={content?.shop?.logoUrl} />
            {searchParams.get("auth") === "expired" && (
                <p role="alert" className="bg-amber-100 p-4 text-center text-stone-900">
                    {tr("This sign-in expired or its cookie was unavailable. Allow cookies and choose Sign in again.")} </p>
            )}
            {signInFailed && (
                <p
                    role="alert"
                    className="border-b border-border bg-danger-surface px-4 py-3 text-center text-sm text-destructive"
                >
                    {tr("Google sign-in could not be completed. Please try again with a verified Google account.")} </p>
            )}
            <main id="content" tabIndex={-1} className="flex-grow">
                <Outlet />
            </main>
            {['/','/catalog','/account/orders'].includes(location.pathname)&&<ReviewPrompt key={'review'+location.key}/>}
            <Offers key={"offer"+location.key}/>
            <StudioNavigation phone={content?.shop?.phone} />
            <footer className="mt-10 border-t border-stone-300 bg-inverse text-primary-foreground wrap-anywhere">
                <div className="mx-auto max-w-7xl px-(--gutter) py-8">
                    <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]">
                        <div>
                            <p dir="auto" className="font-serif font-semibold text-3xl">
                                {content?.shop?.name || "Al-Falah Art"}
                            </p>
                            <p dir="auto" className="text-sm mt-2 text-inverse-secondary">
                                {content?.shop?.tagline || tr("Wedding cards, stationery and custom printing")}
                            </p>
                        </div>
                        <address className="not-italic text-sm space-y-1.5 self-center">
                            <p dir="auto">{content?.shop?.address}</p>
                            <p dir="auto">{content?.shop?.shopHours}</p>
                            {call && (
                                <a className="block min-h-6 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4" href={call}>
                                    <bdi dir="ltr">{content?.shop?.phone}</bdi>
                                </a>
                            )}
                            {content?.shop?.email && (
                                <a className="block min-h-6 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4" href={"mailto:" + content.shop.email}>
                                    <bdi>{content.shop.email}</bdi>
                                </a>
                            )}
                        </address>
                        <nav
                            aria-label={tr("Footer navigation")}
                            className="grid grid-cols-2 gap-x-5 text-sm sm:col-span-2 lg:col-span-1"
                        >
                            <Link className="py-2 hover:underline" to="/catalog">
                                {tr("Print catalog")} </Link>
                            {shopPages.map((page) => (
                                <Link key={page.path} className="py-2 hover:underline" to={page.path}>
                                    {tr(page.title)}
                                </Link>
                            ))}
                        </nav>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 mt-6 border-t border-white/15 pt-4 text-xs text-inverse-secondary">
                        <span>
                            © {new Date().getFullYear()} {content?.shop?.name || "Al-Falah Art"}
                        </span>
                        <span>
                            <Link to="/developer" className="inline-flex items-center min-h-11 underline underline-offset-4 hover:text-white">{tr("Developed by")} Quasim</Link> ·{" "}
                            {SITE_VERSION}
                        </span>
                    </div>
                </div>
            </footer>
        </div>
    );
};
