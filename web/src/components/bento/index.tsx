"use client";

import { BentoCell } from "./BentoCell";
import FeaturedLargeLayout from "./FeaturedLargeLayout";
import FeaturedWideLayout from "./FeaturedWideLayout";
import TwoColLayout from "./TwoColLayout";
import ThreeColLayout from "./ThreeColLayout";
import FourColLayout from "./FourColLayout";

export interface BentoGridSectionProps {
  heading?: string;
  layout?: string;
  cells?: BentoCell[];
}

export default function BentoGridSection({
  heading,
  layout = "featured-large",
  cells = [],
}: BentoGridSectionProps) {
  if (!cells || cells.length === 0) return null;

  const renderLayout = () => {
    switch (layout) {
      case "featured-large":
        return <FeaturedLargeLayout cells={cells} />;
      case "featured-wide":
        return <FeaturedWideLayout cells={cells} />;
      case "two-col":
        return <TwoColLayout cells={cells} />;
      case "three-col":
        return <ThreeColLayout cells={cells} />;
      case "four-col":
        return <FourColLayout cells={cells} />;
      default:
        return <FeaturedLargeLayout cells={cells} />;
    }
  };

  return (
    <section className="w-full bg-white py-9 lg:py-12">
      <div className="section-container">
        <div className="mb-7 text-center lg:mb-9">
          <p className="eyebrow mb-4">
            <span className="mr-2">✦</span>
            Curated edits
          </p>
          <h2 className="display-heading text-3xl sm:text-4xl lg:text-[2.75rem]">
            {heading || (
              <>
                Pieces that <span className="accent-italic">belong together.</span>
              </>
            )}
          </h2>
        </div>
        {renderLayout()}
      </div>
    </section>
  );
}

export type { BentoCell };
