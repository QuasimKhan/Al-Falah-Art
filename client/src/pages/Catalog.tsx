import { localized, useLabels } from "../lib/labels";
import { catalogPath, catalogParams } from "../../../shared/returnPath.mjs";
import { useWords, useLanguage } from "../lib/studio";
import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal } from "lucide-react";
import { ProductCard } from "../components/catalog/ProductCard";
import { getCategories, getProductPage } from "../lib/catalog";
import { collectionState, distinctProducts } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

function CatalogSearch({ value, onSearch }: { value: string; onSearch: (query: string) => void }) {
    const tr = useLabels();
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
                {tr("Search print products")} </label>
            <input
                dir="auto" id="catalog-search"
                maxLength={120}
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
    const tr = useLabels();
    const t = useWords();
    const { locale } = useLanguage();
    const [searchParams, setSearchParams] = useSearchParams();
    const filters = catalogParams(searchParams);
    const invalid = ["category", "q", "sort"].some(key => searchParams.has(key) && !filters.has(key));
    const categorySlug = filters.get("category") || "";
    const searchTerm = filters.get("q") || "";
    const sort = (filters.get("sort") || "name_asc") as "name_asc" | "name_desc" | "newest";
    const queryClient = useQueryClient();
    const queryKey = ["catalog-products", categorySlug, searchTerm, sort] as const;
    const categories = useQuery({
        queryKey: ["catalog-categories"],
        queryFn: getCategories,
        staleTime: 60_000,
    });
    const products = useInfiniteQuery({
        queryKey,
        initialPageParam: null as string | null,
        queryFn: ({ pageParam, signal }) => getProductPage({
            category: categorySlug || undefined, search: searchTerm || undefined,
            sort, limit: 24, cursor: pageParam ?? undefined,
        }, signal),
        getNextPageParam: page => page.hasMore ? page.nextCursor : null,
        staleTime: 60_000,
    });
    const loadedProducts = distinctProducts(products.data?.pages ?? []);
    function reset() {
        if (invalid) setSearchParams(filters, { replace: true });
        void queryClient.resetQueries({ queryKey, exact: true });
    }
    const productsState = collectionState(
        loadedProducts,
        products.isLoading && !loadedProducts.length,
        products.isError && !loadedProducts.length,
    );
    const selectedCategory = categories.data?.find((category) => category.slug === categorySlug);
    useEffect(() => {
        setPageMetadata({
            canonicalUrl: location.origin + catalogPath(selectedCategory?.slug),
            title: localized(selectedCategory?.localizedName, selectedCategory?.name, locale) || tr("Print catalog"),
            description:
                selectedCategory?.description || "Browse print sizes, quantity pricing and design options.",
        });
    }, [selectedCategory, locale, tr]);

    const updateFilters = (values: { category?: string; q?: string; sort?: string }) => {
        const next: Record<string, string> = {};
        const category = values.category ?? categorySlug;
        const query = values.q ?? searchTerm;
        const nextSort = values.sort ?? sort;
        if (searchParams.get("intent") === "custom") next.intent = "custom";
        if (category) next.category = category;
        if (query) next.q = query;
        if (nextSort !== "name_asc") next.sort = nextSort;
        setSearchParams(next);
    };

    return (
        <div
            lang={locale}
            dir={locale === "ur" ? "rtl" : "ltr"}
            className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f]"
        >
            <section className="border-b border-[#e8ded2] bg-[#f1e9de]">
                <div className="mx-auto max-w-7xl px-5 py-4 sm:px-8 sm:py-7">
                    {(searchParams.has("designId") || searchParams.has("designSampleId")) && (
                        <p role="status">{t("This gallery sample cannot be attached. Choose a print and select a current design.",
                            "यह नमूना नहीं जोड़ा जा सकता। प्रिंट और उपलब्ध डिज़ाइन चुनें।",
                            "یہ نمونہ شامل نہیں کیا جا سکتا۔ پرنٹ اور دستیاب ڈیزائن منتخب کریں۔")}</p>
                    )}
                    <h1 dir="auto" className="font-serif font-semibold text-4xl sm:text-5xl">
                        {localized(selectedCategory?.localizedName, selectedCategory?.name, locale) ||
                            t("Print catalog", "प्रिंट कैटलॉग", "پرنٹ کیٹلاگ")}
                    </h1>
                    <p className="mt-1 max-w-2xl text-sm text-[#6c6156]">
                        {t(
                            "Select a product for sizes, prices and delivery dates.",
                            "आकार, कागज़ और कीमत देखने के लिए प्रिंट चुनें।",
                            "سائز، کاغذ اور قیمت دیکھنے کے لیے پرنٹ منتخب کریں۔",
                        )}
                    </p>
                </div>
            </section>
            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 sm:gap-5 px-4 py-4 sm:px-8 lg:grid-cols-[220px_minmax(0,1fr)]">
                <aside className="min-w-0">
                    <div className="mb-3 hidden lg:flex items-center gap-2 text-sm font-semibold text-[#4b4037]">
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
                                {<bdi>{localized(category.localizedName, category.name, locale)}</bdi>}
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
                                aria-label={tr("Sort print products")}
                                className="min-h-11 rounded-xl border border-[#d8cbbd] bg-white px-3"
                                value={sort}
                                onChange={(event) => updateFilters({ sort: event.target.value })}
                            >
                                <option value="name_asc">{tr("Name A–Z")}</option>
                                <option value="name_desc">{tr("Name Z–A")}</option>
                                <option value="newest">{tr("Recently added")}</option>
                            </select>
                        </label>
                    </div>
                    {categories.isError && <button className="min-h-11 underline" onClick={() => void categories.refetch()}>
                        {t("Retry categories", "श्रेणियाँ फिर लोड करें", "زمرے دوبارہ لوڈ کریں")}
                    </button>}
                    {(invalid || products.isError) && (
                        <div role="alert" className="mb-3">
                            {invalid ? t("Some filters were invalid.", "कुछ फ़िल्टर अमान्य हैं।", "کچھ فلٹر غلط ہیں۔")
                                : t("Could not load prints.", "प्रिंट लोड नहीं हुए।", "پرنٹ لوڈ نہیں ہوئے۔")}
                            {" "}<button className="min-h-11 underline" onClick={reset}>
                                {t("Reset results", "नतीजे रीसेट करें", "نتائج ری سیٹ کریں")}
                            </button>
                            {products.isError && !products.isFetchNextPageError &&
                                <button className="min-h-11 px-3 underline" onClick={() => void products.refetch()}>
                                    {t("Retry", "फिर कोशिश करें", "دوبارہ کوشش کریں")}
                                </button>}
                        </div>
                    )}
                    {productsState === "loading" ? (
                        <p className="py-12 text-[#766a5e]">{tr("Loading available print options…")}</p>
                    ) : productsState === "error" ? (
                        <div className="rounded-2xl border border-[#e5dace] bg-white p-8 text-center">
                            <h2 className="font-serif text-2xl">{tr("Catalog unavailable")}</h2>
                            <p className="mt-2 text-sm text-[#766a5e]">{tr("Please try again in a moment.")}</p>
                        </div>
                    ) : productsState === "items" ? (
                        <>
                            <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-3">
                                {loadedProducts.map((product) => (
                                    <ProductCard key={product.id} product={product} />
                                ))}
                            </div>
                            {products.hasNextPage && (
                                <button
                                    className="mx-auto mt-8 block min-h-11 rounded-full border border-[#cbbbaa] bg-white px-6 text-sm font-semibold text-[#5c4e42] disabled:opacity-60"
                                    disabled={products.isFetching}
                                    onClick={() => void products.fetchNextPage({ cancelRefetch: false })}
                                >
                                    {products.isFetchingNextPage ? t("Loading…", "लोड हो रहा है…", "لوڈ ہو رہا ہے…")
                                        : products.isFetchNextPageError ? t("Retry", "फिर कोशिश करें", "دوبارہ کوشش کریں")
                                        : t("Load more", "और देखें", "مزید دیکھیں")}
                                </button>
                            )}
                        </>
                    ) : (
                        <div className="rounded-2xl border border-dashed border-[#d5c7b8] bg-white/70 px-6 py-14 text-center">
                            <h2 className="font-serif text-2xl">
                                {searchTerm ? tr("No matching prints found") : tr("No products in this category yet")}
                            </h2>
                            <p className="mt-2 text-sm text-[#766a5e]">
                                {tr("Choose another category or contact the studio about a custom print.")} </p>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
