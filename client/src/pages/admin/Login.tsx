import { StudioMark } from "../../components/layout/StudioMark";
import { useEffect } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Loader2,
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
                className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-primary"
            >
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-xs font-medium tracking-wide text-muted-foreground">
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
        <main className="relative isolate flex min-h-screen flex-col justify-between overflow-hidden bg-background px-4 py-8 text-foreground selection:bg-primary selection:text-white sm:px-6 sm:py-12">
            <header className="mx-auto flex w-full max-w-md items-center justify-between">
                <Link
                    to="/"
                    className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-warning hover:text-primary"
                >
                    <StudioMark className="w-9 text-primary" />
                    <span>Al-Falah Art</span>
                </Link>
                <span className="rounded-full border border-border bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-warning">
                    Staff only
                </span>
            </header>

            <section className="mx-auto my-auto w-full max-w-md border-y py-10">
                <div>
                    <h1 className="text-h1 font-semibold tracking-tight">Al-Falah Art Admin</h1>
                    <p className="mt-4 text-body text-muted-foreground">
                        Sign in with your studio Google account to manage orders, proofs and print prices.
                    </p>

                    {authFailed && (
                        <div
                            role="alert"
                            className="mt-6 flex items-start gap-2.5 rounded-lg border border-border bg-danger-surface p-3.5 text-left text-xs leading-relaxed text-destructive"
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
                            className="group relative flex min-h-12 w-full items-center justify-center gap-3 rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:active:scale-[0.99]"
                        >
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white">
                                <GoogleGlyph className="h-3.5 w-3.5" />
                            </span>
                            <span>Continue with Google</span>
                            <ArrowRight className="h-4 w-4 text-inverse-secondary transition-transform duration-200 motion-safe:group-hover:translate-x-0.5" />
                        </a>
                    </div>

                    <div className="mt-6 border-t border-border pt-5 text-center">
                        <Link
                            to="/"
                            className="group inline-flex min-h-10 items-center justify-center gap-1.5 text-xs font-semibold text-primary hover:text-primary-hover sm:text-sm"
                        >
                            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                            <span>Back to storefront</span>
                        </Link>
                    </div>
                </div>
            </section>

            {/* Footer Registration Line */}
            <footer className="mx-auto w-full max-w-md text-center text-caption tracking-wide text-muted-foreground">
                Al-Falah Art · Bilariaganj, Azamgarh
            </footer>
        </main>
    );
};
