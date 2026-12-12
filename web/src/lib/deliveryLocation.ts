"use client";

/**
 * Delivery location saved in the browser, shared by the product page and
 * checkout. It holds a PIN code and the reverse-geocoded place names only —
 * no coordinates are stored.
 */

export interface SavedLocation {
  pincode: string;
  city: string;
  state: string;
  area: string;
  updatedAt: string;
}

const STORAGE_KEY = "ratnavya:delivery-location";
/** A saved location older than this is ignored so stale addresses drop out. */
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 90;
const IST_TIME_ZONE = "Asia/Kolkata";

const isPincode = (value: unknown): value is string =>
  typeof value === "string" && /^\d{6}$/.test(value);

function readStorage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function loadSavedLocation(): SavedLocation | null {
  const raw = readStorage();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedLocation>;
    if (!isPincode(parsed?.pincode)) return null;
    const updatedAt = typeof parsed.updatedAt === "string" ? Date.parse(parsed.updatedAt) : NaN;
    if (!Number.isFinite(updatedAt) || Date.now() - updatedAt > MAX_AGE_MS) return null;
    return {
      pincode: parsed.pincode,
      city: typeof parsed.city === "string" ? parsed.city : "",
      state: typeof parsed.state === "string" ? parsed.state : "",
      area: typeof parsed.area === "string" ? parsed.area : "",
      updatedAt: parsed.updatedAt as string,
    };
  } catch {
    return null;
  }
}

export function saveLocation(input: Omit<SavedLocation, "updatedAt">): SavedLocation | null {
  if (!isPincode(input.pincode)) return null;
  const location: SavedLocation = {
    pincode: input.pincode,
    city: input.city ?? "",
    state: input.state ?? "",
    area: input.area ?? "",
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
  } catch {
    // Storage may be full or blocked — the value still works for this visit.
  }
  return location;
}

/** Today's calendar date in India, as UTC midnight (safe for day arithmetic). */
function istToday(): Date {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month, day] = formatted.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** Add days, skipping Sundays because most couriers do not move parcels then. */
export function addDeliveryDays(from: Date, days: number): Date {
  const date = new Date(from.getTime());
  let remaining = Math.max(0, Math.floor(days));
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0) remaining -= 1;
  }
  return date;
}

/** First number in a courier ETD string such as "3" or "3-5". */
export function parseEtdDays(etd?: string | null): number | null {
  if (!etd) return null;
  const match = String(etd).match(/\d+/);
  if (!match) return null;
  const days = Number(match[0]);
  return Number.isFinite(days) && days > 0 && days <= 30 ? days : null;
}

/** Delivery date from an ETD. Returns null date when the ETD has no number. */
export function deliveryDateFor(etd?: string | null): { date: Date | null; days: number | null } {
  const days = parseEtdDays(etd);
  if (!days) return { date: null, days: null };
  return { date: addDeliveryDays(istToday(), days), days };
}

export function formatDeliveryDate(date: Date): string {
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
