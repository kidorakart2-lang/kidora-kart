import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import CheckoutPhoneOtp from "../models/checkoutPhoneOtp.js";
import { sendTwoFactorOtp, verifyTwoFactorOtp } from "./twoFactorOtp.service.js";

const CODE_TTL_MS = 5 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const SEND_WINDOW_MS = 60 * 60_000;
const PROOF_TTL_SECONDS = 30 * 60;
const MAX_SENDS = 5;
const MAX_CHECKS = 5;
const PROOF_AUDIENCE = "ratnavya-guest-checkout-phone";
const proofSecret = createHmac("sha256", env.JWT_SECRET).update(PROOF_AUDIENCE).digest();

function phoneKey(phone: string) {
  return createHmac("sha256", proofSecret).update(phone).digest("hex");
}

export class CheckoutPhoneOtpError extends Error {
  constructor(message: string, readonly status: number, readonly retryAt?: number) {
    super(message);
  }
}

const expiredCode = () => new CheckoutPhoneOtpError(
  "This code is no longer active. Request a new code to try again.",
  400,
);

export async function startCheckoutPhoneOtp(phone: string, attemptId: string) {
  const now = new Date();
  const _id = phoneKey(phone);
  const resendAt = new Date(now.getTime() + RESEND_COOLDOWN_MS);
  const sendWindowEndsAt = new Date(now.getTime() + SEND_WINDOW_MS);

  await CheckoutPhoneOtp.updateOne(
    { _id, sendWindowEndsAt: { $lte: now } },
    { $set: { sendCount: 0, sendWindowEndsAt } },
  );
  try {
    // Reserve the send before calling 2Factor.in so concurrent requests share the same budget.
    await CheckoutPhoneOtp.findOneAndUpdate(
      {
        _id,
        $and: [
          { $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }] },
          { $or: [{ sendCount: { $lt: MAX_SENDS } }, { sendCount: { $exists: false } }] },
        ],
      },
      {
        $inc: { sendCount: 1 },
        $set: { resendAt, expiresAt: sendWindowEndsAt },
        $setOnInsert: { sendWindowEndsAt },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== 11000) throw error;
    const current = await CheckoutPhoneOtp.findById(_id).select("sendCount resendAt sendWindowEndsAt").lean();
    const retryAt = current && current.sendCount >= MAX_SENDS
      ? Math.max(current.sendWindowEndsAt.getTime(), current.resendAt.getTime())
      : current?.resendAt.getTime() ?? resendAt.getTime();
    throw new CheckoutPhoneOtpError("Please wait before requesting another code.", 429, retryAt);
  }

  let providerSessionId: string;
  try {
    providerSessionId = await sendTwoFactorOtp(phone);
  } catch {
    throw new CheckoutPhoneOtpError(
      "We couldn't send a verification code. Please try again shortly.",
      503,
      resendAt.getTime(),
    );
  }
  const challengeId = randomUUID();
  const codeExpiresAt = new Date(Date.now() + CODE_TTL_MS);
  const saved = await CheckoutPhoneOtp.updateOne(
    { _id, resendAt },
    { $set: { attemptId, challengeId, providerSessionId, codeExpiresAt, checkCount: 0 } },
  );
  if (!saved.modifiedCount) throw expiredCode();

  return { challengeId, resendAt: resendAt.getTime(), expiresAt: codeExpiresAt.getTime() };
}

export async function confirmCheckoutPhoneOtp(
  phone: string,
  attemptId: string,
  challengeId: string,
  code: string,
) {
  const _id = phoneKey(phone);
  const challenge = { _id, attemptId, challengeId };
  const pending = await CheckoutPhoneOtp.findOneAndUpdate(
    {
      ...challenge,
      codeExpiresAt: { $gt: new Date() },
      providerSessionId: { $exists: true },
      checkCount: { $lt: MAX_CHECKS },
    },
    { $inc: { checkCount: 1 } },
    { new: true },
  ).lean();
  if (!pending?.providerSessionId) throw expiredCode();

  let matched: boolean;
  try {
    matched = await verifyTwoFactorOtp(pending.providerSessionId, code);
  } catch {
    throw new CheckoutPhoneOtpError("Phone verification is temporarily unavailable. Please try again.", 503);
  }
  if (!matched) {
    if ((pending.checkCount ?? 0) >= MAX_CHECKS) throw expiredCode();
    throw new CheckoutPhoneOtpError("The code is incorrect or expired. Check the code or request a new one.", 400);
  }

  // Only one successful check can consume the provider session, even across API instances.
  const consumed = await CheckoutPhoneOtp.updateOne(
    { ...challenge, providerSessionId: pending.providerSessionId, codeExpiresAt: { $gt: new Date() } },
    { $unset: { providerSessionId: 1 } },
  );
  if (!consumed.modifiedCount) throw expiredCode();

  const issuedAt = Math.floor(Date.now() / 1000);
  const token = jwt.sign({ phoneKey: _id, iat: issuedAt }, proofSecret, {
    algorithm: "HS256", audience: PROOF_AUDIENCE, subject: attemptId, expiresIn: PROOF_TTL_SECONDS,
  });
  return { token, expiresAt: (issuedAt + PROOF_TTL_SECONDS) * 1000 };
}

export function checkoutPhoneVerifiedAt(token: unknown, phone: string, attemptId: unknown): Date | undefined {
  if (typeof token !== "string" || token.length > 1024 || typeof attemptId !== "string" || !attemptId) return;
  try {
    const proof = jwt.verify(token, proofSecret, {
      algorithms: ["HS256"], audience: PROOF_AUDIENCE, subject: attemptId,
    });
    if (typeof proof === "object" && proof.phoneKey === phoneKey(phone) && typeof proof.iat === "number") {
      return new Date(proof.iat * 1000);
    }
  } catch {
    // Invalid and expired checkout proofs have the same outcome.
  }
}
