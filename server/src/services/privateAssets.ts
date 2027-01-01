import { stageAsset, finishAsset, abandonAssets } from './assetLifecycle';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { AppError } from '../utils/AppError';
import { uploadSource } from './spool';
import { readFile } from 'node:fs/promises';
sharp.cache(false);
sharp.concurrency(1);
import { privateCloudinary } from '../config/cloudinary';
import { inspectPrintArtwork } from './printArtworkValidation';

type ArtworkFile = Express.Multer.File & { buffer: Buffer };
type UploadedArtworkAsset = { publicId: string; resourceType: 'raw' | 'image' };

export async function cleanupPrivateArtworkAssets(assets: readonly UploadedArtworkAsset[]) {
    await abandonAssets(assets);
}

export async function validateContent(file: ArtworkFile, publicImage = false) {
    try {
        const { mimeType } = inspectPrintArtwork(file.buffer, file.mimetype, undefined, file.size);
        if (mimeType === 'application/pdf') {
            const bytes = file.path ? await readFile(file.path) : file.buffer;
            if (publicImage || !bytes.subarray(-2048).includes('%%EOF')) throw Error();
            const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
            if (!pdf.getPageCount()) throw Error();
        } else {
            const image = sharp(file.path || file.buffer, { limitInputPixels: 64_000_000, failOn: 'warning' });
            const meta = await image.metadata();
            if ((meta.pages ?? 1) > 1 || !meta.width || !meta.height) throw Error();
            await image.resize({ width: 16, height: 16, fit: 'inside' }).toBuffer();
        }
        file.originalname =
            file.originalname
                .replace(/[^a-zA-Z0-9._ -]/g, '_')
                .replace(/^\.+/, '')
                .slice(0, 128) || 'artwork';
    } catch {
        throw new AppError('File is damaged, encrypted or unsupported. Choose another file.', 400);
    }
}

export async function uploadPrivateArtwork(
    file: ArtworkFile,
    owner: import('mongoose').Types.ObjectId,
    mimeType = inspectPrintArtwork(file.buffer, file.mimetype, undefined, file.size).mimeType,
) {
    await validateContent(file);
    const resourceType: 'raw' | 'image' = mimeType === 'application/pdf' ? 'raw' : 'image';
    const staged = await stageAsset(owner, 'authenticated', resourceType);
    const uploaded = await new Promise<{ publicId: string; sizeBytes: number }>((resolve, reject) => {
        const uploadStream = privateCloudinary.uploader.upload_stream(
            {
                folder: staged.folder,
                public_id: staged.name,
                overwrite: false,
                resource_type: resourceType,
                type: 'authenticated',
                access_mode: 'authenticated',
            },
            (error, result) => {
                if (error || !result) {
                    reject(error ?? new Error('Private artwork upload returned no asset'));
                    return;
                }
                resolve({ publicId: result.public_id, sizeBytes: result.bytes });
            },
        );
        uploadStream.once('error', reject);
        uploadSource(file).once('error', reject).pipe(uploadStream);
    });
    await finishAsset(staged.id, uploaded.publicId);
    return { ...uploaded, resourceType };
}
