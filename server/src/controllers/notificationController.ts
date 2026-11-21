import type { Request, Response, NextFunction } from 'express';
import Notification from '../models/Notification';
import { AppError } from '../utils/AppError';
export async function listNotifications(req: Request, res: Response, next: NextFunction) {
    try { const data = await Notification.find({ recipientUserId: req.user?._id }).sort({ createdAt: -1 }).limit(100).lean(); res.json({ success: true, data, unreadCount: data.filter((item) => !item.readAt).length }); }
    catch (error) { next(error); }
}
export async function markNotificationRead(req: Request, res: Response, next: NextFunction) {
    try { const data = await Notification.findOneAndUpdate({ _id: req.params.id, recipientUserId: req.user?._id, readAt: { $exists: false } }, { $set: { readAt: new Date() } }, { new: true }); if (!data) throw new AppError('Notification not found', 404); res.json({ success: true, data }); }
    catch (error) { next(error); }
}
