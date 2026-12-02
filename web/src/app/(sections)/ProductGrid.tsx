import Link from "next/link";
import ProductCard from "@/components/comman/ProductCard";
import type { ProductData } from "@/types";

export default function ProductGrid({
  data,
  heading,
  href = "/category/shop-by-category",
  limit = 8,
}: {
  data: ProductData[];
  heading: string;
  href?: string;
  limit?: number;
}) {
  const products = data.slice(0, limit);
  if (!products.length) return null;

  return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-5 flex items-end justify-between gap-3 sm:mb-7">
          <div>
            <p className="eyebrow mb-1.5">Ratnavya edit</p>
            <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading}</h2>
          </div>
          <Link
            href={href}
            className="shrink-0 border-b border-[var(--brand-gold)]/50 pb-1 text-[9px] uppercase tracking-[0.16em] text-[var(--brand-plum)] sm:text-[10px]"
          >
            View all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-5 lg:gap-4">
          {products.map((product, index) => (
            <ProductCard key={product._id} data={product} eager={index < 4} />
          ))}
        </div>
      </div>
    </section>
  );
}
