import axios from "axios";

export const apiClient = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
    withCredentials: true,
    headers: {
        'Content-Type': 'application/json'
    }
})

apiClient.interceptors.request.use((config) => {
    if (typeof document === 'undefined' || ['get', 'head', 'options'].includes(config.method?.toLowerCase() ?? 'get')) {
        return config;
    }

    const csrfCookie = document.cookie
        .split('; ')
        .find((cookie) => cookie.startsWith('al-falah.csrf='))
        ?.slice('al-falah.csrf='.length);

    if (csrfCookie) config.headers.set('X-CSRF-Token', decodeURIComponent(csrfCookie));
    return config;
})

