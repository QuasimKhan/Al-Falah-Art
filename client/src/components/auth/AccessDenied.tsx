import { ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";

interface AccessDeniedProps {
    title?: string;
    message?: string;
    backTo?: string;
    backLabel?: string;
}

export function AccessDenied({
    title = "Not authorized",
    message = "This page is only available to an authorized account.",
    backTo = "/",
    backLabel = "Back to storefront",
}: AccessDeniedProps) {
    return (
        <main className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-12 text-foreground">
            <section className="w-full max-w-lg rounded-lg border border-border bg-white p-7 text-center shadow-none sm:p-10">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg bg-danger-surface text-primary"><ShieldAlert className="h-7 w-7" /></span>
                <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.22em] text-warning">Al-Falah Art</p>
                <h1 className="mt-2 font-serif text-3xl text-foreground">{title}</h1>
                <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{message}</p>
                <Link to={backTo} className="mt-7 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-white hover:bg-primary-hover">{backLabel}</Link>
            </section>
        </main>
    );
}
