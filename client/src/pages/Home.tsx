import { localized } from "../lib/labels";
import { callLink } from "../lib/whatsapp";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
    ArrowRight,
    ArrowUpRight,
    ChevronRight,
    FileCheck2,
    Languages,
    MapPin,
    PackageCheck,
    Phone,
    Search,
    Store,
    Truck,
    Upload,
} from "lucide-react";
import {
    getProducts,
    getCategories,
    getRecentProducts,
    getStorefrontContent,
    type StorefrontContent,
} from "../lib/catalog";
import { setPageMetadata } from "../lib/metadata";
import { recentProducts, useWords, useLanguage } from "../lib/studio";
import { PrintIllustration } from "../components/catalog/PrintIllustration";
import { ProductCard } from "../components/catalog/ProductCard";
import { StudioMark } from "../components/layout/StudioMark";
import invitation from "../assets/invitation.webp";
import invitationCover from "../assets/invitation-portrait-768.webp";
import heroPortrait from "../assets/hero-invitation-1536.webp";
import mobileHeroPortrait from "../assets/hero-invitation-768.webp";

import stationery from "../assets/print-stationery-768.webp";
import largeStationery from "../assets/print-stationery-1536.webp";
import "./Home.css";

const customPrint = "/catalog?intent=custom";

function RecentlyViewed() {
    const t = useWords();
    const ids = recentProducts();
    const history = useQuery({
        queryKey: ["catalog-products", "recent", ids],
        queryFn: () => getRecentProducts(ids),
        enabled: ids.length > 0,
    });
    if (!history.data?.length) return null;
    return (
        <section className="print-section">
            <h2>
                {t(
                    "Recently viewed",
                    "हाल में देखे गए",
                    "حال ہی میں دیکھے گئے",
                )}
            </h2>
            <div className="product-grid">
                {history.data.map((product) => (
                    <ProductCard key={product.id} product={product} />
                ))}
            </div>
        </section>
    );
}

function Hero({ hero }: { hero: StorefrontContent["hero"] }) {
    const t = useWords();
    const [failed, setFailed] = useState("");
    const customImage = hero?.imageUrl !== failed ? hero?.imageUrl : undefined;
    return (
        <>
            <section className="studio-hero" aria-labelledby="hero-title">
                <div
                    className={
                        customImage ? "hero-photo" : "hero-photo hero-portrait"
                    }
                >
                    <img
                        fetchPriority="high"
                        src={customImage || mobileHeroPortrait}
                        srcSet={
                            customImage
                                ? undefined
                                : mobileHeroPortrait +
                                  " 768w, " +
                                  heroPortrait +
                                  " 1536w"
                        }
                        ref={(image) => {
                            // A server-rendered image can fail before React attaches the error handler.
                            if (
                                customImage &&
                                image?.complete &&
                                !image.naturalWidth
                            )
                                setFailed(customImage);
                        }}
                        onError={() => setFailed(customImage || "")}
                        sizes="(min-width: 1673px) 970px, (min-width: 800px) 58vw, 100vw"
                        alt={
                            customImage
                                ? ""
                                : t(
                                      "A man holding an ivory wedding invitation and a burgundy envelope with gold detailing",
                                      "एक व्यक्ति सुनहरी सजावट वाला शादी का कार्ड और गहरा लाल लिफ़ाफ़ा दिखाते हुए",
                                      "ایک شخص سنہری نقش و نگار والا شادی کا کارڈ اور گہرا سرخ لفافہ دکھاتے ہوئے",
                                  )
                        }
                        width="1536"
                        height="1024"
                    />
                </div>
                <div className="hero-inner">
                    <div className="hero-copy">
                        <p className="print-kicker">
                            {t(
                                "Invitations & stationery",
                                "निमंत्रण और स्टेशनरी",
                                "دعوت نامے اور اسٹیشنری",
                            )}
                        </p>
                        <h1
                            id="hero-title"
                            dir="auto"
                            className={
                                hero?.title ? "custom-headline" : undefined
                            }
                        >
                            {hero?.title || (
                                <>
                                    {t(
                                        "Wedding cards",
                                        "शादी के कार्ड",
                                        "شادی کے کارڈ",
                                    )}{" "}
                                    <em>
                                        {t(
                                            "& custom prints.",
                                            "और कस्टम प्रिंट।",
                                            "اور کسٹم پرنٹس۔",
                                        )}
                                    </em>
                                </>
                            )}
                        </h1>
                        <p className="hero-intro" dir="auto">
                            {hero?.summary ||
                                t(
                                    "Choose a design or upload your own. Check the price and delivery date before you order.",
                                    "डिज़ाइन चुनें या अपना अपलोड करें। ऑर्डर करने से पहले कीमत और डिलीवरी की तारीख देखें।",
                                    "ڈیزائن منتخب کریں یا اپنا اپ لوڈ کریں۔ آرڈر دینے سے پہلے قیمت اور ترسیل کی تاریخ دیکھیں۔",
                                )}
                        </p>
                        <div className="hero-actions">
                            <Link to="/catalog" className="primary">
                                {t(
                                    "Browse designs",
                                    "डिज़ाइन देखें",
                                    "ڈیزائن دیکھیں",
                                )}{" "}
                                <ArrowRight className="flow-arrow" size={17} />
                            </Link>
                            <Link to={customPrint} className="secondary">
                                <Upload size={17} />
                                {t(
                                    "Print your own",
                                    "अपना प्रिंट करें",
                                    "اپنا پرنٹ کریں",
                                )}
                            </Link>
                        </div>
                    </div>
                </div>
            </section>
            <div className="service-band">
                <ul className="service-list">
                    <li>
                        <Languages />
                        {t(
                            "English, Hindi & Urdu",
                            "अंग्रेज़ी, हिन्दी और उर्दू",
                            "انگریزی، ہندی اور اردو",
                        )}
                    </li>
                    <li>
                        <FileCheck2 />
                        {t(
                            "Proof before printing",
                            "छपाई से पहले प्रूफ़",
                            "چھپائی سے پہلے پروف",
                        )}
                    </li>
                    <li>
                        <Store />
                        {t(
                            "Free shop pickup",
                            "दुकान से मुफ़्त पिकअप",
                            "دکان سے مفت وصولی",
                        )}
                    </li>
                    <li>
                        <Truck />
                        {t("Home delivery", "होम डिलीवरी", "گھر پر ترسیل")}
                    </li>
                </ul>
            </div>
        </>
    );
}

function CollectionCover({ src, name }: { src?: string; name: string }) {
    const [broken, setBroken] = useState("");
    if (!src || src === broken) return <PrintIllustration name={name} />;
    return (
        <img
            src={src}
            loading="lazy"
            alt=""
            width="768"
            height="512"
            onError={() => setBroken(src)}
        />
    );
}

function Collections() {
    const { locale } = useLanguage();
    const t = useWords();
    const categories = useQuery({
        queryKey: ["catalog-categories"],
        queryFn: getCategories,
    });
    const products = useQuery({
        queryKey: ["catalog-products"],
        queryFn: () => getProducts(),
    });
    const collections = categories.data?.slice(0, 7) ?? [];
    return (
        <>
            <section className="print-section" id="collections">
                <div className="collection-heading">
                    <h2>
                        {t(
                            "Shop by category",
                            "श्रेणी के अनुसार चुनें",
                            "قسم کے مطابق خریدیں",
                        )}
                    </h2>
                    <form
                        className="studio-search"
                        role="search"
                        action="/catalog"
                    >
                        <Search size={18} />
                        <input
                            name="q"
                            type="search"
                            dir="auto"
                            maxLength={120}
                            aria-label={t(
                                "Search the catalog",
                                "कैटलॉग में खोजें",
                                "کیٹلاگ میں تلاش کریں",
                            )}
                            placeholder={t(
                                "Search cards, posters, stamps…",
                                "कार्ड, पोस्टर, स्टैम्प खोजें…",
                                "کارڈ، پوسٹر، مہریں تلاش کریں…",
                            )}
                        />
                        <button aria-label={t("Search", "खोजें", "تلاش کریں")}>
                            <ArrowRight size={18} className="flow-arrow" />
                        </button>
                    </form>
                    <Link to="/catalog" className="print-text-link">
                        {t("View all", "सभी देखें", "سب دیکھیں")}{" "}
                        <ArrowUpRight size={17} />
                    </Link>
                </div>
                {categories.isLoading ? (
                    <p role="status">
                        {t(
                            "Loading prints…",
                            "प्रिंट लोड हो रहे हैं…",
                            "پرنٹس لوڈ ہو رہے ہیں…",
                        )}
                    </p>
                ) : categories.isError ? (
                    <button
                        className="secondary"
                        onClick={() => void categories.refetch()}
                    >
                        {t(
                            "Reload categories",
                            "श्रेणियाँ फिर लोड करें",
                            "اقسام دوبارہ لوڈ کریں",
                        )}
                    </button>
                ) : collections.length ? (
                    <div
                        className="category-showcase"
                        data-count={collections.length + 1}
                    >
                        {collections.map((category) => {
                            const wedding =
                                category.briefType === "Wedding Card" ||
                                /wedding|invitation|shadi/.test(category.slug);
                            const item = products.data?.find(
                                (p) =>
                                    p.category.id === category.id && p.imageUrl,
                            );
                            return (
                                <Link
                                    key={category.id}
                                    to={
                                        "/catalog?category=" +
                                        encodeURIComponent(category.slug)
                                    }
                                >
                                    <div className="collection-photo">
                                        <CollectionCover
                                            src={
                                                category.imageUrl ||
                                                item?.imageUrl ||
                                                (wedding
                                                    ? invitationCover
                                                    : undefined)
                                            }
                                            name={
                                                category.name +
                                                " " +
                                                category.slug
                                            }
                                        />
                                    </div>
                                    <strong>
                                        <bdi>
                                            {localized(category.localizedName, category.name, locale)}
                                        </bdi>
                                        <ArrowUpRight />
                                    </strong>
                                </Link>
                            );
                        })}
                        <Link to={customPrint}>
                            <div className="collection-photo">
                                <img
                                    src={stationery}
                                    srcSet={
                                        stationery +
                                        " 768w, " +
                                        largeStationery +
                                        " 1536w"
                                    }
                                    sizes="(min-width: 1200px) 600px, 50vw"
                                    width="768"
                                    height="512"
                                    alt=""
                                    loading="lazy"
                                />
                            </div>
                            <strong>
                                {t(
                                    "Custom printing",
                                    "कस्टम प्रिंटिंग",
                                    "کسٹم پرنٹنگ",
                                )}
                                <ArrowUpRight />
                            </strong>
                        </Link>
                    </div>
                ) : (
                    <p>
                        {t(
                            "The collection is being updated. Please check back soon.",
                            "कैटलॉग अपडेट हो रहा है। कृपया कुछ देर बाद लौटें।",
                            "کیٹلاگ اپ ڈیٹ ہو رہا ہے۔ براہ کرم تھوڑی دیر بعد دوبارہ دیکھیں۔",
                        )}
                    </p>
                )}
            </section>
            {products.data?.length ? (
                <section className="print-section">
                    <h2>{t("Featured prints", "खास प्रिंट", "منتخب پرنٹس")}</h2>
                    <div className="product-grid">
                        {products.data.slice(0, 4).map((item) => (
                            <ProductCard key={item.id} product={item} />
                        ))}
                    </div>
                </section>
            ) : products.isError ? (
                <button
                    type="button"
                    className="secondary"
                    onClick={() => void products.refetch()}
                >
                    {t("Reload prints", "फिर लोड करें", "دوبارہ لوڈ کریں")}
                </button>
            ) : null}
        </>
    );
}

export function StudioTeam({
    shop,
    standalone = false,
}: {
    standalone?: boolean;
    shop: NonNullable<StorefrontContent["shop"]>;
}) {
    const t = useWords();
    const [failed, setFailed] = useState("");
    const showPortrait =
        shop.managerPhotoUrl && shop.managerPhotoUrl !== failed;
    const years = shop.ownerExperienceYears;
    const hasExperience = years != null && years > 0;
    const phone = callLink(shop.phone);
    // A portrait does not introduce a second person. Only an explicit role
    // can make the owner a founder or label someone as the manager.
    const manager = Boolean(shop.managerName?.trim());
    const owner = Boolean(shop.ownerName?.trim());
    const editor = Boolean(shop.editorName?.trim());
    const people = [manager, owner, editor].filter(Boolean).length;
    const hasTeam = people > 0 || hasExperience || Boolean(shop.managerPhotoUrl?.trim());
    const portraitName = manager ? shop.managerName : owner && people === 1 ? shop.ownerName : undefined;
    const introduction = people > 1 ? t("Meet the team", "हमारी टीम से मिलें", "ہماری ٹیم سے ملیں")
        : owner && shop.ownerIsFounder ? t("Meet the founder", "संस्थापक से मिलें", "بانی سے ملیں")
        : owner ? t("Meet the owner", "मालिक से मिलें", "مالک سے ملیں")
        : manager ? t("Meet the manager", "मैनेजर से मिलें", "مینیجر سے ملیں")
        : editor ? t("Meet the editor", "संपादक से मिलें", "مدیر سے ملیں")
        : hasTeam ? t("Our studio", "हमारा स्टूडियो", "ہمارا اسٹوڈیو")
        : t("Visit the studio", "हमारी दुकान", "ہماری دکان");
    if (!hasTeam && (standalone || (!phone && !shop.address))) return null;
    return (
        <section
            className="print-section studio-team"
            aria-labelledby="our-studio"
        >
            <div className="team-details">
                {!standalone && (
                    <p className="print-kicker">
                        <bdi>{shop.name || "Al-Falah Art"}</bdi>
                    </p>
                )}
                <h2 id="our-studio">{introduction}</h2>
                {shop.ownerName && (
                    <p className="studio-person">
                        <bdi>{shop.ownerName}</bdi>
                        <span>{shop.ownerIsFounder ? t("Founder", "संस्थापक", "بانی") : t("Owner", "मालिक", "مالک")}</span>
                    </p>
                )}
                {shop.editorName && (
                    <p className="studio-person">
                        <bdi>{shop.editorName}</bdi>
                        <span>{t("Editor", "संपादक", "مدیر")}</span>
                    </p>
                )}
                {hasExperience && (
                    <p className="studio-experience">
                        <strong>{years}</strong>
                        {years === 1
                            ? t(
                                  "year of printing experience",
                                  "साल का प्रिंटिंग अनुभव",
                                  "سال کا پرنٹنگ کا تجربہ",
                              )
                            : t(
                                  "years of printing experience",
                                  "साल का प्रिंटिंग अनुभव",
                                  "سال کا پرنٹنگ کا تجربہ",
                              )}
                    </p>
                )}
                {!showPortrait && manager && (
                    <p className="studio-person">
                        <bdi>{shop.managerName}</bdi>
                        <span>
                            {t(
                                "Studio manager",
                                "स्टूडियो मैनेजर",
                                "اسٹوڈیو مینیجر",
                            )}
                        </span>
                    </p>
                )}
                {!standalone && shop.address && (
                    <p className="team-address">
                        <MapPin size={18} />
                        <bdi>{shop.address}</bdi>
                    </p>
                )}
                {!standalone && phone && (
                    <a className="secondary" href={phone}>
                        <Phone size={16} />{" "}
                        {t(
                            "Call the studio",
                            "स्टूडियो को कॉल करें",
                            "اسٹوڈیو کو کال کریں",
                        )}
                    </a>
                )}
            </div>
            {showPortrait ? (
                <figure>
                    <img
                        loading="lazy"
                        src={shop.managerPhotoUrl}
                        alt={portraitName || t("Studio portrait", "स्टूडियो की तस्वीर", "اسٹوڈیو کی تصویر")}
                        onError={() => setFailed(shop.managerPhotoUrl ?? "")}
                    />
                    {manager && (
                        <figcaption className="studio-person">
                            <bdi>{shop.managerName}</bdi>
                            <span>{t("Studio manager", "स्टूडियो मैनेजर", "اسٹوڈیو مینیجر")}</span>
                        </figcaption>
                    )}
                </figure>
            ) : (
                <img
                    className="team-art"
                    alt=""
                    loading="lazy"
                    src={invitation}
                    width="1536"
                    height="1024"
                />
            )}
        </section>
    );
}

function Process() {
    const t = useWords();
    const steps = [
        [
            t("Choose your print", "प्रिंट चुनें", "پرنٹ منتخب کریں"),
            t(
                "Pick the size, finish and quantity to see your price.",
                "कीमत देखने के लिए साइज़, फिनिश और मात्रा चुनें।",
                "قیمت دیکھنے کے لیے سائز، فنش اور تعداد منتخب کریں۔",
            ),
        ],
        [
            t("Check your proof", "प्रूफ़ देखें", "پروف دیکھیں"),
            t(
                "Send your text or artwork. Review the layout and approve it for printing.",
                "टेक्स्ट या डिज़ाइन भेजें। छपाई से पहले प्रूफ़ जाँचें और मंज़ूरी दें।",
                "متن یا ڈیزائن بھیجیں۔ چھپائی سے پہلے پروف دیکھیں اور منظوری دیں۔",
            ),
        ],
        [
            t("Pick up or receive delivery", "दुकान से लें या डिलीवरी पाएँ", "دکان سے لیں یا گھر پر منگوائیں"),
            t(
                "Track your order online, then pick it up or have it delivered.",
                "ऑर्डर ऑनलाइन ट्रैक करें और दुकान से लें या घर पर मँगाएँ।",
                "آرڈر آن لائن ٹریک کریں اور دکان سے لیں یا گھر پر منگوائیں۔",
            ),
        ],
    ];
    return (
        <section className="print-section print-process">
            <StudioMark className="process-mark" />
            <h2>{t("How to order", "ऑर्डर कैसे करें", "آرڈر کیسے کریں")}</h2>
            <ol>
                {steps.map(([title, description], i) => (
                    <li key={title}>
                        <span aria-hidden="true">0{i + 1}</span>
                        <h3>{title}</h3>
                        <p>{description}</p>
                    </li>
                ))}
            </ol>
            <Link to="/account/orders">
                <PackageCheck size={19} />
                {t(
                    "Track or reorder",
                    "ऑर्डर देखें या फिर मँगाएँ",
                    "آرڈر دیکھیں یا دوبارہ منگوائیں",
                )}{" "}
                <ArrowRight className="flow-arrow" size={17} />
            </Link>
        </section>
    );
}

export function Home() {
    const { data: content } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
    });
    const { locale } = useLanguage();
    useEffect(
        () =>
            setPageMetadata({
                canonicalUrl: location.origin + "/",
                title:
                    content?.hero?.title || "Wedding cards & custom printing",
                description:
                    content?.hero?.summary ||
                    "Discover wedding invitations, business stationery and custom printing in English, Hindi and Urdu.",
            }),
        [content],
    );
    return (
        <div
            className="studio home-page"
            lang={locale}
            dir={locale === "ur" ? "rtl" : "ltr"}
        >
            {content?.banner && (
                <Link className="studio-offer" to="/catalog">
                    <bdi>{content.banner.text}</bdi>{" "}
                    {content.banner.couponCode && (
                        <strong>{content.banner.couponCode}</strong>
                    )}
                    <ChevronRight size={16} className="flow-arrow" />
                </Link>
            )}
            <Hero hero={content?.hero} />
            <div className="home-content">
                <Collections />
                <RecentlyViewed />
                {content?.shop && <StudioTeam shop={content.shop} />}
                <Process />
            </div>
        </div>
    );
}
