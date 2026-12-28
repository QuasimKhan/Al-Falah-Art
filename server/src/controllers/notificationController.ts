import type { Request, Response, NextFunction } from 'express';
import Notification from '../models/Notification';
import { AppError } from '../utils/AppError';
import { adminSort, adminWindow } from '../services/adminPages';

export async function listNotifications(req: Request, res: Response, next: NextFunction) {
    try {
        const recipientUserId = req.user!._id;
        const page = adminWindow('alerts:' + recipientUserId, { ...req.query, limit: 20 }, { recipientUserId });
        const [records, unreadCount] = await Promise.all([
            Notification.find(page.where).select('orderId title message eventType readAt createdAt')
                .sort(adminSort).limit(page.limit).lean(),
            Notification.countDocuments({ recipientUserId, readAt: null }),
        ]);
        const { data, pagination } = page.page(records);
        res.json({ success: true, pagination, unreadCount, data: data.map(item => ({
            ...item, targetPath: req.user!.role === 'admin'
                ? '/admin/orders?q=' + encodeURIComponent(String(item.orderId))
                : '/account/orders/' + encodeURIComponent(String(item.orderId)),
        })) });
    } catch (error) { next(error); }
}

export async function markNotificationRead(req: Request, res: Response, next: NextFunction) {
    try {
        const owner = { _id: req.params.id, recipientUserId: req.user!._id };
        const projection = { _id: 1, readAt: 1 };
        const data = await Notification.findOneAndUpdate({ ...owner, readAt: null }, { $set: { readAt: new Date() } },
            { returnDocument: 'after', projection }) ?? await Notification.findOne(owner, projection);
        if (!data) throw new AppError('Notification not found', 404);
        res.json({ success: true, data });
    } catch (error) { next(error); }
}
