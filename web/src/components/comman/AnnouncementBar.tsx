"use client";

import { useEffect, useState } from "react";

const DEFAULT_ITEMS = [
  "Fashion Jewellery",
  "Timeless Craftsmanship",
  "Made for Every Moment",
  "Elegance in Every Detail",
];

/**
 * Black scrolling strip above the header. The lines come from the store
 * settings, so staff can edit them in the admin panel. The list is doubled so
 * the marquee loop has no jump.
 */
export default function AnnouncementBar() {
  const [items, setItems] = useState<string[]>(DEFAULT_ITEMS);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/website/settings", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!active || !body?._status) return;
        const marquee = body._data?.marquee as { enabled?: boolean; items?: string[] } | undefined;
        if (!marquee) return;
        setEnabled(marquee.enabled !== false);
        if (Array.isArray(marquee.items) && marquee.items.length) setItems(marquee.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!enabled || items.length === 0) return null;
  const row = [...items, ...items];

  return (
    <div
      className="w-full overflow-hidden bg-black py-2 text-white"
      role="region"
      aria-label="Announcements"
    >
      <div className="marquee-track">
        {row.map((item, index) => (
          <span
            key={`${item}-${index}`}
            aria-hidden={index >= items.length}
            className="flex shrink-0 items-center gap-4 px-6 text-[11px] uppercase tracking-[0.24em]"
          >
            <span className="text-[var(--brand-gold)]" aria-hidden="true">
              ✦
            </span>
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
