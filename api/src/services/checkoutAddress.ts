import { normalizeIndianPhone } from "../lib/phone.js";

export interface SanitizedShippingAddress {
  fullName: string;
  phone: string;
  email: string;
  area: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string;
  instructions: string;
  country: string;
}

/** Normalize and validate before any pricing, inventory or payment work. */
export const sanitizeShippingAddress = (
  raw: unknown,
): { value?: SanitizedShippingAddress; error?: string } => {
  if (!raw || typeof raw !== "object") {
    return { error: "Shipping address is required" };
  }
  const address = raw as Record<string, unknown>;
  const clean = (value: unknown): string =>
    typeof value === "string" ? value.trim() : "";

  const fullName = clean(address.fullName);
  if (fullName.length < 2 || fullName.length > 100) {
    return { error: "Please enter a valid full name" };
  }

  const phone = normalizeIndianPhone(address.phone);
  if (!phone) {
    return { error: "Please enter a valid 10-digit Indian phone number" };
  }

  // Email is optional: the receipt address only gates email delivery.
  const email = clean(address.email).toLowerCase();
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
    return { error: "Please enter a valid email address for your receipt" };
  }

  const pincode = clean(address.pincode);
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    return { error: "Please enter a valid 6-digit PIN code" };
  }

  const street = clean(address.street);
  const area = clean(address.area);
  const city = clean(address.city);
  const state = clean(address.state);
  if (street.length < 3 || street.length > 200) {
    return { error: "Please enter your house/flat and building" };
  }
  if (area.length < 2 || area.length > 120) {
    return { error: "Please enter a valid locality or area" };
  }
  if (city.length < 2 || city.length > 80) {
    return { error: "Please enter a valid city" };
  }
  if (state.length < 2 || state.length > 80) {
    return { error: "Please select a valid state" };
  }

  return {
    value: {
      fullName,
      phone,
      email,
      area,
      street,
      city,
      state,
      pincode,
      landmark: clean(address.landmark).slice(0, 200),
      instructions: clean(address.instructions).slice(0, 500),
      country: "India",
    },
  };
};
