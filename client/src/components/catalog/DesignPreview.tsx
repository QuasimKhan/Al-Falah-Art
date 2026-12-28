import { useEffect, useState } from "react";
import { useLabels } from "../../lib/labels";

type Props = {
    src: string;
    name: string;
    onSelect?: () => void;
    selected?: boolean;
    className?: string;
};

export function DesignPreview(props: Props) {
    // A changed URL must not inherit an error or a loaded image from another version.
    return <Preview key={props.src} {...props} />;
}

function Preview({ src, name, onSelect, selected, className }: Props) {
    const tr = useLabels();
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState(src ? "loading" : "error");
    useEffect(() => {
        if (state !== "loading") return;
        const timer = setTimeout(() => setState("error"), 12000);
        return () => clearTimeout(timer);
    }, [state, attempt]);
    const image = (
        <span className={"relative grid place-items-center overflow-hidden rounded-lg bg-stone-100 " +
            (className || "aspect-square w-full")}>
            {state !== "error" && <img key={attempt} src={src} alt={onSelect ? "" : name}
                className="absolute inset-0 h-full w-full object-contain"
                onLoad={() => setState("loaded")} onError={() => setState("error")} />}
            {state !== "loaded" && <span role="status" className="relative bg-stone-100 p-2 text-center text-sm text-stone-800">
                {state === "error" ? tr("Preview unavailable.") : tr("Loading preview…")}
            </span>}
        </span>
    );
    return (
        <div className="min-w-0 wrap-anywhere">
            {onSelect ? (
                <button type="button" onClick={onSelect} className="template w-full" aria-pressed={selected}>
                    {image}
                    <bdi>{name}</bdi> {selected && <span aria-hidden="true">✓</span>}
                </button>
            ) : image}
            {state === "error" && src && <button type="button" className="min-h-11 px-2 text-sm underline"
                aria-label={tr("Retry preview") + " · " + name}
                onClick={() => { setAttempt(n => n + 1); setState("loading"); }}>
                {tr("Retry preview")}
            </button>}
        </div>
    );
}
