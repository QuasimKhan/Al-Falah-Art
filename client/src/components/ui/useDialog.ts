import { useLayoutEffect, useRef } from "react";

type Layer = { dialog: HTMLDialogElement; trigger: HTMLElement | null };
let originalOverflow = '';
const layers: Layer[] = [];

// Native modal semantics own inertness, Escape and the top layer. Track only
// focus ownership so removing a parent before its child doesn't lose the opener.
export function useDialog(open = true) {
    const ref = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const dialog = ref.current;
        if (!open || !dialog) return;
        const trigger = document.activeElement;
        const layer = { dialog, trigger: trigger instanceof HTMLElement ? trigger : null };
        dialog.showModal();
        if (!layers.length) originalOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        layers.push(layer);
        function wrap(event: KeyboardEvent) {
            if (event.key !== "Tab" || layers.at(-1) !== layer) return;
            const items = Array.from(layer.dialog.querySelectorAll<HTMLElement>(
                "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=true]",
            )).filter(item => item.tabIndex >= 0 && !item.matches(":disabled") &&
                item.getClientRects().length && getComputedStyle(item).visibility !== "hidden");
            const atEdge = document.activeElement === (event.shiftKey ? items[0] : items.at(-1));
            if (!items.length || atEdge || document.activeElement === layer.dialog) {
                event.preventDefault();
                (event.shiftKey ? items.at(-1) : items[0])?.focus();
            }
        }
        dialog.addEventListener("keydown", wrap);
        return () => {
            dialog.removeEventListener("keydown", wrap);
            const index = layers.indexOf(layer);
            const child = layers[index + 1];
            if (child) child.trigger = layer.trigger;
            layers.splice(index, 1);
            dialog.close();
            if (!layers.length) document.body.style.overflow = originalOverflow;
            if (!child) {
                const target = layer.trigger;
                if (target?.isConnected && !target.matches(":disabled")) target.focus({ preventScroll: true });
                else (layers.at(-1)?.dialog ?? document.getElementById("content"))?.focus({ preventScroll: true });
            }
        };
    }, [open]);
    return ref;
}
