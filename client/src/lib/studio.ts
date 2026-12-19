import { isAxiosError } from "axios";
import { create } from "zustand";

export function messageFor(error: unknown, fallback = "Something went wrong. Please try again.") {
    return isAxiosError(error)
        ? error.response?.data?.message ||
              (error.response?.status === 413 ? "Upload too large. Please reduce your file sizes." : fallback)
        : error instanceof Error
          ? error.message
          : fallback;
}
export type Locale = "en" | "hi" | "ur";
export const useLanguage = create<{ locale: Locale; choose: (locale: Locale) => void }>((set) => ({
    locale: "en",
    choose: (locale) => {
        set({ locale });
        try {
            localStorage.setItem("afa-language", locale);
        } catch {
            /* optional preference */
        }
    },
}));
export function useWords() {
    const { locale } = useLanguage();
    return (en: string, hi: string, ur: string) => ({ en, hi, ur })[locale];
}
export function recentProducts(): string[] {
    try {
        return JSON.parse(localStorage.getItem("afa-recent") || "[]")
            .filter((id: unknown) => typeof id === "string" && /^[0-9a-f]{24}$/i.test(id))
            .slice(0, 4);
    } catch {
        return [];
    }
}
export function rememberProduct(productId: string) {
    try {
        localStorage.setItem(
            "afa-recent",
            JSON.stringify([productId, ...recentProducts().filter((id) => id !== productId)].slice(0, 4)),
        );
    } catch {
        /* optional history */
    }
}
export function stateLabel(value: string) {
    return (
        (
            {
                PENDING_ADVANCE: "Advance due",
                PROOF_SHARED: "Review your proof",
                ARTWORK_CHANGES_REQUIRED: "Updated artwork needed",
                CANCELLATION_REQUESTED: "Cancellation requested",
                DISPATCHED: "On the way",
            } as Record<string, string>
        )[value] ??
        value
            .replaceAll("_", " ")
            .toLowerCase()
            .replace(/^./, (c) => c.toUpperCase())
    );
}
