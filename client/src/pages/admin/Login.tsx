import { useEffect } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Feather,
    Loader2,
    LockKeyhole,
    ShieldCheck,
} from "lucide-react";
import { AccessDenied } from "../../components/auth/AccessDenied";
import { apiClient } from "../../lib/axios";
import { googleSignInUrl, staffReturn } from "../../lib/auth";
import { useAuthStore } from "../../store/useAuthStore";

function GoogleGlyph({ className = "h-4 w-4" }: { className?: string }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={className}
            fill="none"
        >
            <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
                fill="#4285F4"
            />
            <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
                fill="#34A853"
            />
            <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
                fill="#FBBC05"
            />
            <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
                fill="#EA4335"
            />
        </svg>
    );
}

export const AdminLogin = () => {
    const [searchParams] = useSearchParams();
    const destination = staffReturn(searchParams.get("returnTo"));
    const { user, isAuthenticated, session, isLoading, checkAuth } = useAuthStore();

    useEffect(() => {
        void checkAuth(apiClient);
    }, [checkAuth]);

    if (isLoading) {
        return (
            <main
                role="status"
                className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#fbf8f2] px-4 text-[#7c2638]"
            >
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-xs font-medium tracking-wide text-[#766a5e]">
                    Verifying studio credentials…
                </p>
            </main>
        );
    }

    if (!isAuthenticated && session === "offline")
        return <main className="p-6" role="status">Waiting for the studio connection.</main>;

    if (isAuthenticated && user?.role === "admin") {
        return <Navigate to={destination} replace />;
    }

    if (isAuthenticated) {
        return (
            <AccessDenied
                title="Admin access required"
                message="You’re signed in, but this account is not authorized to use the studio dashboard."
            />
        );
    }

    const authFailed = searchParams.get("auth") === "failed";

    return (
        <main className="relative isolate flex min-h-screen flex-col justify-between overflow-hidden bg-[#fbf8f2] px-4 py-8 text-[#29231f] selection:bg-[#7c2638] selection:text-white sm:px-6 sm:py-12">
            {/* Subtle Architectural Paper Grid & Warm Vignette */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgba(140,98,74,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(140,98,74,0.06)_1px,transparent_1px)] bg-size-[3.5rem_3.5rem] mask-[radial-gradient(ellipse_80%_75%_at_50%_45%,#000_55%,transparent_100%)]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(181,143,102,0.22),transparent_55%),linear-gradient(155deg,#fbf8f2_40%,#f1e6d6_100%)]"
            />

            {/* Corner Registration Crop Marks */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute left-5 top-5 hidden h-6 w-6 border-l border-t border-[#b89f86]/60 sm:block"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute right-5 top-5 hidden h-6 w-6 border-r border-t border-[#b89f86]/60 sm:block"
            />

            {/* Top Studio Wordmark */}
            <header className="mx-auto flex w-full max-w-md items-center justify-between">
                <Link
                    to="/"
                    className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#7c5842] transition hover:text-[#7c2638]"
                >
                    <Feather className="h-3.5 w-3.5 text-[#7c2638]" />
                    <span>Al-Falah Art</span>
                </Link>
                <span className="rounded-full border border-[#dfd2c3] bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-[#7c5842]">
                    ADMIN ONLY
                </span>
            </header>

            {/* Central Login Card */}
            <section className="relative mx-auto my-auto w-full max-w-md overflow-hidden rounded-3xl border border-[#e5dace] bg-white shadow-[0_28px_65px_-15px_rgba(41,35,31,0.14)]">
                {/* Press Calibration Top Bar */}
                <div aria-hidden="true" className="flex h-1.5 w-full">
                    <span className="flex-1 bg-[#7c2638]" />
                    <span className="flex-1 bg-[#b88b58]" />
                    <span className="flex-1 bg-[#382b24]" />
                    <span className="flex-1 bg-[#e6cfa6]" />
                </div>

                <div className="p-7 sm:p-10">
                    {/* Studio Emblem */}
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#e6dcd0] bg-linear-to-br from-[#fbf8f2] to-[#f2e7d6] text-[#7c2638] shadow-2xs">
                        <LockKeyhole className="h-6 w-6" />
                    </div>

                    <div className="mt-5 text-center">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                            Studio Control Room
                        </p>
                        <h1 className="mt-1.5 font-serif text-3xl tracking-tight text-[#241e1a] sm:text-[2.1rem]">
                            Al-Falah Art Admin
                        </h1>
                        <p className="mt-2.5 text-sm leading-6 text-[#6c6156]">
                            Sign in with the Google account authorized for the
                            studio dashboard to manage orders, proofs, and
                            catalog pricing.
                        </p>
                    </div>

                    {authFailed && (
                        <div
                            role="alert"
                            className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#f1c4c8] bg-[#fff0f1] p-3.5 text-left text-xs leading-relaxed text-[#9b293b]"
                        >
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                                <p className="font-semibold">
                                    Authorization declined
                                </p>
                                <p className="mt-0.5">
                                    This Google account could not be authorized.
                                    Check that it is on the admin allowlist.
                                </p>
                            </div>
                        </div>
                    )}

                    <div className="mt-7">
                        <a
                            href={googleSignInUrl(destination)}
                            className="group relative flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-[#241e1a] px-6 py-3 text-sm font-semibold text-[#fbf8f2] shadow-md shadow-[#241e1a]/15 transition-all hover:bg-[#7c2638] hover:shadow-[#7c2638]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7c2638] active:scale-[0.99]"
                        >
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white">
                                <GoogleGlyph className="h-3.5 w-3.5" />
                            </span>
                            <span>Continue with Google</span>
                            <ArrowRight className="h-4 w-4 text-[#e6cfa6] transition-transform duration-200 group-hover:translate-x-0.5" />
                        </a>
                    </div>

                    {/* Security Note */}
                    <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#efe7dc] bg-[#fbf8f2] p-3.5 text-xs leading-relaxed text-[#6c6156]">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7c2638]" />
                        <p>
                            Protected by Google OAuth 2.0 and server-side role
                            verification. Only allowlisted studio administrators
                            can access this workspace.
                        </p>
                    </div>

                    <div className="mt-6 border-t border-[#efe7dc] pt-5 text-center">
                        <Link
                            to="/"
                            className="group inline-flex min-h-10 items-center justify-center gap-1.5 text-xs font-semibold text-[#7c2638] transition hover:text-[#5c1b29] sm:text-sm"
                        >
                            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                            <span>Back to storefront</span>
                        </Link>
                    </div>
                </div>
            </section>

            {/* Footer Registration Line */}
            <footer className="mx-auto w-full max-w-md text-center text-[11px] tracking-wide text-[#8a7d70]">
                Al-Falah Art · Print & Design Management Console
            </footer>
        </main>
    );
};
