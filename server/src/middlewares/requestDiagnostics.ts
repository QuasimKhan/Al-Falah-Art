import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

// Log only application-owned route templates. Never fall back to a URL, even on misses.
export function requestDiagnostics(production: boolean, write = (line: string) => console.log(line)): RequestHandler {
    return (req, res, next) => {
        const requestId = randomUUID();
        const started = performance.now();
        res.setHeader('X-Request-ID', requestId);
        if (!req.path.startsWith('/api/v1/catalog/')) res.set('Cache-Control', 'private, no-store');
        res.once('finish', () => {
            const route = typeof req.route?.path === 'string'
                ? (req.route.path.startsWith('/api/') ? '' : res.locals.mount ?? '') + req.route.path
                : 'unmatched';
            const status = res.statusCode;
            const ms = Math.round(performance.now() - started);
            const method = req.method;
            const code = status >= 400 ? 'HTTP_' + status : 'OK';
            write(production
                ? JSON.stringify({ requestId, method, route, status, code, ms })
                : [requestId, method, route, status, code, ms + 'ms'].join(' '));
        });
        next();
    };
}

export const missingRoute: RequestHandler = (_req, res) => {
    res.set('Cache-Control', 'private, no-store').status(404).json({ success: false, message: 'Route not found' });
};
