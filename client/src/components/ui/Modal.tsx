import { useId, type ReactNode } from "react";
import { useDialog } from "./useDialog";
import { useWords } from "../../lib/studio";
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
    closeLabel?:string;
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
    closeLabel,
    showCloseButton = true,
    showAccentBar = false,
    tone = "white",
    className = "",
    bodyClassName = "",
}: ModalProps) {
    const titleId = useId();
    const descriptionId = useId();
    const dialogRef = useDialog(open);
    const t = useWords();
    if (!open || typeof document === "undefined") return null;
    const surfaceBg = tone === "ivory" ? "bg-background" : "bg-card";
    return createPortal(
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            onCancel={event => {
                event.preventDefault();
                if (closeOnEscape) onClose();
            }}
            onClick={event => {
                if (!closeOnBackdrop || event.target !== event.currentTarget) return;
                const box = event.currentTarget.getBoundingClientRect();
                if (event.clientX < box.left || event.clientX > box.right ||
                    event.clientY < box.top || event.clientY > box.bottom) onClose();
            }}
            className={`mx-auto mt-auto mb-0 max-h-[92dvh] w-full rounded-t-xl text-foreground shadow-overlay sm:my-auto sm:rounded-xl ` +
                `${surfaceBg} ${sizeClasses[size]} ${className}`}
        >
            <div className="flex max-h-[92dvh] flex-col">
                {/* Studio Press Calibration Top Accent Bar */}
                {showAccentBar && (
                    <div
                        aria-hidden="true"
                        className="flex h-1.5 w-full shrink-0"
                    >
                        <span className="flex-1 bg-primary" />
                        <span className="flex-1 bg-warning" />
                        <span className="flex-1 bg-foreground" />
                        <span className="flex-1 bg-inverse-secondary" />
                    </div>
                )}

                {/* Modal Header */}
                <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 pb-4 pt-5 sm:px-7 sm:pb-5 sm:pt-6">
                    <div className="min-w-0 flex-1">
                        {kicker && (
                            <p className="mb-1 text-caption font-semibold uppercase tracking-wide text-warning">
                                {kicker}
                            </p>
                        )}
                        <h2
                            id={titleId}
                            className="font-serif text-2xl leading-snug tracking-tight text-foreground sm:text-[1.65rem]"
                        >
                            {title}
                        </h2>
                        {description && (
                            <p
                                id={descriptionId}
                                className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm"
                            >
                                {description}
                            </p>
                        )}
                    </div>

                    {showCloseButton && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label={closeLabel??t("Close", "बंद करें", "بند کریں")}
                            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:border-primary hover:bg-primary hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
                    <div className="flex shrink-0 flex-col-reverse gap-2.5 border-t border-border bg-background px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-7">
                        {footer}
                    </div>
                )}
            </div>
        </dialog>,
        document.body,
    );
}
