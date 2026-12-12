"use client";

import { usePathname } from "next/navigation";
import { BottomTabNavigation } from "@/components/ui/BottomTabNavigation";
import ToolBar from "./ToolBar";

const HIDE_LAYOUT_PATHS = ["/login", "/signup", "/reset-password", "/verify-email", "/change-password"];

export default function MainLayout({
  children,
  header,
  footer,
}: {
  children: React.ReactNode;
  header: React.ReactNode;
  footer: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuthPage = HIDE_LAYOUT_PATHS.includes(pathname);
  const isCheckoutPage = pathname.startsWith("/checkout");
  const isOrderSuccessPage = pathname.startsWith("/order-success");
  const isProductPage = pathname.startsWith("/product-details");

  if (isAuthPage || isCheckoutPage || isOrderSuccessPage) {
    return <>{children}</>;
  }

  return (
    <>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-background focus:p-3">Skip to content</a>
      {header}
      <main id="main-content" tabIndex={-1} className="flex-1">{children}</main>
      {footer}
      {/* The product page shows its own purchase bar in this space. */}
      {!isProductPage && <BottomTabNavigation />}
      <ToolBar />
    </>
  );
}
