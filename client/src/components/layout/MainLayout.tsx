import {StudioNavigation} from './StudioNavigation';
import { useEffect } from "react";
import { Outlet, useSearchParams } from "react-router-dom";
import { Navbar } from "./Navbar";
import { useAuthStore } from "../../store/useAuthStore";
import { apiClient } from "../../lib/axios";
import { useQuery } from "@tanstack/react-query";
import { getStorefrontContent } from "../../lib/catalog";
import { Link } from "react-router-dom";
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
        <div className="min-h-screen flex flex-col pb-20 lg:pb-0">
            <Navbar />
            <StudioNavigation phone={content?.shop?.phone} />
            {signInFailed && (
                <p
                    role="alert"
                    className="border-b border-[#e8c8c3] bg-[#fff3f1] px-4 py-3 text-center text-sm text-[#8c2939]"
                >
                    Google sign-in could not be completed. Please try again with
                    a verified Google account.
                </p>
            )}
            <main className="flex-grow">
                <Outlet />
            </main>
            <footer className="mt-20 border-t border-[#362f2b] bg-[#211c19] text-[#f5efe4]">
                <div className="mx-auto max-w-7xl px-5 pb-8 pt-12 sm:px-6 lg:px-8 lg:pt-14">
                    <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1.1fr_0.9fr] lg:gap-12">
                        {/* Brand Statement */}
                        <div className="space-y-3">
                            <div className="flex items-center gap-2.5">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#d8b879]" />
                                <p className="font-serif text-2xl tracking-tight text-[#f5efe4]">
                                    Al-Falah Art
                                </p>
                            </div>
                            <p className="max-w-sm text-sm leading-relaxed text-[#b8aca0]">
                                Thoughtful print, carefully made. Wedding cards,
                                posters and custom design for every gathering.
                            </p>
                        </div>

                        {/* Studio Contact */}
                        <div className="space-y-2.5 text-sm">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9a8e82]">
                                Visit or call
                            </p>
                            <p className="max-w-xs leading-relaxed text-[#cfc4b7]">
                                {content?.shop?.address ||
                                    "Visit our print studio for a personal consultation."}
                            </p>
                            {content?.shop?.phone && (
                                <a
                                    className="inline-block pt-0.5 font-medium text-[#d8b879] transition-colors hover:text-[#ebd29d]"
                                    href={`tel:${content.shop.phone}`}
                                >
                                    {content.shop.phone}
                                </a>
                            )}
                        </div>

                        {/* Navigation */}
                        <div className="space-y-2.5 text-sm lg:justify-self-end">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9a8e82]">
                                Explore
                            </p>
                            <nav
                                aria-label="Footer navigation"
                                className="flex flex-col space-y-2 text-[#cfc4b7]"
                            >
                                <Link
                                    className="w-fit transition-colors hover:text-[#d8b879]"
                                    to="/catalog"
                                >
                                    Print catalog
                                </Link>
                                <Link
                                    className="w-fit transition-colors hover:text-[#d8b879]"
                                    to="/offers"
                                >
                                    Offers
                                </Link>
                            </nav>
                        </div>
                    </div>

                    {/* Engraved Bottom Colophon */}
                    <div className="mt-12 border-t border-[#2f2824] pt-6 text-center">
                        <div className="select-none text-[11px] tracking-[0.14em] text-[#f5efe4]/35">
                            © {new Date().getFullYear()} Al-Falah Art ·
                            Developed by{" "}
                            <Link
                                to={"https://linkedin.com/in/quasimkhan"}
                                className="font-bold"
                            >
                                Quasim
                            </Link>{" "}
                            ·{" "}
                            <p className="font-mono text-[10px] tracking-[0.18em] text-[#d8b879]/40">
                                {SITE_VERSION}
                            </p>
                        </div>
                    </div>
                </div>
            </footer>
        </div>
    );
};
