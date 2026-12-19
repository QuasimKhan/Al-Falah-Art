import { useWords, useLanguage } from "../lib/studio";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal } from "lucide-react";
import { ProductCard } from "../components/catalog/ProductCard";
import { getCategories, getProductPage, type CatalogProduct } from "../lib/catalog";
import { collectionState } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

function CatalogSearch({ value, onSearch }: { value: string; onSearch: (query: string) => void }) {
    const t = useWords();
    const [draft, setDraft] = useState(value);
    return (
        <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                onSearch(draft.trim());
            }}
        >
            <label className="sr-only" htmlFor="catalog-search">
                Search print products
            </label>
            <input
                id="catalog-search"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#d8cbbd] bg-white px-4 text-sm outline-none focus:border-[#8d3a4c] focus:ring-2 focus:ring-[#8d3a4c]/10"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t("Search products", "प्रिंट खोजें", "پرنٹ تلاش کریں")}
            />
            <button
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#7c2638] px-4 text-sm font-semibold text-white"
                type="submit"
            >
                <Search className="h-4 w-4" /> {t("Search", "खोजें", "تلاش")}
            </button>
        </form>
    );
}

export function Catalog() {
    const t = useWords();
    const { locale } = useLanguage();
    const [searchParams, setSearchParams] = useSearchParams();
    const categorySlug = searchParams.get("category") || "";
    const searchTerm = searchParams.get("q") || "";
    const sort = (searchParams.get("sort") || "name_asc") as "name_asc" | "name_desc" | "newest";
    const queryClient = useQueryClient();
    const [loadedPage, setLoadedPage] = useState<{
        filterKey: string;
        items: CatalogProduct[];
        nextCursor: string | null;
        hasMore: boolean;
    } | null>(null);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState(false);
    const filterKey = `${categorySlug}|${searchTerm}|${sort}`;
    const extraProducts = loadedPage?.filterKey === filterKey ? loadedPage.items : [];
    const categories = useQuery({
        queryKey: ["catalog-categories"],
        queryFn: getCategories,
        staleTime: 60_000,
    });
    const products = useQuery({
        queryKey: ["catalog-products", categorySlug, searchTerm, sort],
        queryFn: () =>
            getProductPage({
                category: categorySlug || undefined,
                search: searchTerm || undefined,
                sort,
                limit: 24,
            }),
        staleTime: 60_000,
    });
    const loadedProducts = [...(products.data?.items ?? []), ...extraProducts];
    const nextCursor =
        loadedPage?.filterKey === filterKey ? loadedPage.nextCursor : (products.data?.nextCursor ?? null);
    const hasMore =
        loadedPage?.filterKey === filterKey ? loadedPage.hasMore : (products.data?.hasMore ?? false);
    const productsState = collectionState(
        loadedProducts,
        products.isLoading && !loadedProducts.length,
        products.isError && !loadedProducts.length,
    );
    const selectedCategory = categories.data?.find((category) => category.slug === categorySlug);
    useEffect(() => {
        setPageMetadata({
            title: selectedCategory?.name || "Print catalog",
            description:
                selectedCategory?.description || "Browse print sizes, quantity pricing and design options.",
        });
    }, [selectedCategory]);

    const updateFilters = (values: { category?: string; q?: string; sort?: string }) => {
        const next: Record<string, string> = {};
        const category = values.category ?? categorySlug;
        const query = values.q ?? searchTerm;
        const nextSort = values.sort ?? sort;
        if(searchParams.get('intent')==='custom')next.intent='custom';
        if (category) next.category = category;
        if (query) next.q = query;
        if (nextSort !== "name_asc") next.sort = nextSort;
        setLoadMoreError(false);
        setSearchParams(next);
    };

    return (
        <div
            lang={locale}
            dir={locale === "ur" ? "rtl" : "ltr"}
            className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f]"
        >
            <section className="border-b border-[#e8ded2] bg-[#f1e9de]">
                <div className="mx-auto max-w-7xl px-5 py-6 sm:px-8 sm:py-10">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">
                        {t("Browse print products", "प्रिंट चुनें", "پرنٹ منتخب کریں")}
                    </p>
                    <h1 className="mt-2 font-serif text-4xl sm:text-5xl">
                        {selectedCategory?.localizedName?.[locale] ||
                            selectedCategory?.name ||
                            t("The print catalog", "प्रिंट कैटलॉग", "پرنٹ کیٹلاگ")}
                    </h1>
                    <p className="mt-3 max-w-2xl text-[#6c6156]">
                        {t(
                            "Choose a print to see sizes, paper options and quantity pricing.",
                            "आकार, कागज़ और कीमत देखने के लिए प्रिंट चुनें।",
                            "سائز، کاغذ اور قیمت دیکھنے کے لیے پرنٹ منتخب کریں۔",
                        )}
                    </p>
                </div>
            </section>
            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-6 sm:px-8 lg:grid-cols-[220px_1fr]">
                <aside className="min-w-0">
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#4b4037]">
                        <SlidersHorizontal className="h-4 w-4" /> {t("Categories", "श्रेणियाँ", "اقسام")}
                    </div>
                    <nav className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
                        <button
                            onClick={() => updateFilters({ category: "" })}
                            className={`shrink-0 min-h-12 rounded-full px-4 py-2 text-start text-sm lg:rounded-lg ${!categorySlug ? "bg-[#7c2638] text-white" : "bg-white text-[#5f554b] hover:bg-[#efe5d8]"}`}
                        >
                            {t("All print", "सभी", "سبھی")}
                        </button>
                        {categories.data?.map((category) => (
                            <button
                                key={category.id}
                                onClick={() => updateFilters({ category: category.slug })}
                                className={`shrink-0 min-h-12 rounded-full px-4 py-2 text-start text-sm lg:rounded-lg ${categorySlug === category.slug ? "bg-[#7c2638] text-white" : "bg-white text-[#5f554b] hover:bg-[#efe5d8]"}`}
                            >
                                {category.localizedName?.[locale] || category.name}
                            </button>
                        ))}
                    </nav>
                </aside>
                <section>
                    <div className="mb-5 flex flex-col gap-3 sm:flex-row">
                        <CatalogSearch
                            key={searchTerm}
                            value={searchTerm}
                            onSearch={(query) => updateFilters({ q: query })}
                        />
                        <label className="flex items-center gap-2 text-sm text-[#5f554b]">
                            {t("Sort", "क्रम", "ترتیب")}
                            <select
                                aria-label="Sort print products"
                                className="min-h-11 rounded-xl border border-[#d8cbbd] bg-white px-3"
                                value={sort}
                                onChange={(event) => updateFilters({ sort: event.target.value })}
                            >
                                <option value="name_asc">Name A–Z</option>
                                <option value="name_desc">Name Z–A</option>
                                <option value="newest">Recently added</option>
                            </select>
                        </label>
                    </div>
                    {productsState === "loading" ? (
                        <p className="py-12 text-[#766a5e]">Loading available print options…</p>
                    ) : productsState === "error" ? (
                        <div className="rounded-2xl border border-[#e5dace] bg-white p-8 text-center">
                            <h2 className="font-serif text-2xl">Catalog unavailable</h2>
                            <p className="mt-2 text-sm text-[#766a5e]">Please try again in a moment.</p>
                        </div>
                    ) : productsState === "items" ? (
                        <>
                            <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-3">
                                {loadedProducts.map((product) => (
                                    <ProductCard key={product.id} product={product} />
                                ))}
                            </div>
                            {loadMoreError && (
                                <p role="alert" className="mt-4 text-sm text-red-700">
                                    More products could not be loaded. Try again.
                                </p>
                            )}
                            {hasMore && (
                                <button
                                    className="mx-auto mt-8 block min-h-11 rounded-full border border-[#cbbbaa] bg-white px-6 text-sm font-semibold text-[#5c4e42] disabled:opacity-60"
                                    disabled={isLoadingMore}
                                    onClick={async () => {
                                        if (!nextCursor) return;
                                        setIsLoadingMore(true);
                                        setLoadMoreError(false);
                                        try {
                                            const page = await queryClient.fetchQuery({
                                                queryKey: [
                                                    "catalog-products",
                                                    categorySlug,
                                                    searchTerm,
                                                    sort,
                                                    nextCursor,
                                                ],
                                                queryFn: () =>
                                                    getProductPage({
                                                        category: categorySlug || undefined,
                                                        search: searchTerm || undefined,
                                                        sort,
                                                        cursor: nextCursor,
                                                        limit: 24,
                                                    }),
                                            });
                                            setLoadedPage((previous) => ({
                                                filterKey,
                                                items: [
                                                    ...(previous?.filterKey === filterKey
                                                        ? previous.items
                                                        : []),
                                                    ...page.items.filter(
                                                        (item) =>
                                                            !loadedProducts.some(
                                                                (existing) => existing.id === item.id,
                                                            ),
                                                    ),
                                                ],
                                                nextCursor: page.nextCursor,
                                                hasMore: page.hasMore,
                                            }));
                                        } catch {
                                            setLoadMoreError(true);
                                        } finally {
                                            setIsLoadingMore(false);
                                        }
                                    }}
                                >
                                    {isLoadingMore ? "Loading…" : "Load more"}
                                </button>
                            )}
                        </>
                    ) : (
                        <div className="rounded-2xl border border-dashed border-[#d5c7b8] bg-white/70 px-6 py-14 text-center">
                            <h2 className="font-serif text-2xl">
                                {searchTerm ? "No matching prints found" : "No products in this category yet"}
                            </h2>
                            <p className="mt-2 text-sm text-[#766a5e]">
                                Choose another category or contact the studio about a custom print.
                            </p>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
