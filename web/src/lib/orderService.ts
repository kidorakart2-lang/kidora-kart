import { getAuthToken, clearAuthCookies } from "@/lib/cookies";
import type { OrderTrackingResponse, OrderData } from "@/types";
const API_URL = "/api/website";

/** Guest order access tokens live only in this browser tab/session. */
export const GUEST_ORDER_TOKEN_PREFIX = "guestOrderToken:";

export function saveGuestOrderToken(orderId: string, token: string) {
  try {
    sessionStorage.setItem(`${GUEST_ORDER_TOKEN_PREFIX}${orderId}`, token);
  } catch {
    // sessionStorage unavailable — the order can still be paid in this view.
  }
}

export function getGuestOrderToken(orderId: string): string | null {
  try {
    return sessionStorage.getItem(`${GUEST_ORDER_TOKEN_PREFIX}${orderId}`);
  } catch {
    return null;
  }
}

async function guestFetch(
  url: string,
  token: string,
  options: RequestInit = {},
): Promise<Response> {
  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-guest-token": token,
      ...(options.headers as Record<string, string>),
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw { response: { data }, status: response.status };
  }

  return response;
}

async function authFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    try {
      const refreshRes = await fetch(`${API_URL}/user/refresh`, {
        method: "POST",
      });
      if (refreshRes.ok) {
        const body = await refreshRes.json() as { _token?: string };
        if (body._token) {
          headers["Authorization"] = `Bearer ${body._token}`;
        }
      } else {
        // Refresh endpoint itself failed — session is dead, clear cookies
        clearAuthCookies();
      }
      response = await fetch(`${API_URL}${url}`, {
        ...options,
        headers,
      });
    } catch {
      // Refresh request failed (network error) — clear cookies so stale token isn't reused
      clearAuthCookies();
    }
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw { response: { data }, status: response.status };
  }

  return response;
}

export const createOrder = async (orderData: Record<string, unknown>) => {
  const response = await authFetch("/orders/create", {
    method: "POST",
    body: JSON.stringify(orderData),
  });
  return response.json();
};

export const createGuestOrder = async (orderData: Record<string, unknown>) => {
  const response = await fetch(`${API_URL}/orders/guest/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(orderData),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw { response: { data }, status: response.status };
  }
  return response.json();
};

export const createGuestRazorpayOrder = async (
  orderId: string,
  guestToken: string,
  isCodAdvance = false,
) => {
  const response = await guestFetch(
    "/orders/guest/create-razorpay-order",
    guestToken,
    { method: "POST", body: JSON.stringify({ orderId, isCodAdvance }) },
  );
  return response.json();
};

export const verifyGuestPayment = async (
  paymentData: Record<string, unknown>,
  guestToken: string,
) => {
  const response = await guestFetch("/orders/guest/verify-payment", guestToken, {
    method: "POST",
    body: JSON.stringify(paymentData),
  });
  return response.json();
};

export const confirmGuestCod = async (orderId: string, guestToken: string) => {
  const response = await guestFetch("/orders/guest/buy-with-cod", guestToken, {
    method: "POST",
    body: JSON.stringify({ orderId }),
  });
  return response.json();
};

export const getGuestOrderById = async (
  orderId: string,
  guestToken: string,
): Promise<{ success?: boolean; order?: OrderData; message?: string }> => {
  const response = await guestFetch(`/orders/guest/${orderId}`, guestToken);
  return response.json();
};

export interface GuestOrderSummary {
  orderId: string;
  status: string;
  createdAt: string;
  total?: number;
  totalPaise?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  fullName?: string;
  itemCount: number;
  firstItemName?: string;
  firstItemImage?: string;
}

export interface GuestOrderProofPayload {
  phone: string;
  attemptId: string;
  phoneVerificationToken: string;
}

/** Guest order history requires a verified mobile number, not an account. */
export const lookupGuestOrders = async (
  proof: GuestOrderProofPayload,
): Promise<{ success: boolean; orders: GuestOrderSummary[] }> => {
  const response = await fetch(`${API_URL}/orders/guest/lookup`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(proof),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw { response: { data }, status: response.status };
  }
  return response.json();
};

export const lookupGuestOrderDetail = async (
  orderId: string,
  proof: GuestOrderProofPayload,
): Promise<{ success?: boolean; order?: OrderData; message?: string }> => {
  const response = await fetch(`${API_URL}/orders/guest/lookup/${orderId}`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(proof),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw { response: { data }, status: response.status };
  }
  return response.json();
};

export const retryPayment = async (orderId: string) => {
  const response = await authFetch(`/orders/retry-payment/${orderId}`, {
    method: "POST",
  });
  return response.json();
};

export const createRazorpayOrder = async (orderId: string, isCodAdvance = false) => {
  const response = await authFetch("/orders/create-razorpay-order", {
    method: "POST",
    body: JSON.stringify({ orderId, isCodAdvance }),
  });
  return response.json();
};

export const verifyPayment = async (paymentData: Record<string, unknown>) => {
  const response = await authFetch("/orders/verify-payment", {
    method: "POST",
    body: JSON.stringify(paymentData),
  });
  return response.json();
};

export const verifyCod = async (orderId: string) => {
  const response = await authFetch("/orders/buy-with-cod", {
    method: "POST",
    body: JSON.stringify({ orderId }),
  });
  return response.json();
};

export const getUserOrders = async (params: Record<string, unknown> = {}): Promise<{ _status: boolean; _data?: OrderData[] }> => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  const queryString = searchParams.toString();
  const response = await authFetch(`/orders/my-orders${queryString ? `?${queryString}` : ""}`);
  return response.json();
};

export const getOrderById = async (orderId: string): Promise<{ _status: boolean; _data?: OrderTrackingResponse }> => {
  const response = await authFetch(`/orders/${orderId}`);
  return response.json();
};

export const cancelOrder = async (orderId: string, reason: string) => {
  const response = await authFetch(`/orders/${orderId}/cancel`, {
    method: "PUT",
    body: JSON.stringify({ reason }),
  });
  return response.json();
};

export const removeCartItemByProduct = async (
  productId: string,
  colorId?: string,
) => {
  const response = await authFetch("/cart/remove-by-product", {
    method: "POST",
    body: JSON.stringify({ productId, colorId }),
  });
  return response.json();
};
