import assert from 'node:assert/strict';
import test from 'node:test';
import { POSTER_SIZES, validatePosterForm, validateTextDirections, validateWeddingForm } from './curatedPrintForms';

const wedding = {
    eventType: 'Both',
    groomName: 'محمد Quasim',
    groomFather: 'अब्दुल रहीम',
    printBrideName: false,
    brideName: '',
    brideFather: 'فاطمہ کے والد',
    eventDate: '2027-02-18',
    eventTime: '18:30',
    venue: 'گاؤں کا گھر · Village House',
    rsvpWording: 'Muntazir',
    relativesNames: 'आमंत्रित परिवार',
};

test('wedding details preserve Unicode and remove a disabled bride name', () => {
    const result = validateWeddingForm(wedding);
    assert.equal(result.valid, true);
    if (!result.valid) return;
    assert.equal(result.data.groomName, 'محمد Quasim');
    assert.equal(result.data.groomFather, 'अब्दुल रहीम');
    assert.equal(result.data.brideFather, 'فاطمہ کے والد');
    assert.equal('brideName' in result.data, false);
});

test('wedding form requires all required details and conditional bride name', () => {
    assert.equal(validateWeddingForm({ ...wedding, eventDate: '2027-02-30' }).valid, false);
    assert.equal(validateWeddingForm({ ...wedding, printBrideName: true, brideName: '' }).valid, false);
    const result = validateWeddingForm({ ...wedding, printBrideName: true, brideName: 'عائشہ' });
    assert.equal(result.valid, true);
    if (result.valid) assert.equal(result.data.brideName, 'عائشہ');
});

test('poster form accepts only the plain-language size choices and requires content', () => {
    for (const posterSize of POSTER_SIZES) {
        assert.equal(validatePosterForm({ posterSize, textContent: 'اردو متن / Hindi / English' }).valid, true);
    }
    assert.equal(validatePosterForm({ posterSize: 'A0', textContent: 'Text' }).valid, false);
    assert.equal(validatePosterForm({ posterSize: POSTER_SIZES[0], textContent: '  ' }).valid, false);
});

test('direction overrides accept only auto, ltr, and rtl values', () => {
    assert.deepEqual(validateTextDirections({ venue: 'rtl', heading: 'ltr' }), { valid: true, data: { venue: 'rtl', heading: 'ltr' } });
    assert.equal(validateTextDirections({ venue: 'sideways' }).valid, false);
});
