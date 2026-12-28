import { refreshViews } from "./lib/refresh";
import { scrollBehavior } from "./lib/motion";
import { lazy, Suspense, useEffect, useState } from "react";
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate,
    Link,
    useLocation,
    useParams,
} from "react-router-dom";
import { historicalLink } from "../../shared/returnPath.mjs";
import { getSamples } from "./lib/catalog";
import { useQuery, QueryClientProvider } from "@tanstack/react-query";
import { ArrowLeft, Compass } from "lucide-react";
import { createAppQueryClient, type AppInitialData } from "./lib/queryClient";
import { apiClient } from "./lib/axios";
import { bindSessionCache, useAuthStore } from "./store/useAuthStore";
import { MainLayout } from "./components/layout/MainLayout";
import { Home } from "./pages/Home";
import { Enquiry } from "./pages/Enquiry";
import { AdminLayout } from "./components/layout/AdminLayout";
import { Catalog } from "./pages/Catalog";
import { ProductDetail } from "./pages/ProductDetail";
import { routeKind, updateIndexing } from "./lib/routePolicy";
import { shopPages } from "./lib/shopPages";
import { ShopInformation } from "./pages/ShopInformation";
import { RouteErrorBoundary } from "./components/layout/RouteErrorBoundary";

const AdminLogin = lazy(() =>
    import("./pages/admin/Login").then((module) => ({
        default: module.AdminLogin,
    })),
);
const Dashboard = lazy(() =>
    import("./pages/admin/Dashboard").then((module) => ({
        default: module.Dashboard,
    })),
);
const TrackOrder = lazy(() =>
    import("./pages/TrackOrder").then((module) => ({
        default: module.TrackOrder,
    })),
);
const EnquiryDetail = lazy(() =>
    import("./pages/admin/EnquiryDetail").then((module) => ({
        default: module.EnquiryDetail,
    })),
);
const AdminCatalog = lazy(() =>
    import("./pages/admin/AdminCatalog").then((module) => ({
        default: module.AdminCatalog,
    })),
);
const AdminSettings = lazy(() =>
    import("./pages/admin/AdminSettings").then((module) => ({
        default: module.AdminSettings,
    })),
);
const CustomerOrders = lazy(() =>
    import("./pages/CustomerOrders").then((module) => ({
        default: module.CustomerOrders,
    })),
);
const CustomerOrderDetail = lazy(() =>
    import("./pages/CustomerOrderDetail").then((module) => ({
        default: module.CustomerOrderDetail,
    })),
);
const AdminOrders = lazy(() =>
    import("./pages/admin/AdminOrders").then((module) => ({
        default: module.AdminOrders,
    })),
);
const AdminCustomers = lazy(() =>
    import("./pages/admin/AdminCustomers").then((module) => ({
        default: module.AdminCustomers,
    })),
);
const AdminCustomerProfile = lazy(() =>
    import("./pages/admin/AdminCustomerProfile").then((module) => ({
        default: module.AdminCustomerProfile,
    })),
);
const CustomerProfile = lazy(() =>
    import("./pages/CustomerProfile").then((module) => ({
        default: module.CustomerProfile,
    })),
);

function ScrollManager() {
    const { pathname, hash } = useLocation();

    useEffect(() => {
        if (hash) {
            const target = document.getElementById(hash.slice(1));
            if (target) {
                target.scrollIntoView({ behavior: scrollBehavior() });
                return;
            }
        }
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, [pathname, hash]);

    return null;
}

function NotFound() {
    useEffect(() => {
        document.title = "Page not found | Al-Falah Art";
        updateIndexing(document.head, true);
    }, []);
    return (
    <main className="flex min-h-[80vh] items-center justify-center bg-[#fbf8f2] px-5 py-16 text-[#29231f]">
        <section className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-[#e5dace] bg-white p-8 text-center shadow-[0_24px_60px_-15px_rgba(41,35,31,0.1)] sm:p-11">
            <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 flex h-1.5"
            >
                <span className="flex-1 bg-[#7c2638]" />
                <span className="flex-1 bg-[#b88b58]" />
                <span className="flex-1 bg-[#382b24]" />
                <span className="flex-1 bg-[#e6cfa6]" />
            </div>

            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#e6dcd0] bg-[#fbf8f2] text-[#7c2638]">
                <Compass className="h-6 w-6" />
            </span>

            <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-[0.24em] text-[#8c624a]">
                Error 404 · Unlisted Sheet
            </p>
            <h1 className="mt-2 font-serif text-3xl text-[#241e1a] sm:text-4xl">
                Page not found
            </h1>
            <p className="mt-3 text-sm leading-6 text-[#6c6156]">
                The page you’re looking for may have moved, been archived, or
                the link may be out of date.
            </p>

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <Link
                    to="/"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#7c2638] px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-[#64202f]"
                >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Return to home</span>
                </Link>
                <Link
                    to="/catalog"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#dfd2c3] bg-[#fbf8f2] px-6 text-sm font-semibold text-[#3d342d] transition hover:border-[#b99f84] hover:bg-white"
                >
                    Browse catalog
                </Link>
            </div>
        </section>
    </main>
    );
}

function HistoricalCatalog() {
    const { category, sample } = useParams();
    const { search } = useLocation();
    const reference = useQuery({
        queryKey: ["catalog-sample", sample],
        queryFn: async () => (await getSamples(undefined, sample))[0] ?? null,
        enabled: Boolean(sample),
    });
    if (sample && reference.isPending) return <p role="status">Opening catalog…</p>;
    if (sample && reference.isError)
        return <p role="alert">Unable to load the design. <button onClick={() => void reference.refetch()}>Retry</button></p>;
    if (sample && !reference.data) return <NotFound />;
    return <Navigate to={historicalLink(new URLSearchParams(search), category, reference.data ?? undefined)} replace />;
}

export function AppRoutes() {
    const { pathname } = useLocation();
    const kind = routeKind(pathname, shopPages);
    useEffect(() => {
        if (kind === "private") updateIndexing(document.head, true);
    }, [kind, pathname]);
    if (kind === "missing") return <NotFound />;
    return (
        <RouteErrorBoundary>
            <Suspense
                fallback={
                    <p className="p-8 text-center" role="status">
                        Loading…
                    </p>
                }
            >
                <Routes>
                    {/* Public Routes with Layout */}
                    <Route element={<MainLayout />}>
                        <Route path="/" element={<Home />} />
                        <Route path="/catalog" element={<Catalog />} />
                        <Route
                            path="/products/:slug"
                            element={<ProductDetail />}
                        />
                        <Route path="/offers" element={<HistoricalCatalog />} />
                        {shopPages.map(page => <Route key={page.path} path={page.path} element={<ShopInformation page={page} />} />)}
                        <Route
                            path="/gallery"
                            element={<HistoricalCatalog />}
                        />
                        <Route path="/gallery/:sample" element={<HistoricalCatalog />} />
                        <Route path="/categories/:category" element={<HistoricalCatalog />} />
                        <Route path="/enquiry" element={<Enquiry />} />
                        <Route
                            path="/account/orders"
                            element={<CustomerOrders />}
                        />
                        <Route
                            path="/account/profile"
                            element={<CustomerProfile />}
                        />
                        <Route
                            path="/account/orders/:id"
                            element={<CustomerOrderDetail />}
                        />
                        <Route
                            path="/track/:trackingToken"
                            element={<TrackOrder />}
                        />
                    </Route>

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route element={<AdminLayout />}>
                        <Route path="/admin" element={<Dashboard />} />
                        <Route
                            path="/admin/catalog"
                            element={<AdminCatalog />}
                        />
                        <Route
                            path="/admin/settings"
                            element={<AdminSettings />}
                        />
                        <Route path="/admin/orders" element={<AdminOrders />} />
                        <Route
                            path="/admin/customers"
                            element={<AdminCustomers />}
                        />
                        <Route
                            path="/admin/customers/:id"
                            element={<AdminCustomerProfile />}
                        />
                        <Route
                            path="/admin/enquiry/:id"
                            element={<EnquiryDetail />}
                        />
                    </Route>

                    {/* Fallback 404 */}
                    <Route path="*" element={<NotFound />} />
                </Routes>
            </Suspense>
        </RouteErrorBoundary>
    );
}

function consumeInitialData(): AppInitialData | undefined {
    if (typeof window === "undefined") return undefined;
    const win = window as Window & { __INITIAL_DATA__?: AppInitialData };
    const data = win.__INITIAL_DATA__;
    if (data !== undefined) {
        delete win.__INITIAL_DATA__;
    }
    return data;
}

function SessionNotice() {
    const notice = useAuthStore(state => state.notice);
    const session = useAuthStore(state => state.session);
    const retry = useAuthStore(state => state.retryCleanup);
    const dismiss = useAuthStore(state => state.dismissNotice);
    return notice ? (
        <div role="alert" className="bg-amber-100 p-4 text-center text-stone-900">
            {notice}
            {session === "offline" && (
                <button type="button" className="min-h-10 px-3 underline"
                    onClick={() => void useAuthStore.getState().checkAuth(apiClient)}>Retry connection</button>
            )}
            {retry && <button type="button" className="min-h-10 px-3 underline" onClick={retry}>Retry cleanup</button>}
            {session !== "offline" && <button type="button" className="min-h-10 px-3 underline" onClick={dismiss}>Dismiss</button>}
        </div>
    ) : null;
}

function App() {
    const account = useAuthStore(state => state.accountGeneration);
    const [queryClient] = useState(() =>
        createAppQueryClient(consumeInitialData()),
    );

    useEffect(() => bindSessionCache(queryClient), [queryClient]);
    useEffect(() => {
        const refresh = () => void refreshViews(queryClient, "reconnect", useAuthStore.getState().user?.id);
        window.addEventListener("online", refresh);
        return () => window.removeEventListener("online", refresh);
    }, [queryClient]);

    return (
        <QueryClientProvider client={queryClient}>
            <Router>
                <SessionNotice />
                <ScrollManager />
                <AppRoutes key={account} />
            </Router>
        </QueryClientProvider>
    );
}

export default App;
