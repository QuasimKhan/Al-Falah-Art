import { create } from 'zustand';

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    pictureUrl?: string;
    role: 'customer' | 'admin';
}

interface AuthState {
    user: AuthUser | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    checkAuth: (apiClient: { get: (url: string) => Promise<{ data: { data: AuthUser } }> }) => Promise<void>;
    logout: (apiClient: { post: (url: string) => Promise<unknown> }) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    isAuthenticated: false,
    isLoading: true,
    checkAuth: async (apiClient) => {
        try {
            const res = await apiClient.get('/v1/auth/me');
            set({ user: res.data.data, isAuthenticated: true, isLoading: false });
        } catch (error) {
            set({ user: null, isAuthenticated: false, isLoading: false });
        }
    },
    logout: async (apiClient) => {
        await apiClient.post('/v1/auth/logout');
        set({ user: null, isAuthenticated: false, isLoading: false });
    },
}));
