import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Bell, LogOut, Menu, PackageCheck, Printer, UserRound, X } from "lucide-react";
import { apiClient } from "../../lib/axios";
import { googleSignInUrl } from "../../lib/auth";
import { useAuthStore } from "../../store/useAuthStore";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const navigationLinks = [
    { to: "/", label: "Home", end: true },
    { to: "/catalog", label: "Print catalog" },
    { to: "/offers", label: "Offers" },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? "bg-[#f3e9dc] text-[#7c2638]" : "text-[#625950] hover:bg-[#f7f2e9] hover:text-[#7c2638]"}`;

export const Navbar = () => {
    const { user, isAuthenticated, logout } = useAuthStore();
    const [showNotifications, setShowNotifications] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const notifications = useQuery({ queryKey: ["notifications"], enabled: isAuthenticated, refetchInterval: 30000, queryFn: async () => (await apiClient.get("/v1/notifications")).data });
    const readNotification = useMutation({ mutationFn: async (id: string) => apiClient.patch(`/v1/notifications/${id}/read`), onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }) });
    const unreadCount = notifications.data?.unreadCount ?? 0;
    const notificationItems = notifications.data?.data ?? [];
    const closeMobileMenu = () => setMobileMenuOpen(false);

    const notificationPanel = showNotifications && (
        <div className="absolute right-0 top-12 z-[60] max-h-[min(70vh,32rem)] w-[min(22rem,calc(100vw-1.5rem))] overflow-auto rounded-xl border border-[#e5dace] bg-white p-2 text-[#29231f] shadow-xl">
            <div className="flex items-center justify-between px-2 py-2">
                <p className="text-sm font-semibold">Order updates</p>
                {unreadCount > 0 && <span className="rounded-full bg-[#f3e9dc] px-2 py-0.5 text-[11px] text-[#7c2638]">{unreadCount} new</span>}
            </div>
            {notificationItems.slice(0, 8).map((item: any) => (
                <button key={item._id} type="button" className={`block w-full rounded-lg p-3 text-left text-xs hover:bg-[#f7f2e9] ${item.readAt ? "text-stone-500" : "font-semibold text-stone-900"}`} onClick={() => { if (!item.readAt) readNotification.mutate(item._id); setShowNotifications(false); navigate(item.targetPath); }}>
                    <span className="block">{item.title}</span>
                    <span className="mt-1 block font-normal">{item.message}</span>
                </button>
            ))}
            {notifications.isLoading && <p className="p-3 text-xs text-stone-500">Loading updates…</p>}
            {notifications.isError && <p role="alert" className="p-3 text-xs text-red-700">Order updates could not be loaded.</p>}
            {!notifications.isLoading && !notifications.isError && notificationItems.length === 0 && <p className="p-3 text-xs text-stone-500">No order updates yet.</p>}
        </div>
    );

    return (
        <nav className="sticky top-0 z-50 border-b border-[#e6ded2] bg-[#fbf8f2]/95 text-[#29231f] shadow-sm shadow-[#392c22]/5 backdrop-blur">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
                <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2" onClick={closeMobileMenu}>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7c2638] text-white shadow-sm"><Printer className="h-5 w-5" /></span>
                    <span className="font-serif text-lg tracking-tight sm:text-xl">Al-Falah Art</span>
                </Link>

                <div className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
                    {navigationLinks.map(({ to, label, end }) => <NavLink key={to} to={to} end={end} className={linkClass}>{label}</NavLink>)}
                    {isAuthenticated && <NavLink to="/account/orders" className={linkClass}>My orders</NavLink>}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {isAuthenticated && <div className="relative">
                        <button type="button" aria-label={`Notifications, ${unreadCount} unread`} aria-expanded={showNotifications} className="relative rounded-xl p-2.5 text-[#625950] transition hover:bg-[#f3e9dc] hover:text-[#7c2638] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7c2638]" onClick={() => setShowNotifications((value) => !value)}>
                            <Bell className="h-5 w-5" />
                            {Boolean(unreadCount) && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#9b293b] ring-2 ring-[#fbf8f2]" />}
                        </button>
                        {notificationPanel}
                    </div>}

                    <div className="hidden items-center gap-2 lg:flex">
                        {isAuthenticated && user ? <>
                            {user.role === "admin" && <Link to="/admin" className="rounded-lg px-3 py-2 text-sm font-medium text-[#625950] hover:bg-[#f7f2e9] hover:text-[#7c2638]">Admin</Link>}
                            <Link to="/account/profile" className="flex max-w-40 items-center gap-2 truncate rounded-lg px-2 py-2 text-sm text-[#625950] hover:bg-[#f7f2e9]" title={user.email}><UserRound className="h-4 w-4 shrink-0" /><span className="truncate">{user.name}</span></Link>
                            <button type="button" onClick={() => void logout(apiClient)} className="inline-flex items-center gap-2 rounded-lg border border-[#dfd3c5] px-3 py-2 text-sm font-medium text-[#625950] hover:bg-white"><LogOut className="h-4 w-4" />Sign out</button>
                        </> : <a href={googleSignInUrl()} className="rounded-lg px-3 py-2 text-sm font-medium text-[#625950] hover:bg-[#f7f2e9]">Sign in</a>}
                        <Link to="/enquiry" className="inline-flex items-center gap-2 rounded-full bg-[#7c2638] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#64202f]"><PackageCheck className="h-4 w-4" />Request a quote</Link>
                    </div>

                    <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#e5dace] text-[#4d443c] transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7c2638] lg:hidden" aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={mobileMenuOpen} aria-controls="mobile-navigation" onClick={() => setMobileMenuOpen((value) => !value)}>
                        {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>
                </div>
            </div>

            {mobileMenuOpen && <div id="mobile-navigation" className="border-t border-[#e6ded2] bg-[#fbf8f2] px-4 pb-5 pt-3 shadow-lg lg:hidden sm:px-6">
                <nav className="grid gap-1" aria-label="Mobile navigation">
                    {navigationLinks.map(({ to, label, end }) => <NavLink key={to} to={to} end={end} onClick={closeMobileMenu} className={linkClass}>{label}</NavLink>)}
                    {isAuthenticated && <>
                        <NavLink to="/account/orders" onClick={closeMobileMenu} className={linkClass}>My orders</NavLink>
                        <NavLink to="/account/profile" onClick={closeMobileMenu} className={linkClass}>Profile & addresses</NavLink>
                        {user?.role === "admin" && <NavLink to="/admin" onClick={closeMobileMenu} className={linkClass}>Admin dashboard</NavLink>}
                    </>}
                </nav>
                <div className="mt-3 border-t border-[#e6ded2] pt-3">
                    {isAuthenticated && user ? <>
                        <p className="truncate px-3 pb-2 text-xs text-[#766a5e]">Signed in as {user.name || user.email}</p>
                        <button type="button" onClick={() => { closeMobileMenu(); void logout(apiClient); }} className="inline-flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#625950] hover:bg-white"><LogOut className="h-4 w-4" />Sign out</button>
                    </> : <a href={googleSignInUrl()} onClick={closeMobileMenu} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-[#625950] hover:bg-white">Sign in with Google</a>}
                    <Link to="/enquiry" onClick={closeMobileMenu} className="mt-2 flex items-center justify-center gap-2 rounded-full bg-[#7c2638] px-4 py-3 text-sm font-semibold text-white"><PackageCheck className="h-4 w-4" />Request a quote</Link>
                </div>
            </div>}
        </nav>
    );
};
