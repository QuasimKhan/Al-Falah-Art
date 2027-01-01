import {Saving} from '../checkout/PriceDetails';
import { localized } from "../../lib/labels";
import { catalogLink } from "../../../../shared/returnPath.mjs";
import { CardPhotoSlider } from "./CardPhotoSlider";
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
    const name = localized(product.localizedName, product.name, locale);
    const category =
        localized(product.category.localizedName, product.category.name, locale);
    const area = sizes.length > 0 && product.customSizing?.method === "area";

    const photos = Array.from(
        new Set(
            [product.imageUrl, ...(product.gallery ?? [])].filter(
                (src): src is string => Boolean(src),
            ),
        ),
    );

    const illustration = product.name + " " + product.category.name;
    return (
        <article className="print-card">
            {photos.length > 1 && <div className="print-card-photo">
                <CardPhotoSlider key={photos.join("\n")} photos={photos} alt={name} illustration={illustration} />
            </div>}
            <Link
                to={catalogLink(params, product.slug || product.id)}
                state={{ catalog: catalogLink(params) }}
            >
                {photos.length <= 1 && <div className="print-card-photo">
                    <ProductImage src={photos[0]} alt={name} illustration={illustration} className="h-full w-full" />
                </div>}
                <div className="print-card-copy">
                    <small dir="auto">{category} {product.fulfillmentType==='READY_TO_SHIP'&&t('· Ready to ship','· भेजने के लिए तैयार','· ترسیل کے لیے تیار')}</small>
                    {!!product.ratingCount&&<small>★ {product.ratingAvg?.toFixed(1)} ({product.ratingCount})</small>}
                    <h3 dir="auto" className="card-title line-clamp-2">{name}</h3>
                    <p dir="auto" className="line-clamp-2">
                        {product.sizeLabel ||
                            localized(product.localizedDescription, product.description, locale) ||
                            (product.fulfillmentType==="READY_TO_SHIP"?t("Ready to ship","भेजने को तैयार","ترسیل کے لیے تیار"):t(
                                "Made to order",
                                "ऑर्डर पर तैयार",
                                "آرڈر پر تیار",
                            ))}
                    </p>
                    <div className="print-card-price">
                        {first ? (
                            <div>
                                <strong className="amount">{formatRupees(first.unitPricePaise)}</strong>{" "}
                                {area
                                    ? t("/ sq ft", "/ वर्ग फ़ुट", "/ مربع فٹ")
                                    : t("each", "प्रति नग", "فی عدد")}
                                {!area&&<Saving price={first.unitPricePaise} before={product.compareAtPaise} label={product.offerLabel}/>}
                                <small>
                                    <bdi dir="ltr">{first.minQty}
                                    {first.maxQty
                                        ? "–" + first.maxQty
                                        : "+"}</bdi>{" "}
                                    {t("pcs", "प्रतियाँ", "عدد")}
                                </small>
                            </div>
                        ) : (
                            <strong>
                                {t("Unavailable", "अनुपलब्ध", "دستیاب نہیں")}
                            </strong>
                        )}
                        <ChevronRight
                            size={17}
                            className="shrink-0 rtl:rotate-180"
                        />
                    </div>
                </div>
            </Link>
        </article>
    );
}
