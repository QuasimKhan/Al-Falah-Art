import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MainLayout } from "./components/layout/MainLayout";
import { Home } from "./pages/Home";
import { Enquiry } from "./pages/Enquiry";
import { AdminLogin } from "./pages/admin/Login";
import { AdminLayout } from "./components/layout/AdminLayout";
import { Dashboard } from "./pages/admin/Dashboard";
import { TrackOrder } from "./pages/TrackOrder";
import { EnquiryDetail } from "./pages/admin/EnquiryDetail";
import { Catalog } from "./pages/Catalog";
import { ProductDetail } from "./pages/ProductDetail";
import { Offers } from "./pages/Offers";
import { AdminCatalog } from "./pages/admin/AdminCatalog";
import { AdminSettings } from "./pages/admin/AdminSettings";
import { CustomerOrders } from "./pages/CustomerOrders";
import { CustomerOrderDetail } from "./pages/CustomerOrderDetail";
import { AdminOrders } from "./pages/admin/AdminOrders";
import { AdminCustomers } from "./pages/admin/AdminCustomers";
import { AdminCustomerProfile } from "./pages/admin/AdminCustomerProfile";
import { CustomerProfile } from "./pages/CustomerProfile";
import { RouteErrorBoundary } from "./components/layout/RouteErrorBoundary";

export interface AppInitialData {
    product?: { slug: string; value: unknown };
    categories?: unknown;
    products?: { key?: string; value: unknown };
    storefront?: unknown;
}

export function createAppQueryClient(initial?: AppInitialData) {
    const client = new QueryClient();
    if (initial?.product) client.setQueryData(["catalog-product", initial.product.slug], initial.product.value);
    if (initial?.categories) client.setQueryData(["catalog-categories"], initial.categories);
    if (initial?.products) {
        client.setQueryData(["catalog-products", initial.products.key ?? ""], initial.products.value);
        if (!initial.products.key) client.setQueryData(["catalog-products"], initial.products.value);
    }
    if (initial?.storefront) client.setQueryData(["storefront-content"], initial.storefront);
    return client;
}

const NotFound = () => <main className="mx-auto max-w-xl px-5 py-24 text-center"><p className="text-xs uppercase tracking-widest text-[#8b6a3e]">404</p><h1 className="mt-2 font-serif text-4xl">Page not found</h1><p className="mt-3 text-sm text-stone-600">The page may have moved or the link may be out of date.</p><a className="mt-6 inline-flex rounded-full bg-[#7c2638] px-5 py-3 text-sm font-semibold text-white" href="/">Return to the home page</a></main>;

export function AppRoutes() {
    return (
                <RouteErrorBoundary><Routes>
                    {/* Public Routes with Layout */}
                    <Route element={<MainLayout />}>
                        <Route path="/" element={<Home />} />
                        <Route path="/catalog" element={<Catalog />} />
                        <Route path="/products/:slug" element={<ProductDetail />} />
                        <Route path="/offers" element={<Offers />} />
                        <Route path="/gallery" element={<Navigate to="/catalog" replace />} />
                        <Route path="/enquiry" element={<Enquiry />} />
                        <Route path="/account/orders" element={<CustomerOrders />} />
                        <Route path="/account/profile" element={<CustomerProfile />} />
                        <Route path="/account/orders/:id" element={<CustomerOrderDetail />} />
                        <Route
                            path="/track/:trackingToken"
                            element={<TrackOrder />}
                        />{" "}
                        {/* NEW PUBLIC ROUTE */}
                    </Route>

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route element={<AdminLayout />}>
                        <Route path="/admin" element={<Dashboard />} />
                        <Route path="/admin/catalog" element={<AdminCatalog />} />
                        <Route path="/admin/settings" element={<AdminSettings />} />
                        <Route path="/admin/orders" element={<AdminOrders />} />
                        <Route path="/admin/customers" element={<AdminCustomers />} />
                        <Route path="/admin/customers/:id" element={<AdminCustomerProfile />} />
                        <Route
                            path="/admin/enquiry/:id"
                            element={<EnquiryDetail />}
                        />{" "}
                        {/* NEW ADMIN ROUTE */}
                    </Route>
                    <Route path="*" element={<NotFound />} />
                </Routes></RouteErrorBoundary>
    );
}

function App() {
    const initial = typeof window !== "undefined" ? (window as Window & { __INITIAL_DATA__?: AppInitialData }).__INITIAL_DATA__ : undefined;
    return <QueryClientProvider client={createAppQueryClient(initial)}><Router><AppRoutes /></Router></QueryClientProvider>;
}

export default App;
