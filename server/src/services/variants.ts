import type { PrintVariant, CustomSizing, SizeChoice } from '../../../shared/print';
import { AppError } from '../utils/AppError';

function hundredths(n: number, unit: 'inch' | 'ft') {
    if (
        !Number.isFinite(n) ||
        n <= 0 ||
        n > 10000 ||
        Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ||
        !['inch', 'ft'].includes(unit)
    )
        throw new AppError('Enter positive dimensions with up to two decimal places', 400);
    return Math.round(n * 100) * (unit === 'ft' ? 12 : 1);
}
export function priceVariant(
    rows: PrintVariant[] | undefined,
    rules: CustomSizing | undefined,
    choice: SizeChoice | undefined,
    quantity: number,
) {
    if (!rows?.length && !choice) return;
    const selected = rows?.find((v) => v.id === choice?.variantId);
    if (!selected || !choice || !rows) throw new AppError('Choose an available print size', 400);
    const custom = choice.width !== undefined || choice.height !== undefined;
    const unit = custom ? choice.unit! : selected.unit;
    const width = custom ? choice.width! : selected.width,
        height = custom ? choice.height! : selected.height;
    const w = hundredths(width, unit),
        h = hundredths(height, unit);
    function rate(row: PrintVariant) {
        const source = row.sharedRatesFrom ? rows?.find(item => item.id === row.sharedRatesFrom) : row;
        if (!source || source.sharedRatesFrom || row.width !== source.width || row.height !== source.height ||
            row.unit !== source.unit) throw new AppError('This price list needs a direct same-size rate', 409);
        const matches = source.tiers.filter(t => quantity >= t.minQty && (t.maxQty == null || quantity <= t.maxQty));
        if (matches.length > 1) throw new AppError('Overlapping rates need review', 409);
        const tier = matches[0];
        if (tier && (!Number.isSafeInteger(tier.unitPricePaise) || tier.unitPricePaise < 0))
            throw new AppError('Invalid print rate', 409);
        return tier;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new AppError('Invalid quantity', 400);
    let bill = selected;
    let tier = rate(selected);
    if (custom) {
        if (
            !rules ||
            w < Math.round(rules.minWidth * 100) ||
            w > Math.round(rules.maxWidth * 100) ||
            h < Math.round(rules.minHeight * 100) ||
            h > Math.round(rules.maxHeight * 100)
        )
            throw new AppError('Check the minimum and maximum print dimensions', 400);
        if (rules.method === 'sheet') {
            const fit = rows
                .filter((v) =>
                    ['quality', 'gsm', 'finish', 'backing', 'color'].every(
                        (key) => v[key as keyof PrintVariant] === selected[key as keyof PrintVariant],
                    ),
                )
                .map((v) => ({ v, x: hundredths(v.width, v.unit), y: hundredths(v.height, v.unit) }))
                .filter(({ x, y }) => (x >= w && y >= h) || (rules.rotate && x >= h && y >= w))
                .map(item => ({ ...item, tier: rate(item.v) }))
                .filter(item => item.tier)
                .sort((a, b) => a.x * a.y - b.x * b.y || (a.v.id < b.v.id ? -1 : a.v.id > b.v.id ? 1 : 0))[0];
            if (!fit) throw new AppError('No matching sheet covers this size and quantity', 400);
            bill = fit.v;
            tier = fit.tier;
        }
    }
    if (!tier) throw new AppError('Choose a quantity covered by this size', 400);
    const area = rules?.method === 'area';
    const value = area
        ? Number((BigInt(w) * BigInt(h) * BigInt(tier.unitPricePaise) + 720000n) / 1440000n)
        : tier.unitPricePaise;
    if (!Number.isSafeInteger(value) || value < 0 || (!value && tier.unitPricePaise))
        throw new AppError('Size cannot be priced safely', 400);
    const basis = area
        ? ((w * h) / 1440000).toFixed(4) + ' ft² × ₹' + tier.unitPricePaise / 100
        : 'Sheet ' + bill.width + ' × ' + bill.height + ' ' + bill.unit;
    const label = [
        bill.label,
        width + ' × ' + height + ' ' + unit,
        bill.quality,
        bill.gsm && bill.gsm + ' GSM',
        bill.backing,
        bill.finish,
        bill.color,
    ]
        .filter(Boolean)
        .join(' · ');
    return {
        unitPricePaise: value,
        printChoice: { label, stockKey: bill.stockKey, basis, variantId: bill.id, ratePaise: tier.unitPricePaise },
    };
}

export function promises(processing: number, transit: number, courier: boolean, now = new Date()) {
    const day = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
    const date = (offset: number) =>
        new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
    return {
        estimatedReadyDate: date(processing),
        estimatedDeliveryDate: courier ? date(processing + transit) : undefined,
    };
}
