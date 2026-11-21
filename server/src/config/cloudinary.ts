import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import multer from 'multer';
import { serverEnvironment } from './env';

cloudinary.config({
    cloud_name: serverEnvironment.CLOUDINARY_CLOUD_NAME,
    api_key: serverEnvironment.CLOUDINARY_API_KEY,
    api_secret: serverEnvironment.CLOUDINARY_API_SECRET,
});


const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: async (req, file) => {
        return {
            folder: 'al-falah-art/enquiries',
            allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
        }
    }
})


const privateReferenceStorage = new CloudinaryStorage({
    cloudinary,
    params: async (_req, file) => ({
        folder: 'al-falah-art/private-references',
        allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
        type: 'authenticated',
        access_mode: 'authenticated',
        resource_type: file.mimetype === 'application/pdf' ? 'raw' : 'image',
    }),
});

const catalogImageStorage = new CloudinaryStorage({
    cloudinary,
    params: async () => ({
        folder: 'al-falah-art/catalog',
        allowed_formats: ['jpg', 'jpeg', 'png'],
        type: 'upload',
        resource_type: 'image',
    }),
});

const allowedDesignMimeTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const fileFilter: multer.Options['fileFilter'] = (_req, file, callback) => {
    if (!allowedDesignMimeTypes.has(file.mimetype)) return callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    callback(null, true);
};

export const upload = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024, files: 5 } });
export const privateReferenceUpload = multer({ storage: privateReferenceStorage, fileFilter, limits: { fileSize: 20 * 1024 * 1024, files: 5 } });
export const catalogImageUpload = multer({
    storage: catalogImageStorage,
    fileFilter: (_req, file, callback) => {
        if (!['image/jpeg', 'image/png'].includes(file.mimetype)) return callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
        callback(null, true);
    },
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});
export const privateCloudinary = cloudinary;
