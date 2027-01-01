import type { FeeConfig, LocalText } from '../../../../shared/print';
export type ProductTerms = {
    fulfillmentType?: 'PRINT_CUSTOM' | 'READY_TO_SHIP';
    sku?: string;
    shippingDimensionsCm?: number[] | null;
    compareAtPaise?: number | null;
    offerLabel?: LocalText | null;
};
const blank = { en: '', hi: '', ur: '' };
export function ProductFields({ value, onChange }: { value: ProductTerms; onChange: (v: ProductTerms) => void }) {
    const change = (p: ProductTerms) => onChange({ ...value, ...p });
    return (
        <fieldset className="commerce-fields col-span-full">
            <legend>Fulfillment and pricing</legend>
            <label>
                Product type
                <select
                    value={value.fulfillmentType ?? 'PRINT_CUSTOM'}
                    onChange={(e) => change({ fulfillmentType: e.target.value as ProductTerms['fulfillmentType'] })}
                >
                    <option value="PRINT_CUSTOM">Custom print</option>
                    <option value="READY_TO_SHIP">Ready to ship</option>
                </select>
            </label>
            <label>
                SKU
                <input value={value.sku ?? ''} maxLength={64} onChange={(e) => change({ sku: e.target.value })} />
            </label>
            <label>
                Compare at (paise)
                <input
                    type="number"
                    min="1"
                    value={value.compareAtPaise ?? ''}
                    onChange={(e) => change({ compareAtPaise: Number(e.target.value) || null })}
                />
            </label>
            {value.fulfillmentType === 'READY_TO_SHIP' && (
                <>
                    <p>Open stock in Inventory before listing. Use the default stock name for a single SKU.</p>
                    {['Length', 'Width', 'Height'].map((title, i) => (
                        <label key={title}>
                            {title} (cm)
                            <input
                                type="number"
                                min="1"
                                max="1000"
                                value={value.shippingDimensionsCm?.[i] || ''}
                                onChange={(e) => {
                                    const dims = [...(value.shippingDimensionsCm ?? [0, 0, 0])];
                                    dims[i] = +e.target.value;
                                    change({ shippingDimensionsCm: dims.some(Boolean) ? dims : null });
                                }}
                            />
                        </label>
                    ))}
                </>
            )}
            {(['en', 'hi', 'ur'] as const).map((l) => (
                <label key={l}>
                    Offer label ({l})
                    <input
                        dir="auto"
                        required={!!value.offerLabel}
                        value={value.offerLabel?.[l] ?? ''}
                        onChange={(e) => {
                            const labels = { ...(value.offerLabel ?? blank), [l]: e.target.value };
                            change({ offerLabel: Object.values(labels).some(Boolean) ? labels : null });
                        }}
                    />
                </label>
            ))}
        </fieldset>
    );
}
const initial: FeeConfig = {
    enabled: false,
    feeMode: 'ABSORB',
    percentBps: 200,
    gstOnFeePercentBps: 1800,
    flatFeePaise: 0,
    minFeePaise: 0,
    maxFeePaise: null,
    appliesToOnlineOnly: true,
    partialInstallmentBehavior: 'EACH',
    refundable: true,
    label: { en: 'Platform & payment fee', hi: 'प्लेटफ़ॉर्म और भुगतान शुल्क', ur: 'پلیٹ فارم اور ادائیگی کی فیس' },
};
export function FeeFields({ value = initial, onChange }: { value?: FeeConfig; onChange: (v: FeeConfig) => void }) {
    const change = (next: Partial<FeeConfig>) => onChange({ ...value, ...next });
    return (
        <fieldset className="commerce-fields col-span-full">
            <legend>Payment fee recovery</legend>
            <label>
                Calculation
                <select
                    value={value.feeMode}
                    onChange={(e) => change({ feeMode: e.target.value as FeeConfig['feeMode'] })}
                >
                    {['ABSORB', 'ADDITIVE_PERCENT', 'GROSS_UP', 'FLAT', 'HYBRID'].map((m) => (
                        <option key={m}>{m}</option>
                    ))}
                </select>
            </label>
            <label>
                Apply on
                <select
                    value={value.partialInstallmentBehavior}
                    onChange={(e) =>
                        change({
                            partialInstallmentBehavior: e.target.value as FeeConfig['partialInstallmentBehavior'],
                        })
                    }
                >
                    <option value="EACH">Each installment</option>
                    <option value="ADVANCE_ONLY">Advance only</option>
                </select>
            </label>
            {(['enabled', 'appliesToOnlineOnly', 'refundable'] as const).map((k, i) => (
                <label key={k}>
                    <input type="checkbox" checked={value[k]} onChange={(e) => change({ [k]: e.target.checked })} />{' '}
                    {['Enable fees', 'Online payments only', 'Refundable'][i]}
                </label>
            ))}
            {(['percentBps', 'gstOnFeePercentBps', 'flatFeePaise', 'minFeePaise', 'maxFeePaise'] as const).map(
                (k, i) => (
                    <label key={k}>
                        {
                            [
                                'Gateway (bps)',
                                'GST on fee (bps)',
                                'Flat (paise)',
                                'Minimum (paise)',
                                'Cap (paise, optional)',
                            ][i]
                        }
                        <input
                            type="number"
                            min="0"
                            value={value[k] ?? ''}
                            onChange={(e) =>
                                change({ [k]: !e.target.value && k === 'maxFeePaise' ? null : +e.target.value })
                            }
                        />
                    </label>
                ),
            )}
            {(['en', 'hi', 'ur'] as const).map((l) => (
                <label key={l}>
                    Label ({l})
                    <input
                        dir="auto"
                        required
                        value={value.label[l]}
                        onChange={(e) => change({ label: { ...value.label, [l]: e.target.value } })}
                    />
                </label>
            ))}
        </fieldset>
    );
}
