import { useLayoutEffect } from "react";

export function mayDiscard(dirty: boolean) {
    return !dirty || window.confirm("Discard unsaved changes? Choose Cancel to keep editing.");
}

// BrowserRouter uses browser history. Intercept only intentional exits from
// this editor. Do not delay session expiry, sign-out or background refresh.
export function useDraftGuard(dirty: boolean) {
    useLayoutEffect(() => {
        if (!dirty) return;
        const index = history.state?.idx;
        let restoring = false;
        function beforeUnload(event: BeforeUnloadEvent) {
            event.preventDefault();
            event.returnValue = true;
        }
        function follow(event: MouseEvent) {
            if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const link = event.target instanceof Element && event.target.closest("a");
            if (!link || link.target || link.hasAttribute("download") || link.origin !== location.origin) return;
            if (link.pathname === location.pathname && link.search === location.search) return;
            if (!mayDiscard(true)) {
                event.preventDefault();
                event.stopPropagation();
            }
        }
        // Cancel before React Router changes the active route where supported.
        let accepted = false;
        function navigate(event: NavigateEvent) {
            if (restoring || event.navigationType !== "traverse" || !event.cancelable ||
                !event.destination.sameDocument || event.hashChange) return;
            accepted = mayDiscard(true);
            if (!accepted) event.preventDefault();
        }
        function back(event: PopStateEvent) {
            if (restoring) {
                restoring = false;
                event.stopImmediatePropagation();
                return;
            }
            if (accepted) { accepted = false; return; }
            const delta = index - event.state?.idx;
            if (!delta || mayDiscard(true)) return;
            event.stopImmediatePropagation();
            restoring = true;
            history.go(delta);
        }
        window.addEventListener("beforeunload", beforeUnload);
        document.addEventListener("click", follow, true);
        window.navigation?.addEventListener("navigate", navigate);
        window.addEventListener("popstate", back, true);
        return () => {
            window.removeEventListener("beforeunload", beforeUnload);
            document.removeEventListener("click", follow, true);
            window.navigation?.removeEventListener("navigate", navigate);
            window.removeEventListener("popstate", back, true);
        };
    }, [dirty]);
}
