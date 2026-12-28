import { useEffect } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import {
    ArrowLeft,
    ClipboardList,
    FileText,
    Home,
    LayoutDashboard,
    Loader2,
    LogOut,
    Settings,
    Users,
} from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import { loginPath } from "../../lib/auth";
import { apiClient } from "../../lib/axios";
import { getAdminRouteDecision } from "../../lib/access.js";
import { AccessDenied } from "../auth/AccessDenied";

const adminNavigation = [
    { to: "/admin", label: "Home", icon: LayoutDashboard, end: true },
    { to: "/admin/orders", label: "Orders", icon: ClipboardList },
    { to: "/admin/customers", label: "Customers", icon: Users },
    { to: "/admin/catalog", label: "Catalog", icon: FileText },
    { to: "/admin/settings", label: "Settings", icon: Settings },
];

export const AdminLayout = () => {
    const { pathname, search } = useLocation();
    const { user, isAuthenticated, session, isLoading, checkAuth, logout } = useAuthStore();

    useEffect(() => {
        void checkAuth(apiClient);
    }, [checkAuth]);

    if (isLoading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#f6f1e9]">
                <Loader2 className="h-8 w-8 animate-spin text-[#7c2638]" />
            </div>
        );
    }

    if (!isAuthenticated && session === "offline")
        return <main className="p-6" role="status">Waiting for the studio connection.</main>;

    const routeDecision = getAdminRouteDecision(user, isAuthenticated);
    if (routeDecision === "sign-in") return <Navigate to={loginPath(pathname + search)} replace />;
    if (routeDecision === "public-home") {
        return <AccessDenied title="Admin access required" message="You’re signed in, but this account is not authorized to use the studio dashboard." />;
    }

    const logoutButton = (compact = false) => (
        <button
            type="button"
            onClick={() => void logout(apiClient)}
            aria-label="Sign out"
            className={compact
                ? "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/20 px-3 text-xs font-semibold text-[#f3e9dc] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d8b879]"
                : "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d6c9b8] transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d8b879]"}
        >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={compact ? "hidden sm:inline" : undefined}>Sign out</span>
        </button>
    );

    return (
        <div className="min-h-screen bg-[#f6f1e9] text-[#29231f] lg:flex">
            <aside className="flex w-full flex-col bg-[#332721] text-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
                <div className="flex min-h-16 items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-6 lg:h-20 lg:justify-start">
                    <Link to="/admin" className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d8b879]">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7c2638] font-serif text-lg text-white">A</span>
                        <span className="min-w-0"><span className="block font-serif text-lg leading-tight">Al-Falah Art</span><span className="mt-1 block text-[10px] uppercase tracking-[0.2em] text-[#cbb9a4]">Studio admin</span></span>
                    </Link>
                    <div className="flex shrink-0 items-center gap-2 lg:hidden">
                        <Link to="/" aria-label="Home · Back to storefront" title="Back to storefront" className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-white/20 px-2.5 text-xs font-semibold text-[#f3e9dc] transition hover:bg-white/10"><Home className="h-4 w-4" /><span className="hidden sm:inline">Home</span></Link>
                        {logoutButton(true)}
                    </div>
                </div>

                <nav aria-label="Admin navigation" className="flex bg-[#332721] gap-2 overflow-x-auto px-3 py-3 lg:flex-1 lg:flex-col lg:gap-1.5 lg:overflow-y-auto lg:px-4 lg:py-7">
                    <p className="hidden px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#cbb9a4] lg:block">Workspace</p>
                    {adminNavigation.map(({ to, label, icon: Icon, end }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={end}
                            className={({ isActive }) => `group flex min-h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d8b879] lg:min-h-11 lg:gap-3 ${isActive ? "bg-[#f7f2e9] text-[#712437] shadow-sm" : "text-[#dfd3c5] hover:bg-white/10 hover:text-white"}`}
                        >
                            {({ isActive }) => <><Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-[#7c2638]" : "text-[#cbb9a4] group-hover:text-white"}`} /><span>{label}</span></>}
                        </NavLink>
                    ))}
                </nav>

                <div className="hidden space-y-2 border-t border-white/10 p-4 lg:block">
                    <Link to="/" className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#dfd3c5] transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d8b879]"><ArrowLeft className="h-4 w-4" />Back to storefront</Link>
                    {logoutButton()}
                </div>
            </aside>

            <main className="admin-main min-w-0 flex-1">
                <header className="sticky top-0 z-20 hidden lg:flex min-h-14 items-center justify-between gap-4 border-b border-[#e5dace] bg-[#fbf8f2]/95 px-4 backdrop-blur sm:px-8 lg:min-h-16">
                    <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8c624a]">Studio admin</p><span className="text-sm font-semibold">{adminNavigation.find(item=>item.to === pathname)?.label || "Orders"}</span></div>
                    <p className="hidden max-w-56 truncate text-right text-xs text-[#766a5e] sm:block">{user?.name || user?.email}</p>
                </header>
                <div className="p-4 sm:p-6 lg:p-8">
                    <Outlet />
                </div>
            </main>
        </div>
    );
};
