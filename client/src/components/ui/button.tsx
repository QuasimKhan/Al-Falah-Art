import { useRef, useState } from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
    "group/button inline-flex max-w-full items-center justify-center cursor-pointer rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-normal wrap-anywhere transition-transform outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    {
        variants: {
            variant: {
                default:
                    "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-inverse",
                pill: "rounded-full bg-primary text-primary-foreground hover:bg-primary-hover",
                outline:
                    "border-input bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
                secondary:
                    "bg-secondary text-secondary-foreground hover:bg-muted aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
                ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
                destructive: "bg-destructive text-white hover:bg-inverse",
                link: "text-primary underline-offset-4 hover:underline",
            },
            size: {
                default: "min-h-11 gap-2 px-4 py-2",
                xs: "min-h-8 gap-1 px-2 text-caption",
                sm: "min-h-10 gap-1 px-3",
                lg: "min-h-12 gap-2 px-5 py-2",
                icon: "size-11",
                "icon-xs": "size-8",
                "icon-sm": "size-10",
                "icon-lg": "size-12",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    },
);

function Button({
    className,
    variant = "default",
    size = "default",
    pending = false,
    onAction,
    ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & {
    pending?: boolean;
    /** Optional async owner. The caller reports errors and owns any retry. */
    onAction?: () => Promise<void>;
}) {
    const locked = useRef(false);
    const [running, setRunning] = useState(false);
    async function activate() {
        if (!onAction || locked.current || pending) return;
        locked.current = true;
        setRunning(true);
        try {
            await onAction();
        } finally {
            locked.current = false;
            setRunning(false);
        }
    }
    return (
        <ButtonPrimitive
            data-slot="button"
            className={cn(buttonVariants({ variant, size, className }))}
            {...props}
            disabled={props.disabled || pending || running}
            aria-busy={pending || running || props["aria-busy"]}
            onClick={onAction ? activate : props.onClick}
        />
    );
}

export { Button };
