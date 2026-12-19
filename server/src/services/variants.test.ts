import { priceVariant, promises } from './variants';
import assert from 'node:assert/strict';
import test from 'node:test';
const row = {
    id: '1',
    label: 'Flex',
    stockKey: 'default',
    width: 3,
    height: 2,
    unit: 'ft' as const,
    reference: 'shop sign',
    tiers: [{ minQty: 1, maxQty: 99, unitPricePaise: 3000 }],
};
const rules = { minWidth: 1, maxWidth: 100, minHeight: 1, maxHeight: 100, method: 'area' as const, rotate: false };
test('custom sizing and dates', () => {
    const pick = { variantId: '1', width: 36, height: 24, unit: 'inch' as const };
    for (const selection of [pick, { variantId: '1' }])
        assert.equal(priceVariant([row], rules, selection, 2)!.unitPricePaise * 2, 36000);
    assert.throws(() => priceVariant([row], rules, pick, 100));
    assert.throws(() => priceVariant([row], rules, { ...pick, width: 0 }, 1));
    assert.throws(() => priceVariant([row], rules, { variantId: 'gone' }, 1));
    const paper = { ...row, width: 12, height: 18, unit: 'inch' as const, id: '2' };
    assert.equal(
        priceVariant([row, paper], { ...rules, method: 'sheet' }, { ...pick, width: 11, height: 17 }, 1)?.printChoice
            .variantId,
        '2',
    );
    const now = new Date('2026-03-31T20:00:00Z');
    assert.deepEqual(promises(2, 3, true, now), {
        estimatedReadyDate: '2026-04-03',
        estimatedDeliveryDate: '2026-04-06',
    });
    assert.equal(promises(0, 0, false, now).estimatedReadyDate, '2026-04-01');
});
