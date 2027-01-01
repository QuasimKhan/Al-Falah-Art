import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell } from './report.js';
test('spreadsheet formulas are neutralized before CSV quoting', () => {
    for (const cell of [' =SUM(1)', '+1', '-2', '@formula', '\\t=1'.replace('\\t', '\t')])
        assert.equal(csvCell(cell)[1], "'");
    assert.equal(csvCell('a"b'), '"a""b"');
});
