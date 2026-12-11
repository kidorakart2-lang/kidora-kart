import { useQuery } from "@tanstack/react-query";
import { getCheckoutConfig } from "@/lib/checkoutService";

/**
 * Server-owned checkout policy (delivery fee, free-delivery threshold, COD
 * advance). Components should read shipping numbers from here instead of
 * hard-coding them so the storefront always matches what checkout charges.
 */
export function useCheckoutConfig() {
  return useQuery({
    queryKey: ["checkout", "config"],
    queryFn: getCheckoutConfig,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
