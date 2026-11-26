"use client";


import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gem, House, ShoppingBag, UserRound } from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";

export function BottomTabNavigation() {
  const pathname = usePathname();
  const cartCount = useSelector((state: RootState) => state.cart.totalQuantity);
  const isLogin = useSelector((state: RootState) => state.auth.isLogin);
  const tabs = [
    { href: "/", label: "Home", Icon: House, active: pathname === "/" },
    { href: "/category/shop-by-category", label: "Collection", Icon: Gem, active: pathname.startsWith("/category/") || pathname.startsWith("/product-details/") },
    { href: "/cart", label: "Cart", Icon: ShoppingBag, active: pathname === "/cart" },
    { href: isLogin ? "/profile" : "/login", label: "Profile", Icon: UserRound, active: pathname === "/profile" || pathname.startsWith("/profile/") },
  ];

  return (
    <nav id="mobile-shortcuts" aria-label="Mobile shortcuts" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[var(--brand-gold)]/40 bg-[var(--brand-cream)] pb-[env(safe-area-inset-bottom)] text-[var(--brand-plum)] md:hidden">
      <ul className="grid h-16 grid-cols-4">
        {tabs.map(({ href, label, Icon, active }) => (
          <li key={label}>
            <Link href={href} aria-current={active ? (pathname === href ? "page" : "true") : undefined}
              aria-label={label === "Cart" && cartCount > 0 ? "Cart, " + cartCount + " items" : undefined}
              className={active
                ? "flex h-full flex-col items-center justify-center gap-1 border-t-2 border-[var(--brand-plum)] bg-[var(--brand-section-bg)] text-xs font-semibold focus-visible:outline focus-visible:-outline-offset-4"
                : "flex h-full flex-col items-center justify-center gap-1 border-t-2 border-transparent text-xs focus-visible:outline focus-visible:-outline-offset-4"}>
              <span className="relative">
                <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
                {label === "Cart" && cartCount > 0 && (
                  <span aria-hidden="true" className="absolute -right-3 -top-1 rounded-full bg-[var(--brand-plum)] px-1 text-[10px] leading-4 text-white">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
