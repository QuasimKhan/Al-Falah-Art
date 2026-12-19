import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { AppError } from '../utils/AppError';
import { Readable } from 'node:stream';
import { privateCloudinary } from '../config/cloudinary';
import { inspectPrintArtwork } from './printArtworkValidation';

type ArtworkFile = Express.Multer.File & { buffer: Buffer };
type UploadedArtworkAsset = { publicId: string; resourceType: 'raw' | 'image' };

export async function cleanupPrivateArtworkAssets(assets: readonly UploadedArtworkAsset[]) {
    await Promise.allSettled(
        assets.map((asset) =>
            Promise.resolve().then(() =>
                privateCloudinary.uploader.destroy(asset.publicId, {
                    resource_type: asset.resourceType,
                    type: 'authenticated',
                }),
            ),
        ),
    );
}

export async function validateContent(file: ArtworkFile, publicImage = false) {
    try {
        const { mimeType } = inspectPrintArtwork(file.buffer, file.mimetype);
        if (mimeType === 'application/pdf') {
            if (publicImage || !file.buffer.subarray(-2048).includes('%%EOF')) throw Error();
            const pdf = await PDFDocument.load(file.buffer, { updateMetadata: false, throwOnInvalidObject: true });
            if (!pdf.getPageCount()) throw Error();
        } else {
            const image = sharp(file.buffer, { limitInputPixels: 64_000_000, failOn: 'warning' });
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
    mimeType = inspectPrintArtwork(file.buffer, file.mimetype).mimeType,
) {
    await validateContent(file);
    const resourceType: 'raw' | 'image' = mimeType === 'application/pdf' ? 'raw' : 'image';
    const uploaded = await new Promise<{ publicId: string; sizeBytes: number }>((resolve, reject) => {
        const uploadStream = privateCloudinary.uploader.upload_stream(
            {
                folder: 'al-falah-art/private-references',
                public_id: randomUUID() + (resourceType === 'raw' ? '.pdf' : ''),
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
        Readable.from(file.buffer).pipe(uploadStream);
    });
    return { ...uploaded, resourceType };
}
