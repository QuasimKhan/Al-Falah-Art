import { useCart } from '../lib/cart';
import { isAxiosError } from 'axios';
import { sessionWarning } from '../lib/origins';
import { create } from 'zustand';
import type { QueryClient } from '@tanstack/react-query';
import { apiClient as sessionApi, setCsrfToken } from '../lib/axios';

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    assistance?:string;
    pictureUrl?: string;
    role: 'customer' | 'admin';
    csrfToken?: string;
}

interface AuthState {
    session: 'checking' | 'guest' | 'active' | 'expired' | 'offline';
    accountGeneration: number;
    notice: string;
    retryCleanup?: () => Promise<void>;
    logoutGeneration: number;
    dismissNotice: () => void;
    user: AuthUser | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    checkAuth: (apiClient: { get: (url: string) => Promise<{ data: { data: AuthUser } }> }) => Promise<void>;
    logout: (apiClient: { post: (url: string, body?: unknown) => Promise<unknown> }) => Promise<void>;
}

// Ignore late responses from a previous session or a superseded check.
let authRequest = 0;
let lastOwner: string | undefined;
let identityRefresh: Promise<void> | undefined;
const expiredMessage = 'Your session expired. Sign in again before continuing.';

export const useAuthStore = create<AuthState>((set, get) => ({
    session: 'checking',
    accountGeneration: 0,
    notice: '',
    logoutGeneration: 0,
    dismissNotice: () => set({ notice: '' }),
    user: null,
    isAuthenticated: false,
    isLoading: true,
    checkAuth: async (apiClient) => {
        const request = ++authRequest;
        const location = new URL(window.location.href);
        const returned = location.searchParams.get('auth') === 'signed-in';
        try {
            const res = await apiClient.get('/v1/auth/me');
            if (request !== authRequest) return;
            const { csrfToken, ...user } = res.data.data;
            setCsrfToken(csrfToken ?? null);
            const changed = lastOwner !== undefined && lastOwner !== user.id;
            lastOwner = user.id;
            set(state => ({ user, session: 'active', isAuthenticated: true, isLoading: false,
                accountGeneration: state.accountGeneration + Number(changed),
                notice: changed ? 'The signed-in account changed. Review this page before continuing.'
                    : state.session === 'offline' || state.session === 'expired' ? '' : state.notice }));

        } catch (error) {
            if (request !== authRequest) return;
            const warning = sessionWarning(error, returned);
            if (!isAxiosError(error) || error.response?.status !== 401) {
                set({ session: 'offline', isLoading: false,
                    notice: warning || 'Unable to check your session. Check the connection and retry.' });
                return;
            }
            const expired = get().isAuthenticated || get().session === 'expired';
            setCsrfToken(null);
            set({ user: null, session: expired ? 'expired' : 'guest', isAuthenticated: false, isLoading: false,
                notice: warning || (expired ? expiredMessage : get().session === 'offline' ? '' : get().notice) });
        } finally {
            if (request === authRequest && returned && location.href === window.location.href) {
                location.searchParams.delete('auth');
                window.history.replaceState(window.history.state, '', location.href);
            }
        }
    },
    logout: async (apiClient) => {
        let cleanup: string | undefined;
        try {
            await apiClient.post('/v1/auth/logout');
        } catch (error) {
            const data = isAxiosError(error) && error.response?.data;
            if (data?.code !== 'CLEANUP_PENDING' || typeof data.cleanup !== 'string') {
                set({ notice: 'Sign-out could not be confirmed. Check your connection and try again.' });
                return;
            }
            cleanup = data.cleanup;
        }
        authRequest++;
        lastOwner = undefined;
        setCsrfToken(null);
        const retryCleanup = async () => {
            try {
                await apiClient.post('/v1/auth/logout', { cleanup });
                set({ notice: '', retryCleanup: undefined });
            } catch {
                set({ notice: 'Temporary sign-ins expire after ten minutes. Cleanup could not be confirmed.' });
            }
        };
        set(state => ({ user: null, isAuthenticated: false, isLoading: false,
            session: 'guest', accountGeneration: state.accountGeneration + 1,
            logoutGeneration: state.logoutGeneration + 1, retryCleanup: cleanup ? retryCleanup : undefined,
            notice: cleanup ? 'Signed out. Temporary sign-in cleanup is pending.' : '' }));
    },
}));

const requestOwner = new WeakMap<object, number>();
sessionApi.interceptors.request.use(config => {
    requestOwner.set(config, useAuthStore.getState().accountGeneration);
    return config;
});

// Identity checks may be repeated. The failed mutation always goes back to
// its caller, even when a refresh successfully obtains a newer token.
sessionApi.interceptors.response.use(undefined, async error => {
    if (!isAxiosError(error) || error.config?.url === '/v1/auth/me') throw error;
    const { status, data } = error.response ?? {};
    const store = useAuthStore.getState();
    if (error.config && requestOwner.get(error.config) !== store.accountGeneration) throw error;
    if (status === 401 && data?.code === 'AUTH_REQUIRED' && store.isAuthenticated) {
        authRequest++;
        setCsrfToken(null);
        useAuthStore.setState({ user: null, session: 'expired', isAuthenticated: false,
            isLoading: false, notice: expiredMessage });
    } else if (status === 403 && data?.code === 'CSRF_MISMATCH') {
        const owner = store.user?.id;
        identityRefresh ??= store.checkAuth(sessionApi).finally(() => { identityRefresh = undefined; });
        await identityRefresh;
        const current = useAuthStore.getState();
        if (owner && current.session === 'active' && current.user?.id === owner)
            useAuthStore.setState({ notice: 'Session refreshed. Review your changes and submit again.' });
    }
    throw error;
});

export function bindSessionCache(cache: QueryClient) {
    return useAuthStore.subscribe((state, previous) => {
        if (state.logoutGeneration !== previous.logoutGeneration ||
            (previous.user && (previous.user.id !== state.user?.id || previous.user.role !== state.user?.role))) {
            // Keep public product data mounted so reauthentication in another
            // tab doesn't unmount the checkout and discard the unsent form.
            cache.removeQueries({ predicate: query =>
                !['catalog-product', 'catalog-products', 'catalog-product-templates', 'catalog-categories',
                    'storefront-content', 'quote'].includes(String(query.queryKey[0])) });
            cache.getMutationCache().clear();
            const cart=useCart.getState();
            if (cart.lines.some(line=>line.owner)) cart.replace(cart.lines.filter(line=>!line.owner));
        }
    });
}
