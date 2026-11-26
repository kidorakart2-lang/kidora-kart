"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

export interface PincodeLookupResult {
  pincode: string;
  area: string;
  city: string;
  state: string;
  country: string;
}

const DEBOUNCE_MS = 450;

/**
 * Debounced PIN → locality lookup.
 *
 * Only the final six-digit value is queried, stale requests are aborted by
 * React Query, and successful lookups are cached for a day because PIN-level
 * reference data is public and stable.
 */
export function usePincodeLookup(pincode: string) {
  const [debouncedPincode, setDebouncedPincode] = useState(pincode);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedPincode(pincode), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [pincode]);

  const isValid = /^\d{6}$/.test(debouncedPincode);

  const query = useQuery({
    queryKey: ["pincode-lookup", debouncedPincode],
    queryFn: async ({ signal }): Promise<PincodeLookupResult | null> => {
      const response = await fetch(
        `/api/website/location/pincode/${encodeURIComponent(debouncedPincode)}`,
        { signal },
      );

      if (response.status === 404) return null;

      const data = (await response.json().catch(() => ({}))) as {
        _status?: boolean;
        _data?: PincodeLookupResult;
      };

      if (!response.ok || !data._status || !data._data) {
        throw new Error("PIN lookup failed");
      }

      return data._data;
    },
    enabled: isValid,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

  return {
    ...query,
    pincode: debouncedPincode,
    isDebouncing: pincode !== debouncedPincode,
  };
}
