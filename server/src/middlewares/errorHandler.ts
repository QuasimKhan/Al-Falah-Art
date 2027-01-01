import type { Request, Response, NextFunction } from 'express';
import { AppError, QuoteChanged, FormIssue, EditConflict, SessionError } from '../utils/AppError';

export const errorHandler = (
    err: Error | AppError,
    _req: Request,
    res: Response,
    _next: NextFunction
) => {
    if (res.headersSent) {
        res.destroy();
        return;
    }
    res.set('Cache-Control', 'private, no-store');
    let statusCode = 500;
    let message = 'Internal Server Error';

    const parserError = err as Error & { code?: string | number; type?: string };
    if (parserError.type === 'entity.parse.failed' || err instanceof URIError) {
        statusCode = 400;
        message = 'Invalid request format';
    } else if (parserError.type === 'entity.too.large') {
        statusCode = 413;
        message = 'Request exceeds the allowed size';
    } else if (parserError.name === 'ZodError' || parserError.name === 'ValidationError' || parserError.name === 'CastError') {
        statusCode = 400;
        message = 'Check the submitted fields and identifiers.';
    } else if (parserError.name === 'VersionError') {
        statusCode = 409;
        message = 'This record changed while you were updating it. Refresh and retry.';
    } else if (String(parserError.code) === '11000') {
        statusCode = 409;
        message = 'A record with one of these values already exists';
    }
    if (parserError.name === 'MulterError') {
        const tooLarge = parserError.code === 'LIMIT_FILE_SIZE';
        statusCode = tooLarge ? 413 : 400;
        const photo = (err as Error & { field?: string }).field === 'image';
        message = tooLarge
            ? photo ? 'Choose a catalog image up to 10 MiB.' : 'Choose artwork up to 20 MiB per file.'
            : parserError.code === 'LIMIT_FIELD_VALUE' ? 'Reduce the text in each field to 128 KiB or less.'
            : 'Check the file types and number of attachments before retrying.';
    }

    if (err instanceof AppError) {
        statusCode = err.statusCode;
        message = err.message;
    }

    res.status(statusCode).json({
        success: false,
        message,
        ...(err instanceof QuoteChanged && { code: 'QUOTE_CHANGED', currentQuote: err.currentQuote }),
        ...(err instanceof FormIssue && { code: 'FORM_ISSUES', fieldErrors: err.fieldErrors, step: err.step }),
        ...(err instanceof SessionError && { code: err.code }),
        ...(err instanceof EditConflict && { code: 'EDIT_CONFLICT', currentVersion: err.currentVersion }),
    });
};
