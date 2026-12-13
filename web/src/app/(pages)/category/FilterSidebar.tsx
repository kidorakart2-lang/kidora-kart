"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { IndianRupee, X, Flame, Sparkles } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { useEffect, useRef } from "react";
import {
  toggleCategory,
  toggleColor,
  setPriceRange,
  resetFilters,
  setQuickFilter,
} from "@/redux/features/filters";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { closeSidebar } from "@/redux/features/uiSlice";
import { usePathname, useSearchParams } from "next/navigation";
import type { RootState } from "@/redux/store/store";
import type { ColorItem } from "@/types";

interface FilterSidebarProps {
  color: ColorItem[];
}

export default function FilterSidebar({ color }: FilterSidebarProps) {
  const dispatch = useDispatch();
  const pathName = usePathname();
  const filters = useSelector((state: RootState) => state.filters);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const realData = useSelector((state: RootState) => state.ui.navigation._data);
  const subCategory =
    realData?.find((v) => (v.subCategories?.length ?? 0) > 0)?.subCategories || [];

  const isOpen = useSelector((state: RootState) => state.ui.isSidebarOpen);
  const onClose = () => {
    dispatch(closeSidebar());
  };

  // Local state for price slider
  const [localPrice, setLocalPrice] = useState({
    priceFrom: filters.priceFrom || 0,
    priceTo: filters.priceTo || 100000,
  });

  // A price in the link (from Shop by price cards) is shown as-is.
  const query = useSearchParams();
  const linkMin = Number(query.get("min"));
  const linkMax = Number(query.get("max"));
  const linkPrice = Number.isFinite(linkMin) && Number.isFinite(linkMax) && linkMax > 0
    ? { priceFrom: linkMin, priceTo: linkMax }
    : null;
  const shownPrice = linkPrice ?? localPrice;

  const handleCheckboxChange = (type: string, value: string) => {
    if (type === "category") {
      dispatch(toggleCategory(value));
    } else if (type === "color") {
      dispatch(toggleColor(value));
    }
  };

  const handlePriceChange = (value: number[]) => {
    setLocalPrice({ priceFrom: value[0], priceTo: value[1] });
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      dispatch(
        setPriceRange({
          priceFrom: value[0],
          priceTo: value[1],
        })
      );
    }, 500);
  };

  const applyPriceFilter = () => {
    dispatch(
      setPriceRange({
        priceFrom: localPrice.priceFrom,
        priceTo: localPrice.priceTo,
      })
    );
  };

  const clearFilters = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    dispatch(resetFilters());
    setLocalPrice({ priceFrom: 0, priceTo: 100000 });
  };

  // Close on overlay click
  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose?.();
    }
  };

  //
  useEffect(() => {
    // A price in the link (from Shop by price cards) must survive.
    // clearFilters below would wipe it, so skip the reset in that case.
    if (linkPrice) return;
    clearFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathName]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dispatch(closeSidebar());
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [dispatch, isOpen]);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[1500] bg-black/50 backdrop-blur-sm" />

      {/* Sidebar */}
      <Dialog.Content
        className={`
          fixed inset-y-0 left-0 z-[1501]
          w-[min(20rem,88vw)] bg-background shadow-2xl
          flex flex-col h-full border-r border-border
          transition-transform duration-300 ease-in-out
          ${
            isOpen
              ? "translate-x-0"
              : "-translate-x-full"
          }
        `}
        aria-describedby={undefined}
      >
        {/* Header */}
        <div className="border-b p-4 ">
          <div className="flex items-center justify-between">
            <Dialog.Title asChild><h2 id="product-filter-title" className="text-xl font-bold text-brand-900">Filters</h2></Dialog.Title>
            <Button
              variant="ghost"
              size="icon"
              className="hover:bg-brand-100 transition-colors"
              aria-label="Close filters"
              onClick={onClose}
            >
              <X className="h-5 w-5 text-brand-700" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6">
          {/* Quick Filters */}
          <div className="space-y-3">
            <Label className="text-base font-semibold text-brand-900">
              Quick Filters
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: "bestSeller", label: "Best Sellers", icon: Flame },
                { key: "newArrival", label: "New Arrivals", icon: Sparkles },
              ].map((item) => (
                <button
                  key={item.key}
                  onClick={() => dispatch(setQuickFilter(item.key))}
                  className={`px-3 py-2 text-xs fw-cta rounded-lg border transition-all duration-200 flex items-center gap-1.5 ${
                    filters.quickFilter === item.key
                      ? "bg-brand-100 border-brand-400 text-brand-800"
                      : "bg-background border-border text-muted-foreground hover:bg-brand-50 hover:border-brand-300"
                  }`}
                >
                  <item.icon size={14} />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter */}
          <div className="space-y-3">
            <Label className="text-base font-semibold text-brand-900">
              Category
            </Label>
            <div className="space-y-2">
              {subCategory &&
                subCategory.length > 0 &&
                subCategory.map((category) => (
                  <Label
                    key={category.slug}
                    className="flex items-center space-x-2 cursor-pointer hover:text-brand-600 transition-colors duration-200"
                  >
                    <Input
                      type="checkbox"
                      checked={filters.category.includes(category.slug)}
                      onChange={() =>
                        handleCheckboxChange("category", category.slug)
                      }
                      className="w-4 h-4 rounded border-border text-brand-600 focus:ring-brand-500 cursor-pointer accent-brand-600"
                    />
                    <span className="text-sm">{category.name}</span>
                  </Label>
                ))}
            </div>
          </div>

          {/* Color Filter */}
          <div className="space-y-3">
            <Label className="text-base font-semibold text-brand-900">
              Color
            </Label>
            <div className="space-y-2">
              {color.map((colorDetail) => (
                <Label
                  key={colorDetail._id}
                  className="flex items-center space-x-2 cursor-pointer hover:text-brand-600 transition-colors duration-200"
                >
                  <Input
                    type="checkbox"
                    checked={filters.color.includes(colorDetail._id)}
                    onChange={() =>
                      handleCheckboxChange("color", colorDetail._id)
                    }
                    className="w-4 h-4 rounded border-border text-brand-600 focus:ring-brand-500 cursor-pointer accent-brand-600"
                  />
                  <span
                    style={{ backgroundColor: colorDetail.code }}
                    className="w-4 h-4 rounded border-border text-brand-600 focus:ring-brand-500 cursor-pointer accent-brand-600"
                  ></span>
                  <span className="text-sm">{colorDetail.name}</span>
                </Label>
              ))}
            </div>
          </div>

          {/* Price Range Filter */}
          <div className="space-y-3 pb-4">
            <Label className="text-base font-semibold text-brand-900">
              Price Range
            </Label>
            <div className="px-2">
              <Slider
                min={0}
                max={10000}
                step={1}
                value={[shownPrice.priceFrom, shownPrice.priceTo]}
                onValueChange={handlePriceChange}
                className="w-full bg-brand-50"
              />
              <div className="flex justify-between mt-3 text-sm font-medium text-brand-700">
                <span className="bg-brand-50 px-2 py-1 rounded flex items-center ">
                  <IndianRupee size={16} />
                  {shownPrice.priceFrom.toLocaleString()}
                </span>
                <span className="bg-brand-50 px-2 py-1 rounded flex items-center ">
                  <IndianRupee size={16} />
                  {shownPrice.priceTo.toLocaleString()}
                </span>
              </div>
            </div>
          </div>


        </div>
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
