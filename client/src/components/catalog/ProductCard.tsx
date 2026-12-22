import { useRef, useState } from "react";
import { startingPrint } from "../../lib/catalogPresentation";
import { useLanguage, useWords } from "../../lib/studio";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { formatRupees, type CatalogProduct } from "../../lib/catalog";
import { ProductImage } from "./ProductImage";

function CardPhotoSlider({
    photos,
    alt,
    illustration,
}: {
    photos: string[];
    alt: string;
    illustration: string;
}) {
    const [index, setIndex] = useState(0);
    const trackRef = useRef<HTMLDivElement>(null);

    if (photos.length <= 1) {
        return (
            <ProductImage
                src={photos[0]}
                alt={alt}
                illustration={illustration}
                className="h-full w-full"
            />
        );
    }

    const goTo = (
        nextIndex: number,
        e: React.MouseEvent<HTMLButtonElement>,
    ) => {
        e.preventDefault();
        e.stopPropagation();
        const clamped = (nextIndex + photos.length) % photos.length;
        setIndex(clamped);
        const el = trackRef.current;
        if (el) {
            el.scrollTo({ left: el.clientWidth * clamped, behavior: "smooth" });
        }
    };

    const handleScroll = () => {
        const el = trackRef.current;
        if (!el || !el.clientWidth) return;
        const active = Math.round(el.scrollLeft / el.clientWidth);
        if (active !== index) setIndex(active);
    };

    return (
        <div className="group/slider relative h-full w-full overflow-hidden">
            <div
                ref={trackRef}
                onScroll={handleScroll}
                className="flex h-full w-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {photos.map((src, i) => (
                    <div
                        key={`${src}-${i}`}
                        className="h-full w-full shrink-0 snap-center"
                    >
                        <ProductImage
                            src={src}
                            alt={i === 0 ? alt : `${alt} - ${i + 1}`}
                            illustration={illustration}
                            className="h-full w-full"
                        />
                    </div>
                ))}
            </div>

            <button
                type="button"
                aria-label="Previous photo"
                onClick={(e) => goTo(index - 1, e)}
                className="absolute start-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#33231e] opacity-90 shadow-sm backdrop-blur transition hover:bg-white md:opacity-0 md:group-hover/slider:opacity-100"
            >
                <ChevronLeft size={16} className="rtl:rotate-180" />
            </button>

            <button
                type="button"
                aria-label="Next photo"
                onClick={(e) => goTo(index + 1, e)}
                className="absolute end-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#33231e] opacity-90 shadow-sm backdrop-blur transition hover:bg-white md:opacity-0 md:group-hover/slider:opacity-100"
            >
                <ChevronRight size={16} className="rtl:rotate-180" />
            </button>

            <div className="absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/35 px-2 py-1 backdrop-blur-sm">
                {photos.map((_, i) => (
                    <button
                        key={i}
                        type="button"
                        aria-label={`View photo ${i + 1}`}
                        onClick={(e) => goTo(i, e)}
                        className={`h-1.5 rounded-full transition-all ${
                            i === index
                                ? "w-4 bg-white"
                                : "w-1.5 bg-white/60 hover:bg-white/90"
                        }`}
                    />
                ))}
            </div>
        </div>
    );
}

export function ProductCard({ product }: { product: CatalogProduct }) {
    const { locale } = useLanguage();
    const t = useWords();
    const [params] = useSearchParams();
    const sizes = product.printVariants ?? [];
    const first = startingPrint(product)?.tier;
    const name = product.localizedName?.[locale] || product.name;
    const category =
        product.category.localizedName?.[locale] || product.category.name;
    const area = sizes.length > 0 && product.customSizing?.method === "area";

    const photos = Array.from(
        new Set(
            [product.imageUrl, ...(product.gallery ?? [])].filter(
                (src): src is string => Boolean(src),
            ),
        ),
    );

    return (
        <article className="print-card">
            <Link
                to={`/products/${encodeURIComponent(product.slug)}${params.get("intent") === "custom" ? "?intent=custom" : ""}`}
            >
                <div className="print-card-photo">
                    <CardPhotoSlider
                        photos={photos}
                        alt={name}
                        illustration={
                            product.name + " " + product.category.name
                        }
                    />
                </div>
                <div className="print-card-copy">
                    <small>{category}</small>
                    <h3 dir="auto">{name}</h3>
                    <p dir="auto" className="line-clamp-2">
                        {product.sizeLabel ||
                            product.localizedDescription?.[locale] ||
                            product.description ||
                            t(
                                "Made to order",
                                "ऑर्डर पर तैयार",
                                "آرڈر پر تیار",
                            )}
                    </p>
                    <div className="print-card-price">
                        {first ? (
                            <div>
                                <strong>
                                    {formatRupees(first.unitPricePaise)}
                                </strong>{" "}
                                {area
                                    ? "/ sq ft"
                                    : t("each", "प्रति नग", "فی عدد")}
                                <small>
                                    {first.minQty}
                                    {first.maxQty
                                        ? "–" + first.maxQty
                                        : "+"}{" "}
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
