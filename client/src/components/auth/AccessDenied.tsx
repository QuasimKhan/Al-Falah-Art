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
        <main className="flex min-h-[60vh] items-center justify-center bg-[#fbf8f2] px-4 py-12 text-[#29231f]">
            <section className="w-full max-w-lg rounded-3xl border border-[#e5dace] bg-white p-7 text-center shadow-xl shadow-[#392c22]/5 sm:p-10">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f5e9e7] text-[#8d3042]"><ShieldAlert className="h-7 w-7" /></span>
                <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8c624a]">Al-Falah Art</p>
                <h1 className="mt-2 font-serif text-3xl text-[#332921]">{title}</h1>
                <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#766a5e]">{message}</p>
                <Link to={backTo} className="mt-7 inline-flex min-h-11 items-center justify-center rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white transition hover:bg-[#64202f]">{backLabel}</Link>
            </section>
        </main>
    );
}
