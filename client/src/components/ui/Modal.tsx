import {
    useEffect,
    useId,
    useRef,
    type ReactNode,
    type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type ModalSize = "sm" | "md" | "lg" | "xl" | "full";

export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    kicker?: string;
    description?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    size?: ModalSize;
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
    showCloseButton?: boolean;
    showAccentBar?: boolean;
    tone?: "ivory" | "white";
    className?: string;
    bodyClassName?: string;
}

const sizeClasses: Record<ModalSize, string> = {
    sm: "sm:max-w-md",
    md: "sm:max-w-lg",
    lg: "sm:max-w-2xl",
    xl: "sm:max-w-4xl",
    full: "sm:max-w-6xl",
};

const FOCUSABLE_SELECTOR = [
    'a[href]:not([tabindex="-1"])',
    'button:not([disabled]):not([tabindex="-1"])',
    'input:not([disabled]):not([tabindex="-1"])',
    'select:not([disabled]):not([tabindex="-1"])',
    'textarea:not([disabled]):not([tabindex="-1"])',
    '[tabindex]:not([tabindex="-1"])',
].join(",");

let openModalCount = 0;

export function Modal({
    open,
    onClose,
    title,
    kicker,
    description,
    children,
    footer,
    size = "md",
    closeOnBackdrop = true,
    closeOnEscape = true,
    showCloseButton = true,
    showAccentBar = true,
    tone = "white",
    className = "",
    bodyClassName = "",
}: ModalProps) {
    const titleId = useId();
    const descriptionId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    // Lock body scroll & restore focus cleanly across stacked modals
    useEffect(() => {
        if (!open) return;

        previousFocusRef.current =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;

        openModalCount += 1;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        // Move focus into dialog on mount
        const frame = window.requestAnimationFrame(() => {
            const container = dialogRef.current;
            if (!container) return;
            const firstFocusable =
                container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
            if (firstFocusable) {
                firstFocusable.focus();
            } else {
                container.focus();
            }
        });

        return () => {
            window.cancelAnimationFrame(frame);
            openModalCount = Math.max(0, openModalCount - 1);
            if (openModalCount === 0) {
                document.body.style.overflow = previousOverflow;
            }
            previousFocusRef.current?.focus?.();
        };
    }, [open]);

    // Escape key & focus-trap handler
    useEffect(() => {
        if (!open) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape" && closeOnEscape) {
                event.stopPropagation();
                onCloseRef.current();
                return;
            }

            if (event.key === "Tab" && dialogRef.current) {
                const focusables = Array.from(
                    dialogRef.current.querySelectorAll<HTMLElement>(
                        FOCUSABLE_SELECTOR,
                    ),
                ).filter((el) => el.offsetParent !== null);

                if (focusables.length === 0) {
                    event.preventDefault();
                    dialogRef.current.focus();
                    return;
                }

                const first = focusables[0];
                const last = focusables[focusables.length - 1];

                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [open, closeOnEscape]);

    if (!open || typeof document === "undefined") return null;

    const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
            onClose();
        }
    };

    const surfaceBg = tone === "ivory" ? "bg-[#fbf8f2]" : "bg-white";

    return createPortal(
        <div
            onMouseDown={handleBackdropMouseDown}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#1f1713]/60 p-0 backdrop-blur-[2px] animate-in fade-in duration-200 sm:items-center sm:p-6"
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descriptionId : undefined}
                tabIndex={-1}
                className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#e5dace] ${surfaceBg} text-[#29231f] shadow-[0_28px_70px_-15px_rgba(31,23,19,0.42)] outline-none animate-in fade-in slide-in-from-bottom-4 duration-200 sm:max-h-[88dvh] sm:rounded-3xl sm:zoom-in-95 ${sizeClasses[size]} ${className}`}
            >
                {/* Studio Press Calibration Top Accent Bar */}
                {showAccentBar && (
                    <div
                        aria-hidden="true"
                        className="flex h-1.5 w-full shrink-0"
                    >
                        <span className="flex-1 bg-[#7c2638]" />
                        <span className="flex-1 bg-[#b88b58]" />
                        <span className="flex-1 bg-[#382b24]" />
                        <span className="flex-1 bg-[#e6cfa6]" />
                    </div>
                )}

                {/* Modal Header */}
                <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#efe7dc] px-5 pb-4 pt-5 sm:px-7 sm:pb-5 sm:pt-6">
                    <div className="min-w-0 flex-1">
                        {kicker && (
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#8c624a]">
                                {kicker}
                            </p>
                        )}
                        <h2
                            id={titleId}
                            className="font-serif text-2xl leading-snug tracking-tight text-[#241e1a] sm:text-[1.65rem]"
                        >
                            {title}
                        </h2>
                        {description && (
                            <p
                                id={descriptionId}
                                className="mt-1.5 text-xs leading-relaxed text-[#6c6156] sm:text-sm"
                            >
                                {description}
                            </p>
                        )}
                    </div>

                    {showCloseButton && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close modal"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#dfd2c3] bg-[#fbf8f2] text-[#5c5248] transition hover:border-[#7c2638] hover:bg-[#7c2638] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7c2638]"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>

                {/* Scrollable Body */}
                <div
                    className={`min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 ${bodyClassName}`}
                >
                    {children}
                </div>

                {/* Optional Sticky Footer */}
                {footer && (
                    <div className="flex shrink-0 flex-col-reverse gap-2.5 border-t border-[#efe7dc] bg-[#fbf8f2] px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-7">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body,
    );
}
