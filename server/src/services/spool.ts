import { createWriteStream, createReadStream, unlink } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { pipeline, Readable } from 'node:stream';
import type { StorageEngine } from 'multer';

// Only the format header stays resident. Private temporary files never become public URLs.
export const spool: StorageEngine = {
    _handleFile(req, file, done) {
        const path = join(tmpdir(), 'afa-' + randomUUID());
        const hash = createHash('sha256');
        const header = Buffer.alloc(256 * 1024);
        let size = 0;
        const cleanup = () => unlink(path, () => {});
        req.res?.once('close', cleanup);
        file.stream.on('data', (chunk: Buffer) => {
            if (size < header.length) chunk.copy(header, size);
            size += chunk.length;
            hash.update(chunk);
        });
        pipeline(file.stream, createWriteStream(path, { flags: 'wx', mode: 0o600 }), (error) => {
            if (error || req.aborted) {
                cleanup();
                return done(error || Error('Upload interrupted'));
            }
            done(null, {
                path,
                size,
                buffer: header.subarray(0, size),
                sha256: hash.digest('hex'),
            } as Partial<Express.Multer.File>);
        });
    },
    _removeFile(_req, file, done) {
        unlink(file.path, () => done(null));
    },
};
export function uploadSource(file: Express.Multer.File) {
    return file.path ? createReadStream(file.path) : Readable.from(file.buffer);
}
export function uploadIdentity(file: Express.Multer.File & { sha256?: string }) {
    return file.sha256 ? { size: file.size, sha256: file.sha256 } : file.buffer;
}
