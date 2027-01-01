import type { IPrintSpecificationOptions } from '../models/Product';
import { AppError } from '../utils/AppError';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILE_COUNT = 5;

export interface PrintArtworkMetadata {
    mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
    width?: number;
    height?: number;
}

function jpegDimensions(buffer: Buffer): { width: number; height: number } | undefined {
    let offset = 2;
    while (offset + 4 < buffer.length) {
        if (buffer[offset] !== 0xff) return undefined;
        while (buffer[offset] === 0xff) offset += 1;
        const marker = buffer[offset];
        offset += 1;
        if (marker === 0xd9 || marker === 0xda) break;
        if (offset + 2 > buffer.length) return undefined;
        const segmentLength = buffer.readUInt16BE(offset);
        if (segmentLength < 2 || offset + segmentLength > buffer.length) return undefined;
        const isStartOfFrame = [
            0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
            0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
        ].includes(marker);
        if (isStartOfFrame) {
            if (segmentLength < 7) return undefined;
            return {
                height: buffer.readUInt16BE(offset + 3),
                width: buffer.readUInt16BE(offset + 5),
            };
        }
        offset += segmentLength;
    }
    return undefined;
}

export function inspectPrintArtwork(
    buffer: Buffer,
    declaredMimeType: string,
    minimumResolution?: { width: number; height: number },
    size = buffer.length,
): PrintArtworkMetadata {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new AppError('Uploaded artwork is empty', 400);
    if (size > MAX_FILE_BYTES) throw new AppError('Each artwork file must be 20 MiB or smaller', 413);

    let metadata: PrintArtworkMetadata | undefined;
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        if (buffer.toString('ascii', 12, 16) !== 'IHDR' || buffer.length < 24) {
            throw new AppError('PNG artwork is malformed', 400);
        }
        metadata = {
            mimeType: 'image/png',
            width: buffer.readUInt32BE(16),
            height: buffer.readUInt32BE(20),
        };
    } else if (buffer[0] === 0xff && buffer[1] === 0xd8) {
        const dimensions = jpegDimensions(buffer);
        if (!dimensions) throw new AppError('JPEG artwork is malformed', 400);
        metadata = { mimeType: 'image/jpeg', ...dimensions };
    } else if (buffer.length>=30 && buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP'){
        const kind=buffer.toString('ascii',12,16);
        if(buffer.readUInt32LE(4)+8!==size)throw new AppError('Incomplete WebP image',400);
        const packed=buffer.readUInt32LE(21);
        if(kind==='VP8X')metadata={mimeType:'image/webp',width:buffer.readUIntLE(24,3)+1,height:buffer.readUIntLE(27,3)+1};
        else if(kind==='VP8L'&&buffer[20]===47)metadata={mimeType:'image/webp',width:(packed&16383)+1,height:((packed>>>14)&16383)+1};
        else if(kind==='VP8 ')metadata={mimeType:'image/webp',width:buffer.readUInt16LE(26)&16383,height:buffer.readUInt16LE(28)&16383};
        else throw new AppError('Invalid WebP image',400);
    } else if (buffer.toString('ascii', 0, 5) === '%PDF-') {
        metadata = { mimeType: 'application/pdf' };
    } else {
        throw new AppError('Artwork must be a valid PDF, JPEG, or PNG file', 400);
    }

    if (declaredMimeType !== metadata.mimeType) {
        throw new AppError('Artwork content does not match the selected file type', 400);
    }
    if (minimumResolution && metadata.width && metadata.height &&
        (metadata.width < minimumResolution.width || metadata.height < minimumResolution.height)) {
        throw new AppError(
            `Image artwork must be at least ${minimumResolution.width} × ${minimumResolution.height} pixels`,
            400,
        );
    }
    return metadata;
}

export interface ValidatedPrintSpecifications {
    dimension?: NonNullable<IPrintSpecificationOptions['dimensions']>[number];
    paperGsm?: number;
    finish?: string;
    bleedMm?: number;
    marginNotes?: string;
}

function readOptionString(value: unknown, label: string): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'string') throw new AppError(`${label} must be text`, 400);
    return value.trim();
}

function readOptionNumber(value: unknown, label: string): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isSafeInteger(number)) throw new AppError(`${label} must be a whole number`, 400);
    return number;
}

export function validatePrintSpecifications(
    options: IPrintSpecificationOptions | undefined,
    input: unknown,
): ValidatedPrintSpecifications {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new AppError('Print specifications must be an object', 400);
    }
    const values = input as Record<string, unknown>;
    const dimensionLabel = readOptionString(values.dimensionLabel, 'Dimension');
    let dimension: ValidatedPrintSpecifications['dimension'];
    if (options?.dimensions.length) {
        if (!dimensionLabel) throw new AppError('Choose a supported print dimension', 400);
        dimension = options.dimensions.find((option) => option.label === dimensionLabel);
        if (!dimension) throw new AppError('The selected print dimension is no longer available', 409);
    } else if (dimensionLabel) {
        throw new AppError('This product has no configured print dimensions', 400);
    }

    const paperGsm = readOptionNumber(values.paperGsm, 'Paper GSM');
    if (options?.paperGsmOptions.length) {
        if (paperGsm === undefined || !options.paperGsmOptions.includes(paperGsm)) {
            throw new AppError('Choose a supported paper GSM value', 400);
        }
    } else if (paperGsm !== undefined) {
        throw new AppError('This product has no configured paper GSM options', 400);
    }

    const finish = readOptionString(values.finish, 'Finish');
    if (options?.finishes.length) {
        if (!finish || !options.finishes.includes(finish)) throw new AppError('Choose a supported finish', 400);
    } else if (finish) {
        throw new AppError('This product has no configured finish options', 400);
    }

    const bleedMm = readOptionNumber(values.bleedMm, 'Bleed');
    if (options?.bleedOptionsMm.length) {
        if (bleedMm === undefined || !options.bleedOptionsMm.includes(bleedMm)) {
            throw new AppError('Choose a supported bleed value', 400);
        }
    } else if (bleedMm !== undefined) {
        throw new AppError('This product has no configured bleed options', 400);
    }

    const marginNotes = readOptionString(values.marginNotes, 'Margin notes');
    if (marginNotes && marginNotes.length > 2000) throw new AppError('Margin notes must be 2000 characters or fewer', 400);
    const allowedKeys = new Set(['dimensionLabel', 'paperGsm', 'finish', 'bleedMm', 'marginNotes']);
    if (Object.keys(values).some((key) => !allowedKeys.has(key))) {
        throw new AppError('Print specifications contain an unsupported field', 400);
    }
    return { dimension, paperGsm, finish, bleedMm, marginNotes };
}

export function validateArtworkCount(count: number) {
    if (!Number.isSafeInteger(count) || count < 0 || count > MAX_FILE_COUNT) {
        throw new AppError(`Upload up to ${MAX_FILE_COUNT} artwork files`, 400);
    }
}
