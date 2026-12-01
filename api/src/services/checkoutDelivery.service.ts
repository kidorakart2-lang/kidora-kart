import { COMMERCE_POLICY, type PaymentCollectionMethod } from "../config/commercePolicy.js";
import cache from "../lib/cache.js";
import { checkServiceability } from "../lib/shiprocket.js";
import { getStorePickupPincode } from "../lib/storeSettings.js";

interface Courier {
  courier_name?: string;
  courier_company_id?: number;
  etd?: string;
}

export interface CheckoutDelivery {
  status: "not_checked" | "available" | "unserviceable" | "unavailable";
  estimatedDate: string | null;
  courier?: string;
}

function calendarDate(value: string, today: string): string | null {
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(value.trim());
  const monthName = /^[A-Za-z]{3,9} \d{1,2}, \d{4}$/.test(value.trim());
  const time = iso ? Date.parse(`${iso[1]}T00:00:00Z`) : monthName ? Date.parse(`${value.trim()} 00:00:00 UTC`) : NaN;
  if (!Number.isFinite(time)) return null;
  const date = new Date(time).toISOString().slice(0, 10);
  return date >= today && (!iso || iso[1] === date) ? date : null;
}

export function selectDeliveryDate(couriers: Courier[], now = new Date()): CheckoutDelivery {
  if (couriers.length === 0) return { status: "unserviceable", estimatedDate: null };
  const today = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const candidates = couriers.flatMap((courier) => {
    const date = typeof courier.etd === "string" ? calendarDate(courier.etd, today) : null;
    if (!date || !courier.courier_name) return [];
    const name = courier.courier_name.toLowerCase().replace(/[^a-z]/g, "");
    return [{ courier: courier.courier_name, date, preferred: /^(delhivery|xpressbees)/.test(name) }];
  });
  candidates.sort((a, b) => Number(b.preferred) - Number(a.preferred) ||
    a.date.localeCompare(b.date) || a.courier.localeCompare(b.courier));
  const chosen = candidates[0];
  return chosen ? { status: "available", estimatedDate: chosen.date, courier: chosen.courier }
    : { status: "unavailable", estimatedDate: null };
}

export async function getCheckoutDelivery(pin: string | null, items: { quantity: number }[], method: PaymentCollectionMethod): Promise<CheckoutDelivery> {
  if (!pin) return { status: "not_checked", estimatedDate: null };
  const pickup = await getStorePickupPincode();
  const totalKg = items.reduce((total, item) =>
    total + COMMERCE_POLICY.unknownItemWeightKg * item.quantity, 0);
  const weight = Math.max(COMMERCE_POLICY.parcelMinKg, Math.ceil(totalKg * 1000) / 1000);
  const key = `checkout:eta:${pickup}:${pin}:${weight}:${method}`;
  const cached = cache.get<CheckoutDelivery>(key);
  if (cached) return cached;
  let delivery: CheckoutDelivery = { status: "unavailable", estimatedDate: null };
  try {
    const result = await checkServiceability(pickup, pin, weight, method === "cod");
    const couriers = (result as typeof result & { data?: { available_courier_companies?: Courier[] } }).data?.available_courier_companies
      ?? result.available_courier_companies;
    if (Array.isArray(couriers)) delivery = selectDeliveryDate(couriers);
  } catch {
    // The API may be unavailable during a quote. The submit policy handles this state.
  }
  cache.set(key, delivery, delivery.status === "unavailable" ? COMMERCE_POLICY.etaFailureCacheSeconds : COMMERCE_POLICY.etaCacheSeconds);
  return delivery;
}
