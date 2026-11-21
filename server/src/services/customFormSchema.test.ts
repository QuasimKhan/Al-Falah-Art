import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormSnapshot, customFormSchema, validateCustomFormData } from './customFormSchema';

test('custom form schemas allow only known field types and unique keys', () => {
    const fields = [
        { key: 'invitation_text', label: { en: 'Invitation text', ur: 'دعوت کا متن' }, type: 'textarea', required: true, direction: 'rtl', maxLength: 500 },
        { key: 'event_type', label: 'Event type', type: 'select', options: [{ value: 'nikah', label: 'Nikah' }] },
    ];
    assert.equal(customFormSchema.safeParse(fields).success, true);
    assert.equal(customFormSchema.safeParse([{ key: 'unsafe', label: 'Code', type: 'html' }]).success, false);
    assert.equal(customFormSchema.safeParse([{ key: 'one', label: 'One', type: 'text' }, { key: 'one', label: 'Two', type: 'text' }]).success, false);
    assert.equal(customFormSchema.safeParse([{ key: 'choice', label: 'Choice', type: 'select' }]).success, false);
});

test('custom form values enforce configured rules and preserve multilingual Unicode', () => {
    const fields = [
        { key: 'invitation_text', label: 'Invitation', type: 'textarea', required: true, direction: 'rtl', minLength: 4, maxLength: 80 },
        { key: 'copies', label: 'Copies', type: 'number', minimum: 100, maximum: 1000 },
        { key: 'event_date', label: 'Date', type: 'date', required: true },
        { key: 'event_time', label: 'Time', type: 'time' },
    ];
    const input = { invitation_text: 'دعوت نامہ नमस्ते English', copies: 200, event_date: '2026-11-20', event_time: '18:30' };
    const result = validateCustomFormData(fields, input);
    assert.equal(result.valid, true);
    if (result.valid) assert.equal(result.data.invitation_text, input.invitation_text);

    const invalid = validateCustomFormData(fields, { invitation_text: 'ok', copies: 10, event_date: '2026-02-31', extra: 'not configured' });
    assert.equal(invalid.valid, false);
    if (!invalid.valid) {
        assert.equal(invalid.errors.invitation_text, 'Enter at least 4 characters.');
        assert.equal(invalid.errors.copies, 'Enter a number of at least 100.');
        assert.equal(invalid.errors.event_date, 'Enter a valid date.');
        assert.equal(invalid.errors.extra, 'This field is not part of the current form.');
    }
});

test('form schema snapshots are detached from later category edits', () => {
    const current = [{ key: 'venue', label: 'Venue', type: 'text' }];
    const snapshot = createFormSnapshot(4, current);
    current[0].label = 'Updated venue prompt';
    current.push({ key: 'time', label: 'Time', type: 'time' });
    assert.equal(snapshot.version, 4);
    assert.deepEqual(snapshot.fields, [{ key: 'venue', label: 'Venue', type: 'text' }]);
    assert.throws(() => createFormSnapshot(0, []), /positive integer/);
});
