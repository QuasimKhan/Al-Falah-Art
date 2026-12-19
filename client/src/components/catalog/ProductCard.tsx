import { useLanguage, useWords } from "../../lib/studio";
import { ArrowUpRight } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { formatRupees, type CatalogProduct } from "../../lib/catalog";
import { ProductImage } from "./ProductImage";

export function ProductCard({ product }: { product: CatalogProduct }) {
    const { locale } = useLanguage();
    const t = useWords();
    const [params] = useSearchParams();
    const sizes = product.printVariants ?? [];
    const first = [...(sizes.length ? sizes.flatMap((v) => v.tiers) : product.pricingSlabs)].sort(
        (a, b) => a.minQty - b.minQty,
    )[0];
    return (
        <article className="group min-w-0 wrap-anywhere overflow-hidden rounded-2xl border border-[#e7ded2] bg-white transition hover:-translate-y-1 hover:shadow-xl hover:shadow-[#392c22]/10">
            <Link
                to={`/products/${encodeURIComponent(product.slug)}${params.get("intent") === "custom" ? "?intent=custom" : ""}`}
                className="block"
            >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#eee5d9]">
                    {product.imageUrl ? (
                        <ProductImage
                            src={product.imageUrl}
                            alt={product.name}
                            className="h-full w-full transition duration-500 group-hover:scale-[1.03]"
                        />
                    ) : (
                        <div className="flex h-full flex-col justify-between bg-gradient-to-br from-[#e7d8c6] via-[#f2e9dc] to-[#c6a98c] p-5">
                            <span className="text-xs uppercase tracking-[0.25em] text-[#7c2638]">
                                Al-Falah print studio
                            </span>
                            <span className="font-serif text-lg sm:text-3xl text-[#45352b]">
                                {product.category.localizedName?.[locale] || product.category.name}
                            </span>
                        </div>
                    )}
                    <span className="hidden sm:block absolute left-3 top-3 rounded-full bg-[#fbf8f2]/95 px-3 py-1 text-xs font-medium text-[#675b4f]">
                        {product.category.localizedName?.[locale] || product.category.name}
                    </span>
                </div>
                <div className="p-3 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h3 className="font-serif text-xl text-[#29231f]">
                                {product.localizedName?.[locale] || product.name}
                            </h3>
                            <p className="mt-1 text-sm text-[#766a5e]">
                                {product.sizeLabel ||
                                    product.localizedDescription?.[locale] ||
                                    product.description ||
                                    t("Made to order", "ऑर्डर पर तैयार", "آرڈر پر تیار")}
                            </p>
                        </div>
                        <ArrowUpRight className="mt-1 h-5 w-5 shrink-0 text-[#8a3344] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                    {first && (
                        <p className="mt-4 text-sm font-semibold text-[#7c2638]">
                            {formatRupees(first.unitPricePaise)}{" "}
                            {sizes.length && product.customSizing?.method === "area" ? "per sq ft" : "each"} ·{" "}
                            {first.minQty}
                            {first.maxQty ? "–" + first.maxQty : "+"} pcs
                        </p>
                    )}
                </div>
            </Link>
        </article>
    );
}
