"use client";

import { BentoCell, BentoCellContent, CellLink } from "./BentoCell";

interface FeaturedLargeLayoutProps {
  cells: BentoCell[];
}

export default function FeaturedLargeLayout({ cells }: FeaturedLargeLayoutProps) {
  const [first, second, third] = cells;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {first && (
        <CellLink cell={first} className="md:col-span-2 md:row-span-2">
          <BentoCellContent cell={first} className="h-full min-h-[320px] sm:min-h-[380px] md:min-h-[440px]" />
        </CellLink>
      )}
      {second && (
        <CellLink cell={second}>
          <BentoCellContent cell={second} className="h-full min-h-[200px] md:min-h-[212px]" />
        </CellLink>
      )}
      {third && (
        <CellLink cell={third}>
          <BentoCellContent cell={third} className="h-full min-h-[200px] md:min-h-[212px]" />
        </CellLink>
      )}
    </div>
  );
}
