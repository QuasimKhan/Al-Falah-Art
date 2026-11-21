export function googleSignInUrl(returnTo?: string): string {
    const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
    const allowedReturnTo = ['/', '/enquiry', '/account/orders', '/account/profile', '/admin/login'].includes(returnTo || '') || /^\/account\/orders\/[a-f\d]{24}$/i.test(returnTo || '') ? returnTo : undefined;
    const query = allowedReturnTo ? `?returnTo=${encodeURIComponent(allowedReturnTo)}` : '';
    return `${apiBase}/v1/auth/google${query}`;
}
