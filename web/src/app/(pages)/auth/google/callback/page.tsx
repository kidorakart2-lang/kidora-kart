"use client";

import { Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { safeReturnPath, useCompleteCustomerSignIn } from "@/lib/customer-sign-in";

function GoogleCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const complete = useCompleteCustomerSignIn();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    async function finish() {
      let destination = "/login";
      try {
        const response = await fetch("/api/website/user/google-callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: params.get("code"),
            state: params.get("state"),
            cancelled: params.has("error"),
          }),
        });
        const result = await response.json();
        if (!response.ok || !result._status) {
          destination = safeReturnPath(result.returnTo, "/login");
          throw new Error(result._message || "Google sign-in could not be completed.");
        }
        const { user, linked, returnTo } = result._data;
        destination = safeReturnPath(returnTo);
        const target = new URL(destination, window.location.origin);
        await complete(user, {
          linked,
          keepCart: target.pathname === "/checkout" && target.searchParams.has("intent"),
        });
        toast.success(linked ? "Gmail linked to your account" : "Signed in");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Google sign-in could not be completed.");
      }
      router.replace(destination);
    }
    void finish();
  }, [complete, params, router]);

  return <p className="mx-auto max-w-sm px-4 py-28 text-center text-muted-foreground" role="status">Completing Google sign-in…</p>;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="py-28 text-center" role="status">Completing Google sign-in…</p>}>
      <GoogleCallback />
    </Suspense>
  );
}
