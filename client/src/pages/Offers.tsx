import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
    ArrowRight,
    CalendarClock,
    Check,
    Copy,
    Sparkles,
    TicketPercent,
} from "lucide-react";
import { formatRupees, getStorefrontContent } from "../lib/catalog";
import { offerSummary } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

export function Offers() {
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const { data, isLoading, isError } = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
    });
    const activeOffers = data?.offers ?? [];

    useEffect(() => {
        setPageMetadata({
            title: "Current offers",
            description:
                "Active Al-Falah Art print promotions and coupon offers.",
        });
    }, []);

    const handleCopyCode = async (code: string) => {
        try {
            await navigator.clipboard.writeText(code);
            setCopiedCode(code);
            window.setTimeout(() => {
                setCopiedCode((prev) => (prev === code ? null : prev));
            }, 2200);
        } catch {
            // Fallback silent if clipboard permissions are restricted
        }
    };

    return (
        <main className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f] selection:bg-[#7c2638] selection:text-white">
            {/* Editorial Dark Espresso Hero */}
            <section className="relative isolate overflow-hidden border-b border-[#46362d] bg-gradient-to-br from-[#382b24] via-[#2d221c] to-[#211915] text-[#f8eee0]">
                {/* Decorative Guilloché Rings & Ambient Glow */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-[#d7ba8b]/15"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full border border-dashed border-[#d7ba8b]/20"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-[#7c2638]/25 blur-3xl"
                />

                <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
                    <div className="inline-flex items-center gap-2 rounded-full border border-[#d7ba8b]/30 bg-white/5 px-3.5 py-1.5 backdrop-blur-xs">
                        <Sparkles className="h-3.5 w-3.5 text-[#d7ba8b]" />
                        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#e6cfa6]">
                            Offers from the studio
                        </p>
                    </div>

                    <h1 className="mt-5 max-w-2xl font-serif text-4xl leading-[1.08] tracking-tight text-[#fbf3e6] sm:text-6xl">
                        A little something for your next print.
                    </h1>
                    <p className="mt-4 max-w-xl text-sm leading-7 text-[#d6c9b8] sm:text-base">
                        Current codes and seasonal offers from Al-Falah Art.
                        Copy a code below and apply it when requesting your
                        custom print quote.
                    </p>
                </div>
            </section>

            {/* Offers Content Container */}
            <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
                {/* Featured Studio Banner */}
                {data?.banner && (
                    <div className="relative mb-10 overflow-hidden rounded-3xl border border-[#d6c4aa] bg-gradient-to-r from-[#f5ece0] via-[#f1e5d4] to-[#efe1ce] p-6 shadow-2xs sm:p-8">
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full border border-[#c5ae8e]/40"
                        />
                        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
                            <div>
                                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#8c624a]">
                                    <Sparkles className="h-3.5 w-3.5 text-[#7c2638]" />
                                    Studio highlight
                                </p>
                                <p className="mt-2 font-serif text-2xl text-[#241e1a] sm:text-3xl">
                                    {data.banner.text}
                                </p>
                                {data.banner.couponCode && (
                                    <p className="mt-2 text-sm text-[#5c5044]">
                                        Use code{" "}
                                        <strong className="rounded-md border border-[#d6c2a8] bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-[#7c2638]">
                                            {data.banner.couponCode}
                                        </strong>{" "}
                                        when calculating your estimate.
                                    </p>
                                )}
                            </div>

                            {data.banner.couponCode && (
                                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void handleCopyCode(
                                                data.banner!.couponCode!,
                                            )
                                        }
                                        className="inline-flex h-11 items-center gap-2 rounded-full border border-[#cbb69b] bg-white px-5 text-xs font-semibold text-[#3d342d] shadow-2xs transition hover:border-[#7c2638] hover:text-[#7c2638]"
                                    >
                                        {copiedCode ===
                                        data.banner.couponCode ? (
                                            <>
                                                <Check className="h-3.5 w-3.5 text-[#2e6b37]" />
                                                <span className="text-[#2e6b37]">
                                                    Copied
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3.5 w-3.5" />
                                                <span>Copy code</span>
                                            </>
                                        )}
                                    </button>
                                    <Link
                                        to="/enquiry"
                                        className="inline-flex h-11 items-center gap-2 rounded-full bg-[#7c2638] px-5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#64202f]"
                                    >
                                        <span>Use in quote</span>
                                        <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Active Coupons Grid */}
                {isLoading ? (
                    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {[...Array(3)].map((_, idx) => (
                            <div
                                key={idx}
                                className="h-56 animate-pulse rounded-3xl border border-[#e5dace] bg-white p-6"
                            >
                                <div className="h-9 w-9 rounded-xl bg-[#efe7dc]" />
                                <div className="mt-5 h-7 w-2/3 rounded bg-[#e8dfd3]" />
                                <div className="mt-4 h-10 w-full rounded-xl bg-[#f4ede3]" />
                                <div className="mt-4 h-3 w-1/2 rounded bg-[#efe7dc]" />
                            </div>
                        ))}
                    </div>
                ) : isError ? (
                    <div
                        role="alert"
                        className="rounded-3xl border border-red-200/80 bg-white p-8 text-center text-sm font-medium text-[#7c2638]"
                    >
                        Offers are unavailable right now. Please check back
                        soon.
                    </div>
                ) : activeOffers.length ? (
                    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {activeOffers.map((offer) => {
                            const isCopied = copiedCode === offer.code;
                            return (
                                <article
                                    key={offer.code}
                                    className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dace] bg-white p-6 shadow-2xs transition-all duration-300 hover:-translate-y-0.5 hover:border-[#b98f71] hover:shadow-[0_16px_34px_-12px_rgba(74,56,42,0.14)]"
                                >
                                    {/* Subtle Ticket Notches */}
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute -left-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-[#e5dace] bg-[#fbf8f2]"
                                    />
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute -right-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-[#e5dace] bg-[#fbf8f2]"
                                    />

                                    <div>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#ecdcc8] bg-[#fbf8f2] text-[#7c2638]">
                                                <TicketPercent className="h-5 w-5" />
                                            </span>
                                            {offer.minimumSubtotalPaise ? (
                                                <span className="rounded-full bg-[#f5efe6] px-3 py-1 text-[11px] font-medium text-[#6c5e51]">
                                                    Min.{" "}
                                                    {formatRupees(
                                                        offer.minimumSubtotalPaise,
                                                    )}
                                                </span>
                                            ) : (
                                                <span className="rounded-full bg-[#edf6ec] px-3 py-1 text-[11px] font-medium text-[#366b3c]">
                                                    No minimum
                                                </span>
                                            )}
                                        </div>

                                        <p className="mt-5 font-serif text-2xl leading-snug text-[#241e1a] sm:text-[1.65rem]">
                                            {
                                                offerSummary(offer).split(
                                                    " · ",
                                                )[1]
                                            }
                                        </p>

                                        {/* Dashed Coupon Code Strip */}
                                        <div className="mt-5 flex items-center justify-between gap-2 rounded-2xl border border-dashed border-[#cbb89f] bg-[#fbf8f2] px-3.5 py-2.5">
                                            <div className="min-w-0">
                                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#8c624a]">
                                                    Promo code
                                                </span>
                                                <strong className="font-mono text-sm font-bold tracking-wider text-[#241e1a]">
                                                    {offer.code}
                                                </strong>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleCopyCode(
                                                        offer.code,
                                                    )
                                                }
                                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                                                    isCopied
                                                        ? "border-[#a7d1ac] bg-[#edf7ee] text-[#22582a]"
                                                        : "border-[#dfd2c3] bg-white text-[#7c2638] hover:border-[#7c2638]"
                                                }`}
                                            >
                                                {isCopied ? (
                                                    <>
                                                        <Check className="h-3.5 w-3.5" />
                                                        <span>Copied</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="h-3.5 w-3.5" />
                                                        <span>Copy</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>

                                    <div className="mt-5 flex items-center justify-between border-t border-dashed border-[#e8ddd0] pt-3.5 text-xs text-[#766a5e]">
                                        <span className="inline-flex items-center gap-1.5">
                                            <CalendarClock className="h-3.5 w-3.5 text-[#8c624a]" />
                                            Valid through{" "}
                                            {new Date(
                                                offer.validUntil,
                                            ).toLocaleDateString("en-IN")}
                                        </span>
                                        <Link
                                            to="/enquiry"
                                            className="font-semibold text-[#7c2638] hover:underline"
                                        >
                                            Apply →
                                        </Link>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                ) : (
                    <div className="rounded-3xl border border-dashed border-[#d5c7b8] bg-white/60 p-12 text-center">
                        <TicketPercent className="mx-auto h-8 w-8 text-[#b5a390]" />
                        <p className="mt-3 font-serif text-2xl text-[#241e1a]">
                            No active offers right now
                        </p>
                        <p className="mx-auto mt-2 max-w-md text-sm text-[#766a5e]">
                            Browse the catalog and ask us about current quantity
                            pricing.
                        </p>
                    </div>
                )}

                {/* Bottom Action Bar */}
                <div className="mt-12 flex flex-wrap items-center gap-3.5 border-t border-[#e6dcd0] pt-8">
                    <Link
                        to="/catalog"
                        className="group inline-flex h-12 items-center gap-2 rounded-full bg-[#7c2638] px-7 text-sm font-semibold text-white shadow-md shadow-[#7c2638]/20 transition hover:bg-[#64202f]"
                    >
                        <span>Explore print options</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                    <Link
                        to="/enquiry"
                        className="inline-flex h-12 items-center gap-2 rounded-full border border-[#d6c7b5] bg-white px-6 text-sm font-semibold text-[#3d342d] transition hover:border-[#b99f84]"
                    >
                        <span>Request a quote</span>
                    </Link>
                </div>
            </section>
        </main>
    );
}
