import axios from "axios";

import { checkApiResponse } from "./origins.js";

// Validated at build time, including the production SSR bundle.
export const apiBase = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api");

export const apiClient = axios.create({
    baseURL: apiBase,
    withCredentials: true,
    timeout: 120_000,
});

apiClient.interceptors.response.use(checkApiResponse, error => {
    if (error.response) checkApiResponse(error.response);
    return Promise.reject(error);
});

let memoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
    memoryCsrfToken = token;
}

apiClient.interceptors.request.use((config) => {
    if (
        typeof document === "undefined" ||
        ["get", "head", "options"].includes(config.method?.toLowerCase() ?? "get")
    ) {
        return config;
    }

    if (config.data instanceof FormData) {
        const photo = config.url?.endsWith("/catalog/uploads");
        for (const item of config.data.values()) {
            if (
                item instanceof File &&
                (!item.size ||
                    item.size > (photo ? 10 : 20) * 1024 * 1024 ||
                    ![
                        "image/png",
                        "image/jpeg",
                        "image/webp",
                        ...(photo ? [] : ["application/pdf"]),
                    ].includes(item.type))
            )
                throw new Error(photo ? "Choose a non-empty JPG, PNG or WebP image up to 10 MiB."
                    : "Choose a non-empty PDF, JPG, PNG or WebP file up to 20 MiB.");
        }
    }

    const csrfCookie = document.cookie
        .split("; ")
        .find((cookie) => cookie.startsWith("al-falah.csrf="))
        ?.slice("al-falah.csrf=".length);

    const token = memoryCsrfToken ?? (csrfCookie ? decodeURIComponent(csrfCookie) : null);
    if (token) config.headers.set("X-CSRF-Token", token);

    return config;
});
