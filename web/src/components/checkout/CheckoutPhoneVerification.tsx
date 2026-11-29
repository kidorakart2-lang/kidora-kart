"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { useCheckoutPhoneOtp } from "@/lib/useCheckoutPhoneOtp";

export default function CheckoutPhoneVerification({ otp }: {
  otp: ReturnType<typeof useCheckoutPhoneOtp>;
}) {
  const id = useId();
  const [code, setCode] = useState("");

  if (otp.configError && otp.required === undefined) {
    return (
      <div className="space-y-2 pt-2">
        <p className="text-sm text-destructive" role="status">We couldn&apos;t check phone verification.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void otp.refreshConfig()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!otp.required) return null;
  if (otp.verified) {
    return <p className="pt-1 text-sm text-[var(--brand-ink)]" role="status">Mobile number verified</p>;
  }

  return (
    <div className="space-y-2 pt-2">
      {otp.challengeId ? (
        <>
          <label htmlFor={id} className="text-sm text-[var(--brand-ink)]">Verification code</label>
          <div className="flex flex-wrap gap-2">
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              className="w-28 rounded-lg border border-[var(--brand-gold)]/30 px-3 py-2"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => void otp.verify(code)}
              disabled={code.length < 4 || otp.busy !== null}
            >
              {otp.busy === "verify" ? "Verifying…" : "Verify code"}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Verify your mobile number to continue to payment.</p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => { setCode(""); void otp.send(); }}
        disabled={!otp.validPhone || !otp.canResend || otp.busy !== null}
      >
        {otp.busy === "send" ? "Sending…" : otp.challengeId ? "Resend code" : "Send verification code"}
      </Button>
      {otp.error && <p className="text-sm text-destructive" role="alert">{otp.error}</p>}
    </div>
  );
}
