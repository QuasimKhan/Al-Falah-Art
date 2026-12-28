import type { Express } from 'express';

export function registerHealth(app: Express, connected: () => boolean) {
    app.get('/api/health', (_req, res) => {
        res.status(200).json({ status: 'ok', version: '1.0.0', message: 'Al Falah Art API is running' });
    });
    app.get('/api/v1/health', (_req, res) => {
        const ready = connected();
        res.status(ready ? 200 : 503).json({
            status: ready ? 'ok' : 'not_ready',
            version: '1.0.0',
            database: ready ? 'connected' : 'disconnected',
        });
    });
}
