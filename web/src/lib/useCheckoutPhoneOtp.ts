"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

const OTP_URL = "/api/website/orders/guest/phone-verification";
const STORAGE_KEY = "checkoutPhoneOtp";

type Attempt = {
  scope: string;
  phone: string;
  attemptId: string;
  challengeId: string;
  resendAt: number;
  expiresAt: number;
  token?: string;
};

class OtpRequestError extends Error {
  constructor(message: string, readonly retryAt?: number) {
    super(message);
  }
}

async function requestOtp<T>(path: string, body?: Record<string, string>): Promise<T> {
  const response = await fetch(OTP_URL + path, {
    cache: "no-store",
    ...(body ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new OtpRequestError(
      data?.message || data?._message || "Phone verification is temporarily unavailable.",
      typeof data?.retryAt === "number" ? data.retryAt : undefined,
    );
  }
  return data as T;
}

function loadAttempt(): Attempt | null {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY);
    return value ? JSON.parse(value) as Attempt : null;
  } catch {
    return null;
  }
}

export function useCheckoutPhoneOtp(rawPhone: string | number, enabled: boolean, scope: string) {
  const digits = String(rawPhone).replace(/\D/g, "");
  const phone = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  const validPhone = /^[6-9]\d{9}$/.test(phone);
  const [saved, setSaved] = useState(loadAttempt);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [feedback, setFeedback] = useState<{ phone: string; message: string; retryAt?: number }>();
  const [now, setNow] = useState(Date.now);
  const attempt = saved?.phone === phone && saved.scope === scope ? saved : null;
  const status = feedback?.phone === phone ? feedback : undefined;
  const resendAt = Math.max(attempt?.resendAt ?? 0, status?.retryAt ?? 0);
  const active = attempt && attempt.expiresAt > now ? attempt : null;

  const config = useQuery({
    queryKey: ["checkout", "phone-verification"],
    queryFn: async () => {
      const result = await requestOtp<{ required: boolean }>("");
      if (typeof result.required !== "boolean") throw new Error("Invalid phone verification configuration");
      return result.required;
    },
    enabled,
    staleTime: 30_000,
    retry: 1,
  });

  useEffect(() => {
    const nextUpdate = Math.min(
      ...[resendAt, attempt?.expiresAt ?? 0].filter((time) => time > now),
    );
    if (!Number.isFinite(nextUpdate)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(1, nextUpdate - Date.now()));
    return () => window.clearTimeout(timer);
  }, [attempt?.expiresAt, resendAt, now]);

  function saveAttempt(next: Attempt | null) {
    setSaved(next);
    setNow(Date.now());
    try {
      if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Checkout can still proceed in this page when session storage is blocked.
    }
  }

  function showError(error: unknown) {
    setFeedback({
      phone,
      message: error instanceof OtpRequestError
        ? error.message
        : "Phone verification is temporarily unavailable. Please try again.",
      retryAt: error instanceof OtpRequestError ? error.retryAt : undefined,
    });
    setNow(Date.now());
  }

  async function send() {
    if (!validPhone || busy || resendAt > Date.now()) return;
    setBusy("send");
    setFeedback(undefined);
    try {
      const attemptId = attempt?.attemptId ?? crypto.randomUUID();
      const result = await requestOtp<Pick<Attempt, "challengeId" | "resendAt" | "expiresAt">>("/start", {
        phone,
        attemptId,
      });
      saveAttempt({ ...result, phone, scope, attemptId });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  }

  async function verify(code: string) {
    if (!active || active.token || busy || !/^\d{4,6}$/.test(code)) return;
    setBusy("verify");
    setFeedback(undefined);
    try {
      const { attemptId, challengeId } = active;
      const proof = await requestOtp<{ token: string; expiresAt: number }>("/verify", {
        phone,
        attemptId,
        challengeId,
        code,
      });
      saveAttempt({ ...active, ...proof });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  }

  function getProofForPayment() {
    if (attempt?.token && attempt.expiresAt > Date.now()) {
      return { idempotencyKey: attempt.attemptId, phoneVerificationToken: attempt.token };
    }
  }

  function invalidateProof() {
    if (attempt?.token) saveAttempt({ ...attempt, token: undefined, expiresAt: 0 });
    void config.refetch();
  }

  return {
    required: config.data,
    configError: config.isError,
    refreshConfig: config.refetch,
    validPhone,
    error: status?.message,
    busy,
    canResend: resendAt <= now,
    challengeId: active?.challengeId,
    verified: Boolean(active?.token),
    send,
    verify,
    getProofForPayment,
    invalidateProof,
    clear: () => saveAttempt(null),
  };
}
