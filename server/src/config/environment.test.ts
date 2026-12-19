import assert from 'node:assert/strict';
import test from 'node:test';
import { parseServerEnvironment } from './environment';

const validEnvironment = {
    MONGO_URI: 'mongodb://localhost:27017/al-falah-art',
    JWT_SECRET: 'j'.repeat(32),
};

test('parses required core configuration and development defaults', () => {
    const result = parseServerEnvironment(validEnvironment);

    assert.equal(result.PORT, 5000);
    assert.equal(result.CLIENT_URL, 'http://localhost:5173');
    assert.deepEqual(result.adminEmails, []);
    assert.equal(result.csrfSecret, validEnvironment.JWT_SECRET);
});

test('accepts blank optional mail configuration and normalizes the client origin', () => {
    const result = parseServerEnvironment({
        ...validEnvironment,
        CLIENT_URL: 'https://shop.example.org/',
        SMTP_HOST: '', SMTP_PORT: '', SMTP_FROM: '  ', BREVO_FOLDER_ID: '',
    });
    assert.equal(result.CLIENT_URL, 'https://shop.example.org');
    assert.equal(result.SMTP_PORT, undefined);
    assert.equal(result.SMTP_HOST, undefined);
    assert.equal(result.SMTP_FROM, undefined);
    assert.equal(result.BREVO_FOLDER_ID, undefined);
});

test('rejects missing Mongo configuration and weak JWT secrets', () => {
    assert.throws(
        () => parseServerEnvironment({ JWT_SECRET: 'short' }),
        /MONGO_URI/,
    );
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, JWT_SECRET: 'short' }),
        /at least 32 characters/,
    );
});

test('rejects malformed URLs, ports, and admin allowlist entries', () => {
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, CLIENT_URL: 'not-a-url' }),
        /CLIENT_URL/,
    );
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, PORT: '70000' }),
        /PORT/,
    );
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, ADMIN_EMAIL_ALLOWLIST: 'owner-at-example.test' }),
        /ADMIN_EMAIL_ALLOWLIST/,
    );
});

test('requires external credentials as complete groups and in production', () => {
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, GOOGLE_CLIENT_ID: 'client-id' }),
        /Google OAuth settings must be provided together/,
    );
    assert.throws(
        () => parseServerEnvironment({ ...validEnvironment, NODE_ENV: 'production' }),
        /settings are required in production/,
    );
});

test('normalizes the administrator allowlist', () => {
    const result = parseServerEnvironment({
        ...validEnvironment,
        ADMIN_EMAIL_ALLOWLIST: ' Owner@Example.com, staff@example.com ',
    });

    assert.deepEqual(result.adminEmails, ['owner@example.com', 'staff@example.com']);
});
