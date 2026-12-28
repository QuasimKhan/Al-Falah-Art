import { normalizeClientReturnTo } from "../../../shared/returnPath.mjs";
export { loginPath, staffReturn } from "../../../shared/returnPath.mjs";
import { apiBase } from "./axios";
export function googleSignInUrl(returnTo?: string): string {
    const allowedReturnTo = normalizeClientReturnTo(returnTo);
    const query = allowedReturnTo ? `?returnTo=${encodeURIComponent(allowedReturnTo)}` : '';
    return `${apiBase}/v1/auth/google${query}`;
}
