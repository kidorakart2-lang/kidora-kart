"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import {
  MapPin,
  Phone,
  Award,
  Shield,
  Truck,
  Heart,
  IndianRupee,
  Mail,
  ChevronDown,
} from "lucide-react";
import { useSelector } from "react-redux";
import type { RootState } from "@/redux/store/store";
import { InstagramIcon, FacebookIcon, WhatsAppIcon } from "../icons";
import BrandLogo from "./BrandLogo";
import { siteConfig, getFullAddress } from "@/lib/utils";
import { useCheckoutConfig } from "@/lib/useCheckoutConfig";
import { useIsMobile } from "@/hooks/use-mobile";

/* ── Types ──────────────────────────────────────────────────────────────── */

interface FeaturedProduct {
  _id: string;
  slug: string;
  image: string;
  name: string;
  discount_price: string | number;
}

interface NavSubCategory {
  slug: string;
  name: string;
}

interface NavCategory {
  slug: string;
  name?: string;
  subCategories?: NavSubCategory[];
}

/* ── Data ───────────────────────────────────────────────────────────────── */

const FEATURES = [
  { Icon: Truck, title: "Free Shipping", desc: "On every order" },
  { Icon: Shield, title: "Secure Payment", desc: "100% Protected" },
  { Icon: Award, title: "Jewellery Care", desc: "Care tips available" },
  { Icon: Heart, title: "Lifetime Support", desc: "24/7 Customer Care" },
];

const HELP_LINKS = [
  { label: "Track Order", href: "/order-track" },
  { label: "FAQ", href: "/faq" },
  { label: "Contact Us", href: "/contact-us" },
  { label: "Size Guide", href: "/our-policy?query=size-guide" },
];

const POLICY_LINKS = [
  { label: "Privacy Policy", href: "/our-policy" },
  { label: "Terms of Service", href: "/our-policy?query=terms" },
  { label: "Refund Policy", href: "/our-policy?query=refund" },
  { label: "Shipping Policy", href: "/our-policy?query=shipping" },
  { label: "Jewellery Care", href: "/our-policy?query=warranty" },
];

/* ── Component ──────────────────────────────────────────────────────────── */

/**
 * Footer link group. Collapsed as an accordion on mobile; the desktop layout
 * keeps the original always-visible column.
 */
function FooterGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const collapsed = isMobile && !open;
  return (
    <div className="border-b border-border/70 md:border-0">
      <h4 className="fw-heading text-sm text-foreground uppercase tracking-widest md:mb-4">
        <span className="hidden md:block">{title}</span>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={id}
          className="flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left md:hidden"
        >
          <span>{title}</span>
          <ChevronDown
            aria-hidden="true"
            size={16}
            className={`shrink-0 text-[var(--brand-primary-dark)] motion-safe:transition-transform motion-safe:duration-300 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h4>
      <div
        id={id}
        inert={collapsed}
        aria-hidden={collapsed || undefined}
        className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300 md:block ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden md:overflow-visible">{children}</div>
      </div>
    </div>
  );
}

export default function Footer({
  featuredProducts = [],
}: {
  featuredProducts?: FeaturedProduct[];
}) {
  const categories = useSelector(
    (state: RootState) =>
      state?.ui?.navigation?._data as NavCategory[] | undefined,
  );

  const logo = useSelector((state: RootState) => state.logo.logo);
  const { data: checkoutConfig } = useCheckoutConfig();
  const freeDeliveryThreshold = checkoutConfig?.display.freeDeliveryThreshold;
  const features = FEATURES.map((feature) =>
    feature.title === "Free Shipping"
      ? {
          ...feature,
          desc: freeDeliveryThreshold
            ? `On orders over ₹${freeDeliveryThreshold.toLocaleString("en-IN")}`
            : "Available across India",
        }
      : feature,
  );

  return (
    <footer className="bg-section text-muted-foreground border-t border-border pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* ── Features Bar ──────────────────────────────────────────────── */}
      <div className="border-b border-border bg-[color-mix(in_srgb,var(--brand-primary)_6%,transparent)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {features.map(({ Icon, title, desc }) => (
              <div
                key={title}
                className="flex items-start gap-2 p-2 sm:items-center sm:gap-3 sm:p-3 rounded-lg hover:bg-background/60 transition-colors duration-200"
              >
                <div className="flex-shrink-0 size-7 sm:size-10 rounded-full bg-gradient-to-br from-[var(--brand-primary-light)] to-[var(--brand-gradient-from)] flex items-center justify-center">
                  <Icon className="size-4 sm:size-5 text-[var(--brand-primary-foreground)]" />
                </div>
                <div className="min-w-0">
                  <p className="fw-heading text-sm text-foreground">
                    {title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Main Footer ───────────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-8">
        {/* ── Top row: Brand + Categories ──────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 mb-10">
          {/* Brand column */}
          <div className="lg:col-span-4">
            <Link href="/" className="inline-block mb-4">
              {logo ? (
                <Image
                  src={logo}
                  alt={siteConfig.name}
                  width={240}
                  height={80}
                  className="h-10 w-auto object-contain"
                />
              ) : (
                <BrandLogo size="md" />
              )}
            </Link>
            <p className="text-sm text-muted-foreground mb-5 max-w-sm leading-relaxed">
              Discover timeless jewellery crafted for every occasion — elegant
              earrings, necklaces, bangles and more. Shop with confidence —
              every order is backed by our quality promise.
            </p>

            {/* Social */}
            <div className="flex gap-2 mb-6">
              {[
                {
                  Icon: InstagramIcon,
                  label: "Instagram",
                  href: siteConfig.social.instagram,
                },
                {
                  Icon: FacebookIcon,
                  label: "Facebook",
                  href: siteConfig.social.facebook,
                },
                {
                  Icon: WhatsAppIcon,
                  label: "WhatsApp",
                  href: `https://wa.me/${siteConfig.contact.whatsapp}`,
                },
              ].map(({ Icon, label, href }) => (
                <Button
                  key={label}
                  asChild
                  variant="outline"
                  size="icon"
                  className="border-border hover:bg-gradient-to-r hover:from-[var(--brand-gradient-from)] hover:to-[var(--brand-gradient-to)] hover:text-[var(--brand-primary-foreground)] hover:border-[var(--brand-primary-foreground)] transition-all duration-200"
                >
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                  >
                    <Icon />
                  </a>
                </Button>
              ))}
            </div>

            {/* Featured Products */}
            {featuredProducts?.length > 0 && (
              <div>
                <h4 className="fw-heading text-sm text-foreground mb-3 uppercase tracking-wider">
                  Featured Products
                </h4>
                <div className="space-y-2.5">
                  {featuredProducts.map((product: FeaturedProduct) => (
                    <Link
                      key={product._id}
                      href={`/product-details/${product.slug}`}
                      className="flex items-center gap-3 p-2 rounded-lg border border-border hover:border-[var(--brand-primary)] transition-all duration-200 group bg-background/40"
                    >
                      <div className="relative w-14 h-14 flex-shrink-0 rounded-md overflow-hidden bg-muted">
                        <Image
                          src={product.image}
                          alt={product.name}
                          fill
                          sizes="56px"
                          className="object-cover group-hover:scale-110 transition-transform duration-300"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h5 className="fw-body text-sm text-foreground group-hover:text-[var(--brand-primary-dark)] transition-colors">
                          {product.name}
                        </h5>
                        <p className="text-sm fw-body text-[var(--brand-primary-dark)] flex items-center">
                          <IndianRupee size={12} /> {product.discount_price}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Categories column ──────────────────────────────────────── */}
          <div className="lg:col-span-8">
            <FooterGroup id="footer-categories" title="Shop by Category">
            {categories && categories.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-6 gap-y-6 pb-5 pt-1 sm:grid-cols-3 md:grid-cols-4 md:gap-y-7 md:pb-0 md:pt-0">
                {categories.map((cat: NavCategory) => (
                  <div key={cat.slug}>
                    {/* Category heading */}
                    <Link
                      href={`/category/${cat.slug}`}
                      className="fw-heading text-sm text-foreground hover:text-[var(--brand-primary-dark)] transition-colors inline-flex items-center gap-1 mb-2"
                    >
                      {cat.name || cat.slug}
                    </Link>

                    {/* Subcategory list */}
                    {cat.subCategories && cat.subCategories.length > 0 && (
                      <ul className="space-y-1.5 mt-1">
                        {cat.subCategories.map((sub: NavSubCategory) => (
                          <li key={sub.slug}>
                            <Link
                              href={`/category/${cat.slug}/${sub.slug}`}
                              className="text-sm text-muted-foreground hover:text-[var(--brand-primary-dark)] hover:pl-1 inline-block transition-all duration-200"
                            >
                              {sub.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="pb-5 text-sm text-muted-foreground md:pb-0">
                Categories loading...
              </p>
            )}
            </FooterGroup>
          </div>
        </div>

        {/* ── Divider ─────────────────────────────────────────────────── */}
        <div className="border-t border-border" />

        {/* ── Bottom row: Help + Policies + Contact ────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-6 lg:gap-8 pt-8">
          {/* Help */}
          <div className="col-span-2 sm:col-span-1 lg:col-span-3">
            <FooterGroup id="footer-help" title="Help">
              <ul className="space-y-2.5 pb-5 text-sm md:pb-0">
                {HELP_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-block text-muted-foreground hover:text-[var(--brand-primary-dark)] hover:pl-1 transition-all duration-200"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </FooterGroup>
          </div>

          {/* Policies */}
          <div className="col-span-2 sm:col-span-1 lg:col-span-3">
            <FooterGroup id="footer-policies" title="Policies">
              <ul className="space-y-2.5 pb-5 text-sm md:pb-0">
                {POLICY_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-block text-muted-foreground hover:text-[var(--brand-primary-dark)] hover:pl-1 transition-all duration-200"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </FooterGroup>
          </div>

          {/* Contact */}
          <div className="col-span-2 lg:col-span-6">
            <h4 className="fw-heading text-sm text-foreground uppercase tracking-widest mb-4">
              Get in Touch
            </h4>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex items-start gap-3">
                <Phone className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--brand-primary-dark)]" />
                <a
                  href={`tel:${siteConfig.contact.phone}`}
                  className="hover:text-[var(--brand-primary-dark)] transition-colors"
                >
                  {siteConfig.contact.mobile}
                </a>
              </li>
              <li className="flex items-start gap-3">
                <Mail className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--brand-primary-dark)]" />
                <a
                  href={`mailto:${siteConfig.contact.email}`}
                  className="hover:text-[var(--brand-primary-dark)] transition-colors break-all"
                >
                  {siteConfig.contact.email}
                </a>
              </li>
              <li className="flex items-start gap-3">
                <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--brand-primary-dark)]" />
                <a
                  href={siteConfig.address.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="leading-relaxed hover:text-[var(--brand-primary-dark)] transition-colors"
                >
                  {getFullAddress()}
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* ── Copyright Bar ─────────────────────────────────────────────── */}
      <div className="border-t border-border bg-section-subtle">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>
              © {new Date().getFullYear()} {siteConfig.name}. All rights
              reserved.
            </p>
            <p>
              Made by{" "}
              <a
                href="https://my-portfolio-nine-eta-bo1n0vx4mt.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground transition-colors"
              >
                Gaurav Dadhich
              </a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
