import { createHmac, randomInt, randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import PhoneAuthChallenge from "../models/phoneAuthChallenge.js";
import WhatsAppMessage from "../models/whatsappMessage.js";

const OTP_POLICY = {
  expiresMs: 5 * 60_000,
  resendMs: 60_000,
  sendWindowMs: 60 * 60_000,
  maxSends: 5,
  maxAttempts: 5,
  deliveryTimeoutMs: 8_000,
  consentVersion: "whatsapp-auth-v1",
} as const;

export type PhoneAuthPurpose = "checkout" | "login" | "tracking" | "link";

interface PhoneAuthScope {
  phone: string;
  browserKey: string;
  purpose: PhoneAuthPurpose;
  linkUserId?: string;
}

export class PhoneAuthError extends Error {
  constructor(message: string, readonly status: number, readonly retryAt?: number) {
    super(message);
  }
}

export function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function digest(...parts: string[]) {
  return createHmac("sha256", env.JWT_SECRET)
    .update(JSON.stringify(["whatsapp-phone-auth", ...parts]))
    .digest("hex");
}

function challengeQuery(scope: PhoneAuthScope, challengeId: string) {
  return {
    _id: digest(scope.phone),
    challengeId,
    browserKey: scope.browserKey,
    purpose: scope.purpose,
    linkUserId: scope.linkUserId ?? "",
  };
}

export const phoneAuthAvailable = Boolean(
  env.META_WHATSAPP_ACCESS_TOKEN &&
  /^[0-9]+$/.test(env.META_WHATSAPP_PHONE_NUMBER_ID ?? "") &&
  /^[a-z][a-z0-9_]*$/.test(env.META_WHATSAPP_OTP_TEMPLATE ?? "") &&
  /^v\d+\.\d+$/.test(env.META_GRAPH_API_VERSION ?? ""),
);

async function sendWhatsAppCode(phone: string, code: string) {
  const endpoint = `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}/${env.META_WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const parameter = { type: "text", text: code };
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.META_WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone.slice(1),
      type: "template",
      template: {
        name: env.META_WHATSAPP_OTP_TEMPLATE,
        language: { code: env.META_WHATSAPP_OTP_LANGUAGE },
        components: [
          { type: "body", parameters: [parameter] },
          { type: "button", sub_type: "url", index: "0", parameters: [parameter] },
        ],
      },
    }),
    signal: AbortSignal.timeout(OTP_POLICY.deliveryTimeoutMs),
  });
  const result = await response.json().catch(() => null) as {
    messages?: { id?: string }[];
    error?: { message?: string; error_data?: { details?: string } };
  } | null;
  const messageId = result?.messages?.[0]?.id;
  if (!response.ok || !messageId) {
    // Detail is stored on the admin message log; the customer still gets the
    // generic PhoneAuthError thrown by the caller.
    throw new Error(
      result?.error?.error_data?.details ??
      result?.error?.message ??
      "WhatsApp delivery was not accepted",
    );
  }
  return messageId;
}

export async function sendPhoneAuthCode(scope: PhoneAuthScope) {
  if (!phoneAuthAvailable) {
    throw new PhoneAuthError("WhatsApp sign-in is temporarily unavailable. You can continue with Google.", 503);
  }

  const now = new Date();
  const resendAt = new Date(now.getTime() + OTP_POLICY.resendMs);
  const sendWindowEndsAt = new Date(now.getTime() + OTP_POLICY.sendWindowMs);
  const challengeId = randomUUID();
  const challenge = challengeQuery(scope, challengeId);
  await PhoneAuthChallenge.updateOne(
    { _id: challenge._id, sendWindowEndsAt: { $lte: now } },
    { $set: { sendCount: 0, sendWindowEndsAt, expiresAt: sendWindowEndsAt } },
  );
  try {
    await PhoneAuthChallenge.updateOne({
      _id: challenge._id,
      $or: [{ resendAt: { $lte: now } }, { resendAt: { $exists: false } }],
      sendCount: { $lt: OTP_POLICY.maxSends },
    }, {
      $inc: { sendCount: 1 },
      $set: {
        challengeId, browserKey: scope.browserKey, purpose: scope.purpose,
        linkUserId: challenge.linkUserId, resendAt, attempts: 0,
        consentedAt: now, consentVersion: OTP_POLICY.consentVersion,
        expiresAt: sendWindowEndsAt,
      },
      $setOnInsert: { sendWindowEndsAt },
      $unset: { codeDigest: 1, codeExpiresAt: 1, messageId: 1, deliveryStatus: 1, sentAt: 1, deliveredAt: 1, readAt: 1, deliveryError: 1, deliveryUpdatedAt: 1 },
    }, { upsert: true });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const existing = await PhoneAuthChallenge.findById(challenge._id).lean();
    const retryAt = existing?.sendCount && existing.sendCount >= OTP_POLICY.maxSends
      ? existing.sendWindowEndsAt?.getTime()
      : existing?.resendAt?.getTime();
    throw new PhoneAuthError("Please wait before requesting another code.", 429, retryAt ?? resendAt.getTime());
  }

  const code = String(randomInt(100_000, 1_000_000));
  let messageId: string;
  try {
    messageId = await sendWhatsAppCode(scope.phone, code);
  } catch (error) {
    // Best effort: a log write must not mask the delivery failure below.
    await WhatsAppMessage.create({
      phone: scope.phone,
      purpose: scope.purpose,
      template: env.META_WHATSAPP_OTP_TEMPLATE ?? null,
      language: env.META_WHATSAPP_OTP_LANGUAGE,
      category: "authentication",
      status: "failed",
      error: error instanceof Error ? error.message : "WhatsApp delivery was not accepted",
      failedAt: new Date(),
    }).catch(() => undefined);
    throw new PhoneAuthError("We couldn't send the WhatsApp code. Try again shortly or continue with Google.", 503, resendAt.getTime());
  }

  const codeExpiresAt = new Date(Date.now() + OTP_POLICY.expiresMs);
  const saved = await PhoneAuthChallenge.updateOne(challenge, {
    $set: {
      codeDigest: digest(scope.phone, challengeId, code),
      codeExpiresAt,
      messageId,
      deliveryStatus: "sent",
      sentAt: new Date(),
      deliveryUpdatedAt: new Date(),
    },
  });
  if (!saved.modifiedCount) throw new PhoneAuthError("Request a new WhatsApp code.", 409);

  // History row for the admin WhatsApp page. Meta bills per message, so the
  // estimate is fixed at send time and cleared if the webhook reports failure.
  await WhatsAppMessage.create({
    phone: scope.phone,
    purpose: scope.purpose,
    template: env.META_WHATSAPP_OTP_TEMPLATE ?? null,
    language: env.META_WHATSAPP_OTP_LANGUAGE,
    category: "authentication",
    messageId,
    status: "sent",
    costInr: env.META_WHATSAPP_AUTH_COST_INR,
    sentAt: new Date(),
  }).catch(() => undefined);

  return { challengeId, resendAt: resendAt.getTime(), expiresAt: codeExpiresAt.getTime() };
}

export async function verifyPhoneAuthCode(scope: PhoneAuthScope, challengeId: string, code: string) {
  const pending = {
    ...challengeQuery(scope, challengeId),
    codeExpiresAt: { $gt: new Date() },
    attempts: { $lt: OTP_POLICY.maxAttempts },
  };
  const codeDigest = digest(scope.phone, challengeId, code);
  const consumed = await PhoneAuthChallenge.updateOne(
    { ...pending, codeDigest },
    { $unset: { codeDigest: 1, codeExpiresAt: 1 } },
  );
  if (consumed.modifiedCount) return;
  await PhoneAuthChallenge.updateOne(
    { ...pending, codeDigest: { $exists: true, $ne: codeDigest } },
    { $inc: { attempts: 1 } },
  );
  throw new PhoneAuthError("The WhatsApp code is incorrect or expired. Check it or request a new code.", 400);
}
