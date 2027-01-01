import { serviceEvent } from './services/diagnostics';
import { runners, shutdownHandler, workerControl, type WorkerPass } from './services/workerControl';
import { closeOrderStreams } from './services/orderStream';
import { reapAssets } from './services/assetLifecycle';
import { reconcileRefunds } from './services/refunds';
import express from 'express';
import { registerHealth } from './middlewares/health';
import mongoose from 'mongoose';
import { serverEnvironment } from './config/env';
import passport from './auth/passport';
import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { connectDB } from './config/db';
import { validateParams, validateQuery } from './middlewares/apiInputs';
import { requestBudget } from './middlewares/capacity';
import { errorHandler } from './middlewares/errorHandler';
import { requestDiagnostics, missingRoute } from './middlewares/requestDiagnostics';

import mailRoutes, { dispatchCampaign } from './routes/mail';
import records from './routes/records';
import catalogRoutes from './routes/catalogRoutes';
import adminCatalogRoutes from './routes/adminCatalogRoutes';
import enquiryRoutes from './routes/enquiryRoutes';
import authRoutes from './routes/authRoutes';
import { settleRazorpayWebhook, reconcilePending } from './controllers/orderPaymentController';
import paymentRoutes from './routes/paymentRoutes';
import orderRoutes from './routes/orderRoutes';
import adminOrderRoutes from './routes/adminOrderRoutes';
import notificationRoutes from './routes/notificationRoutes';
import { deliverPendingEmails, publishMilestones } from './services/communications';
import { releaseExpiredStockReservations } from './services/stockReservations';
import insights from './routes/insights';
import reviews from './routes/reviews';
import commerce from './routes/commerce';
import cart from './routes/cart';
import customerRoutes from './routes/customerRoutes';
import adminCustomerRoutes from './routes/adminCustomerRoutes';

export const app = express();

const isProduction = serverEnvironment.NODE_ENV === 'production';
const allowedOrigin = serverEnvironment.CLIENT_URL.replace(/\/$/, '');

if (isProduction) {
    app.set('trust proxy', 1);
}

// Security headers
app.use(
    helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
);

app.use(requestDiagnostics(isProduction));
app.use(compression({ level: 3, threshold: 2048, filter: (req,res) =>
    req.path.startsWith('/api/v1/catalog/') && compression.filter(req,res) }));
app.use((_req, res, next) => {
    if (workerControl.stopping) {
        res.set({ 'Retry-After': '5', Connection: 'close' }).status(503).json({ status: 'draining' });
        return;
    }
    next();
});

// CORS
app.use(
    cors({
        origin: allowedOrigin,
        credentials: true,
    }),
);

// Raw body webhook must stay BEFORE express.json()
app.post('/api/v1/payments/webhook', express.raw({ type: 'application/json' }), settleRazorpayWebhook);

app.use(cookieParser());
app.use('/api/v1', validateQuery, requestBudget());
app.use(express.json({ limit: '100kb' }));

// Temporary OAuth attempts use independent Mongo records and browser cookies.
app.use(passport.initialize());

// Capture the static prefix while mounted routers supply the route template.
function mount(prefix: string, router: express.Router) {
    validateParams(router, prefix);
    app.use(prefix, (_req, res, next) => {
        res.locals.mount = prefix;
        next();
    }, router);
}

mount('/api/v1/mail', mailRoutes);
mount('/api/v1/records', records);
mount('/api/v1/catalog', catalogRoutes);
mount('/api/v1/admin', adminCatalogRoutes);
mount('/api/v1/enquiries', enquiryRoutes);
mount('/api/v1/auth', authRoutes);
mount('/api/v1/payments', paymentRoutes);
mount('/api/v1/orders', orderRoutes);
mount('/api/v1/admin/orders', adminOrderRoutes);
mount('/api/v1/notifications', notificationRoutes);
mount('/api/v1/customers', customerRoutes);
mount('/api/v1/admin', adminCustomerRoutes);

mount('/api/v1/cart',cart);
mount('/api/v1',commerce);
mount('/api/v1',reviews);
mount('/api/v1',insights);
registerHealth(app, () => mongoose.connection.readyState === 1);

// Global Error Handler (Must be the last middleware)
app.use(missingRoute);
app.use(errorHandler);

const PORT = serverEnvironment.PORT;

async function startServer() {
    const started = Date.now();
    await connectDB();

    const passes: WorkerPass[] = [
        { name: 'milestones', everyMs: 5000, run: publishMilestones },
        { name: 'outbox', everyMs: 30000, run: deliverPendingEmails },
        { name: 'reservations', everyMs: 30000, run: releaseExpiredStockReservations },
        { name: 'assets', everyMs: 60000, run: reapAssets },
    ];
    if (serverEnvironment.BREVO_API_KEY)
        passes.push({ name: 'campaigns', everyMs: 15000, run: dispatchCampaign });
    if (serverEnvironment.RAZORPAY_KEY_ID) passes.push(
        { name: 'payments', everyMs: 15000, run: reconcilePending },
        { name: 'refunds', everyMs: 15000, run: reconcileRefunds },
    );
    const workers = runners[serverEnvironment.JOB_RUNNER].start(passes);
    const http = app.listen(PORT, () => serviceEvent('LISTENING', 'log', Date.now() - started));
    const shutdown = shutdownHandler({
        graceMs: serverEnvironment.SHUTDOWN_GRACE_MS,
        stopWorkers: workers.stop,
        closeStreams: closeOrderStreams,
        closeHttp: () => new Promise<void>((resolve, reject) => {
            http.close(error => error ? reject(error) : resolve());
            http.closeIdleConnections();
        }),
        disconnect: () => mongoose.disconnect(),
        force: () => {
            serviceEvent('DRAIN_TIMEOUT', 'error');
            http.closeAllConnections();
            process.exit(1);
        },
    });
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

if (require.main === module) {
    void startServer().catch(() => {
        serviceEvent('START_FAILED', 'error');
        process.exitCode = 1;
    });
}
