import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
    ArrowRight,
    ArrowUpRight,
    CheckCircle2,
    Feather,
    Layers,
    Palette,
    Ruler,
    Sparkles,
    Stamp,
    FileCheck2,
    Truck,
    PenTool,
    Tag,
} from "lucide-react";
import { ProductCard } from "../components/catalog/ProductCard";
import {
    formatRupees,
    getCategories,
    getProducts,
    getStorefrontContent,
} from "../lib/catalog";
import { offerSummary } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

const studioPillars = [
    {
        step: "01",
        title: "Multilingual typesetting",
        description:
            "Balanced Nastaliq and Naskh calligraphy alongside crisp Devanagari and Latin typography across English, Hindi, and Urdu.",
        icon: Feather,
        badge: "EN · HI · UR",
    },
    {
        step: "02",
        title: "Tactile papers & finishes",
        description:
            "Heavyweight cotton stocks, velvet laminates, gold foil stamping, and precision die-cut edges built to be kept.",
        icon: Layers,
        badge: "300–400 GSM",
    },
    {
        step: "03",
        title: "Digital proof before press",
        description:
            "Inspect every name, date, and alignment on your screen and approve the final layout before a single sheet goes to print.",
        icon: Stamp,
        badge: "PROOF CHECK",
    },
];

const orderingSteps = [
    {
        number: "I",
        title: "Choose a design & quantity",
        detail: "Browse ready-to-customize formats and get an instant, transparent estimate.",
        icon: Ruler,
    },
    {
        number: "II",
        title: "Share wording in any script",
        detail: "Type in English, Hindi, Urdu, or attach reference sketches and logos.",
        icon: PenTool,
    },
    {
        number: "III",
        title: "Approve your layout proof",
        detail: "Our studio prepares a high-resolution digital proof for your review.",
        icon: FileCheck2,
    },
    {
        number: "IV",
        title: "Pressed & delivered",
        detail: "Printed on your chosen stock and ready for studio pickup or doorstep courier.",
        icon: Truck,
    },
];

interface PaperSwatch {
    id: string;
    name: string;
    gsm: string;
    finish: string;
    chipBg: string;
    chipText: string;
    chipBorder: string;
    cardSurface: string;
    cardBorder: string;
    headingColor: string;
    bodyColor: string;
    accentColor: string;
    dividerColor: string;
    badgeBg: string;
}

const paperSwatches: PaperSwatch[] = [
    {
        id: "espresso",
        name: "Espresso Kraft",
        gsm: "320 GSM",
        finish: "Warm Gold Foil",
        chipBg: "bg-[#2e231d]",
        chipText: "text-[#e6cfa6]",
        chipBorder: "border-[#46362d]",
        cardSurface: "from-[#382b24] via-[#2d221c] to-[#1f1713]",
        cardBorder: "border-[#4a3931]",
        headingColor: "text-[#fbf3e6]",
        bodyColor: "text-[#d6c9b8]",
        accentColor: "text-[#d7ba8b]",
        dividerColor: "border-white/15",
        badgeBg: "border-[#d7ba8b]/35 bg-white/5 text-[#e6cfa6]",
    },
    {
        id: "burgundy",
        name: "Burgundy Velvet",
        gsm: "400 GSM",
        finish: "Suede Matte + Foil",
        chipBg: "bg-[#7c2638]",
        chipText: "text-[#f8eee0]",
        chipBorder: "border-[#631c2b]",
        cardSurface: "from-[#87293d] via-[#732132] to-[#541623]",
        cardBorder: "border-[#99364b]",
        headingColor: "text-[#fff9f0]",
        bodyColor: "text-[#f0d8dc]",
        accentColor: "text-[#f2d6a7]",
        dividerColor: "border-white/20",
        badgeBg: "border-[#f2d6a7]/40 bg-black/15 text-[#f8e6c6]",
    },
    {
        id: "ivory",
        name: "Ivory Cotton",
        gsm: "350 GSM",
        finish: "Letterpress Deboss",
        chipBg: "bg-[#f6efe2]",
        chipText: "text-[#3d3126]",
        chipBorder: "border-[#d8c8b0]",
        cardSurface: "from-[#fcf8f0] via-[#f6ede0] to-[#ede0cd]",
        cardBorder: "border-[#d9c9b2]",
        headingColor: "text-[#241e1a]",
        bodyColor: "text-[#5f5347]",
        accentColor: "text-[#7c2638]",
        dividerColor: "border-[#dcccb6]",
        badgeBg: "border-[#7c2638]/25 bg-[#7c2638]/8 text-[#7c2638]",
    },
    {
        id: "champagne",
        name: "Champagne Foil",
        gsm: "350 GSM",
        finish: "Metallic Silk",
        chipBg: "bg-[#e7d3b0]",
        chipText: "text-[#3a2c1e]",
        chipBorder: "border-[#cfb589]",
        cardSurface: "from-[#efe0c4] via-[#e4cfa9] to-[#d6bc8e]",
        cardBorder: "border-[#c4a673]",
        headingColor: "text-[#291f16]",
        bodyColor: "text-[#4f3e2d]",
        accentColor: "text-[#6e2030]",
        dividerColor: "border-[#bfa16f]/50",
        badgeBg: "border-[#6e2030]/25 bg-white/40 text-[#6e2030]",
    },
];

export const Home = () => {
    const [activeSwatchId, setActiveSwatchId] = useState<string>("espresso");
    const [featuredCategory, setFeaturedCategory] = useState<string>("all");

    const products = useQuery({
        queryKey: ["catalog-products"],
        queryFn: () => getProducts(),
        staleTime: 60_000,
    });
    const categories = useQuery({
        queryKey: ["catalog-categories"],
        queryFn: getCategories,
        staleTime: 60_000,
    });
    const storefront = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 60_000,
    });

    useEffect(() => {
        setPageMetadata({
            title: storefront.data?.hero?.title || "Custom Printing & Design",
            description:
                storefront.data?.hero?.summary ||
                "Wedding invitations, posters and custom print design from Al-Falah Art.",
        });
    }, [storefront.data]);

    const activeSwatch = useMemo(
        () =>
            paperSwatches.find((s) => s.id === activeSwatchId) ??
            paperSwatches[0],
        [activeSwatchId],
    );

    const featuredProducts = useMemo(() => {
        const list = products.data ?? [];
        if (featuredCategory === "all") return list.slice(0, 6);
        return list
            .filter((item) => item.category?.slug === featuredCategory)
            .slice(0, 6);
    }, [products.data, featuredCategory]);

    const topOffers = useMemo(
        () => (storefront.data?.offers ?? []).slice(0, 2),
        [storefront.data?.offers],
    );

    return (
        <div className="overflow-x-clip bg-[#fbf8f2] text-[#29231f] selection:bg-[#7c2638] selection:text-white">
            {/* Scoped Print-Atelier Keyframe Animations */}
            <style>{`
                @keyframes slowSpin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                @keyframes slowReverseSpin {
                    from { transform: rotate(360deg); }
                    to { transform: rotate(0deg); }
                }
                @keyframes sheetFloat {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-6px); }
                }
                @keyframes foilShimmer {
                    0% { transform: translateX(-120%) skewX(-18deg); }
                    45%, 100% { transform: translateX(240%) skewX(-18deg); }
                }
                .animate-guilloche-cw {
                    animation: slowSpin 48s linear infinite;
                }
                .animate-guilloche-ccw {
                    animation: slowReverseSpin 36s linear infinite;
                }
                .animate-sheet-float {
                    animation: sheetFloat 6s ease-in-out infinite;
                }
                .animate-foil-shimmer {
                    animation: foilShimmer 5.5s ease-in-out infinite;
                }
                @media (prefers-reduced-motion: reduce) {
                    .animate-guilloche-cw,
                    .animate-guilloche-ccw,
                    .animate-sheet-float,
                    .animate-foil-shimmer {
                        animation: none !important;
                    }
                }
            `}</style>

            {/* Announcement Ribbon */}
            {storefront.data?.banner && (
                <Link
                    to="/offers"
                    className="group relative flex flex-wrap items-center justify-center gap-2 border-b border-[#631c2b] bg-[#7c2638] px-4 py-2.5 text-center text-xs font-medium text-[#fff9ef] transition-colors hover:bg-[#6e2131] sm:text-sm"
                >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#e6c99c] transition-transform duration-300 group-hover:rotate-12" />
                    <span>{storefront.data.banner.text}</span>
                    {storefront.data.banner.couponCode && (
                        <span className="inline-flex items-center rounded-md border border-white/25 bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#f8e7c7]">
                            {storefront.data.banner.couponCode}
                        </span>
                    )}
                    <ArrowRight className="h-3.5 w-3.5 text-[#e6c99c] transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
            )}

            {/* =============================================================
                1. EDITORIAL HERO & INTERACTIVE PRESS SPECIMEN
               ============================================================= */}
            <section className="relative isolate overflow-hidden border-b border-[#e6dcd0]">
                {/* Architectural Paper Grid & Ambient Glow */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgba(140,98,74,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(140,98,74,0.06)_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] [mask-image:radial-gradient(ellipse_85%_75%_at_50%_40%,#000_55%,transparent_100%)]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_80%_30%,rgba(181,143,102,0.24),transparent_48%),linear-gradient(125deg,#fbf8f2_30%,#f2e8da_100%)]"
                />

                {/* Subtle Press Registration Crop Marks in Corners */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-5 top-5 hidden h-6 w-6 border-l border-t border-[#b89f86]/60 lg:block"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-5 top-5 hidden h-6 w-6 border-r border-t border-[#b89f86]/60 lg:block"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-5 left-5 hidden h-6 w-6 border-b border-l border-[#b89f86]/60 lg:block"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-5 right-5 hidden h-6 w-6 border-b border-r border-[#b89f86]/60 lg:block"
                />

                <div className="mx-auto grid max-w-7xl gap-12 px-5 py-12 sm:px-8 sm:py-20 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-14 lg:py-24">
                    {/* Left Column: Editorial Headline & Primary Actions */}
                    <div>
                        <div className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-[#dfd2c3] bg-white/85 px-3.5 py-1.5 shadow-2xs backdrop-blur-xs">
                            <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#7c2638] opacity-60" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#7c2638]" />
                            </span>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#7c5842]">
                                Al-Falah Art · Print & Design Studio
                            </p>
                        </div>

                        <h1 className="max-w-3xl font-serif text-4xl leading-[1.07] tracking-tight text-[#241e1a] sm:text-6xl lg:text-[4.25rem]">
                            {storefront.data?.hero?.title || (
                                <>
                                    Print with{" "}
                                    <span className="relative inline-block italic text-[#7c2638]">
                                        meaning.
                                        <svg
                                            aria-hidden="true"
                                            viewBox="0 0 220 12"
                                            fill="none"
                                            className="absolute -bottom-1.5 left-0 w-full text-[#d7ba8b]"
                                        >
                                            <path
                                                d="M2 9.5C58 3.5 148 2.5 218 8.5"
                                                stroke="currentColor"
                                                strokeWidth="2.5"
                                                strokeLinecap="round"
                                            />
                                        </svg>
                                    </span>
                                </>
                            )}
                        </h1>

                        <p className="mt-5 max-w-xl text-base leading-7 text-[#63584e] sm:mt-6 sm:text-lg sm:leading-8">
                            {storefront.data?.hero?.summary ||
                                "Wedding invitations, posters and everyday print, thoughtfully designed for the moments and businesses that matter."}
                        </p>

                        <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
                            <Link
                                to="/catalog"
                                className="group inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-[#7c2638] px-7 text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition-all hover:bg-[#64202f] hover:shadow-lg active:scale-[0.99] sm:w-auto"
                            >
                                <span>Explore the print catalog</span>
                                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                            </Link>
                            <Link
                                to="/enquiry"
                                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#d6c7b5] bg-white/90 px-6 text-sm font-semibold text-[#3d342d] backdrop-blur-xs transition hover:border-[#b99f84] hover:bg-white sm:w-auto"
                            >
                                <span>Request custom quote</span>
                            </Link>
                        </div>

                        {/* Studio Highlights Bar */}
                        <div className="mt-10 grid grid-cols-2 gap-5 border-t border-[#dfd4c7] pt-6 sm:mt-12 sm:flex sm:flex-wrap sm:items-center sm:gap-9">
                            <div>
                                <span className="block font-serif text-xl text-[#2b221c] sm:text-2xl">
                                    3 languages
                                </span>
                                <span className="mt-0.5 block text-xs tracking-wide text-[#776a5d]">
                                    English · Hindi · Urdu
                                </span>
                            </div>
                            <div className="hidden h-10 w-px bg-[#dfd4c7] sm:block" />
                            <div>
                                <span className="block font-serif text-xl text-[#2b221c] sm:text-2xl">
                                    Made to order
                                </span>
                                <span className="mt-0.5 block text-xs tracking-wide text-[#776a5d]">
                                    Designed around your brief
                                </span>
                            </div>
                            <div className="hidden h-10 w-px bg-[#dfd4c7] sm:block" />
                            <div className="col-span-2 sm:col-span-1">
                                <span className="block font-serif text-xl text-[#2b221c] sm:text-2xl">
                                    Proof approved
                                </span>
                                <span className="mt-0.5 block text-xs tracking-wide text-[#776a5d]">
                                    Verified before press run
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Interactive Layered Press Specimen & Paper Swatch Selector */}
                    <div className="group/specimen relative mx-auto w-full max-w-md pb-2 sm:pb-6 lg:max-w-lg animate-sheet-float">
                        {/* Back Cream Paper Sheet */}
                        <div
                            aria-hidden="true"
                            className="absolute -inset-2.5 rotate-3 rounded-[2rem] border border-[#cbb89f] bg-[#efe5d7]/80 shadow-sm transition-transform duration-500 ease-out group-hover/specimen:rotate-5 group-hover/specimen:translate-x-1.5 sm:-inset-3"
                        />
                        {/* Middle Gold Foil Outline Sheet */}
                        <div
                            aria-hidden="true"
                            className="absolute -inset-1 -rotate-2 rounded-[1.85rem] border border-[#d6be9c]/90 bg-[#f7efe3]/50 transition-transform duration-500 ease-out group-hover/specimen:-rotate-3 group-hover/specimen:-translate-x-1 sm:-inset-1.5"
                        />

                        {/* Main Interactive Press Proof Card */}
                        <div
                            className={`relative flex min-h-[370px] flex-col justify-between overflow-hidden rounded-[1.6rem] border bg-gradient-to-br p-6 shadow-[0_28px_60px_-15px_rgba(38,28,22,0.38)] transition-colors duration-500 sm:min-h-[465px] sm:p-10 ${activeSwatch.cardSurface} ${activeSwatch.cardBorder}`}
                        >
                            {/* Gold Foil Light Sheen Sweep */}
                            <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent animate-foil-shimmer"
                            />

                            {/* Rotating Guilloché Rosette Geometry */}
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 260 260"
                                className={`pointer-events-none absolute -right-20 -top-20 h-72 w-72 opacity-25 transition-colors duration-500 sm:h-80 sm:w-80 animate-guilloche-cw ${activeSwatch.accentColor}`}
                                fill="none"
                            >
                                <circle
                                    cx="130"
                                    cy="130"
                                    r="118"
                                    stroke="currentColor"
                                    strokeWidth="1"
                                />
                                <circle
                                    cx="130"
                                    cy="130"
                                    r="98"
                                    stroke="currentColor"
                                    strokeWidth="1"
                                    strokeDasharray="4 6"
                                />
                                <polygon
                                    points="130,22 224,76 224,184 130,238 36,184 36,76"
                                    stroke="currentColor"
                                    strokeWidth="0.75"
                                />
                                <polygon
                                    points="130,238 224,184 224,76 130,22 36,76 36,184"
                                    transform="rotate(30 130 130)"
                                    stroke="currentColor"
                                    strokeWidth="0.75"
                                />
                            </svg>

                            <div
                                aria-hidden="true"
                                className={`pointer-events-none absolute -right-6 -top-2 h-44 w-44 rounded-full border border-dashed opacity-30 sm:h-48 sm:w-48 animate-guilloche-ccw ${activeSwatch.cardBorder}`}
                            />

                            {/* Press Registration Corner Crosshairs */}
                            <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute left-4 top-4 font-mono text-[10px] opacity-45 ${activeSwatch.accentColor}`}
                            >
                                +
                            </span>
                            <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute bottom-4 right-4 font-mono text-[10px] opacity-45 ${activeSwatch.accentColor}`}
                            >
                                +
                            </span>

                            {/* Top Specimen Header & CMYK Ink Dots */}
                            <div className="relative flex flex-wrap items-center justify-between gap-2">
                                <span
                                    className={`inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] transition-colors duration-500 sm:text-[11px] ${activeSwatch.accentColor}`}
                                >
                                    <Feather className="h-3.5 w-3.5" />
                                    Paper · Ink · Intention
                                </span>
                                <div className="flex items-center gap-2">
                                    {/* Press Color Calibration Bars */}
                                    <span
                                        aria-hidden="true"
                                        className="hidden items-center gap-1 sm:flex"
                                        title="CMYK & Gold Foil Calibration"
                                    >
                                        <span className="h-2 w-2 rounded-full bg-[#7c2638]" />
                                        <span className="h-2 w-2 rounded-full bg-[#d7ba8b]" />
                                        <span className="h-2 w-2 rounded-full bg-[#8c624a]" />
                                        <span className="h-2 w-2 rounded-full border border-black/15 bg-[#f8eee0]" />
                                    </span>
                                    <span
                                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] tracking-widest transition-colors duration-500 ${activeSwatch.badgeBg}`}
                                    >
                                        {activeSwatch.gsm}
                                    </span>
                                </div>
                            </div>

                            {/* Center Editorial Quote */}
                            <div className="relative my-7 max-w-sm sm:my-8">
                                <p
                                    className={`font-serif text-3xl leading-[1.18] tracking-tight transition-colors duration-500 sm:text-[2.6rem] ${activeSwatch.headingColor}`}
                                >
                                    A good impression begins before the first
                                    word.
                                </p>
                                <p
                                    className={`mt-4 max-w-xs text-sm leading-6 transition-colors duration-500 sm:mt-5 ${activeSwatch.bodyColor}`}
                                >
                                    From the first sketch to the finished print,
                                    we make every detail feel personal.
                                </p>
                            </div>

                            {/* Bottom Registration Footer */}
                            <div
                                className={`relative flex items-center justify-between border-t pt-4 text-[10px] font-medium uppercase tracking-[0.18em] transition-colors duration-500 sm:text-[11px] ${activeSwatch.dividerColor} ${activeSwatch.accentColor}`}
                            >
                                <span className="flex items-center gap-2">
                                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                                    {activeSwatch.name} · {activeSwatch.finish}
                                </span>
                                <span className="font-mono opacity-80">
                                    PROOF 01 / 03
                                </span>
                            </div>
                        </div>

                        {/* Interactive Tactile Paper Swatch Selector Bar */}
                        <div
                            role="group"
                            aria-label="Preview paper stock finishes"
                            className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e3d7c8] bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-xs sm:absolute sm:-bottom-4 sm:left-5 sm:right-5 sm:mt-0 sm:px-4"
                        >
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6c5e51] sm:text-[11px]">
                                <Palette className="h-3.5 w-3.5 text-[#7c2638]" />
                                Try stock
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {paperSwatches.map((swatch) => {
                                    const selected =
                                        swatch.id === activeSwatch.id;
                                    return (
                                        <button
                                            key={swatch.id}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() =>
                                                setActiveSwatchId(swatch.id)
                                            }
                                            title={`${swatch.name} (${swatch.gsm}) — ${swatch.finish}`}
                                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-all duration-200 ${swatch.chipBg} ${swatch.chipText} ${swatch.chipBorder} ${
                                                selected
                                                    ? "scale-105 ring-2 ring-[#7c2638] ring-offset-1"
                                                    : "opacity-85 hover:-translate-y-0.5 hover:opacity-100"
                                            }`}
                                        >
                                            <span>
                                                {swatch.name.split(" ")[0]}
                                            </span>
                                            <span className="font-mono opacity-80">
                                                {swatch.gsm.replace(" GSM", "")}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* =============================================================
                2. PRINT CATEGORIES SECTION
               ============================================================= */}
            <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-22">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                            <Ruler className="h-3.5 w-3.5" />
                            Find your format
                        </p>
                        <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#241e1a] sm:text-4xl">
                            Print for every occasion
                        </h2>
                    </div>
                    <Link
                        to="/catalog"
                        className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] transition hover:text-[#5c1b29]"
                    >
                        <span>View all products</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                </div>

                {categories.isLoading ? (
                    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {[...Array(4)].map((_, idx) => (
                            <div
                                key={idx}
                                className="h-44 animate-pulse rounded-2xl border border-[#e5dace] bg-white/70 p-6"
                            >
                                <div className="h-3 w-12 rounded bg-[#efe7dc]" />
                                <div className="mt-4 h-6 w-2/3 rounded bg-[#e8dfd3]" />
                                <div className="mt-3 h-3 w-full rounded bg-[#f3ece2]" />
                                <div className="mt-2 h-3 w-4/5 rounded bg-[#f3ece2]" />
                            </div>
                        ))}
                    </div>
                ) : categories.data?.length ? (
                    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {categories.data.map((category, index) => (
                            <Link
                                key={category.id}
                                to={`/catalog?category=${encodeURIComponent(category.slug)}`}
                                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e5dace] bg-white p-6 shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-[#b98f71] hover:shadow-[0_16px_34px_-12px_rgba(74,56,42,0.16)]"
                            >
                                {/* Subtle Corner Fold & Registration Graphic */}
                                <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full border border-[#e5dace]/80 bg-[#fbf8f2] transition-transform duration-500 group-hover:scale-125 group-hover:border-[#d7ba8b]"
                                />

                                <div className="relative">
                                    <div className="flex items-center justify-between">
                                        <span className="font-mono text-[11px] font-semibold tracking-widest text-[#9c8b7a]">
                                            SPEC ·{" "}
                                            {String(index + 1).padStart(2, "0")}
                                        </span>
                                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e8ddd0] bg-[#fbf8f2] text-[#7c2638] transition-all duration-300 group-hover:rotate-12 group-hover:border-[#7c2638] group-hover:bg-[#7c2638] group-hover:text-white">
                                            <ArrowUpRight className="h-4 w-4" />
                                        </span>
                                    </div>
                                    <h3 className="mt-5 font-serif text-xl text-[#241e1a] transition-colors group-hover:text-[#7c2638]">
                                        {category.name}
                                    </h3>
                                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#766a5e]">
                                        {category.description ||
                                            "Explore designs, sizes and quantity pricing."}
                                    </p>
                                </div>

                                <div className="relative mt-6 flex items-center justify-between border-t border-[#f2ebe1] pt-3 text-xs font-semibold text-[#7c2638]">
                                    <span>Browse formats</span>
                                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                                </div>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="mt-8 rounded-2xl border border-dashed border-[#d5c7b8] bg-white/50 p-10 text-center text-sm text-[#766a5e]">
                        Our print collection is being prepared. Contact the
                        studio for a custom request.
                    </div>
                )}
            </section>

            {/* =============================================================
                3. FEATURED PRODUCTS WITH CATEGORY FILTER PILLS
               ============================================================= */}
            <section className="relative isolate border-y border-[#e5d9ca] bg-[#f3ece1]">
                {/* Subtle Paper Dot Texture */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#b59c82_0.75px,transparent_0.75px)] [background-size:20px_20px] opacity-25"
                />

                <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-22">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                                Popular with our customers
                            </p>
                            <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#241e1a] sm:text-4xl">
                                Featured products
                            </h2>
                        </div>
                        <Link
                            to="/catalog"
                            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] transition hover:text-[#5c1b29]"
                        >
                            <span>View all products</span>
                            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                        </Link>
                    </div>

                    {/* Quick Category Filter Bar */}
                    {categories.data && categories.data.length > 1 && (
                        <div
                            role="tablist"
                            aria-label="Filter featured products"
                            className="mt-6 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        >
                            <button
                                type="button"
                                onClick={() => setFeaturedCategory("all")}
                                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                                    featuredCategory === "all"
                                        ? "bg-[#7c2638] text-white shadow-xs"
                                        : "border border-[#dfd2c3] bg-white/85 text-[#5c5248] hover:bg-white"
                                }`}
                            >
                                All editions
                            </button>
                            {categories.data.map((cat) => (
                                <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() =>
                                        setFeaturedCategory(cat.slug)
                                    }
                                    className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                                        featuredCategory === cat.slug
                                            ? "bg-[#7c2638] text-white shadow-xs"
                                            : "border border-[#dfd2c3] bg-white/85 text-[#5c5248] hover:bg-white"
                                    }`}
                                >
                                    {cat.name}
                                </button>
                            ))}
                        </div>
                    )}

                    {products.isError ? (
                        <div className="mt-8 rounded-2xl border border-red-200/80 bg-white/80 p-8 text-center text-sm text-[#7c2638]">
                            We couldn't load the catalog. Please try again
                            shortly.
                        </div>
                    ) : products.isLoading ? (
                        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                            {[...Array(3)].map((_, idx) => (
                                <div
                                    key={idx}
                                    className="h-80 animate-pulse rounded-2xl border border-[#e5dace] bg-[#fbf8f2] p-5"
                                >
                                    <div className="h-44 w-full rounded-xl bg-[#ede4d7]" />
                                    <div className="mt-4 h-5 w-2/3 rounded bg-[#e8dfd3]" />
                                    <div className="mt-2 h-4 w-1/3 rounded bg-[#f0e7db]" />
                                </div>
                            ))}
                        </div>
                    ) : featuredProducts.length ? (
                        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                            {featuredProducts.map((product) => (
                                <ProductCard
                                    key={product.id}
                                    product={product}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="mt-8 rounded-2xl border border-[#e5dace] bg-[#fbf8f2] p-10 text-center text-sm text-[#766a5e]">
                            {featuredCategory !== "all" ? (
                                <div className="space-y-3">
                                    <p>
                                        No featured items in this category yet.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setFeaturedCategory("all")
                                        }
                                        className="text-xs font-semibold text-[#7c2638] hover:underline"
                                    >
                                        Show all featured products
                                    </button>
                                </div>
                            ) : (
                                "No products are available just yet. Browse the print catalog or contact the studio."
                            )}
                        </div>
                    )}
                </div>
            </section>

            {/* =============================================================
                4. HOW IT WORKS — 4-STEP STUDIO WORKFLOW
               ============================================================= */}
            <section className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-22">
                <div className="flex flex-col justify-between gap-4 border-b border-[#e6dcd0] pb-7 md:flex-row md:items-end">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                            Simple, transparent process
                        </p>
                        <h2 className="mt-2 font-serif text-3xl tracking-tight text-[#241e1a] sm:text-4xl">
                            From your brief to the printing press
                        </h2>
                    </div>
                    <Link
                        to="/enquiry"
                        className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] transition hover:text-[#5c1b29]"
                    >
                        <span>Start your estimate</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                </div>

                <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {orderingSteps.map((stepItem) => {
                        const StepIcon = stepItem.icon;
                        return (
                            <div
                                key={stepItem.number}
                                className="relative rounded-2xl border border-[#e5dace] bg-white p-6 shadow-2xs"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-serif text-2xl italic text-[#7c2638]">
                                        {stepItem.number}.
                                    </span>
                                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f7f1e7] text-[#7c5842]">
                                        <StepIcon className="h-4 w-4" />
                                    </span>
                                </div>
                                <h3 className="mt-4 font-serif text-lg text-[#241e1a]">
                                    {stepItem.title}
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-[#6c6156]">
                                    {stepItem.detail}
                                </p>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* =============================================================
                5. STUDIO CRAFT & MULTILINGUAL TYPESETTING PILLARS
               ============================================================= */}
            <section className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
                <div className="relative overflow-hidden rounded-3xl border border-[#e5dace] bg-white p-6 shadow-2xs sm:p-10 lg:p-12">
                    {/* Decorative Top Color Bar (Press Calibration Strip) */}
                    <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 flex h-1.5"
                    >
                        <span className="flex-1 bg-[#7c2638]" />
                        <span className="flex-1 bg-[#b88b58]" />
                        <span className="flex-1 bg-[#382b24]" />
                        <span className="flex-1 bg-[#e6cfa6]" />
                    </div>

                    <div className="flex flex-col justify-between gap-4 border-b border-[#efe7dc] pb-7 md:flex-row md:items-end">
                        <div>
                            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                                <Layers className="h-3.5 w-3.5" />
                                Studio craft
                            </p>
                            <h2 className="mt-2 font-serif text-2xl tracking-tight text-[#241e1a] sm:text-3xl">
                                Built for clarity, texture, and lasting
                                impressions
                            </h2>
                        </div>
                        <p className="max-w-md text-sm leading-relaxed text-[#6c6156]">
                            Every order goes through careful layout review and
                            stock selection before touching the press.
                        </p>
                    </div>

                    <div className="mt-8 grid gap-5 md:grid-cols-3 md:gap-6">
                        {studioPillars.map((item) => {
                            const IconComponent = item.icon;
                            return (
                                <div
                                    key={item.step}
                                    className="group relative rounded-2xl border border-[#efe7dc] bg-[#fbf8f2]/70 p-6 transition-all duration-300 hover:border-[#d5c1aa] hover:bg-white hover:shadow-md"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e5dace] bg-white text-[#7c2638] shadow-2xs transition-transform duration-300 group-hover:scale-105 group-hover:bg-[#7c2638] group-hover:text-white">
                                            <IconComponent className="h-4 w-4" />
                                        </span>
                                        <span className="rounded-full border border-[#e5dace] bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#7c5842]">
                                            {item.step} · {item.badge}
                                        </span>
                                    </div>
                                    <h3 className="mt-5 font-serif text-lg text-[#241e1a]">
                                        {item.title}
                                    </h3>
                                    <p className="mt-2 text-sm leading-relaxed text-[#6c6156]">
                                        {item.description}
                                    </p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* =============================================================
                6. ACTIVE STUDIO OFFERS SPOTLIGHT (WHEN AVAILABLE)
               ============================================================= */}
            {topOffers.length > 0 && (
                <section className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
                    <div className="rounded-3xl border border-[#e3d4c1] bg-[#f7f0e4] p-6 sm:p-9">
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <div>
                                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.24em] text-[#7c2638]">
                                    <Tag className="h-3.5 w-3.5" />
                                    Studio privileges
                                </p>
                                <h2 className="mt-1.5 font-serif text-2xl text-[#241e1a] sm:text-3xl">
                                    Current seasonal offers
                                </h2>
                            </div>
                            <Link
                                to="/offers"
                                className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#7c2638] hover:underline"
                            >
                                <span>See all offers</span>
                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                            </Link>
                        </div>

                        <div className="mt-6 grid gap-4 md:grid-cols-2">
                            {topOffers.map((offer) => (
                                <div
                                    key={offer.code}
                                    className="flex flex-col justify-between gap-4 rounded-2xl border border-[#dfd0bc] bg-white p-5 shadow-2xs sm:flex-row sm:items-center"
                                >
                                    <div className="min-w-0">
                                        <span className="inline-block rounded border border-dashed border-[#c7b39c] bg-[#fbf8f2] px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-[#7c2638]">
                                            {offer.code}
                                        </span>
                                        <p className="mt-2 font-serif text-lg text-[#241e1a]">
                                            {offerSummary(offer)}
                                        </p>
                                        <p className="mt-0.5 text-xs text-[#766a5e]">
                                            {offer.minimumSubtotalPaise
                                                ? `Valid on orders above ${formatRupees(offer.minimumSubtotalPaise)}`
                                                : "Applicable on custom print orders"}
                                        </p>
                                    </div>
                                    <Link
                                        to="/enquiry"
                                        className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[#2b221c] px-5 text-xs font-semibold text-[#f8eee0] transition hover:bg-[#7c2638] hover:text-white"
                                    >
                                        Use in quote
                                    </Link>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* =============================================================
                7. BESPOKE QUOTE CALL-TO-ACTION BANNER
               ============================================================= */}
            <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
                <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#85293c] via-[#7c2638] to-[#571926] px-6 py-12 text-center text-white shadow-[0_24px_50px_-15px_rgba(124,38,56,0.4)] sm:px-12 sm:py-16">
                    {/* Rotating Decorative Foil Seal & Rings */}
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 200 200"
                        className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 text-white/10 animate-guilloche-cw"
                        fill="none"
                    >
                        <circle
                            cx="100"
                            cy="100"
                            r="88"
                            stroke="currentColor"
                            strokeWidth="1"
                            strokeDasharray="3 5"
                        />
                        <circle
                            cx="100"
                            cy="100"
                            r="68"
                            stroke="currentColor"
                            strokeWidth="1"
                        />
                    </svg>
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 200 200"
                        className="pointer-events-none absolute -bottom-20 -right-16 h-72 w-72 text-[#e6c99c]/20 animate-guilloche-ccw"
                        fill="none"
                    >
                        <circle
                            cx="100"
                            cy="100"
                            r="90"
                            stroke="currentColor"
                            strokeWidth="1"
                            strokeDasharray="6 6"
                        />
                        <circle
                            cx="100"
                            cy="100"
                            r="70"
                            stroke="currentColor"
                            strokeWidth="1"
                        />
                    </svg>
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_top,rgba(230,201,156,0.18),transparent_60%)]"
                    />

                    <div className="relative mx-auto max-w-2xl">
                        <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#f2d8ae]">
                            <CheckCircle2 className="h-3.5 w-3.5" />A personal
                            print partner
                        </p>
                        <h2 className="mt-4 font-serif text-3xl leading-tight sm:text-5xl">
                            Have something special in mind?
                        </h2>
                        <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-white/85 sm:text-base">
                            Share your idea, language and quantity. We’ll help
                            you shape it into a print-ready design.
                        </p>
                        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                            <Link
                                to="/enquiry"
                                className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#f8eee0] px-7 text-sm font-semibold text-[#622031] shadow-md transition-all hover:bg-white hover:shadow-lg sm:w-auto"
                            >
                                <span>Request a quote</span>
                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                            </Link>
                            <Link
                                to="/catalog"
                                className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/25 bg-white/10 px-6 text-sm font-semibold text-white transition hover:bg-white/20 sm:w-auto"
                            >
                                Browse catalog
                            </Link>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
};
