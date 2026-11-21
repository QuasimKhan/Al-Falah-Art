import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import { ProductCard } from "../components/catalog/ProductCard";
import { getCategories, getProducts, getStorefrontContent } from "../lib/catalog";
import { useEffect } from "react";
import { setPageMetadata } from "../lib/metadata";

export const Home = () => {
    const products = useQuery({ queryKey: ["catalog-products"], queryFn: () => getProducts(), staleTime: 60_000 });
    const categories = useQuery({ queryKey: ["catalog-categories"], queryFn: getCategories, staleTime: 60_000 });
    const storefront = useQuery({ queryKey: ["storefront-content"], queryFn: getStorefrontContent, staleTime: 60_000 });
    useEffect(() => { setPageMetadata({ title: storefront.data?.hero?.title || "Custom Printing & Design", description: storefront.data?.hero?.summary || "Wedding invitations, posters and custom print design from Al-Falah Art." }); }, [storefront.data]);

    return (
        <div className="bg-[#fbf8f2] text-[#29231f]">
            {storefront.data?.banner && (
                <Link to="/offers" className="flex items-center justify-center gap-2 bg-[#7c2638] px-4 py-2 text-center text-sm font-medium text-[#fff9ef]">
                    <Sparkles className="h-4 w-4" /> {storefront.data.banner.text} {storefront.data.banner.couponCode && <span className="rounded bg-white/15 px-2 py-0.5">{storefront.data.banner.couponCode}</span>}
                </Link>
            )}
            <section className="relative isolate overflow-hidden border-b border-[#e9dfd3]">
                <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_78%_42%,rgba(181,143,102,.24),transparent_38%),linear-gradient(115deg,#fbf8f2_35%,#f1e8dc_100%)]" />
                <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.1fr_.9fr] lg:items-center lg:py-28">
                    <div>
                        <p className="mb-5 text-xs font-semibold uppercase tracking-[0.28em] text-[#8c624a]">Al-Falah Art · Print & design studio</p>
                        <h1 className="max-w-3xl font-serif text-5xl leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">{storefront.data?.hero?.title || <>Print with <span className="text-[#7c2638]">meaning.</span></>}</h1>
                        <p className="mt-6 max-w-xl text-base leading-7 text-[#6c6156] sm:text-lg">{storefront.data?.hero?.summary || "Wedding invitations, posters and everyday print, thoughtfully designed for the moments and businesses that matter."}</p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            <Link to="/catalog" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white transition hover:bg-[#64202f]">Explore the print catalog <ArrowRight className="h-4 w-4" /></Link>
                        </div>
                        <div className="mt-10 flex gap-8 border-t border-[#dfd4c7] pt-5 text-sm text-[#776a5d]">
                            <span><strong className="block font-serif text-xl text-[#332921]">3 languages</strong> English · Hindi · Urdu</span>
                            <span><strong className="block font-serif text-xl text-[#332921]">Made to order</strong> Designed around you</span>
                        </div>
                    </div>
                    <div className="relative mx-auto w-full max-w-lg">
                        <div className="absolute -inset-4 rotate-3 rounded-[2rem] border border-[#cbb89f]" />
                        <div className="relative flex min-h-[330px] flex-col justify-between overflow-hidden rounded-[1.6rem] bg-[#332721] p-7 text-[#f8eee0] shadow-2xl sm:min-h-[430px] sm:p-10">
                            <div className="absolute -right-16 -top-12 h-72 w-72 rounded-full border border-[#ba9a70]/50" />
                            <div className="absolute -right-4 -top-1 h-48 w-48 rounded-full border border-[#ba9a70]/40" />
                            <div className="relative text-xs uppercase tracking-[0.24em] text-[#d7ba8b]">Paper · ink · intention</div>
                            <div className="relative max-w-sm">
                                <p className="font-serif text-4xl leading-tight sm:text-5xl">A good impression begins before the first word.</p>
                                <p className="mt-5 max-w-xs text-sm leading-6 text-[#ded2c2]">From the first sketch to the finished print, we make every detail feel personal.</p>
                            </div>
                            <div className="relative flex items-center justify-between border-t border-white/15 pt-4 text-xs uppercase tracking-[0.18em] text-[#d7ba8b]"><span>Designed locally</span><span>01 / 03</span></div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
                <div className="flex flex-wrap items-end justify-between gap-5">
                    <div><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">Find your format</p><h2 className="mt-2 font-serif text-3xl sm:text-4xl">Print for every occasion</h2></div>
                    <Link to="/catalog" className="text-sm font-semibold text-[#7c2638] hover:underline">View all products →</Link>
                </div>
                {categories.isLoading ? <p className="py-12 text-[#766a5e]">Loading print categories…</p> : categories.data?.length ? (
                    <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {categories.data.map((category) => <Link key={category.id} to={`/catalog?category=${encodeURIComponent(category.slug)}`} className="rounded-xl border border-[#e5dace] bg-white px-5 py-5 transition hover:border-[#b98f71] hover:shadow-md"><h3 className="font-serif text-xl">{category.name}</h3><p className="mt-2 line-clamp-2 text-sm text-[#766a5e]">{category.description || "Explore designs, sizes and quantity pricing."}</p></Link>)}
                    </div>
                ) : <div className="mt-8 rounded-2xl border border-dashed border-[#d5c7b8] p-8 text-center text-sm text-[#766a5e]">Our print collection is being prepared. Contact the studio for a custom request.</div>}
            </section>

            <section className="bg-[#f1e9de]">
                <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
                    <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">Popular with our customers</p><h2 className="mt-2 font-serif text-3xl sm:text-4xl">Featured products</h2></div><Link to="/catalog" className="text-sm font-semibold text-[#7c2638] hover:underline">View all products →</Link></div>
                    {products.isError ? <p className="py-12 text-sm text-[#7c2638]">We couldn't load the catalog. Please try again shortly.</p> : products.isLoading ? <p className="py-12 text-[#766a5e]">Loading available products…</p> : products.data?.length ? <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{products.data.slice(0, 3).map((product) => <ProductCard key={product.id} product={product} />)}</div> : <div className="mt-8 rounded-2xl bg-[#fbf8f2] p-8 text-center text-sm text-[#766a5e]">No products are available just yet. Browse the print catalog or contact the studio.</div>}
                </div>
            </section>
            <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8"><div className="rounded-3xl bg-[#7c2638] px-6 py-10 text-center text-white sm:px-12 sm:py-14"><p className="text-xs uppercase tracking-[0.25em] text-[#e6c99c]">A personal print partner</p><h2 className="mx-auto mt-3 max-w-2xl font-serif text-3xl sm:text-4xl">Have something special in mind?</h2><p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-white/80">Share your idea, language and quantity. We’ll help you shape it into a print-ready design.</p><Link to="/enquiry" className="mt-6 inline-flex h-11 items-center rounded-full bg-[#f8eee0] px-6 text-sm font-semibold text-[#622031] hover:bg-white">Request a quote</Link></div></section>
        </div>
    );
};
