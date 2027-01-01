import axios from "axios";
import { offline, readTimeout, uploadTimeout, writeTimeout } from "./requestPolicy";

import { checkApiResponse } from "./origins.js";

// Validated at build time, including the production SSR bundle.
export const apiBase = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api");

export const apiClient = axios.create({
    baseURL: apiBase,
    withCredentials: true,
    timeout: readTimeout,
});

let waiting=0;
function wake(change:number) {
    waiting+=change;
    window.dispatchEvent(new CustomEvent("afa:wake",{detail:waiting>0}));
}
apiClient.interceptors.response.use(checkApiResponse, async error => {
    const cfg=error.config;
    if (typeof window !== 'undefined' && cfg?.method === "get" && !offline() && !axios.isCancel(error) &&
        (!error.response || [502,503,504].includes(error.response.status)) && (cfg.wakeAttempts ?? 0)<3) {
        wake(1);
        try {
            const delay=1000 * (2 ** (cfg.wakeAttempts ?? 0));
            cfg.wakeAttempts=(cfg.wakeAttempts ?? 0)+1;
            await new Promise<void>((resolve,reject)=>{
                const abort=()=>{ clearTimeout(timer); reject(new axios.CanceledError()); };
                const timer=setTimeout(()=>{cfg.signal?.removeEventListener("abort",abort); resolve()},delay);
                if(cfg.signal?.aborted) abort();
                else cfg.signal?.addEventListener("abort",abort,{once:true});
            });
            return await apiClient.request(cfg);
        } finally {wake(-1)}
    }
    if (error.response) checkApiResponse(error.response);
    return Promise.reject(error);
});

let memoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
    memoryCsrfToken = token;
}

apiClient.interceptors.request.use((config) => {
    if (offline()) throw Error("You’re offline. Reconnect and try again.");
    const read = ["get", "head", "options"].includes(config.method?.toLowerCase() ?? "get");
    if (config.timeout === readTimeout) {
        if (config.data instanceof FormData || config.responseType === "blob") config.timeout = uploadTimeout;
        else if (!read) config.timeout = writeTimeout;
    }
    if (read || typeof document === "undefined") return config;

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

    let token = memoryCsrfToken;
    if (!token && csrfCookie) {
        try { token = decodeURIComponent(csrfCookie); } catch { /* malformed cookie */ }
    }
    if (token) config.headers.set("X-CSRF-Token", token);

    return config;
});
