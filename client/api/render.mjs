import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publicOrigin, resolveApiBase } from '../src/lib/origins.js';
import { createRenderer } from '../renderer.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const split = process.env.VERCEL === '1';
const local = !split && (process.env.NODE_ENV !== 'production' || process.env.LOCAL_DOCKER_BUILD === '1');
const webOrigin = publicOrigin(process.env.PUBLIC_URL || (local ? 'http://localhost:4173' : ''), local);
const internalApi = split ? resolveApiBase(process.env.VITE_API_URL, { split }).slice(0, -4)
    : (process.env.INTERNAL_API_URL || 'http://localhost:5000').replace(/\/$/, '');
const { render, shopPages } = await import(pathToFileURL(join(dist, 'server/entry-server.js')).href);
const index = await readFile(join(dist, 'index.html'), 'utf8');

export default createRenderer({ dist, render, shopPages, index, webOrigin, internalApi });
