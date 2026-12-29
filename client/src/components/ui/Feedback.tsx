import type { ReactNode } from "react";

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
    return <div role={error ? "alert" : "status"} aria-atomic="true"
        className={error ? "rounded-lg border border-danger bg-danger-surface p-4 text-danger"
            : "rounded-lg border border-success bg-success-surface p-4 text-success"}>
        {children}
    </div>;
}

export function ResultPanel({ title, children, error = false }: {
    title: ReactNode; children?: ReactNode; error?: boolean;
}) {
    return <section role={error ? "alert" : "status"} className="rounded-lg border bg-card px-4 py-12 text-center">
        <h2 className="font-serif text-h2 font-semibold">{title}</h2>
        <div className="mt-2 text-small text-muted-foreground">{children}</div>
    </section>;
}

export function CatalogSkeleton({ label }: { label: string }) {
    return <div role="status">
        <span className="sr-only">{label}</span>
        <div className="catalog-grid" aria-hidden="true">
            {[0, 1, 2, 3].map(id => <div key={id} className="print-card">
                <div className="print-card-photo" />
                <div className="print-card-copy">
                    <div className="h-4 w-1/3 rounded bg-muted" />
                    <div className="my-2 h-12 rounded bg-muted" />
                    <div className="mb-4 h-4 w-2/3 rounded bg-muted" />
                    <div className="print-card-price"><div className="h-5 w-1/2 rounded bg-muted" /></div>
                </div>
            </div>)}
        </div>
    </div>;
}
