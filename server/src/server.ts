import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import { serverEnvironment } from './config/env';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from './auth/passport';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { connectDB } from './config/db';
import { errorHandler } from './middlewares/errorHandler';
import { randomUUID } from 'node:crypto';
import morgan from 'morgan';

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

// Logging: human-readable Morgan in dev, structured JSON in production
if (!isProduction) {
    app.use(morgan('dev'));
}

app.use((req, res, next) => {
    const requestId = randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-ID', requestId);
    if (!req.path.startsWith('/api/v1/catalog/')) {
        res.set('Cache-Control', 'private, no-store');
    }
    if (isProduction) {
        res.on('finish', () =>
            console.log(
                JSON.stringify({
                    requestId,
                    method: req.method,
                    path: req.originalUrl,
                    route: req.route?.path,
                    status: res.statusCode,
                    ms: Date.now() - start,
                }),
            ),
        );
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

app.use(express.json());
app.use(cookieParser());

// Session (used for OAuth flow; safe across dev HTTP and prod HTTPS behind proxy)
app.use(
    session({
        name: 'al-falah.oauth',
        secret: serverEnvironment.OAUTH_SESSION_SECRET ?? serverEnvironment.JWT_SECRET,
        proxy: isProduction,
        store: MongoStore.create({
            mongoUrl: serverEnvironment.MONGO_URI,
            collectionName: 'oauth_sessions',
            ttl: 10 * 60,
            autoRemove: 'native',
        }),
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'none' : 'lax',
            path: '/',
            maxAge: 10 * 60 * 1000,
        },
    }),
);

app.use(passport.initialize());

// Routes
app.use('/api/v1/mail', mailRoutes);
app.use('/api/v1/records', records);
app.use('/api/v1/catalog', catalogRoutes);
app.use('/api/v1/admin', adminCatalogRoutes);
app.use('/api/v1/enquiries', enquiryRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/admin/orders', adminOrderRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/admin', adminCustomerRoutes);

// Health Check Routes
app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', version: '1.0.0', message: 'Al Falah Art API is running' });
});

app.get('/api/v1/health', (_req: Request, res: Response) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({
        status: ready ? 'ok' : 'not_ready',
        version: '1.0.0',
        database: ready ? 'connected' : 'disconnected',
    });
});

// Global Error Handler (Must be the last middleware)
app.use(errorHandler);

const PORT = serverEnvironment.PORT;

async function startServer() {
    await connectDB();

    let publishing = false;
    setInterval(async () => {
        if (publishing) return;
        publishing = true;
        try {
            await publishMilestones();
        } catch {
            console.error('[MILESTONE_WORKER]');
        } finally {
            publishing = false;
        }
    }, 5000).unref();

    let delivering = false;
    const emailWorker = setInterval(() => {
        if (delivering) return;
        delivering = true;
        void deliverPendingEmails()
            .catch(() => console.error('[EMAIL_OUTBOX]'))
            .finally(() => {
                delivering = false;
            });
    }, 30_000);
    emailWorker.unref();

    let campaigning = false;
    setInterval(() => {
        if (campaigning || !serverEnvironment.BREVO_API_KEY) return;
        campaigning = true;
        void dispatchCampaign()
            .catch(() => console.error('[CAMPAIGN_WORKER]'))
            .finally(() => {
                campaigning = false;
            });
    }, 15_000).unref();

    let checking = false;
    setInterval(() => {
        if (checking || !serverEnvironment.RAZORPAY_KEY_ID) return;
        checking = true;
        void reconcilePending()
            .catch(() => console.error('[PAYMENT_RECOVERY]'))
            .finally(() => {
                checking = false;
            });
    }, 15_000).unref();

    let reservationWorkerActive = false;
    const reservationWorker = setInterval(() => {
        if (reservationWorkerActive) return;
        reservationWorkerActive = true;
        void releaseExpiredStockReservations()
            .catch((error) => console.error('[STOCK_RESERVATION_EXPIRY]', error))
            .finally(() => {
                reservationWorkerActive = false;
            });
    }, 30_000);
    reservationWorker.unref();

    app.listen(PORT, () => console.log(`Server is running on http://localhost:${PORT}`));
}

if (require.main === module) {
    void startServer().catch((error: unknown) => {
        console.error('[STARTUP]', error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}