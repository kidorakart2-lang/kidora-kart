import type { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../lib/logger.js";
import { normalizeIndianPhone } from "../../lib/phone.js";
import {
  CheckoutPhoneOtpError, confirmCheckoutPhoneOtp, startCheckoutPhoneOtp,
} from "../../services/checkoutPhoneOtp.service.js";
import { checkoutPhoneOtpRequired } from "../../services/twoFactorOtp.service.js";

const startSchema = z.object({
  phone: z.string().max(32),
  attemptId: z.string().uuid(),
});
const verifySchema = startSchema.extend({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{4,6}$/),
});

function respondToOtpError(res: Response, error: unknown) {
  if (error instanceof CheckoutPhoneOtpError) {
    if (error.status === 503) logger.warn("2Factor.in checkout verification unavailable");
    res.status(error.status).json({ message: error.message, retryAt: error.retryAt });
    return;
  }
  logger.error("Checkout phone verification failed");
  res.status(503).json({ message: "Phone verification is temporarily unavailable. Please try again." });
}

export function getCheckoutPhoneOtpConfig(_req: Request, res: Response) {
  res.set("Cache-Control", "no-store").json({ required: checkoutPhoneOtpRequired });
}

export async function sendCheckoutPhoneCode(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (!checkoutPhoneOtpRequired) {
    res.status(503).json({ message: "Phone verification is currently disabled." });
    return;
  }
  const input = startSchema.safeParse(req.body);
  const phone = input.success ? normalizeIndianPhone(input.data.phone) : null;
  if (!input.success || !phone) {
    res.status(400).json({ message: "Enter a valid Indian mobile number." });
    return;
  }
  try {
    res.status(200).json(await startCheckoutPhoneOtp(phone, input.data.attemptId));
  } catch (error) {
    respondToOtpError(res, error);
  }
}

export async function verifyCheckoutPhoneCode(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (!checkoutPhoneOtpRequired) {
    res.status(503).json({ message: "Phone verification is currently disabled." });
    return;
  }
  const input = verifySchema.safeParse(req.body);
  const phone = input.success ? normalizeIndianPhone(input.data.phone) : null;
  if (!input.success || !phone) {
    res.status(400).json({ message: "Enter the code sent to your mobile number." });
    return;
  }
  try {
    const { attemptId, challengeId, code } = input.data;
    res.status(200).json(await confirmCheckoutPhoneOtp(phone, attemptId, challengeId, code));
  } catch (error) {
    respondToOtpError(res, error);
  }
}
