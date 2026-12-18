import express, { Request, Response } from "express";
import mongoose from 'mongoose';
import { serverEnvironment } from './config/env';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from './auth/passport';
import cors from "cors";
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { connectDB } from './config/db';
import { errorHandler } from './middlewares/errorHandler';
import morgan from "morgan";

import catalogRoutes from './routes/catalogRoutes';
import adminCatalogRoutes from './routes/adminCatalogRoutes';
import enquiryRoutes from './routes/enquiryRoutes'
import authRoutes from './routes/authRoutes'
import { settleRazorpayWebhook } from './controllers/orderPaymentController';
import paymentRoutes from "./routes/paymentRoutes"
import orderRoutes from './routes/orderRoutes';
import adminOrderRoutes from './routes/adminOrderRoutes';
import notificationRoutes from './routes/notificationRoutes';
import { deliverPendingEmails } from './services/communications';
import { releaseExpiredStockReservations } from './services/stockReservations';
import customerRoutes from './routes/customerRoutes';
import adminCustomerRoutes from './routes/adminCustomerRoutes';
const app = express();

if (serverEnvironment.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}

//Middlewares
app.use(helmet());
app.use(morgan('dev'));
app.use(cors({
    origin: serverEnvironment.CLIENT_URL,
    credentials: true
}));
app.post('/api/v1/payments/webhook', express.raw({ type: 'application/json' }), settleRazorpayWebhook);

app.use(express.json());
app.use(cookieParser());
app.use(session({
    name: 'al-falah.oauth',
    secret: serverEnvironment.OAUTH_SESSION_SECRET ?? serverEnvironment.JWT_SECRET,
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
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 10 * 60 * 1000,
    },
}));
app.use(passport.initialize());

//routes
app.use('/api/v1/catalog', catalogRoutes)
app.use('/api/v1/admin', adminCatalogRoutes);
app.use('/api/v1/enquiries', enquiryRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/admin/orders', adminOrderRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/admin', adminCustomerRoutes);



// Health Check Route
app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', version: '1.0.0', message: 'Al Falah Art API is running' });
});
app.get('/api/v1/health', (_req: Request, res: Response) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'not_ready', version: '1.0.0', database: ready ? 'connected' : 'disconnected' });
});



// Global Error Handler (Must be the last middleware)
app.use(errorHandler);

const PORT = serverEnvironment.PORT;

async function startServer() {
    await connectDB();
    const emailWorker = setInterval(() => { void deliverPendingEmails().catch((error) => console.error('[EMAIL_OUTBOX]', error)); }, 30_000);
    emailWorker.unref();
    let reservationWorkerActive = false;
    const reservationWorker = setInterval(() => {
        if (reservationWorkerActive) return;
        reservationWorkerActive = true;
        void releaseExpiredStockReservations()
            .catch((error) => console.error('[STOCK_RESERVATION_EXPIRY]', error))
            .finally(() => { reservationWorkerActive = false; });
    }, 30_000);
    reservationWorker.unref();
    app.listen(PORT, () => console.log(`Server is running on http://localhost:${PORT}`));
}

void startServer().catch((error: unknown) => {
    console.error('[STARTUP]', error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
