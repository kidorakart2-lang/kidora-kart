# Ratnavya — UI/UX Refinement & Mobile Experience Plan

Status: living plan. Phases 1 and the Phase 3 mobile footer are implemented; the rest of Phases 2–5 are the agreed backlog.
Scope: storefront (`web/`) only. API, admin panel, schema, auth, checkout and payments are out of scope.

## Guardrails

- Product grids, product cards, badges, wishlist buttons, card actions and image loading stay byte-for-byte unchanged.
- Product image aspect ratios are preserved.
- Hero change is limited to the explicitly requested mobile height reduction; no new banner implementation, assets or CMS fields.
- Do not break auth (Google / WhatsApp OTP), cart, checkout, coupons, orders or admin-configured content.
- Keep server components server-rendered; prefer CSS transitions; no new dependencies.
- Copy must stay true to actual policy (shipping is free at/above the configured threshold, ₹50 below it).

## Phase 0 — Audit findings

### Existing system

- **Design tokens** live in `web/src/app/globals.css` (`:root`): plum `#4a2542`, cream `#fffaf6`, gold `#cfa869`, ink `#2b1c27`, rose, mauve, section background, radius `0.75rem`. Tailwind v4 `@theme inline` maps them to `brand-*` utilities. Already close to the requested semantic palette; do not re-skin globally.
- **Typography**: Playfair Display for headings (`display-heading`, `accent-italic`), Lato for body. Two families, already correct. Main gap is inconsistent ad-hoc pixel sizes and all-caps labels in places.
- **Layout**: `.section-container` plus `max-w-7xl`; homepage sections are dynamic imports with per-section skeletons, streamed under Suspense. Preserve this.
- **Header**: sticky, white/blur, separate mobile and desktop rows; desktop mega-menu uses `DesktopNav`; mobile drawer `MobileNav`. Mobile header is visually too tall relative to the 56–64px target but functional.
- **Bottom tab bar** (`components/ui/BottomTabNavigation.tsx`): fixed, 64px, four tabs (Home, Collection, Cart, Profile), active state is a static top border + section background. No motion, no sliding indicator.
- **Hero** (`DefaultBanner.tsx` + `BannerSlider.tsx`): inner hero is `h-[78vh] min-h-[520px]` at every breakpoint and the slide image uses `object-fill`, which distorts the artwork on narrow screens. This is the cause of the stretched mobile banner.
- **Category discovery**: `RoundCategorySlider` (dark coverflow band, 1.4 slides on mobile) plus `SquareCategorySlider`; circular assets must be preserved.
- **Trust**: `WhyChooseUs` appears well below the fold; the footer trust strip appears first only at the bottom. Plans call for trust earlier in the journey.
- **Footer**: brand column, category matrix, Help/Policies/contact. On mobile the full category matrix and all links are expanded, making the footer very tall.
- **Animation**: `motion/react` is already a dependency and used in cards and buttons; Swiper handles carousels. No new animation library needed.
- **Accessibility**: good baseline `aria-label`, `aria-current`, focus-visible rings in the tab bar; gaps are the mobile footer (no collapsed grouping), icon-only social buttons, and motion without a reduced-motion check.

### Constraints discovered

- `BannerSlider` uses `object-fill` deliberately for CMS artwork; changing to `object-cover` alters cropping but preserves aspect ratio. Accept only as part of the requested mobile fix.
- `BottomTabNavigation` is fixed above the footer; any height change must keep the footer's `pb-[calc(4rem+env(safe-area-inset-bottom))]` in sync.
- Many sections are client components using Redux; converting them to server components is out of scope.

## Phase 1 — Requested mobile refinements (implemented)

1. **Bottom tab bar**: keep the four destinations and the simple cream bar; add a sliding active indicator (`layoutId`), a subtle icon lift/scale on the active tab, pressed feedback, and reduced-motion support. Preserve `aria-current`, cart count and safe-area padding.
2. **Hero height**: mobile `35vh`, tablet `65vh`, desktop `90vh`; the slide image uses `object-contain` so the full artwork is always visible, with a blurred, cropped copy of the same image behind it to fill the extra height. Mobile overlay copy is scaled down so it fits the shorter hero. No change to slide data, links or autoplay.

## Phase 2 — Design foundation (next)

- Reduce typography to a documented scale (display / section / subheading / body / caption) and remove one-off sizes in header, trust strip and footer.
- Normalize section vertical rhythm to `40–56px` mobile / `64–96px` desktop; remove duplicated padding between adjacent editorial sections.
- Standardize non-product buttons on the existing `.btn-gold`, `.btn-ghost-gold` and outline variants; enforce 44px minimum height.
- Confirm contrast for gold text (`#8a6428` on cream) and plum-on-blush combinations.

## Phase 3 — Component refinements

- **Mobile header (implemented)**: reduced vertical padding, 36px wordmark cap, 40px utility targets; the bar now settles around 56px and compresses further on scroll.
- **Mobile navigation**: verify scroll lock, focus return, hierarchy and touch targets in `MobileNav`.
- **Trust strip**: move a compact, policy-accurate trust row directly under the hero or category band. Deferred to avoid duplicating admin-managed `WhyChooseUs` content.
- **Category browsing (implemented)**: the circular rail is now three columns on mobile with tighter gutters and smaller captions; desktop remains six across and the assets/hover treatment are unchanged.
- **Editorial/promotional sections**: tighten copy width, align CTAs, reduce competing buttons.
- **Budget/occasion**: ensure whole cards are clickable, improve price hierarchy.
- **Testimonials**: compact mobile layout, no invented content.
- **Footer (implemented)**: Shop by Category, Help and Policies collapse into accessible mobile accordions (44px toggles, `aria-expanded`/`aria-controls`, `inert` when collapsed, grid-row height transition, reduced-motion safe). Contact, brand, social, featured products and copyright stay visible; desktop columns are unchanged.

## Phase 4 — Responsive QA

Check 320 / 360 / 375 / 390 / 412 / 430 / 768 / 1024 / 1280 / 1440 / 1920 widths for overflow, clipping, tab-bar overlap, footer bottom padding and touch targets.

## Phase 5 — Verification

- `pnpm --filter web typecheck`, focused ESLint, and a production build.
- Browser check of homepage, category, product, cart, checkout entry, login and footer at mobile and desktop widths.
- Confirm protected areas unchanged via diff: product cards/grids, image loaders, wishlist actions, hero assets/links.
- Do not run real payment transactions; at most use test-mode flows.
