import { useEffect } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AccessDenied } from "../../components/auth/AccessDenied";
import { apiClient } from "../../lib/axios";
import { googleSignInUrl } from "../../lib/auth";
import { useAuthStore } from "../../store/useAuthStore";

export const AdminLogin = () => {
    const [searchParams] = useSearchParams();
    const { user, isAuthenticated, isLoading, checkAuth } = useAuthStore();

    useEffect(() => {
        void checkAuth(apiClient);
    }, [checkAuth]);

    if (isLoading) return <main className="flex min-h-screen items-center justify-center bg-[#fbf8f2]"><Loader2 className="h-8 w-8 animate-spin text-[#7c2638]" /></main>;
    if (isAuthenticated && user?.role === "admin") return <Navigate to="/admin" replace />;
    if (isAuthenticated) return <AccessDenied title="Admin access required" message="You’re signed in, but this account is not authorized to use the studio dashboard." />;

    return (
        <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
            <section className="w-full max-w-md rounded-lg border bg-white p-8 text-center shadow-md">
                <h1 className="mb-3 text-2xl font-bold">Al Falah Art Admin</h1>
                <p className="mb-6 text-sm text-gray-600">
                    Sign in with the Google account authorized for the studio dashboard.
                </p>
                {searchParams.get("auth") === "failed" && (
                    <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">
                        This Google account could not be authorized. Check that it is on the admin allowlist.
                    </p>
                )}
                <a
                    href={googleSignInUrl("/admin/login")}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-slate-900 px-4 py-3 font-medium text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                    Continue with Google
                </a>
                <Link to="/" className="mt-4 inline-flex min-h-10 items-center justify-center text-sm font-medium text-[#7c2638] hover:underline">Back to storefront</Link>
            </section>
        </main>
    );
};
