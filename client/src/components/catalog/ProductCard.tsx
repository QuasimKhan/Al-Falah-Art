import { startingPrint } from "../../lib/catalogPresentation";
import { useLanguage, useWords } from "../../lib/studio";
import { ChevronRight } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { formatRupees, type CatalogProduct } from "../../lib/catalog";
import { ProductImage } from "./ProductImage";

export function ProductCard({ product }: { product: CatalogProduct }) {
    const { locale } = useLanguage();
    const t = useWords();
    const [params] = useSearchParams();
    const sizes = product.printVariants ?? [];
    const first = startingPrint(product)?.tier;
    const name = product.localizedName?.[locale] || product.name;
    const category = product.category.localizedName?.[locale] || product.category.name;
    const area = sizes.length > 0 && product.customSizing?.method === "area";
    return (
        <article className="print-card">
            <Link
                to={`/products/${encodeURIComponent(product.slug)}${params.get("intent") === "custom" ? "?intent=custom" : ""}`}
            >
                <div className="print-card-photo">
                    <ProductImage
                        src={product.imageUrl || product.gallery?.[0]}
                        alt={name}
                        illustration={product.name + " " + product.category.name}
                        className="h-full w-full"
                    />
                </div>
                <div className="print-card-copy">
                    <small>{category}</small>
                    <h3 dir="auto">{name}</h3>
                    <p dir="auto" className="line-clamp-2">
                        {product.sizeLabel ||
                            product.localizedDescription?.[locale] ||
                            product.description ||
                            t("Made to order", "ऑर्डर पर तैयार", "آرڈر پر تیار")}
                    </p>
                    <div className="print-card-price">
                        {first ? (
                            <div>
                                <strong>{formatRupees(first.unitPricePaise)}</strong>{" "}
                                {area ? "/ sq ft" : t("each", "प्रति नग", "فی عدد")}
                                <small>
                                    {first.minQty}
                                    {first.maxQty ? "–" + first.maxQty : "+"} {t("pcs", "प्रतियाँ", "عدد")}
                                </small>
                            </div>
                        ) : (
                            <strong>{t("Unavailable", "अनुपलब्ध", "دستیاب نہیں")}</strong>
                        )}
                        <ChevronRight size={17} className="shrink-0 rtl:rotate-180" />
                    </div>
                </div>
            </Link>
        </article>
    );
}
