import { shopPages } from "../../lib/shopPages";
import { StudioNavigation } from "./StudioNavigation";
import { useEffect } from "react";
import { Link, Outlet, useSearchParams } from "react-router-dom";
import { Navbar } from "./Navbar";
import { useAuthStore } from "../../store/useAuthStore";
import { apiClient } from "../../lib/axios";
import { useQuery } from "@tanstack/react-query";
import { getStorefrontContent } from "../../lib/catalog";
import { SITE_VERSION } from "../../lib/catalogPresentation";

export const MainLayout = () => {
    const checkAuth = useAuthStore((state) => state.checkAuth);
    const [searchParams] = useSearchParams();
    const signInFailed = searchParams.get("auth") === "failed";
    const { data: content } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60_000,
    });

    useEffect(() => {
        void checkAuth(apiClient);
    }, [checkAuth]);

    return (
        <div data-shop-name={content?.shop?.name} className="min-h-screen flex flex-col pb-20 lg:pb-0">
            <Navbar name={content?.shop?.name} logo={content?.shop?.logoUrl} />
            <StudioNavigation phone={content?.shop?.phone} />
            {signInFailed && (
                <p
                    role="alert"
                    className="border-b border-[#e8c8c3] bg-[#fff3f1] px-4 py-3 text-center text-sm text-[#8c2939]"
                >
                    Google sign-in could not be completed. Please try again with a verified Google account.
                </p>
            )}
            <main className="flex-grow">
                <Outlet />
            </main>
            <footer className="mt-10 border-t border-stone-300 bg-[#302326] text-[#f9f3eb] wrap-anywhere">
                <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
                    <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]">
                        <div>
                            <p dir="auto" className="font-serif font-semibold text-3xl">
                                {content?.shop?.name || "Al-Falah Art"}
                            </p>
                            <p dir="auto" className="text-sm mt-2 text-[#ddccc3]">
                                {content?.shop?.tagline || "Wedding cards, stationery and custom printing"}
                            </p>
                        </div>
                        <address className="not-italic text-sm space-y-1.5 self-center">
                            <p dir="auto">{content?.shop?.address}</p>
                            <p dir="auto">{content?.shop?.shopHours}</p>
                            {content?.shop?.phone && (
                                <a className="block hover:underline" href={"tel:" + content.shop.phone}>
                                    {content.shop.phone}
                                </a>
                            )}
                            {content?.shop?.email && (
                                <a className="block hover:underline" href={"mailto:" + content.shop.email}>
                                    {content.shop.email}
                                </a>
                            )}
                        </address>
                        <nav
                            aria-label="Footer navigation"
                            className="grid grid-cols-2 gap-x-5 text-sm sm:col-span-2 lg:col-span-1"
                        >
                            <Link className="py-2 hover:underline" to="/catalog">
                                Print catalog
                            </Link>
                            {shopPages.map((page) => (
                                <Link key={page.path} className="py-2 hover:underline" to={page.path}>
                                    {page.title}
                                </Link>
                            ))}
                        </nav>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 mt-6 border-t border-white/15 pt-4 text-xs text-[#d0bcb6]">
                        <span>
                            © {new Date().getFullYear()} {content?.shop?.name || "Al-Falah Art"}
                        </span>
                        <span>
                            Developed by <a href="https://linkedin.com/in/quasimkhan">Quasim</a> ·{" "}
                            {SITE_VERSION}
                        </span>
                    </div>
                </div>
            </footer>
        </div>
    );
};
