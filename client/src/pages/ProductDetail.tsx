import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, PackageCheck } from "lucide-react";
import { getProduct, formatRupees } from "../lib/catalog";
import { productOrderHref } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";
import { ProductImage } from "../components/catalog/ProductImage";

export function ProductDetail() {
    const { slug = "" } = useParams();
    const { data: product, isLoading, isError } = useQuery({ queryKey: ["catalog-product", slug], queryFn: () => getProduct(slug), enabled: Boolean(slug) });
    useEffect(() => { if (product) setPageMetadata(product.metadata); }, [product]);

    if (isLoading) return <div className="min-h-[60vh] bg-[#fbf8f2] px-5 py-20 text-center text-[#766a5e]">Loading product details…</div>;
    if (isError || !product) return <div className="min-h-[60vh] bg-[#fbf8f2] px-5 py-20 text-center"><p className="font-serif text-3xl">This print option isn’t available</p><p className="mt-2 text-sm text-[#766a5e]">It may be hidden or no longer listed.</p><Link className="mt-5 inline-flex text-sm font-semibold text-[#7c2638]" to="/catalog">Back to the catalog</Link></div>;

    return (
        <main className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f]">
            <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
                <Link to="/catalog" className="inline-flex items-center gap-2 text-sm font-medium text-[#766a5e] hover:text-[#7c2638]"><ArrowLeft className="h-4 w-4" /> All print</Link>
                <div className="mt-7 grid gap-10 lg:grid-cols-[1.05fr_.95fr] lg:items-start">
                    <div className="overflow-hidden rounded-3xl border border-[#e5dace] bg-[#eee5d9]">
                        {product.imageUrl ? <ProductImage src={product.imageUrl} alt={product.name} className="aspect-[4/3] w-full" /> : <div className="flex aspect-[4/3] flex-col justify-between bg-gradient-to-br from-[#e7d8c6] via-[#f2e9dc] to-[#c6a98c] p-8"><span className="text-xs uppercase tracking-[0.25em] text-[#7c2638]">{product.category.name}</span><span className="font-serif text-4xl text-[#45352b]">Made for your moment</span></div>}
                    </div>
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">{product.category.name}</p>
                        <h1 className="mt-2 font-serif text-4xl sm:text-5xl">{product.name}</h1>
                        {product.sizeLabel && <p className="mt-4 inline-flex rounded-full bg-[#efe5d8] px-4 py-2 text-sm text-[#5f5145]">{product.sizeLabel}</p>}
                        <p className="mt-5 leading-7 text-[#6c6156]">{product.description || "Made to order by Al-Falah Art, with your choice of text, language and finish."}</p>
                        <div className="mt-8 rounded-2xl border border-[#e5dace] bg-white p-5 sm:p-6">
                            <div className="flex items-center gap-2"><PackageCheck className="h-5 w-5 text-[#7c2638]" /><h2 className="font-serif text-xl">Quantity pricing</h2></div>
                            <ul className="mt-4 divide-y divide-[#eee6dc]">
                                {product.pricingSlabs.map((slab) => <li key={`${slab.minQty}-${slab.maxQty}`} className="flex items-center justify-between gap-4 py-3 text-sm"><span className="text-[#625950]">{slab.minQty}{slab.maxQty ? `–${slab.maxQty}` : "+"} pieces</span><strong className="text-[#332921]">{formatRupees(slab.unitPricePaise)} <span className="font-normal text-[#8a7d70]">each</span></strong></li>)}
                            </ul>
                            <p className="mt-3 text-xs text-[#8a7d70]">Final pricing is confirmed from the chosen quantity and options.</p>
                        </div>
                        <Link to={productOrderHref(product.id)} className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white transition hover:bg-[#64202f] sm:w-auto">Choose this print <Check className="h-4 w-4" /></Link>
                    </div>
                </div>
            </div>
        </main>
    );
}
