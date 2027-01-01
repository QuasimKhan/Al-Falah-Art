// Only the shop's optional offers and review prompts queue here. Native
// checkout and account dialogs always take precedence over a queued item.
const queue = new Set<() => void>();
let active: (() => void) | undefined;
let observer: MutationObserver | undefined;
function advance() {
    if (active || !queue.size) return;
    if (document.querySelector('dialog[open],[aria-modal=true]')) {
        observer ??= new MutationObserver(advance);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['open', 'aria-modal'],
        });
        return;
    }
    observer?.disconnect();
    active = queue.values().next().value;
    active?.();
}
export function schedulePrompt(open: () => void) {
    queue.add(open);
    advance();
    return () => {
        queue.delete(open);
        if (active === open) active = undefined;
        if (!queue.size) observer?.disconnect();
        queueMicrotask(advance);
    };
}
