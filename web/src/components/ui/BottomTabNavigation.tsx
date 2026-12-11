"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { Gem, House, ShoppingBag, UserRound } from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";

export function BottomTabNavigation() {
  const pathname = usePathname();
  const cartCount = useSelector((state: RootState) => state.cart.totalQuantity);
  const isLogin = useSelector((state: RootState) => state.auth.isLogin);
  const reduceMotion = useReducedMotion();
  const tabs = [
    { href: "/", label: "Home", Icon: House, active: pathname === "/" },
    { href: "/category/shop-by-category", label: "Collection", Icon: Gem, active: pathname.startsWith("/category/") || pathname.startsWith("/product-details/") },
    { href: "/cart", label: "Cart", Icon: ShoppingBag, active: pathname === "/cart" },
    { href: isLogin ? "/profile" : "/login", label: "Profile", Icon: UserRound, active: pathname === "/profile" || pathname.startsWith("/profile/") },
  ];
  const iconTransition = reduceMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 420, damping: 30 };

  return (
    <nav id="mobile-shortcuts" aria-label="Mobile shortcuts" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[var(--brand-gold)]/30 bg-[var(--brand-cream)]/95 pb-[env(safe-area-inset-bottom)] text-[var(--brand-plum)] backdrop-blur-sm md:hidden">
      <ul className="grid h-16 grid-cols-4">
        {tabs.map(({ href, label, Icon, active }) => (
          <li key={label}>
            <Link href={href} aria-current={active ? (pathname === href ? "page" : "true") : undefined}
              aria-label={label === "Cart" && cartCount > 0 ? "Cart, " + cartCount + " items" : undefined}
              className="group relative flex h-full flex-col items-center justify-center gap-1 text-[11px] tracking-[0.01em] focus-visible:outline focus-visible:-outline-offset-4 active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150">
              {active && (
                <motion.span
                  layoutId="mobile-tab-indicator"
                  className="absolute inset-x-6 top-0 h-[2px] rounded-full bg-[var(--brand-plum)]"
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 38 }}
                  aria-hidden="true"
                />
              )}
              <motion.span
                className="relative"
                animate={active ? { y: -1, scale: 1.06 } : { y: 0, scale: 1 }}
                transition={iconTransition}
              >
                <Icon size={19} strokeWidth={active ? 1.9 : 1.5} aria-hidden="true" />
                {label === "Cart" && cartCount > 0 && (
                  <span aria-hidden="true" className="absolute -right-3 -top-1 rounded-full bg-[var(--brand-plum)] px-1 text-[10px] leading-4 text-white">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </motion.span>
              <span className={active
                ? "font-semibold text-[var(--brand-plum)]"
                : "text-[var(--brand-ink)]/60 motion-safe:transition-colors motion-safe:duration-200 group-hover:text-[var(--brand-ink)]/80"}>
                {label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
