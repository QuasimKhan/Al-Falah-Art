import { useWords } from "./lib/studio";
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


import { Catalog } from "./pages/Catalog";

import { privateHead } from "./lib/pageHead";
import { setPageMetadata } from "./lib/metadata";
import { routeKind } from "./lib/routePolicy";
import { shopPages } from "./lib/shopPages";
import { ShopInformation } from "./pages/ShopInformation";
import { RouteErrorBoundary } from "./components/layout/RouteErrorBoundary";

const EnquiryPage = import.meta.env.SSR ? () => null : lazy(() => import("./pages/Enquiry").then(({ Enquiry }) => ({ default: Enquiry })));
const DetailPage = import.meta.env.SSR ? () => null : lazy(() => import("./pages/ProductDetail").then(({ ProductDetail }) => ({ default: ProductDetail })));
const Developer = import.meta.env.SSR ? () => null : lazy(() => import("./pages/Developer"));
const AdminLayout = lazy(() => import("./components/layout/AdminLayout").then(({ AdminLayout }) => ({default: AdminLayout})));
const Insights=lazy(()=>import('./pages/admin/Insights'))
const Moderation=lazy(()=>import('./pages/admin/Moderation'))
const Promotions=lazy(()=>import('./pages/admin/Promotions'))
const Cart=lazy(()=>import('./pages/Cart'));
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
        setPageMetadata(privateHead("", "Page not found"));
    }, []);
    return (
    <main className="flex min-h-[80vh] items-center justify-center bg-background px-5 py-16 text-foreground">
        <section className="relative w-full max-w-lg overflow-hidden rounded-lg border border-border bg-white p-8 text-center shadow-none sm:p-11">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-background text-primary">
                <Compass className="h-6 w-6" />
            </span>

            <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-[0.24em] text-warning">
                Error 404
            </p>
            <h1 className="mt-2 font-serif text-3xl text-foreground sm:text-4xl">
                Page not found
            </h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
                The page you’re looking for may have moved, been archived, or
                the link may be out of date.
            </p>

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <Link
                    to="/"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-white hover:bg-primary-hover"
                >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Return to home</span>
                </Link>
                <Link
                    to="/catalog"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-background px-6 text-sm font-semibold text-foreground hover:border-input hover:bg-white"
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

// The server supplies eager components to renderToString. Browser users download
// product ordering code only when they visit a product or start a print order.
export function AppRoutes({ProductDetail = DetailPage, Enquiry = EnquiryPage, Profile = Developer}: {
    ProductDetail?: React.ComponentType; Enquiry?: React.ComponentType; Profile?: React.ComponentType;
} = {}) {
    const { pathname } = useLocation();
    const kind = routeKind(pathname, shopPages);
    useEffect(() => {
        if (kind === "private") setPageMetadata(privateHead(pathname));
    }, [kind, pathname]);
    if (kind === "missing") return <NotFound />;
    return (
        <RouteErrorBoundary resetKey={pathname}>
            <Suspense
                fallback={
                    <p className="p-8 text-center" role="status">
                        Loading…
                    </p>
                }
            >
                <Routes>
                    <Route path="/developer" element={<Profile />} />
                    {/* Public Routes with Layout */}
                    <Route element={<MainLayout />}>
                        <Route path="/" element={<Home />} />
                        <Route path="/catalog" element={<Catalog />} />
                        <Route
                            path="/products/:slug"
                            element={<ProductDetail key={pathname} />}
                        />
                        <Route path="/offers" element={<HistoricalCatalog />} />
                        {shopPages.map(page => <Route key={page.path} path={page.path} element={<ShopInformation page={page} />} />)}
                        <Route
                            path="/gallery"
                            element={<HistoricalCatalog />}
                        />
                        <Route path="/gallery/:sample" element={<HistoricalCatalog />} />
                        <Route path="/categories/:category" element={<HistoricalCatalog />} />
                        <Route path="/cart" element={<Cart/>}/>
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
                            element={<CustomerOrderDetail key={pathname} />}
                        />
                        <Route
                            path="/track/:trackingToken"
                            element={<TrackOrder key={pathname} />}
                        />
                    </Route>

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route element={<AdminLayout />}>
                        <Route path="/admin/insights" element={<Insights/>}/>
                        <Route path="/admin/reviews" element={<Moderation/>}/>
                        <Route path="/admin/promotions" element={<Promotions/>}/>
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
                            element={<AdminCustomerProfile key={pathname} />}
                        />
                        <Route
                            path="/admin/enquiry/:id"
                            element={<EnquiryDetail key={pathname} />}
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
    const {pathname} = useLocation();
    const standalone = pathname.startsWith("/developer");
    const [waking,setWaking]=useState(false);
    const t=useWords();
    useEffect(()=>{
        if(standalone) return;
        const abort=new AbortController();
        const listener=(e:Event)=>setWaking((e as CustomEvent).detail);
        window.addEventListener('afa:wake',listener);
        const slow=setTimeout(()=>setWaking(true),3000);
        void apiClient.get('/v1/health',{signal:abort.signal}).catch(()=>undefined).finally(()=>{
            clearTimeout(slow);
            if(!abort.signal.aborted) setWaking(false);
        });
        return ()=>{clearTimeout(slow); abort.abort();window.removeEventListener('afa:wake',listener)};
    },[standalone]);
    const notice = useAuthStore(state => state.notice);
    const session = useAuthStore(state => state.session);
    const retry = useAuthStore(state => state.retryCleanup);
    const dismiss = useAuthStore(state => state.dismissNotice);
    if(standalone) return null;
    if(waking) return <p className="text-center bg-background p-3" role="status">{t("The shop is waking up. We’ll keep trying…","दुकान खुल रही है। कृपया प्रतीक्षा करें…","دکان کھل رہی ہے، براہ کرم انتظار کریں…")}</p>;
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
