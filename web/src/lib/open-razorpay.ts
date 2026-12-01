"use client";

let scriptPromise: Promise<void> | undefined;

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => {
      window.clearTimeout(timeout);
      script.remove();
      scriptPromise = undefined;
      reject(new Error("The payment window could not load. Please try again."));
    };
    const timeout = window.setTimeout(failed, 15_000);
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Razorpay) resolve();
      else failed();
    };
    script.onerror = failed;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export async function openRazorpay(options: Record<string, unknown>) {
  await loadRazorpay();
  if (!window.Razorpay) throw new Error("The payment window is unavailable.");
  new window.Razorpay(options).open();
}
