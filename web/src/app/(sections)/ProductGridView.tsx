import Link from "next/link";
import { ArrowRight } from "lucide-react";
import ProductCard from "@/components/comman/ProductCard";
import type { ProductData } from "@/types";

/** Product grid with two columns on phones and five on desktop. */
export default function ProductGridView({
  data,
  heading,
  eyebrow = "Ratnavya edit",
  href,
  limit = 12,
}: {
  data: ProductData[];
  heading?: string;
  eyebrow?: string;
  href: string;
  limit?: number;
}) {
  const products = data.slice(0, limit);

  if (!products.length) return null;

  return (
    <section className="bg-white py-9 sm:py-11 lg:py-14">
      <div className="section-container">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
          <div>
            <p className="eyebrow mb-1.5">{eyebrow}</p>
            <h2 className="display-heading text-2xl sm:text-3xl lg:text-4xl">{heading}</h2>
          </div>
          <Link
            href={href}
            className="section-view-all ml-auto"
            aria-label={`View all ${heading || "products"}`}
          >
            View all
            <ArrowRight size={16} aria-hidden="true" />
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
