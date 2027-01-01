import { v2 as cloudinary } from 'cloudinary';

import { spool } from '../services/spool';
import multer from 'multer';
import { serverEnvironment } from './env';

cloudinary.config({
    cloud_name: serverEnvironment.CLOUDINARY_CLOUD_NAME,
    api_key: serverEnvironment.CLOUDINARY_API_KEY,
    api_secret: serverEnvironment.CLOUDINARY_API_SECRET,
});

const allowedDesignMimeTypes = new Set(['image/jpeg', 'image/png','image/webp', 'application/pdf']);
const fileFilter: multer.Options['fileFilter'] = (_req, file, callback) => {
    if (!allowedDesignMimeTypes.has(file.mimetype))
        return callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    callback(null, true);
};

export const privateReferenceUpload = multer({
    storage: spool,
    fileFilter,
    limits: { fields: 40, parts: 45, fieldNameSize: 80, fieldSize: 128 * 1024, fileSize: 20 * 1024 * 1024, files: 5 },
});
export const catalogImageUpload = multer({
    storage: spool,
    fileFilter: (_req, file, callback) => {
        if (!['image/jpeg', 'image/png','image/webp'].includes(file.mimetype))
            return callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
        callback(null, true);
    },
    limits: { fields: 40, parts: 45, fieldNameSize: 80, fieldSize: 128 * 1024, fileSize: 10 * 1024 * 1024, files: 1 },
});
export const privateCloudinary = cloudinary;
