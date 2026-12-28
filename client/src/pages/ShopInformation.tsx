import { useLabels } from "../lib/labels";
import { callLink } from "../lib/whatsapp";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { getStorefrontContent } from "../lib/catalog";
import { setPageMetadata } from "../lib/metadata";
import { shopPages, type ShopPage } from "../lib/shopPages";
import { StudioTeam } from "./Home";

export function ShopInformation({ page }: { page: ShopPage }) {
    const tr = useLabels();
    const { data, isPending, isError, refetch } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
    });
    const shop = data?.shop;
    const call = callLink(shop?.phone);
    const about = page.field === "aboutText";
    useEffect(() => {
        setPageMetadata({
            title: tr(page.title),
            description: page.description,
            canonicalUrl: location.origin + page.path,
        });
        window.scrollTo(0, 0);
    }, [page, tr]);
    return (
        <div className="mx-auto max-w-5xl px-5 py-10 sm:py-16 wrap-anywhere">
            <p className="text-sm font-medium text-[#79253a]" dir="auto">
                {shop?.name || "Al-Falah Art"}
            </p>
            <h1 className="font-serif text-5xl font-semibold mt-2 mb-7">{tr(page.title)}</h1>
            {isPending ? (
                <p role="status">{tr("Loading…")}</p>
            ) : isError ? (
                <button className="secondary" onClick={() => void refetch()}>
                    {tr("Could not load this page. Retry")} </button>
            ) : (
                <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_16rem]">
                    <article className="space-y-5 leading-7 text-[#514740]">
                        {(shop?.[page.field] || page.copy).split(/\n\s*\n/).map((paragraph, i) => (
                            <p dir="auto" lang={/\p{Script=Devanagari}/u.test(paragraph) ? "hi" :
                                /\p{Script=Arabic}/u.test(paragraph) ? "ur" : "en"} className="whitespace-pre-line" key={i}>
                                {paragraph}
                            </p>
                        ))}
                        {about && shop && <StudioTeam shop={shop} standalone />}
                        {about && (
                            <Link className="primary" to="/catalog">
                                {tr("Browse prints")} <ArrowRight className="rtl:rotate-180" size={16} />
                            </Link>
                        )}
                    </article>
                    <aside className="border-t border-stone-300 pt-5 text-sm space-y-3">
                        <h2 className="text-lg font-semibold">{tr("Contact the studio")}</h2>
                        {shop?.address && <p dir="auto">{shop.address}</p>}
                        {shop?.shopHours && <p dir="auto">{shop.shopHours}</p>}
                        {call && (
                            <a className="block underline" href={call}>
                                <bdi dir="ltr">{shop?.phone}</bdi>
                            </a>
                        )}
                        {shop?.email && (
                            <a className="block underline" href={"mailto:" + shop.email}>
                                <bdi>{shop.email}</bdi>
                            </a>
                        )}
                        {(shop?.grievanceOfficer || shop?.grievanceEmail) && (
                            <>
                                <h3 className="font-semibold pt-2">{tr("Grievance officer")}</h3>
                                {shop.grievanceOfficer && <p dir="auto">{shop.grievanceOfficer}</p>}
                                {shop.grievanceEmail && (
                                    <a className="block underline" href={"mailto:" + shop.grievanceEmail}>
                                        <bdi>{shop.grievanceEmail}</bdi>
                                    </a>
                                )}
                            </>
                        )}
                        <nav className="border-t mt-6 pt-3 grid" aria-label={tr("Shop information")}>
                            {shopPages
                                .filter((p) => p !== page)
                                .map((p) => (
                                    <Link className="py-3 hover:underline" to={p.path} key={p.path}>
                                        {tr(p.title)}
                                    </Link>
                                ))}
                        </nav>
                    </aside>
                </div>
            )}
        </div>
    );
}
