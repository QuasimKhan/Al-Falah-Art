import { permanentFailure } from "./refresh";
import { isAxiosError, isCancel } from "axios";

export const readTimeout = 20_000;
export const writeTimeout = 30_000;
export const uploadTimeout = 120_000;

export function offline() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function responseStatus(error: unknown): number | undefined {
    return isAxiosError(error) ? error.response?.status : undefined;
}

export function retryRead(attempt: number, error: unknown) {
    if (isAxiosError(error) && error.config && ("wakeAttempts" in error.config || error.config.method !== "get")) return false;
    if (attempt >= 1 || offline() || isCancel(error) || permanentFailure(error) || responseStatus(error) === 429)
        return false;
    // A timeout has already used the read budget. Keep the next retry user-driven.
    return !(isAxiosError(error) && ["ECONNABORTED", "ETIMEDOUT"].includes(error.code ?? ""));
}

export function pollEvery(interval: number) {
    return ({ state }: { state: { error: unknown } }): number | false => {
        if (permanentFailure(state.error)) return false;
        if (responseStatus(state.error) === 429) return Math.max(interval, 60_000);
        return state.error ? Math.max(interval, 15_000) : interval;
    };
}
