import { pollEvery } from "../../lib/requestPolicy";
import { useLanguage } from "../../lib/studio";
import { useLabels } from "../../lib/labels";
import { useQuery } from "@tanstack/react-query";
import { TicketPercent } from "lucide-react";
import { formatRupees, getStorefrontContent } from "../../lib/catalog";
import { useWords } from "../../lib/studio";

interface Props {
    code: string;
    input: string;
    subtotal?: number;
    discount?: number;
    change: (value: string) => void;
    apply: (value: string) => void;
    disabled: boolean;
}

export function CheckoutCoupons({ code, input, subtotal, discount, change, apply, disabled }: Props) {
    const tr = useLabels();
    const { locale } = useLanguage();
    const t = useWords();
    const coupons = useQuery({
        queryKey: ["storefront-content"],
        queryFn: getStorefrontContent,
        staleTime: 0,
        refetchInterval: pollEvery(60000),
        refetchOnWindowFocus: true,
    });
    const offers = coupons.data?.offers ?? [];
    return (
        <fieldset className="coupon-box min-w-0 space-y-3" disabled={disabled}>
            <legend className="flex items-center gap-2 pb-3 font-semibold">
                <TicketPercent size={19} /> {t("Coupons", "कूपन", "کوپن")}
            </legend>
            {coupons.isError && (
                <button type="button" className="underline text-sm" onClick={() => void coupons.refetch()}>
                    {tr("Could not load coupons. Retry")}</button>
            )}
            {offers.length > 0 && (
                <div className="grid gap-2 max-h-72 overflow-auto">
                    {offers.map((offer) => {
                        const min = offer.minimumSubtotalPaise ?? 0;
                        const short = subtotal != null && subtotal < min;
                        const active = code === offer.code && discount !== undefined;
                        return (
                            <div key={offer.code} className="coupon-row" data-active={active}>
                                <div className="min-w-0 wrap-anywhere">
                                    <strong dir="ltr">{offer.code}</strong>
                                    <div className="font-medium">
                                        {offer.discountType === "percentage"
                                            ? offer.discountPercent + "%"
                                            : formatRupees(offer.discountPaise ?? 0)}{" "}
                                        {tr("off")} {offer.maximumDiscountPaise
                                            ? " " + tr("up to") + " " + formatRupees(offer.maximumDiscountPaise)
                                            : ""}
                                    </div>
                                    <small>
                                        {min ? tr("Minimum") + " " + formatRupees(min) + " · " : ""}{tr("Ends")}{" "}
                                        {new Date(Date.parse(offer.validUntil) - 1).toLocaleDateString(
                                            locale + "-IN",
                                            {
                                                day: "numeric",
                                                month: "short",
                                                year: "numeric",
                                                timeZone: "Asia/Kolkata",
                                            },
                                        )}
                                    </small>
                                    {short && (
                                        <small className="block">
                                            {tr("Add")} <bdi dir="ltr">{formatRupees(min - subtotal)}</bdi> {tr("in prints to qualify")}</small>
                                    )}
                                </div>
                                <button
                                    className="min-h-11 px-2 font-semibold text-primary disabled:text-stone-500"
                                    type="button"
                                    aria-label={(active ? tr("Remove ") : tr("Apply ")) + offer.code}
                                    disabled={short && !active}
                                    onClick={() => apply(active ? "" : offer.code)}
                                >
                                    {active ? t("Remove", "हटाएँ", "ہٹائیں") : t("Apply", "लगाएँ", "لگائیں")}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
            <div className="flex gap-2 items-end">
                <label className="grow min-w-0">
                    {t("Offer code (optional)", "ऑफ़र कोड (वैकल्पिक)", "آفر کوڈ (اختیاری)")}
                    <input
                        maxLength={32}
                        autoComplete="off"
                        dir="ltr"
                        value={input}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                if (input.trim()) apply(input.trim());
                            }
                        }}
                        onChange={(e) => change(e.target.value.toUpperCase())}
                    />
                </label>
                <button
                    className="secondary shrink-0"
                    type="button"
                    disabled={!input.trim()}
                    onClick={() => apply(code ? "" : input.trim())}
                >
                    {code ? t("Clear", "हटाएँ", "ہٹائیں") : t("Apply code", "कोड लगाएँ", "کوڈ لگائیں")}
                </button>
            </div>
            {code && discount !== undefined && (
                <p role="status" className="text-sm">
                    {tr("Applied")} <bdi dir="ltr">{code}</bdi>{tr(". You save")} <bdi dir="ltr">{formatRupees(discount)}</bdi>.
                </p>
            )}
        </fieldset>
    );
}
