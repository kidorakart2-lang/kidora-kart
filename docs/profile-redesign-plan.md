# Profile Page Redesign Plan

Status: Draft for approval. Do not build until the user approves.

## Goal

Make the profile page easy on mobile. Separate three jobs clearly:

1. Profile (photo, name, gender)
2. Mobile number (sign-in number)
3. Delivery address (one saved address used at checkout)

Keep Orders and Settings. Keep all current backend rules.

## What is wrong now

File: `web/src/app/(sections)/Profile.tsx`

- One long Account form mixes photo, personal details, mobile number, and address.
- One Save button sits at the end of the address part. On mobile the user scrolls a lot.
- Three tab buttons stack full width on mobile and push the form down.
- The photo control appears twice: camera button on the header, and a second upload block in the form.
- Email is plain text inside the personal block. Its meaning is not clear.
- Mobile number sits inside Personal Information. It does not read as sign-in identity.
- The profile address form has no PIN lookup. Checkout fills area, city, and state from PIN. Profile does not.
- The header component `web/src/components/profile/ProfileHeader.tsx` exists but the page does not use it.

Facts from the backend:

- The user model stores one address object: `api/src/models/user.ts`.
- `updateProfile` in `api/src/controller/web/user.controller.ts` accepts name, gender, avatar, mobile, and address fields.
- The server ignores a mobile change when `verifiedPhone` exists. The current page already makes the field read-only in that case.
- Settings (`web/src/app/(sections)/SettingsSection.tsx`) already has "Link a WhatsApp number" for users without `verifiedPhone`.

## New mobile layout (first design)

Single column. One job on screen at a time.

1. Compact top card
   - Avatar (tap opens photo change in Profile section)
   - Name
   - Email below name, or mobile number when there is no email
   - Small "Verified" mark when the phone is verified

2. Menu list (full-width rows, min 52px high, icon + label + chevron)
   - Profile
   - Mobile number
   - Delivery address
   - My orders
   - Settings

3. Tap a row. That section opens full width.
   - Top-left "Back" link returns to the menu on mobile.
   - Browser back also works.
   - Deep links keep working: `?tab=profile|mobile|address|orders|settings`.
   - Old link `?tab=account` opens Profile. Old `orders` and `settings` links stay valid.

## Sections in detail

### 1. Profile

- Photo upload (one place only, in this section)
- Full name
- Gender select
- Email shown read-only with note: "Email comes from your sign-in."
- Own button: Save profile

### 2. Mobile number

- Current number shown large.
- If verified: "Verified" badge, number read-only, clear note that the sign-in number cannot be changed here (server already blocks it).
- If not verified: editable field (10 digits) + own button: Save mobile number.
- Keep the existing WhatsApp link flow from Settings available here for users without `verifiedPhone`: "Link a WhatsApp number".
- Inline success and error text in the section, plus the existing toast.

Decision needed from user: keep the verified number locked this round (recommended), or build a full change-number verification flow now (extra backend work).

### 3. Delivery address

- Title: "Delivery address". Note: "We fill this at checkout. You can still change it there."
- PIN code first. On a valid 6-digit PIN, fill area, city, and state using the same PIN lookup checkout uses (`web/src/lib/usePincodeLookup.ts`). User can still edit each field.
- Street address
- Area / locality
- City
- State (select, as today)
- Delivery instructions (optional)
- Own button: Save address
- Empty-state help text when no address is saved.

Note: the database stores one address. This plan keeps one saved address. A multi-address book would be separate backend work. Flag if the user wants that instead.

### 4. My orders

- Keep the existing `MyOrders` list as today, opened from the menu.

### 5. Settings

- Keep `SettingsSection` as today: security, forgot password, change password, verify email, sign out.

## Desktop layout

- Slim header card on top (avatar, name, email).
- Left sidebar menu with the same five items. Active item highlighted.
- Selected section in the right panel.
- Same section components as mobile. No duplicate forms.

## Save behaviour

- Three separate forms: Profile, Mobile number, Address.
- Each form sends only its own changed fields to the existing `PUT /api/website/user/update-profile` endpoint (FormData diff, as today). No backend change expected, except the optional verified-number change flow if the user asks for it.
- Avatar saves with the Profile form (keep current behaviour).
- Save button disabled while saving. Per-section success message.
- Validate on mobile: mobile 10 digits, PIN 6 digits.

## Style and usability rules

- Keep brand gold/plum tokens, cards, and `display-heading`.
- Touch targets at least 44px. Inputs at least 44px high.
- Input text 16px on mobile so phones do not zoom on focus.
- Sticky save bar at the bottom of each section on mobile, so Save is always reachable.
- Visible labels on every field. Do not use placeholder-only labels.

## Files to change (after approval)

- Rewrite `web/src/app/(sections)/Profile.tsx` into section components. Suggested new files under `web/src/components/profile/`:
  - reuse or replace `ProfileHeader.tsx` (currently unused)
  - `ProfileSection.tsx`, `MobileSection.tsx`, `AddressSection.tsx` (or keep sections inside `Profile.tsx` if smaller)
- Keep `SettingsSection.tsx` and `MyOrders` unchanged.
- No API change expected.

## Steps after approval

1. Build the five sections and mobile menu drill-in + desktop sidebar.
2. Add PIN autofill to the address section.
3. Separate the three save forms.
4. Run web typecheck and web build.
5. Test signed in at 390px and 1440px: open each section, save each form, reload and confirm values stay, test PIN autofill, test avatar change, test verified and non-verified mobile states.
6. Commit and push together with the pending batch (homepage sections, shop-by-price, testimonial, checkout label, PDP delivery-date fix).

## Decisions needed from the user

1. Mobile layout: menu drill-in (recommended) or one long page with section cards and jump links?
2. Verified mobile number: keep locked with a clear note this round (recommended), or build a change-number verification flow now?
3. Address: keep one saved address (matches database today), or plan a multi-address book as separate work?
