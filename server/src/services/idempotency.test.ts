import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequestFingerprint, readIdempotencyKey } from './idempotency';

test('request fingerprints are stable for object key order and include uploaded file content', () => {
    const first = createRequestFingerprint({ quantity: '100', customization: { groom: 'A', bride: 'B' } }, [Buffer.from('artwork')]);
    const reordered = createRequestFingerprint({ customization: { bride: 'B', groom: 'A' }, quantity: '100' }, [Buffer.from('artwork')]);
    const changedFile = createRequestFingerprint({ quantity: '100', customization: { groom: 'A', bride: 'B' } }, [Buffer.from('different artwork')]);

    assert.equal(first, reordered);
    assert.notEqual(first, changedFile);
});

test('idempotency keys are bounded and restricted to safe header characters', () => {
    assert.equal(readIdempotencyKey('  order:attempt-123  '), 'order:attempt-123');
    assert.equal(readIdempotencyKey('short'), null);
    assert.equal(readIdempotencyKey('invalid key with spaces'), null);
    assert.equal(readIdempotencyKey('x'.repeat(129)), null);
});
