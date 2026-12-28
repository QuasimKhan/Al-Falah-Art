export class AppError extends Error {
    public readonly statusCode: number;
    public readonly isOperational: boolean;

    constructor(message: string, statusCode: number) {
        super(message);
        this.statusCode = statusCode;
        this.isOperational = true;

        Error.captureStackTrace(this, this.constructor);
    }
}

export class EditConflict extends AppError {
    constructor(public readonly currentVersion: number) {
        super('This record changed. Compare the latest version before saving again.', 409);
    }
}

export class SessionError extends AppError {
    constructor(public readonly code: 'AUTH_REQUIRED' | 'CSRF_MISMATCH') {
        super(code === 'AUTH_REQUIRED' ? 'Not authorized' : 'Session changed. Check sign-in before trying again.',
            code === 'AUTH_REQUIRED' ? 401 : 403);
    }
}
export class FormIssue extends AppError {
    constructor(public readonly fieldErrors: Record<string, string>, public readonly step = 2) {
        super('Please correct the highlighted fields. ' + Object.values(fieldErrors)[0], 400);
    }
    static custom(errors: Record<string, string>) {
        return new FormIssue(Object.fromEntries(Object.entries(errors).map(([key, value]) =>
            [/^[a-z][a-zA-Z0-9_]{0,63}$/.test(key) ? 'custom-' + key : '_form', value])));
    }
}
export class QuoteChanged extends AppError {
    constructor(public readonly currentQuote: { revision: string; totalPaise: number; advancePaise: number;
        balancePaise: number; deliveryChargePaise: number; discountPaise: number }) {
        super('Review the current price and advance before placing the order.', 409);
    }
}
