import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { getStorefrontContent } from "../lib/catalog";
import { setPageMetadata } from "../lib/metadata";
import { shopPages, type ShopPage } from "../lib/shopPages";
import { StudioTeam } from "./Home";

export function ShopInformation({ page }: { page: ShopPage }) {
    const { data, isPending, isError, refetch } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
    });
    const shop = data?.shop;
    const about = page.field === "aboutText";
    useEffect(() => {
        setPageMetadata({
            title: page.title,
            description: page.description,
            canonicalUrl: location.origin + page.path,
        });
        window.scrollTo(0, 0);
    }, [page]);
    return (
        <div className="mx-auto max-w-5xl px-5 py-10 sm:py-16 wrap-anywhere">
            <p className="text-sm font-medium text-[#79253a]" dir="auto">
                {shop?.name || "Al-Falah Art"}
            </p>
            <h1 className="font-serif text-5xl font-semibold mt-2 mb-7">{page.title}</h1>
            {isPending ? (
                <p role="status">Loading…</p>
            ) : isError ? (
                <button className="secondary" onClick={() => void refetch()}>
                    Could not load this page. Retry
                </button>
            ) : (
                <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_16rem]">
                    <article className="space-y-5 leading-7 text-[#514740]">
                        {(shop?.[page.field] || page.copy).split(/\n\s*\n/).map((paragraph, i) => (
                            <p dir="auto" className="whitespace-pre-line" key={i}>
                                {paragraph}
                            </p>
                        ))}
                        {about && shop && <StudioTeam shop={shop} standalone />}
                        {about && (
                            <Link className="primary" to="/catalog">
                                Browse prints <ArrowRight size={16} />
                            </Link>
                        )}
                    </article>
                    <aside className="border-t border-stone-300 pt-5 text-sm space-y-3">
                        <h2 className="text-lg font-semibold">Contact the studio</h2>
                        {shop?.address && <p dir="auto">{shop.address}</p>}
                        {shop?.shopHours && <p dir="auto">{shop.shopHours}</p>}
                        {shop?.phone && (
                            <a className="block underline" href={"tel:" + shop.phone}>
                                {shop.phone}
                            </a>
                        )}
                        {shop?.email && (
                            <a className="block underline" href={"mailto:" + shop.email}>
                                {shop.email}
                            </a>
                        )}
                        {(shop?.grievanceOfficer || shop?.grievanceEmail) && (
                            <>
                                <h3 className="font-semibold pt-2">Grievance officer</h3>
                                {shop.grievanceOfficer && <p dir="auto">{shop.grievanceOfficer}</p>}
                                {shop.grievanceEmail && (
                                    <a className="block underline" href={"mailto:" + shop.grievanceEmail}>
                                        {shop.grievanceEmail}
                                    </a>
                                )}
                            </>
                        )}
                        <nav className="border-t mt-6 pt-3 grid" aria-label="Shop information">
                            {shopPages
                                .filter((p) => p !== page)
                                .map((p) => (
                                    <Link className="py-3 hover:underline" to={p.path} key={p.path}>
                                        {p.title}
                                    </Link>
                                ))}
                        </nav>
                    </aside>
                </div>
            )}
        </div>
    );
}
