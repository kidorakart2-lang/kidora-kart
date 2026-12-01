"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompleteCustomerSignIn } from "@/lib/customer-sign-in";
import type { UserDetails } from "@/types";

interface Props {
  purpose: "login" | "checkout" | "tracking" | "link";
  initialPhone?: string;
  keepCart?: boolean;
  onComplete?: (user: UserDetails) => void;
}

const normalizeInput = (value: string) => value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(0, 10);

export default function WhatsAppSignIn({ purpose, initialPhone, keepCart, onComplete }: Props) {
  const id = useId();
  const complete = useCompleteCustomerSignIn();
  const [phone, setPhone] = useState(() => normalizeInput(String(initialPhone ?? "")));
  const [consent, setConsent] = useState(false);
  const [challenge, setChallenge] = useState<{ challengeId: string; expiresAt: number } | null>(null);
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(0);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!retryAt && !challenge) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [retryAt, challenge]);

  const secondsUntilResend = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const expired = Boolean(challenge && now >= challenge.expiresAt);
  const prompt = purpose === "tracking"
    ? "We’ll send a one-time code to your WhatsApp to sign you in and show your orders."
    : purpose === "link"
      ? "We’ll send a one-time code to your WhatsApp to link this number to your account."
      : "We’ll send a one-time code to your WhatsApp to sign you in.";

  async function request(action: "start" | "verify", data: Record<string, unknown>) {
    const response = await fetch(`/api/website/user/phone-auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, purpose, ...data }),
    });
    const result = await response.json();
    if (!response.ok || !result._status) {
      if (typeof result.retryAt === "number") setRetryAt(result.retryAt);
      throw new Error(result._message || "WhatsApp sign-in is unavailable. Please try again.");
    }
    return result._data;
  }

  async function sendCode() {
    if (!consent || busy || secondsUntilResend) return;
    setBusy(true);
    setError("");
    setNow(Date.now());
    try {
      const next = await request("start", { consent: true });
      setChallenge(next);
      setRetryAt(next.resendAt);
      setCode("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn't send a WhatsApp code.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge) return sendCode();
    if (busy || expired || code.length !== 6) return;
    setError("");
    setBusy(true);
    try {
      const { user } = await request("verify", { challengeId: challenge.challengeId, code });
      await complete(user, { keepCart, linked: purpose === "link" });
      onComplete?.(user);
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn't verify your code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="WhatsApp verification" aria-busy={busy}>
      {!challenge ? (
        <>
          <div className="space-y-2">
            <Label htmlFor={`${id}-mobile`}>Mobile number</Label>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-sm text-muted-foreground">+91</span>
              <Input id={`${id}-mobile`} type="tel" inputMode="numeric" autoComplete="tel-national"
                className="min-h-11" required value={phone} onChange={(event) => setPhone(normalizeInput(event.target.value))} />
            </div>
          </div>
          <label className="flex items-start gap-3 text-sm leading-relaxed">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--brand-plum)]"
              checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>{prompt}</span>
          </label>
          <Button type="submit" className="btn-gold min-h-11 w-full"
            disabled={busy || !consent || !/^[6-9]\d{9}$/.test(phone) || secondsUntilResend > 0}>
            {busy ? "Sending…" : secondsUntilResend ? `Try again in ${secondsUntilResend}s` : "Send WhatsApp code"}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" role="status">Code sent to +91 {phone}. {expired && "Request a fresh code to continue."}</p>
          <div className="space-y-2">
            <Label htmlFor={`${id}-code`}>Six-digit WhatsApp code</Label>
            <Input id={`${id}-code`} type="text" autoComplete="one-time-code" inputMode="numeric"
              className="min-h-11" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
          </div>
          <Button type="submit" className="btn-gold min-h-11 w-full" disabled={busy || expired || code.length !== 6}>
            {busy ? "Verifying…" : purpose === "link" ? "Verify and link number" : "Verify and sign in"}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => {
              setChallenge(null); setCode(""); setConsent(false); setRetryAt(0); setError("");
            }}>Change number</Button>
            <Button type="button" variant="ghost" disabled={busy || secondsUntilResend > 0} onClick={sendCode}>
              {secondsUntilResend ? `Resend in ${secondsUntilResend}s` : "Resend code"}
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
