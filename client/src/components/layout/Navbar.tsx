import { pollEvery } from "../../lib/requestPolicy";
import { useLabels } from "../../lib/labels";
import { StudioMark } from "./StudioMark";
import {LanguagePicker} from './StudioNavigation';
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
    ArrowUpRight,
    Bell,
    ChevronRight,
    LogOut,
    Menu,
    PackageCheck,
    ShieldCheck,
    UserRound,
    X,
} from "lucide-react";
import { apiClient } from "../../lib/axios";
import { googleSignInUrl } from "../../lib/auth";
import { useAuthStore } from "../../store/useAuthStore";
import { useMutation, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

type Alert = { _id: string; title: string; message: string; targetPath: string; readAt?: string };
type Alerts = { data: Alert[]; unreadCount: number; pagination: { nextCursor: string | null } };
const navigationLinks = [
    { to: "/", label: "Home", end: true },
    { to: "/catalog", label: "Print catalog" },
    { to: "/about", label: "About us" },
];

const desktopLinkClass = ({ isActive }: { isActive: boolean }) =>
    `relative py-3 text-sm font-medium hover:text-primary ${
        isActive ? "text-primary after:absolute after:bottom-1 after:inset-x-0 after:h-px after:bg-warning" : "text-muted-foreground"
    }`;

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium active:bg-secondary focus-visible:outline-2 focus-visible:outline-primary ${
        isActive
            ? "bg-secondary text-primary font-semibold"
            : "text-foreground hover:bg-secondary hover:text-foreground"
    }`;

import {ShoppingBag} from 'lucide-react'
import {useCart} from '../../lib/cart'
export const Navbar = ({ name, logo }: { name?: string; logo?: string }) => {
    const tr = useLabels();
    const count=useCart(s=>s.lines.length);
    const [broken, setBroken] = useState("");
    const { user, isAuthenticated, logout } = useAuthStore();
    const [showNotifications, setShowNotifications] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const notificationRef = useRef<HTMLDivElement>(null);

    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const notifications = useInfiniteQuery({
        queryKey: ["notifications",user?.id],
        enabled: isAuthenticated,
        refetchInterval: pollEvery(30000),
        initialPageParam: null as string | null,
        queryFn: async ({ pageParam, signal }) => (await apiClient.get<Alerts>("/v1/notifications",
            { params: { cursor: pageParam ?? undefined }, signal })).data,
        getNextPageParam: page => page.pagination.nextCursor,
        refetchOnWindowFocus: "always",
    });

    const readNotification = useMutation({
        mutationFn: async (id: string) =>
            apiClient.patch(`/v1/notifications/${id}/read`),
        onSuccess: () =>
            void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    });

    const unreadCount = notifications.data?.pages[0]?.unreadCount ?? 0;
    const notificationItems = notifications.data?.pages.flatMap(page => page.data) ?? [];
    const closeMobileMenu = () => setMobileMenuOpen(false);

    const menuTrigger = useRef<HTMLButtonElement>(null);
    const menuPanel = useRef<HTMLDivElement>(null);
    const bell = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!showNotifications && !mobileMenuOpen) return;
        const dismissOutside = ({ target }: Event) => {
            if (!(target instanceof Node)) return;
            if (!notificationRef.current?.contains(target)) setShowNotifications(false);
            if (!menuPanel.current?.contains(target) && !menuTrigger.current?.contains(target)) closeMobileMenu();
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            event.preventDefault();
            const trigger = showNotifications ? bell : menuTrigger;
            setShowNotifications(false);
            closeMobileMenu();
            trigger.current?.focus();
        };
        const desktop = window.matchMedia("(min-width: 64rem)");
        desktop.addEventListener("change", closeMobileMenu);
        document.addEventListener("pointerdown", dismissOutside);
        document.addEventListener("focusin", dismissOutside);
        document.addEventListener("keydown", escape);
        return () => {
            desktop.removeEventListener("change", closeMobileMenu);
            document.removeEventListener("pointerdown", dismissOutside);
            document.removeEventListener("focusin", dismissOutside);
            document.removeEventListener("keydown", escape);
        };
    }, [mobileMenuOpen, showNotifications]);

    const notificationPanel = showNotifications && (
        <div
            role="region"
            aria-label={tr("Order updates")}
            className="absolute end-0 top-12 z-(--layer-menu) max-h-[min(calc(100dvh-5rem-env(safe-area-inset-bottom)),32rem)] w-[min(23rem,calc(100vw-5rem))] overflow-y-auto overscroll-contain rounded-lg border border-border bg-white text-foreground shadow-float backdrop-blur-xl"
        >
            <div className="flex items-center justify-between border-b border-border bg-background px-4 py-3">
                <div>
                    <p className="text-sm font-semibold tracking-tight text-foreground">
                        {tr("Order updates")} </p>
                    <p className="text-[11px] text-muted-foreground">
                        {tr("Live status from the press")} </p>
                </div>
                {unreadCount > 0 && (
                    <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs">
                        {unreadCount} {tr("new")} </span>
                )}
            </div>

            <div className="divide-y divide-secondary overflow-y-auto p-1.5">
                {notificationItems.map(item => {
                    const isUnread = !item.readAt;
                    return (
                        <button
                            key={item._id}
                            type="button"
                            className={`group relative flex w-full items-start gap-3 rounded-xl p-3 text-start hover:bg-background ${
                                isUnread ? "bg-background" : "bg-white"
                            }`}
                            disabled={readNotification.isPending}
                            onClick={() => {
                                const open = () => {
                                    setShowNotifications(false);
                                    navigate(item.targetPath);
                                };
                                if (isUnread) readNotification.mutate(item._id, { onSuccess: open });
                                else open();
                            }}
                        >
                            <span
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full transition-transform motion-safe:group-hover:scale-125 ${
                                    isUnread ? "bg-primary" : "bg-muted-foreground"
                                }`}
                            />
                            <div className="min-w-0 flex-1">
                                <span
                                    className={`block text-xs leading-snug ${
                                        isUnread
                                            ? "font-semibold text-foreground"
                                            : "font-medium text-muted-foreground"
                                    }`}
                                >
                                    <bdi>{item.title}</bdi>
                                </span>
                                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                                    <bdi>{item.message}</bdi>
                                </span>
                            </div>
                            <ArrowUpRight className="rtl:-scale-x-100 mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                        </button>
                    );
                })}

                {readNotification.isError && <p role="alert" className="p-3 text-red-800">
                    {tr("Could not mark the update as read. Select it again to retry.")} </p>}
                {notifications.hasNextPage && <button type="button" className="min-h-11 w-full underline"
                    disabled={notifications.isFetching} onClick={() => void notifications.fetchNextPage({ cancelRefetch: false })}>
                    {notifications.isFetchingNextPage ? tr("Loading…") : notifications.isFetchNextPageError ? tr("Retry older updates") : tr("Older updates")}
                </button>}
                {notifications.isLoading && (
                    <div className="space-y-2 p-3">
                        <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                        <div className="h-3 w-full animate-pulse rounded bg-secondary" />
                    </div>
                )}

                {notifications.isError && (
                    <p
                        role="alert"
                        className="m-2 rounded-xl bg-red-50/80 p-3 text-xs font-medium text-red-800"
                    >
                        {tr("Order updates could not be loaded.")} <button type="button" className="min-h-11 underline"
                            onClick={() => void notifications.refetch()}>{tr("Retry")}</button>
                    </p>
                )}

                {!notifications.isLoading &&
                    !notifications.isError &&
                    notificationItems.length === 0 && (
                        <div className="px-4 py-8 text-center">
                            <Bell className="mx-auto mb-2 h-5 w-5 text-input" />
                            <p className="text-xs font-medium text-muted-foreground">
                                {tr("No order updates yet")} </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {tr("Print proofs and dispatch alerts will appear here.")} </p>
                        </div>
                    )}
            </div>
        </div>
    );

    return (
        <header className="sticky top-0 z-(--layer-sticky) border-b border-border/90 bg-card text-foreground">
            <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-1 px-(--gutter) sm:min-h-19">
                {/* Brand Identity */}
                <Link
                    to="/"
                    className="group flex min-w-0 items-center gap-1.5 sm:gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                    onClick={closeMobileMenu}
                >
                    {logo && broken !== logo ?
                        <img src={logo} alt="" onError={() => setBroken(logo)} className="size-8 sm:size-11 object-contain shrink-0" /> :
                        <StudioMark className="w-8 max-[355px]:w-6 sm:w-11 text-primary shrink-0"/>}
                    <div className="flex flex-col min-w-0 max-w-52">
                        <span dir="auto" lang={/\p{Script=Arabic}/u.test(name ?? "") ? "ur" :
                            /\p{Script=Devanagari}/u.test(name ?? "") ? "hi" : "en"}
                            className="truncate font-serif text-[23px] max-[355px]:text-[19px] font-bold leading-none tracking-tight text-inverse sm:text-[27px]">
                            {name || "Al-Falah Art"}
                        </span>
                        <span className="mt-1 truncate text-[8px] max-[355px]:text-[7px] font-semibold uppercase tracking-[0.26em] text-warning sm:text-[9px]">
                            {tr("Fine Print Studio")} </span>
                    </div>
                </Link>

                <Link to="/cart" aria-label={tr('Cart')} className="flex items-center justify-center min-h-11 min-w-11 text-primary"><ShoppingBag size={19}/>{count||''}</Link>
                {/* Desktop navigation */}
                <nav
                    className="hidden items-center gap-5 xl:gap-8 lg:flex"
                    aria-label={tr("Main navigation")}
                >
                    {navigationLinks.map(({ to, label, end }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={end}
                            className={desktopLinkClass}
                        >
                            {tr(label)}
                        </NavLink>
                    ))}
                    {isAuthenticated && (
                        <NavLink
                            to="/account/orders"
                            className={desktopLinkClass}
                        >
                            {tr("My orders")} </NavLink>
                    )}
                </nav>

                {/* Right Utility & CTA Cluster */}
                <div className="flex shrink-0 items-center gap-1 max-[355px]:gap-0 sm:gap-2.5"><LanguagePicker/>
                    {isAuthenticated && (
                        <div ref={notificationRef} className="relative">
                            <button
                                type="button"
                                aria-label={`${tr("Unread updates")} · ${unreadCount}`}
                                ref={bell} aria-expanded={showNotifications}
                                className={`relative flex size-11 items-center justify-center rounded-full border transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                                    showNotifications
                                        ? "border-border bg-secondary text-primary"
                                        : "border-transparent text-muted-foreground hover:border-border hover:bg-white hover:text-primary"
                                }`}
                                onClick={() =>
                                    setShowNotifications((value) => !value)
                                }
                            >
                                <Bell className="h-[18px] w-[18px]" />
                                {Boolean(unreadCount) && (
                                    <span aria-hidden="true" className="absolute end-2 top-2 size-2 rounded-full bg-destructive ring-2 ring-background" />
                                )}
                            </button>
                            {notificationPanel}
                        </div>
                    )}

                    {/* Desktop Account & Quote Actions */}
                    <div className="hidden items-center gap-2.5 lg:flex">
                        {isAuthenticated && user ? (
                            <>
                                {user.role === "admin" && (
                                    <Link
                                        to="/admin"
                                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-muted"
                                    >
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                        {tr("Admin")} </Link>
                                )}

                                <div className="flex items-center rounded-full border border-border bg-white/80 p-1 shadow-2xs">
                                    <Link
                                        to="/account/profile"
                                        className="flex max-w-36 items-center gap-2 rounded-full px-2.5 py-1 text-sm font-medium text-foreground hover:bg-secondary hover:text-foreground"
                                        title={user.email}
                                    >
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                                            <UserRound className="h-3.5 w-3.5" />
                                        </span>
                                        <span className="truncate">
                                            {user.name}
                                        </span>
                                    </Link>
                                    <span
                                        aria-hidden="true"
                                        className="mx-0.5 h-4 w-px bg-border"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => void logout(apiClient)}
                                        title={tr("Sign out")}
                                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-red-50 hover:text-red-800"
                                    >
                                        <LogOut className="h-3.5 w-3.5" />
                                        <span>{tr("Sign out")}</span>
                                    </button>
                                </div>
                            </>
                        ) : (
                            <a
                                href={googleSignInUrl()}
                                className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                            >
                                {tr("Sign in")} </a>
                        )}

                        <Link
                            to="/enquiry"
                            className="inline-flex items-center gap-2 rounded-full bg-primary px-4.5 py-2.5 text-sm font-semibold text-white shadow-primary/20 transition-transform hover:bg-primary-hover hover:shadow-md motion-safe:active:scale-[0.99]"
                        >
                            <PackageCheck className="h-4 w-4" />
                            <span>{tr("Start an order")}</span>
                        </Link>
                    </div>

                    {/* Mobile Menu Trigger */}
                    <button
                        type="button"
                        className="inline-flex size-11 items-center justify-center rounded-xl border border-border bg-white/80 text-foreground shadow-2xs hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:hidden"
                        aria-label={
                            mobileMenuOpen
                                ? tr("Close navigation menu")
                                : tr("Open navigation menu")
                        }
                        ref={menuTrigger} aria-expanded={mobileMenuOpen}
                        aria-controls="mobile-navigation"
                        onClick={() => setMobileMenuOpen((value) => !value)}
                    >
                        {mobileMenuOpen ? (
                            <X className="h-5 w-5" />
                        ) : (
                            <Menu className="h-5 w-5" />
                        )}
                    </button>
                </div>
            </div>

            {/* Mobile Drawer */}
            {mobileMenuOpen && (
                <div
                    id="mobile-navigation" ref={menuPanel}
                    className="absolute inset-x-0 top-full max-h-[calc(100dvh-100%-env(safe-area-inset-bottom)-2px)] overflow-y-auto overscroll-contain wrap-anywhere border-t border-border bg-background px-4 pb-6 pt-4 shadow-xl lg:hidden sm:px-6"
                >
                    <nav
                        className="flex flex-col gap-1"
                        aria-label={tr("Mobile navigation")}
                    >
                        <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {tr("Explore")} </p>
                        {navigationLinks.map(({ to, label, end }) => (
                            <NavLink
                                key={to}
                                to={to}
                                end={end}
                                onClick={closeMobileMenu}
                                className={mobileLinkClass}
                            >
                                <span>{tr(label)}</span>
                                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                            </NavLink>
                        ))}

                        {isAuthenticated && (
                            <>
                                <p className="mt-3 px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    {tr("Account")} </p>
                                <NavLink
                                    to="/account/orders"
                                    onClick={closeMobileMenu}
                                    className={mobileLinkClass}
                                >
                                    <span>{tr("My orders")}</span>
                                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                                </NavLink>
                                <NavLink
                                    to="/account/profile"
                                    onClick={closeMobileMenu}
                                    className={mobileLinkClass}
                                >
                                    <span>{tr("Profile & addresses")}</span>
                                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                                </NavLink>
                                {user?.role === "admin" && (
                                    <NavLink
                                        to="/admin"
                                        onClick={closeMobileMenu}
                                        className={mobileLinkClass}
                                    >
                                        <span className="inline-flex items-center gap-2">
                                            <ShieldCheck className="h-4 w-4 text-primary" />
                                            {tr("Admin dashboard")} </span>
                                        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                                    </NavLink>
                                )}
                            </>
                        )}
                    </nav>

                    <div className="mt-4 border-t border-border pt-4">
                        {isAuthenticated && user ? (
                            <div className="mb-3 flex items-center justify-between rounded-xl border border-border bg-white px-3.5 py-2.5">
                                <div className="min-w-0 pe-2">
                                    <p className="truncate text-xs font-semibold text-foreground">
                                        <bdi>{user.name || tr("Signed in")}</bdi>
                                    </p>
                                    {user.email && (
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            <bdi>{user.email}</bdi></p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        closeMobileMenu();
                                        void logout(apiClient);
                                    }}
                                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-red-50 hover:text-red-800"
                                >
                                    <LogOut className="h-3.5 w-3.5" />
                                    {tr("Sign out")} </button>
                            </div>
                        ) : (
                            <a
                                href={googleSignInUrl()}
                                onClick={closeMobileMenu}
                                className="mb-2.5 flex w-full items-center justify-center rounded-xl border border-border bg-white px-4 py-2.5 text-sm font-medium text-foreground shadow-2xs hover:bg-secondary"
                            >
                                {tr("Sign in with Google")} </a>
                        )}

                        <Link
                            to="/enquiry"
                            onClick={closeMobileMenu}
                            className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover"
                        >
                            <PackageCheck className="h-4 w-4" />
                            {tr("Start an order")} </Link>
                    </div>
                </div>
            )}
        </header>
    );
};
