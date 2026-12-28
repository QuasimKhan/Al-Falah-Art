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
test('custom sheets filter material, fit and quantity, then bill the winning stock key', () => {
    const large = { ...row, id: 'large', stockKey: 'large-stock', width: 18, height: 24, unit: 'inch' as const };
    const small = { ...large, id: 'small', stockKey: 'small-stock', width: 12, height: 18,
        tiers: [{ minQty: 10, maxQty: 99, unitPricePaise: 1000 }] };
    const wrong = { ...small, id: 'wrong', quality: 'other', tiers: row.tiers };
    const sheet = { ...rules, method: 'sheet' as const };
    const pick = { variantId: large.id, width: 11, height: 17, unit: 'inch' as const };
    const choices = [wrong, small, large];
    assert.equal(priceVariant(choices, sheet, pick, 1)?.printChoice.stockKey, large.stockKey);
    const ten = priceVariant(choices, sheet, pick, 10)!;
    assert.equal(ten.printChoice.stockKey, small.stockKey);
    assert.match(ten.printChoice.label, /11 × 17 inch/);
    assert.equal(ten.printChoice.basis, 'Sheet 12 × 18 inch');
    assert.equal(ten.unitPricePaise, 1000);
    const turned = { ...pick, width: 17, height: 11 };
    assert.equal(priceVariant(choices, sheet, turned, 10)?.printChoice.variantId, large.id);
    assert.equal(priceVariant(choices, { ...sheet, rotate: true }, turned, 10)?.printChoice.variantId, small.id);
    assert.throws(() => priceVariant(choices, sheet, { ...pick, width: 24 }, 10), /matching sheet/);
    assert.throws(() => priceVariant(choices, sheet, { ...pick, width: 11.001 }, 10), /decimal/);
    assert.ok(priceVariant(choices, sheet, { ...pick, width: 11.01 }, 10));
    const tie = { ...small, id: 'a', stockKey: 'tie' };
    assert.equal(priceVariant([...choices, tie], sheet, pick, 10)?.printChoice.stockKey, 'tie');
    const shared = { ...tie, sharedRatesFrom: small.id, tiers: row.tiers };
    assert.equal(priceVariant([...choices, shared], sheet, pick, 1)?.printChoice.stockKey, large.stockKey);
    assert.equal(priceVariant([...choices, shared], sheet, pick, 10)?.unitPricePaise, 1000);
    for (const sharedRatesFrom of [shared.id, large.id, 'missing']) {
        const chain = { ...small, id: 'b', sharedRatesFrom };
        assert.throws(() => priceVariant([...choices, shared, chain], sheet, pick, 10), /direct same-size/);
    }
});
