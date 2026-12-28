import { useEffect, useId, useRef } from "react";
import type { Comparison, Decision } from "../../lib/catalogEdit";

export type Review = Comparison & { decide: (answer: Decision) => void };

function display(value: unknown) {
    if (value == null || value === "") return "Empty";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "object") return JSON.stringify(value, null, 2);
    return String(value);
}

export function CatalogComparison({ review }: { review: Review }) {
    const ref = useRef<HTMLDialogElement>(null);
    const title = useId();
    useEffect(() => {
        const node = ref.current!;
        node.showModal();
        return () => node.close();
    }, []);
    return (
        <dialog ref={ref} aria-labelledby={title} onCancel={() => review.decide("keep")}
            className="m-auto max-h-[85dvh] w-[min(42rem,94vw)] overflow-auto rounded-xl p-5 backdrop:bg-black/50">
            <h2 id={title}>This record changed while you were editing</h2>
            <p>Compare the latest values with your changes. Saving replaces only the fields below.</p>
            {Object.entries(review.intent).map(([key, value]) => (
                <section key={key} className="my-4 border-t pt-3">
                    <h3 className="font-semibold capitalize">{key.replace(/[A-Z]/g, letter => " " + letter.toLowerCase())}</h3>
                    <dl className="grid gap-2 sm:grid-cols-3">
                        {Object.entries({ Original: review.original[key], Latest: review.latest[key], Yours: value }).map(
                            ([label, entry]) => <div key={label} className="min-w-0">
                                <dt className="font-semibold">{label}</dt>
                                <dd dir="auto" className="whitespace-pre-wrap wrap-anywhere text-sm">{display(entry)}</dd>
                            </div>,
                        )}
                    </dl>
                </section>
            ))}
            <div className="flex flex-wrap gap-2">
                <button type="button" className="secondary" onClick={() => review.decide("keep")}>Cancel save</button>
                <button type="button" className="secondary" onClick={() => review.decide("reload")}>Discard draft and reload</button>
                <button type="button" className="primary" onClick={() => review.decide("reapply")}>Save my changes</button>
            </div>
        </dialog>
    );
}
