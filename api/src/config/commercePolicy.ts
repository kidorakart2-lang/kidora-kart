/**
 * One source of truth for checkout money and quantity rules.
 *
 * New checkout code stores integer paise. Legacy rupee fields stay in place for
 * historical orders and existing admin screens until the Phase 3 migration.
 */
export const CHECKOUT_VERSION = "2026-11-30.checkout.v3";

export const COMMERCE_POLICY = {
  version: "2026-11-30.policy.v2",
  currency: "INR" as const,
  /** Maximum physical units of one product per cart/order, across colours. */
  maxUnitsPerProduct: 10,
  /** Ratnavya absorbs customer delivery cost; fulfillment cost is tracked separately. */
  deliveryFeePaise: 0,
  /** COD collects this advance before confirming the order. */
  codAdvancePaise: 5_000,
  minGatewayAmountPaise: 100,
  /** Quotes are intentionally short-lived; submit will revalidate the lines. */
  quoteTtlMs: 15 * 60_000,
  intentTtlMs: 30 * 60_000,
  maxQuoteLines: 100,
  promoReservationMs: 30 * 60_000,
  gatewayRequestLeaseMs: 40_000,
  customerCancellationWindowMs: 12 * 60 * 60_000,
  parcelMinKg: 0.5,
  unknownItemWeightKg: 0.05,
  etaCacheSeconds: 300,
  etaFailureCacheSeconds: 20,
  providerTimeoutMs: 8_000,
} as const;

export type PaymentCollectionMethod = "online" | "cod";

/** Convert a rupee amount from the legacy catalogue/order shape to paise. */
export function rupeesToPaise(rupees: number | null | undefined): number {
  return Math.round(Number(rupees ?? 0) * 100);
}

/** Convert integer paise to a display-only rupee number. */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function paymentSplit(totalPaise: number, method: PaymentCollectionMethod) {
  const safeTotal = Math.max(0, Math.round(totalPaise));
  if (method === "online") {
    return {
      method,
      codAdvancePaise: 0,
      dueNowPaise: safeTotal,
      dueOnDeliveryPaise: 0,
    };
  }

  const codAdvancePaise = COMMERCE_POLICY.codAdvancePaise;
  return {
    method,
    codAdvancePaise,
    dueNowPaise: codAdvancePaise,
    dueOnDeliveryPaise: safeTotal - codAdvancePaise,
  };
}
