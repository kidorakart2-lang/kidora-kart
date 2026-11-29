import { env } from "../config/env.js";

export const checkoutPhoneOtpRequired = Boolean(env.TWO_FACTOR_API_KEY);

async function requestTwoFactor(...path: string[]) {
  if (!env.TWO_FACTOR_API_KEY) throw new Error("2Factor.in is not configured");
  const endpoint = [env.TWO_FACTOR_API_KEY, "SMS", ...path].map(encodeURIComponent).join("/");

  try {
    const response = await fetch("https://2factor.in/API/V1/" + endpoint, {
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "Status" in body && "Details" in body &&
        typeof body.Status === "string" && typeof body.Details === "string") {
      return { ok: response.ok, status: body.Status, details: body.Details };
    }
  } catch {
    // The provider URL contains credentials and may contain an OTP. Keep it out of logs.
  }
  throw new Error("2Factor.in returned an unavailable response");
}

export async function sendTwoFactorOtp(phone: string): Promise<string> {
  const template = env.TWO_FACTOR_OTP_TEMPLATE;
  const result = await requestTwoFactor(phone, "AUTOGEN", ...(template ? [template] : []));
  if (result.ok && result.status === "Success" && /^[a-z\d_-]{8,128}$/i.test(result.details)) {
    return result.details;
  }
  throw new Error("2Factor.in could not send the checkout code");
}

export async function verifyTwoFactorOtp(sessionId: string, code: string): Promise<boolean> {
  const result = await requestTwoFactor("VERIFY", sessionId, code);
  if (result.ok && result.status === "Success" && /^OTP Matched$/i.test(result.details.trim())) {
    return true;
  }
  if (result.status === "Error" &&
      /otp (mismatch|expired|not matched)|(?:incorrect|invalid|expired) (?:otp|session)|session (?:expired|not found)/i.test(result.details)) {
    return false;
  }
  throw new Error("2Factor.in could not verify the checkout code");
}
