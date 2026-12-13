"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, MapPin, Truck, X } from "lucide-react";
import { detectLocation } from "@/lib/geolocation";
import { usePincodeLookup } from "@/lib/usePincodeLookup";
import {
  formatDeliveryDate,
  loadSavedLocation,
  saveLocation,
  type SavedLocation,
} from "@/lib/deliveryLocation";

interface DeliveryCheckProps {
  productId: string;
  quantity: number;
  /** Admin-entered fallback such as "3-5 business days". */
  estimatedDelivery?: string;
}

type Status = "idle" | "loading" | "done" | "unavailable" | "error";

export default function DeliveryCheck({ productId, quantity, estimatedDelivery }: DeliveryCheckProps) {
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState<SavedLocation | null>(null);
  const [pincode, setPincode] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [checkedPincode, setCheckedPincode] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lookup = usePincodeLookup(pincode);

  useEffect(() => {
    if (lookup.data) {
      const saved = saveLocation({
        pincode: lookup.data.pincode,
        city: lookup.data.city,
        state: lookup.data.state,
        area: lookup.data.area,
      });
      if (saved) setLocation(saved);
      setCheckedPincode(lookup.data.pincode);
    }
  }, [lookup.data]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const check = async (pin: string) => {
    if (!/^\d{6}$/.test(pin)) {
      setStatus("error");
      setMessage("Enter a 6-digit PIN code.");
      return;
    }
    setStatus("loading");
    setMessage("");
    try {
      const response = await fetch("/api/website/shipping/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryPincode: pin,
          items: [{ productId, quantity }],
          isCod: false,
        }),
      });
      const data = (await response.json()) as {
        success?: boolean;
        data?: { available?: boolean; estimatedDate?: string | null };
      };
      const estimatedDate = data?.data?.estimatedDate;
      if (!response.ok || !data?.success) {
        setStatus("error");
        setMessage("We could not check this PIN code. Try again.");
        return;
      }
      if (!data.data?.available) {
        setStatus("unavailable");
        setMessage("Delivery is not available at this PIN code yet.");
        return;
      }
      setCheckedPincode(pin);
      const known = lookup.pincode === pin ? lookup.data : undefined;
      const savedTyped = saveLocation({
        pincode: pin,
        city: known?.city ?? (location?.pincode === pin ? location.city : ""),
        state: known?.state ?? (location?.pincode === pin ? location.state : ""),
        area: known?.area ?? (location?.pincode === pin ? location.area : ""),
      });
      if (savedTyped) setLocation(savedTyped);
      if (estimatedDate) {
        const [y, m, d] = estimatedDate.split("-").map(Number);
        const date = (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) ? new Date(Date.UTC(y!, m! - 1, d!)) : null;
        if (date) {
          setStatus("done");
          setMessage(`Delivery by ${formatDeliveryDate(date)}`);
        } else {
          setStatus("done");
          setMessage(estimatedDelivery ? `Usually delivered in ${estimatedDelivery}` : "Delivery date available at checkout");
        }
      } else {
        setStatus("done");
        setMessage(estimatedDelivery ? `Usually delivered in ${estimatedDelivery}` : "Delivery date available at checkout");
      }
    } catch {
      setStatus("error");
      setMessage("We could not check this PIN code. Try again.");
    }
  };

  // The saved location is read on first open, so the server and the first
  // client render stay identical and no hydration mismatch occurs.
  const openSheet = () => {
    const saved = location ?? loadSavedLocation();
    if (saved) {
      setLocation(saved);
      if (!pincode) setPincode(saved.pincode);
    }
    setOpen(true);
    if (status === "idle") {
      const pin = pincode || saved?.pincode || "";
      if (pin) void check(pin);
    }
  };

  const useCurrentLocation = async () => {
    setDetecting(true);
    setStatus("loading");
    setMessage("");
    const result = await detectLocation();
    setDetecting(false);
    if (!result.ok) {
      setStatus("error");
      setMessage(
        result.reason === "denied"
          ? "Location permission was blocked. Type your PIN code instead."
          : "We could not find your location. Type your PIN code instead.",
      );
      return;
    }
    if (!result.address.pincode) {
      setStatus("error");
      setMessage("We could not read a PIN code here. Type it instead.");
      return;
    }
    const saved = saveLocation({
      pincode: result.address.pincode,
      city: result.address.city ?? "",
      state: result.address.state ?? "",
      area: result.address.area ?? "",
    });
    if (saved) setLocation(saved);
    setPincode(result.address.pincode);
    await check(result.address.pincode);
  };

  const triggerLabel =
    status === "done" && checkedPincode
      ? `${checkedPincode} · ${message}`
      : location
        ? `Deliver to ${location.pincode} — check date`
        : "Check delivery date";

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        className="mt-4 flex w-full items-center gap-2.5 rounded-[3px] border border-[var(--brand-gold)]/25 bg-[var(--brand-section-bg)]/70 px-4 py-3 text-left text-[12.5px] text-[var(--brand-ink)]/80 transition-colors hover:border-[var(--brand-gold)]/50"
      >
        {status === "loading" ? (
          <Loader2 size={15} className="shrink-0 animate-spin text-[var(--brand-gold-dark)]" />
        ) : status === "done" ? (
          <Truck size={15} className="shrink-0 text-[var(--brand-gold-dark)]" strokeWidth={1.5} />
        ) : (
          <MapPin size={15} className="shrink-0 text-[var(--brand-gold-dark)]" strokeWidth={1.5} />
        )}
        <span className="min-w-0 flex-1 truncate">{triggerLabel}</span>
        <span className="shrink-0 text-[10px] uppercase tracking-[0.14em] text-[var(--brand-plum)]">
          {status === "done" ? "Change" : "Check"}
        </span>
      </button>

      {/* The sheet is portalled to <body> so the gallery's stacking context
          can never cover it. It only renders after a click, so it is safe to
          use document directly. */}
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 sm:items-center" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Check delivery date"
            className="w-full max-w-md rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:pb-5"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--brand-gold-dark)]">Delivery</p>
                <h2 className="display-heading mt-1 text-xl">Check your delivery date</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid size-9 place-items-center rounded-full text-[var(--brand-ink)]/60 hover:bg-[var(--brand-cream)]"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={useCurrentLocation}
              disabled={detecting || status === "loading"}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--brand-gold)]/40 text-[11px] uppercase tracking-[0.16em] text-[var(--brand-plum)] disabled:opacity-50"
            >
              {detecting ? <Loader2 size={14} className="animate-spin" /> : <MapPin size={14} />}
              Use my current location
            </button>

            <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-[var(--brand-ink)]/45">
              <span className="h-px flex-1 bg-[var(--brand-gold)]/25" /> or <span className="h-px flex-1 bg-[var(--brand-gold)]/25" />
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void check(pincode);
              }}
              className="flex gap-2"
            >
              <input
                ref={inputRef}
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                value={pincode}
                onChange={(event) => setPincode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter PIN code"
                aria-label="PIN code"
                className="h-11 min-w-0 flex-1 rounded-full border border-[var(--brand-gold)]/35 bg-white px-4 text-sm tracking-[0.12em] text-[var(--brand-ink)] outline-none focus:border-[var(--brand-plum)]"
              />
              <button
                type="submit"
                disabled={pincode.length !== 6 || status === "loading"}
                className="h-11 shrink-0 rounded-full bg-[var(--brand-plum)] px-5 text-[11px] uppercase tracking-[0.16em] text-[var(--brand-cream)] disabled:opacity-50"
              >
                Check
              </button>
            </form>

            <div className="mt-4 min-h-6 text-sm" aria-live="polite">
              {status === "loading" && <p className="text-[var(--brand-ink)]/60">Checking…</p>}
              {status === "done" && (
                <p className="text-[var(--brand-ink)]">
                  <span className="font-numeric font-semibold text-[var(--brand-plum)]">{message}</span>
                  {checkedPincode && <span className="ml-2 text-[var(--brand-ink)]/60">to {checkedPincode}</span>}
                </p>
              )}
              {(status === "error" || status === "unavailable") && (
                <p className="text-[var(--brand-mauve)]">{message}</p>
              )}
              {status === "idle" && (
                <p className="text-[var(--brand-ink)]/60">
                  {estimatedDelivery ? `Usually delivered in ${estimatedDelivery}.` : "Enter a PIN code to see a date."}
                </p>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
