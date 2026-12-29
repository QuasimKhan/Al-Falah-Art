import { useLayoutEffect } from "react";

// The checkout bar replaces the dock. Both can mount after a query settles.
export function useShellInsets() {
    useLayoutEffect(() => {
        const html = document.documentElement;
        const selector = '.dock, .checkout-action, nav[aria-label="Admin navigation"], .admin-main > header, .shop-shell > header, .save-bar';
        let bars: HTMLElement[] = [];
        let frame = 0;
        function measure() {
            const sizes = { header: 0, dock: 0, save: 0 };
            for (const bar of bars) {
                const position = getComputedStyle(bar).position;
                if (position !== "sticky" && position !== "fixed") continue;
                const key = bar.tagName === "HEADER" ? "header" : bar.matches(".save-bar") ? "save" : "dock";
                sizes[key] = Math.max(sizes[key], bar.offsetHeight);
            }
            for (const [key, value] of Object.entries(sizes)) {
                html.style.setProperty("--" + key + "-height", value + "px");
            }
        }
        function schedule() {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(measure);
        }
        const sizes = new ResizeObserver(schedule);
        function bind() {
            sizes.disconnect();
            bars = Array.from(document.querySelectorAll<HTMLElement>(selector));
            bars.forEach(bar => sizes.observe(bar));
            schedule();
        }
        const changes = new MutationObserver(records => {
            for (const change of records) {
                if (change.type === "attributes") return schedule();
                for (const node of Array.from(change.addedNodes).concat(Array.from(change.removedNodes))) {
                    if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) return bind();
                }
            }
        });
        bind();
        changes.observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-dirty"] });
        window.addEventListener("resize", schedule);
        const viewport = window.visualViewport;
        function revealField() {
            const field = document.activeElement;
            if (field instanceof HTMLElement && field.matches("input, textarea, select")) {
                field.scrollIntoView({ block: "nearest", inline: "nearest" });
            }
        }
        viewport?.addEventListener("resize", revealField);
        return () => {
            changes.disconnect();
            sizes.disconnect();
            cancelAnimationFrame(frame);
            window.removeEventListener("resize", schedule);
            viewport?.removeEventListener("resize", revealField);
            for (const key of ["header", "dock", "save"]) html.style.removeProperty("--" + key + "-height");
        };
    }, []);
}
