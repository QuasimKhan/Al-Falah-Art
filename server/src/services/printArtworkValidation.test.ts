import assert from 'node:assert/strict';
import test from 'node:test';
import {
    inspectPrintArtwork,
    validateArtworkCount,
    validatePrintSpecifications,
} from './printArtworkValidation';

function png(width: number, height: number) {
    const buffer = Buffer.alloc(24);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer);
    buffer.write('IHDR', 12, 'ascii');
    buffer.writeUInt32BE(width, 16);
    buffer.writeUInt32BE(height, 20);
    return buffer;
}

test('artwork content must match its actual supported file signature and configured resolution', () => {
    assert.deepEqual(inspectPrintArtwork(png(1800, 1200), 'image/png', { width: 1200, height: 1000 }), {
        mimeType: 'image/png',
        width: 1800,
        height: 1200,
    });
    assert.throws(() => inspectPrintArtwork(png(100, 100), 'image/png', { width: 1200, height: 1000 }), /at least 1200/);
    assert.throws(() => inspectPrintArtwork(png(1800, 1200), 'application/pdf'), /does not match/);
    assert.throws(() => inspectPrintArtwork(Buffer.from('%PDF-1.7'), 'image/png'), /does not match/);
    assert.deepEqual(inspectPrintArtwork(Buffer.from('%PDF-1.7'), 'application/pdf'), { mimeType: 'application/pdf' });
    assert.throws(() => inspectPrintArtwork(Buffer.from('not artwork'), 'image/jpeg'), /valid PDF, JPEG, or PNG/);
    assert.throws(() => inspectPrintArtwork(Buffer.alloc(20 * 1024 * 1024 + 1), 'application/pdf'), /20 MiB or smaller/);
});

test('artwork count is capped and print specifications use only configured options', () => {
    assert.throws(() => validateArtworkCount(6), /up to 5/);
    assert.deepEqual(validatePrintSpecifications({
        dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'mm' }],
        paperGsmOptions: [130, 170],
        finishes: ['matte'],
        bleedOptionsMm: [3],
    }, {
        dimensionLabel: 'A3',
        paperGsm: '170',
        finish: 'matte',
        bleedMm: 3,
        marginNotes: 'Keep text clear of trim.',
    }), {
        dimension: { label: 'A3', width: 297, height: 420, unit: 'mm' },
        paperGsm: 170,
        finish: 'matte',
        bleedMm: 3,
        marginNotes: 'Keep text clear of trim.',
    });
    assert.throws(() => validatePrintSpecifications({
        dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'mm' }],
        paperGsmOptions: [],
        finishes: [],
        bleedOptionsMm: [],
    }, { dimensionLabel: 'A4' }), /no longer available/);
});
