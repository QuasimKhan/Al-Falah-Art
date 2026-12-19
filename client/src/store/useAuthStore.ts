import { create } from 'zustand';
import { setCsrfToken } from '../lib/axios';

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    pictureUrl?: string;
    role: 'customer' | 'admin';
    csrfToken?: string;
}

interface AuthState {
    user: AuthUser | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    checkAuth: (apiClient: { get: (url: string) => Promise<{ data: { data: AuthUser } }> }) => Promise<void>;
    logout: (apiClient: { post: (url: string) => Promise<unknown> }) => Promise<void>;
}

// Ignore late responses from a previous session or a superseded check.
let authRequest = 0;

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    isAuthenticated: false,
    isLoading: true,
    checkAuth: async (apiClient) => {
        const request = ++authRequest;
        try {
            const res = await apiClient.get('/v1/auth/me');
            if (request !== authRequest) return;
            const { csrfToken, ...user } = res.data.data;
            setCsrfToken(csrfToken ?? null);
            set({ user, isAuthenticated: true, isLoading: false });
        } catch {
            if (request !== authRequest) return;
            setCsrfToken(null);
            set({ user: null, isAuthenticated: false, isLoading: false });
        }
    },
    logout: async (apiClient) => {
        await apiClient.post('/v1/auth/logout');
        authRequest++;
        setCsrfToken(null);
        set({ user: null, isAuthenticated: false, isLoading: false });
    },
}));