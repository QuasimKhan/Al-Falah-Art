import assert from 'node:assert/strict';
import test from 'node:test';
import Enquiry from './Enquiry';

test('legacy enquiry form definitions are stored in an immutable versioned snapshot', () => {
    const snapshotPath = Enquiry.schema.path('formSchemaSnapshot');
    assert.equal(snapshotPath.options.immutable, true);
    assert.ok(snapshotPath.schema?.path('version'));
    assert.ok(snapshotPath.schema?.path('fields'));
});
