// Earlier enquiry transactions used rupees. Prefer the integer paise field when both exist.
export const receiptPaise = {
    $ifNull: ['$amountPaise', { $round: [{ $multiply: ['$amount', 100] }, 0] }],
};
