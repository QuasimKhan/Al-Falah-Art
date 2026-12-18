import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { serverEnvironment } from '../config/env';

export const errorHandler = (
    err: Error | AppError,
    req: Request,
    res: Response,
    next: NextFunction
) => {
    let statusCode = 500;
    let message = 'Internal Server Error';

    const parserError = err as Error & { code?: string | number };
    if (parserError.name === 'ValidationError' || parserError.name === 'CastError') {
        statusCode = 400;
        message = parserError.message;
    } else if (parserError.name === 'VersionError') {
        statusCode = 409;
        message = 'This record changed while you were updating it. Refresh and retry.';
    } else if (String(parserError.code) === '11000') {
        statusCode = 409;
        message = 'A record with one of these values already exists';
    }
    if (parserError.name === 'MulterError') {
        statusCode = 400;
        message = parserError.code === 'LIMIT_FILE_SIZE'
            ? 'The uploaded file is larger than this upload allows'
            : 'The file type or number of uploaded files is not allowed';
    }

    if (err instanceof AppError) {
        statusCode = err.statusCode;
        message = err.message;
    }

    // Log error for debugging
    console.error(`[ERROR] ${statusCode} - ${message}`);
    if (serverEnvironment.NODE_ENV === 'development') {
        console.error(err.stack);
    }

    res.status(statusCode).json({
        success: false,
        message,
        ...(serverEnvironment.NODE_ENV === 'development' && { stack: err.stack }),
    });
};
