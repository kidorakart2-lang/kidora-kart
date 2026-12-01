import Razorpay from "razorpay";
import { env } from "../config/env.js";
import { COMMERCE_POLICY } from "../config/commercePolicy.js";

let client: Razorpay | undefined;

export function razorpayClient() {
  client ??= new Razorpay({ key_id: env.RAZORPAY_KEY_ID ?? "", key_secret: env.RAZORPAY_KEY_SECRET ?? "" });
  return client;
}

export interface GatewayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
}

export interface GatewayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

export async function razorpayRequest<T>(
  path: string,
  payload?: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new Error("Razorpay is not configured");
  const token = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: payload ? "POST" : "GET",
    ...(payload ? { body: JSON.stringify(payload) } : {}),
    headers: { Authorization: `Basic ${token}`, "Content-Type": "application/json", ...extraHeaders },
    signal: AbortSignal.timeout(COMMERCE_POLICY.providerTimeoutMs),
  });
  if (!response.ok) throw new Error(`Razorpay returned HTTP ${response.status}`);
  return await response.json() as T;
}
