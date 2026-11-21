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
        <div className="min-h-screen flex flex-col">
            <Navbar />
            {signInFailed && <p role="alert" className="border-b border-[#e8c8c3] bg-[#fff3f1] px-4 py-3 text-center text-sm text-[#8c2939]">Google sign-in could not be completed. Please try again with a verified Google account.</p>}
            <main className="flex-grow">
                <Outlet />
            </main>
            <footer className="mt-16 bg-[#26211e] text-[#f5efe4]">
                <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
                    <div>
                        <p className="font-serif text-2xl">Al-Falah Art</p>
                        <p className="mt-2 max-w-sm text-sm text-[#d4c9bc]">Thoughtful print, carefully made. Wedding cards, posters and custom design for every gathering.</p>
                    </div>
                    <div className="space-y-2 text-sm text-[#d4c9bc]">
                        <p className="font-semibold text-[#f5efe4]">Visit or call</p>
                        <p>{content?.shop?.address || "Visit our print studio for a personal consultation."}</p>
                        {content?.shop?.phone && <a className="block hover:text-white" href={`tel:${content.shop.phone}`}>{content.shop.phone}</a>}
                    </div>
                    <div className="space-y-2 text-sm">
                        <div className="flex gap-4"><Link className="hover:text-[#d8b879]" to="/catalog">Print catalog</Link><Link className="hover:text-[#d8b879]" to="/offers">Offers</Link></div>
                        <p className="text-[#d4c9bc]">Developed by Quasim · © {new Date().getFullYear()} Al-Falah Art</p>
                        <span className="inline-flex rounded-full border border-[#86775f] px-2.5 py-1 text-xs text-[#d8b879]">{SITE_VERSION}</span>
                    </div>
                </div>
            </footer>
        </div>
    );
};
