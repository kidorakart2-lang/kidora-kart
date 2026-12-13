"use client";
import { useEffect, useState, useMemo } from "react";
import { useParams, useSearchParams } from "next/navigation";
import ProductCard from "@/components/comman/ProductCard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { openSidebar } from "@/redux/features/uiSlice";
import { useDispatch, useSelector } from "react-redux";
import { Loader, LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import type { RootState } from "@/redux/store/store";
import type { ProductData } from "@/types";
import { useProductListing } from "@/lib/useProductListing";
import { setPriceRange } from "@/redux/features/filters";

export default function ProductListing() {
  const searchParams = useParams() as { slug: string[] };
  const urlParmas = useSearchParams();
  const search = urlParmas.get("q");
  const urlMin = Number(urlParmas.get("min"));
  const urlMax = Number(urlParmas.get("max"));
  const hasUrlPrice = Number.isFinite(urlMin) && Number.isFinite(urlMax) && urlMax > 0;
  const categorySlug =
    searchParams.slug[0] === "shop-by-category" ? "" : searchParams.slug[0];
  const subCategorySlug = searchParams.slug[1];

  const [selectedSort, setSelectedSort] = useState<string>();
  const [gridLayout, setGridLayout] = useState("normal");
  const isOpen = useSelector((state: RootState) => state.ui.isSidebarOpen);
  const dispatch = useDispatch();
  // A price in the link (from Shop by price cards) wins over old filter state.
  // The filter sidebar clears filters on navigation, so the URL is the safe source.
  useEffect(() => {
    if (hasUrlPrice) dispatch(setPriceRange({ priceFrom: urlMin, priceTo: urlMax }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlParmas]);

  const { category, color, priceFrom, priceTo, quickFilter } =
    useSelector((state: RootState) => state.filters);
  const effPriceFrom = hasUrlPrice ? urlMin : priceFrom;
  const effPriceTo = hasUrlPrice ? urlMax : priceTo;
  const filterParams = useMemo(() => ({
    categorySlug,
    subCategorySlug: category.length > 0 ? category : (subCategorySlug ?? ""),
    colorIds: color,
    priceFrom: effPriceFrom,
    priceTo: effPriceTo,
    quickFilter,
    searchQuery: search,
  }), [categorySlug, subCategorySlug, color, effPriceFrom, effPriceTo, category, quickFilter, search]);

  // ── React Query infinite scroll ────────────────────────────────────
  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    isError,
  } = useProductListing(filterParams);

  // Flatten all pages into one array
  const allProducts = useMemo(() => {
    if (!data?.pages) return [];
    return data.pages.flatMap((p) => p.products);
  }, [data]);

  const totalProducts = useMemo(() => {
    return data?.pages?.[0]?.totalCount ?? allProducts.length;
  }, [data, allProducts.length]);

  // ── Sort (client-side) ─────────────────────────────────────────────
  const sortedProducts = useMemo(() => {
    if (!allProducts.length) return [];
    const sorted = [...allProducts];
    if (selectedSort === "newest") {
      sorted.sort((a, b) => new Date(b.createdAt ?? "").getTime() - new Date(a.createdAt ?? "").getTime());
    } else if (selectedSort === "low") {
      sorted.sort((a, b) => a.price - b.price);
    } else if (selectedSort === "high") {
      sorted.sort((a, b) => b.price - a.price);
    } else if (selectedSort === "atoz") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (selectedSort === "ztoa") {
      sorted.sort((a, b) => b.name.localeCompare(a.name));
    }
    return sorted;
  }, [allProducts, selectedSort]);

  const toggle = () => {
    dispatch(openSidebar());
  };

  if (isError) {
    return (
      <div className="text-center py-16">
        <p className="text-destructive text-lg mb-2">Failed to load products</p>
        <p className="text-muted-foreground text-sm">Please try adjusting your filters or refresh the page.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="text-center flex items-center justify-center py-16">
        <Loader className="animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="lg:flex flex-col sm:flex-row items-start sm:items-center justify-between mb-8 gap-3">
        <div>
          <h2 className="display-heading text-2xl sm:text-[1.75rem]">
            All Products
          </h2>
          <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-[var(--brand-ink)]/65">
            {totalProducts || sortedProducts.length} piece
            {(totalProducts || sortedProducts.length) !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 my-3 md:my-0">
          <div className="flex items-center overflow-hidden rounded-full border border-[var(--brand-gold)]/30 bg-white p-0.5">
            <button
              onClick={() => setGridLayout("normal")}
              className={`grid size-8 place-items-center rounded-full transition-colors ${
                gridLayout === "normal"
                  ? "bg-[var(--brand-plum)] text-[var(--brand-cream)]"
                  : "text-[var(--brand-ink)]/65 hover:bg-[var(--brand-section-bg)]"
              }`}
              title="Grid view"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              onClick={() => setGridLayout("single")}
              className={`grid size-8 place-items-center rounded-full transition-colors ${
                gridLayout === "single"
                  ? "bg-[var(--brand-plum)] text-[var(--brand-cream)]"
                  : "text-[var(--brand-ink)]/65 hover:bg-[var(--brand-section-bg)]"
              }`}
              title="List view"
            >
              <List size={15} />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-9 rounded-full border-[var(--brand-gold)]/30 px-3 text-[11px] uppercase tracking-[0.08em]"
            aria-expanded={isOpen}
            onClick={toggle}
          >
            <SlidersHorizontal className="mr-1.5 size-3.5" />
            Filters
          </Button>
          <Select value={selectedSort} onValueChange={setSelectedSort}>
            <SelectTrigger className="h-9 w-[160px] rounded-full border-[var(--brand-gold)]/30 text-[11px] uppercase tracking-[0.08em]">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Sort: Newest</SelectItem>
              <SelectItem value="low">Price: Low → High</SelectItem>
              <SelectItem value="high">Price: High → Low</SelectItem>
              <SelectItem value="atoz">A to Z</SelectItem>
              <SelectItem value="ztoa">Z to A</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {sortedProducts.length > 0 ? (
        <div className="">
          <div
            className={`animate-fade-in grid gap-2.5 duration-100 sm:gap-3 sm:px-0 lg:gap-4 ${
              gridLayout === "single"
                ? "mx-auto grid-cols-1 max-w-md lg:mx-0 lg:max-w-none lg:grid-cols-5"
                : "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
            }`}
          >
            {sortedProducts.map((p, index) => (
              <ProductCard data={p} key={`${p._id}-${index}`} />
            ))}
          </div>

          {hasNextPage && (
            <div className="mt-7 flex justify-center">
              <Button
                type="button"
                variant="outline"
                className="min-w-44 rounded-full border-[var(--brand-gold)]/45 px-6"
                disabled={isFetchingNextPage}
                onClick={() => fetchNextPage()}
              >
                {isFetchingNextPage ? <Loader className="mr-2 size-4 animate-spin" /> : null}
                {isFetchingNextPage ? "Loading products" : "Load more products"}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-16">
          <p className="text-muted-foreground text-lg">
            No products found matching your filters.
          </p>
          <p className="text-muted-foreground text-sm mt-2">
            Try adjusting your filter criteria.
          </p>
        </div>
      )}
    </div>
  );
}
