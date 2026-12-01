"use client";

import { Button } from "@/components/ui/button";
import { INDIAN_STATES, siteConfig } from "@/lib/utils";
import { LocateFixed } from "lucide-react";
import type { CheckoutFormData } from "@/types";

type Address = CheckoutFormData["shippingAddress"];

interface Props {
  value: Address;
  onChange: (field: keyof Address, value: string) => void;
  onUseSaved?: () => void;
  onDetectLocation?: () => void;
  detectingLocation: boolean;
  pinFeedback?: string;
}

const fields = [
  { key: "fullName", label: "Recipient name", autoComplete: "shipping name", required: true, maxLength: 100 },
  { key: "phone", label: "Delivery phone", autoComplete: "shipping tel-national", required: true, maxLength: 10, type: "tel" },
  { key: "pincode", label: "PIN code", autoComplete: "shipping postal-code", required: true, maxLength: 6 },
  { key: "street", label: "House, flat or building", autoComplete: "shipping address-line1", required: true, maxLength: 200 },
  { key: "area", label: "Locality", autoComplete: "shipping address-line2", required: true, maxLength: 120 },
  { key: "city", label: "City", autoComplete: "shipping address-level2", required: true, maxLength: 80 },
  { key: "state", label: "State or union territory", autoComplete: "shipping address-level1", required: true },
  { key: "landmark", label: "Landmark (optional)", maxLength: 200 },
  { key: "email", label: "Receipt email (optional)", autoComplete: "email", maxLength: 254, type: "email" },
] as const;

const control = "min-h-11 w-full min-w-0 rounded-lg border border-[var(--brand-gold)]/40 bg-white px-3 py-2 text-base text-[var(--brand-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-plum)]";

export default function ShippingAddressForm({ value, onChange, onUseSaved, onDetectLocation, detectingLocation, pinFeedback }: Props) {
  return (
    <section aria-labelledby="shipping-heading" className="rounded-xl border border-[var(--brand-gold)]/25 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="shipping-heading" className="display-heading text-xl">Delivery address</h2>
        {onDetectLocation && (
          <Button type="button" variant="outline" className="min-h-11" onClick={onDetectLocation} disabled={detectingLocation}>
            <LocateFixed aria-hidden="true" size={16} />
            {detectingLocation ? "Finding location…" : "Use my location"}
          </Button>
        )}
      </div>
      {onUseSaved && <Button type="button" variant="ghost" className="mb-4 min-h-11" onClick={onUseSaved}>Use saved address</Button>}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ key, label, ...field }) => {
          const id = "checkout-" + key;
          const numeric = key === "phone" || key === "pincode";
          return (
            <div key={key} className="min-w-0 space-y-1">
              <label htmlFor={id} className="block text-sm font-medium">{label}</label>
              {key === "state" ? (
                <select id={id} className={control} value={value.state} required
                  autoComplete="shipping address-level1" onChange={(event) => onChange(key, event.target.value)}>
                  <option value="">Select a state</option>
                  {value.state && !(INDIAN_STATES as readonly string[]).includes(value.state) && <option>{value.state}</option>}
                  {INDIAN_STATES.map((state) => <option key={state}>{state}</option>)}
                </select>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  {key === "phone" && <span className="text-sm text-muted-foreground">{siteConfig.contact.countryCode}</span>}
                  <input {...field} id={id} className={control} value={value[key]}
                    inputMode={numeric ? "numeric" : undefined}
                    pattern={key === "phone" ? "[6-9][0-9]{9}" : key === "pincode" ? "[1-9][0-9]{5}" : undefined}
                    aria-describedby={key === "pincode" && pinFeedback ? "checkout-pin-feedback" : undefined}
                    onChange={(event) => onChange(key, numeric ? event.target.value.replace(/\D/g, "") : event.target.value)} />
                </div>
              )}
              {key === "pincode" && pinFeedback && <p id="checkout-pin-feedback" role="status" className="text-xs text-muted-foreground">{pinFeedback}</p>}
            </div>
          );
        })}
      </div>
      <label htmlFor="checkout-instructions" className="mb-1 mt-4 block text-sm font-medium">Delivery instructions (optional)</label>
      <textarea id="checkout-instructions" rows={2} maxLength={500} className={control}
        value={value.instructions} onChange={(event) => onChange("instructions", event.target.value)} />
    </section>
  );
}
