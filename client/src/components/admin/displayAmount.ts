import { formatRupees } from "../../lib/catalog";

export function displayAmount(value?: number) {
    return typeof value === "number" && Number.isFinite(value) ? formatRupees(value) : "—";
}
