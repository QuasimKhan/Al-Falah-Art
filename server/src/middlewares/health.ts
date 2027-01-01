import type { Express } from 'express';

export function registerHealth(app: Express, connected: () => boolean) {
    for (const path of ['/api/health','/api/v1/health']) app.get(path, (_req, res) => {
        const ready = connected();
        res.set('Cache-Control', 'private, no-store').status(ready ? 200 : 503).json({
            status: ready ? 'ok' : 'not_ready',
            version: '1.0.0',
            database: ready ? 'connected' : 'disconnected',
        });
    });
}
