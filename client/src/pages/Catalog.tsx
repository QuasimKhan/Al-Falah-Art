import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { SlidersHorizontal } from "lucide-react";
import { ProductCard } from "../components/catalog/ProductCard";
import { getCategories, getProducts } from "../lib/catalog";
import { collectionState } from "../lib/catalogPresentation";
import { setPageMetadata } from "../lib/metadata";

export function Catalog() {
    const [searchParams, setSearchParams] = useSearchParams();
    const categorySlug = searchParams.get("category") || "";
    const categories = useQuery({
        queryKey: ["catalog-categories"],
        queryFn: getCategories,
        staleTime: 60_000,
    });
    const products = useQuery({
        queryKey: ["catalog-products", categorySlug],
        queryFn: () => getProducts(categorySlug || undefined),
        staleTime: 60_000,
    });
    const productsState = collectionState(
        products.data,
        products.isLoading,
        products.isError,
    );
    const selectedCategory = categories.data?.find(
        (category) => category.slug === categorySlug,
    );
    useEffect(() => {
        setPageMetadata({
            title: selectedCategory?.name || "Print catalog",
            description:
                selectedCategory?.description ||
                "Browse print sizes, quantity pricing and design options.",
        });
    }, [selectedCategory]);

    return (
        <main className="min-h-[70vh] bg-[#fbf8f2] text-[#29231f]">
            <section className="border-b border-[#e8ded2] bg-[#f1e9de]">
                <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#8c624a]">
                        Browse print products
                    </p>
                    <h1 className="mt-2 font-serif text-4xl sm:text-5xl">
                        {selectedCategory?.name || "The print catalog"}
                    </h1>
                    <p className="mt-3 max-w-2xl text-[#6c6156]">
                        See each product with its image, familiar print sizes
                        and quantity pricing. Every piece can be tailored to
                        your event or business.
                    </p>
                </div>
            </section>
            <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[220px_1fr]">
                <aside>
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#4b4037]">
                        <SlidersHorizontal className="h-4 w-4" /> Categories
                    </div>
                    <nav className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
                        <button
                            onClick={() => setSearchParams({})}
                            className={`shrink-0 rounded-full px-4 py-2 text-left text-sm lg:rounded-lg ${!categorySlug ? "bg-[#7c2638] text-white" : "bg-white text-[#5f554b] hover:bg-[#efe5d8]"}`}
                        >
                            All print
                        </button>
                        {categories.data?.map((category) => (
                            <button
                                key={category.id}
                                onClick={() =>
                                    setSearchParams({ category: category.slug })
                                }
                                className={`shrink-0 rounded-full px-4 py-2 text-left text-sm lg:rounded-lg ${categorySlug === category.slug ? "bg-[#7c2638] text-white" : "bg-white text-[#5f554b] hover:bg-[#efe5d8]"}`}
                            >
                                {category.name}
                            </button>
                        ))}
                    </nav>
                </aside>
                <section>
                    {productsState === "loading" ? (
                        <p className="py-12 text-[#766a5e]">
                            Loading available print options…
                        </p>
                    ) : productsState === "error" ? (
                        <div className="rounded-2xl border border-[#e5dace] bg-white p-8 text-center">
                            <h2 className="font-serif text-2xl">
                                Catalog unavailable
                            </h2>
                            <p className="mt-2 text-sm text-[#766a5e]">
                                Please try again in a moment.
                            </p>
                        </div>
                    ) : productsState === "items" ? (
                        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                            {products.data?.map((product) => (
                                <ProductCard
                                    key={product.id}
                                    product={product}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-dashed border-[#d5c7b8] bg-white/70 px-6 py-14 text-center">
                            <h2 className="font-serif text-2xl">
                                No products in this category yet
                            </h2>
                            <p className="mt-2 text-sm text-[#766a5e]">
                                Choose another category or contact the studio
                                about a custom print.
                            </p>
                        </div>
                    )}
                </section>
            </div>
        </main>
    );
}
