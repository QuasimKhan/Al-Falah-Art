import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { TicketPercent } from "lucide-react";
import { formatRupees, getStorefrontContent } from "../lib/catalog";
import { offerSummary } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

export function Offers() {
    const { data, isLoading, isError } = useQuery({ queryKey: ["storefront-content"], queryFn: getStorefrontContent });
    const activeOffers = data?.offers ?? [];
    useEffect(() => { setPageMetadata({ title: "Current offers", description: "Active Al-Falah Art print promotions and coupon offers." }); }, []);

    return (
        <main className="min-h-[65vh] bg-[#fbf8f2] text-[#29231f]">
            <section className="bg-[#332721] text-[#f8eee0]"><div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20"><p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#d7ba8b]">Offers from the studio</p><h1 className="mt-3 max-w-2xl font-serif text-4xl sm:text-6xl">A little something for your next print.</h1><p className="mt-4 max-w-xl text-sm leading-6 text-[#ded2c2]">Current codes and seasonal offers from Al-Falah Art.</p></div></section>
            <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
                {data?.banner && <div className="mb-8 rounded-2xl border border-[#d6c4aa] bg-[#f3eadc] p-5 sm:p-7"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8c624a]">Studio banner</p><p className="mt-2 font-serif text-2xl">{data.banner.text}</p>{data.banner.couponCode && <p className="mt-2 text-sm text-[#65574a]">Use code <strong className="text-[#7c2638]">{data.banner.couponCode}</strong> at checkout.</p>}</div>}
                {isLoading ? <p className="py-12 text-[#766a5e]">Loading current offers…</p> : isError ? <p className="py-12 text-[#7c2638]">Offers are unavailable right now. Please check back soon.</p> : activeOffers.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{activeOffers.map((offer) => <article key={offer.code} className="rounded-2xl border border-[#e5dace] bg-white p-6"><TicketPercent className="h-6 w-6 text-[#7c2638]" /><p className="mt-4 font-serif text-2xl">{offerSummary(offer).split(" · ")[1]}</p><p className="mt-2 text-sm text-[#766a5e]">Code <strong className="text-[#332921]">{offer.code}</strong>{offer.minimumSubtotalPaise ? ` · minimum ${formatRupees(offer.minimumSubtotalPaise)}` : ""}</p><p className="mt-3 text-xs text-[#8a7d70]">Valid through {new Date(offer.validUntil).toLocaleDateString("en-IN")}</p></article>)}</div> : <div className="rounded-2xl border border-dashed border-[#d5c7b8] p-10 text-center"><p className="font-serif text-2xl">No active offers right now</p><p className="mt-2 text-sm text-[#766a5e]">Browse the catalog and ask us about current quantity pricing.</p></div>}
                <Link to="/catalog" className="mt-8 inline-flex rounded-full bg-[#7c2638] px-6 py-3 text-sm font-semibold text-white hover:bg-[#64202f]">Explore print options</Link>
            </section>
        </main>
    );
}
