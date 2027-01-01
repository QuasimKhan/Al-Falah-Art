import { formatRupees as rs } from '../../lib/catalog';
import { useLanguage, useWords } from '../../lib/studio';
import type { Quote, LocalText } from '../../../../shared/print';
export function Saving({ price, before, label }: { price: number; before?: number; label?: LocalText }) {
    const { locale } = useLanguage();
    const t = useWords();
    if (!before || before <= price) return null;
    return (
        <span className="block text-sm tabular-nums text-primary">
            <s dir="ltr">{rs(before)}</s> · {Math.floor(((before - price) * 100) / before)}%{' '}
            {t('off', 'छूट', 'رعایت')} · {t('Save', 'बचत', 'بچت')} <bdi>{rs(before - price)}</bdi> {label?.[locale]}
        </span>
    );
}
export function Charges({ quote: q }: { quote: Quote }) {
    const { locale } = useLanguage();
    const t = useWords();
    const f = q.feeBreakdownSnapshot;
    return (
        <div className="text-sm tabular-nums space-y-1">
            <Saving price={q.unitPricePaise} before={q.compareAtPaise} label={q.offerLabel} />
            {!!q.promotionDiscountPaise && (
                <p>
                    {t('Promotion included', 'ऑफ़र शामिल', 'رعایت شامل')} −{rs(q.promotionDiscountPaise)}
                </p>
            )}
            {f && f.platformFeeTotalPaise > 0 && (
                <details>
                    <summary className="cursor-pointer font-semibold">
                        {f.label[locale]} · <bdi>{rs(f.platformFeeTotalPaise)}</bdi> ⓘ
                    </summary>
                    <p>
                        {t(
                            'Covers payment processing, including GST',
                            'भुगतान प्रक्रिया शुल्क, जीएसटी सहित',
                            'ادائیگی کی کارروائی، جی ایس ٹی سمیت',
                        )}{' '}
                        {rs(f.platformFeeGstPaise)} ·{' '}
                        {f.refundable
                            ? t('Refundable', 'वापसी योग्य', 'قابل واپسی')
                            : t('Non-refundable', 'वापसी नहीं', 'ناقابل واپسی')}
                    </p>
                </details>
            )}
        </div>
    );
}
