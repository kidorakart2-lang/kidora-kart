"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  ChevronRight,
  Home,
  MapPin,
  Package,
  Phone,
  Shield,
  Upload,
  User,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDispatch } from "react-redux";
import { useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getAuthToken } from "@/lib/cookies";
import { INDIAN_STATES } from "@/lib/utils";
import { setProfile } from "@/redux/features/auth";
import { useUserProfile, userKeys } from "@/lib/useProfile";
import { usePincodeLookup } from "@/lib/usePincodeLookup";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import LoadingOverlay from "@/components/comman/LoadingOverlay";
import GoogleLoginBtn from "@/components/comman/GoogleLoginBtn";
import WhatsAppSignIn from "@/components/comman/WhatsAppSignIn";
import SettingsSection from "./SettingsSection";
import MyOrders from "./MyOrder";
import type { UserDetails } from "@/types";

type SectionId = "menu" | "profile" | "mobile" | "address" | "orders" | "settings";

const SECTIONS = [
  { id: "profile", label: "Profile", desc: "Photo, name and gender", icon: User },
  { id: "mobile", label: "Mobile number", desc: "Your sign-in number", icon: Phone },
  { id: "address", label: "Delivery address", desc: "Saved address for checkout", icon: MapPin },
  { id: "orders", label: "My orders", desc: "Track orders and returns", icon: Package },
  { id: "settings", label: "Settings", desc: "Password and security", icon: Shield },
] as const;

type SectionLink = (typeof SECTIONS)[number]["id"];

const inputCls =
  "min-h-11 w-full rounded-lg border border-[var(--brand-gold)]/30 bg-white px-4 py-2.5 text-base text-[var(--brand-ink)] transition-colors focus:border-[var(--brand-gold)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-gold)]/30 sm:text-sm";
const labelCls = "block text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--brand-ink)]/65";

function sectionFromParam(tab: string | null): SectionId {
  if (tab === "account" || tab === "profile") return "profile";
  if (tab === "mobile" || tab === "address" || tab === "orders" || tab === "settings") return tab;
  return "menu";
}

export default function AccountPage() {
  const dispatch = useDispatch();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useSearchParams();

  const { data: profile, isLoading } = useUserProfile();

  // The URL is the single source for the open section, so browser back works
  // and no effect has to copy the tab into state.
  const section = sectionFromParam(params.get("tab"));
  const [loadedProfile, setLoadedProfile] = useState<UserDetails | null>(null);
  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [mobile, setMobile] = useState("");
  const [street, setStreet] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState<"profile" | "mobile" | "address" | null>(null);
  const [savedNote, setSavedNote] = useState("");
  const [showVerify, setShowVerify] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null!);
  const filledPinRef = useRef("");

  const lookup = usePincodeLookup(pincode);

  // Adjust form state during render when fresh profile data arrives. React
  // allows this and re-renders before paint, so no effect is needed.
  if (profile && profile !== loadedProfile) {
    setLoadedProfile(profile);
    setName(profile.name || "");
    setGender(profile.gender || "");
    setMobile(profile.mobile ? String(profile.mobile) : "");
    setStreet(profile.address?.street || "");
    setArea(profile.address?.area || "");
    setCity(profile.address?.city || "");
    setStateName(profile.address?.state || "");
    setPincode(profile.address?.pincode ? String(profile.address.pincode) : "");
    setInstructions(profile.address?.instructions || "");
  }

  useEffect(() => {
    if (profile) dispatch(setProfile(profile));
  }, [profile, dispatch]);

  useEffect(() => {
    if (!isLoading && !profile && !getAuthToken()) {
      router.push("/login?returnTo=/profile");
    }
  }, [isLoading, profile, router]);

  // Fill locality fields when the PIN changes to a new valid PIN.
  // Manual edits after the fill stay until the PIN itself changes again.
  useEffect(() => {
    const found = lookup.data;
    if (!found || found.pincode !== pincode || filledPinRef.current === found.pincode) return;
    filledPinRef.current = found.pincode;
    setArea(found.area);
    setCity(found.city);
    setStateName(found.state);
  }, [lookup.data, pincode]);

  function openSection(id: SectionLink) {
    setSavedNote("");
    router.replace(`/profile?tab=${id}`, { scroll: false });
  }

  function backToMenu() {
    router.replace("/profile", { scroll: false });
  }

  async function sendUpdate(
    which: "profile" | "mobile" | "address",
    fields: Record<string, string>,
    file?: File | null,
  ) {
    setSaving(which);
    setSavedNote("");
    const body = new FormData();
    if (file) body.append("avatar", file);
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    try {
      const response = await fetch("/api/website/user/update-profile", {
        method: "PUT",
        body,
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      if (response.status === 429) {
        toast.error("Too many requests. Please try again later.");
        return false;
      }
      const res = await response.json();
      if (!res._status) {
        toast.error(res._message || "Could not save. Please try again.");
        return false;
      }
      toast.success(res._message || "Saved");
      setSavedNote("Saved. Reload the page and your value stays.");
      await queryClient.invalidateQueries({ queryKey: userKeys.profile() });
      return true;
    } catch {
      toast.error("Could not save. Please try again.");
      return false;
    } finally {
      setSaving(null);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (name !== (profile?.name || "")) fields.name = name;
    if (gender && gender !== (profile?.gender || "")) fields.gender = gender;
    const ok = await sendUpdate("profile", fields, selectedFile);
    if (ok) {
      setPreviewImage(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function saveMobile(event: FormEvent) {
    event.preventDefault();
    const digits = mobile.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      toast.error("Enter a valid 10-digit mobile number.");
      return;
    }
    if (digits !== String(profile?.mobile || "")) {
      await sendUpdate("mobile", { mobile: digits });
    }
  }

  async function saveAddress(event: FormEvent) {
    event.preventDefault();
    if (pincode && !/^\d{6}$/.test(pincode)) {
      toast.error("Enter a valid 6-digit PIN code.");
      return;
    }
    const current = profile?.address;
    const fields: Record<string, string> = {};
    const pairs: Array<[string, string, unknown]> = [
      ["street", street, current?.street],
      ["area", area, current?.area],
      ["city", city, current?.city],
      ["state", stateName, current?.state],
      ["pincode", pincode, current?.pincode ? String(current.pincode) : ""],
      ["instructions", instructions, current?.instructions],
    ];
    for (const [key, value, saved] of pairs) {
      if (value !== (saved ?? "")) fields[key] = value;
    }
    if (Object.keys(fields).length === 0) {
      setSavedNote("No changes to save.");
      return;
    }
    await sendUpdate("address", fields);
  }

  function onImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setPreviewImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  function removeImage() {
    setPreviewImage(null);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <LoadingOverlay hidden={false} />
      </div>
    );
  }
  if (!profile) return null;

  // Keep the placeholder when the user has not picked a gender yet.
  const showGender = gender;
  const addressLine = [street, area, city, stateName, pincode].filter(Boolean).join(", ");
  const mobileVerified = Boolean(profile.verifiedPhone);

  function saveBar(which: "profile" | "mobile" | "address", label: string) {
    return (
      <div className="sticky bottom-0 -mx-5 border-t border-[var(--brand-gold)]/20 bg-white/95 px-5 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-0">
        <Button
          type="submit"
          disabled={saving !== null}
          className="btn-gold min-h-11 w-full px-7 text-[11px] uppercase tracking-[0.18em] disabled:opacity-60 sm:w-auto"
        >
          {saving === which ? "Saving..." : label}
        </Button>
        {savedNote && (
          <p role="status" className="mt-2 text-sm text-[var(--brand-ink)]/70">
            {savedNote}
          </p>
        )}
      </div>
    );
  }

  function backButton() {
    return (
      <button
        type="button"
        onClick={backToMenu}
        className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--brand-plum)] md:hidden"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to account menu
      </button>
    );
  }

  const profilePanel = (
    <form onSubmit={saveProfile} className="space-y-6">
      {backButton()}
      <div>
        <h2 className="display-heading text-xl">Profile</h2>
        <p className="mt-1 text-sm text-[var(--brand-ink)]/65">Your photo, name and gender.</p>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-full border border-[var(--brand-gold)]/50 bg-[var(--brand-cream)]">
          {previewImage ? (
            // Preview comes from the user's own file, so a plain img is correct here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewImage} alt="Profile preview" className="h-full w-full object-cover" />
          ) : profile.avatar ? (
            <Image src={profile.avatar} alt="" width={80} height={80} className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center text-xl text-[var(--brand-mauve)]">
              {(profile.name || "M").slice(0, 1).toUpperCase()}
            </span>
          )}
          {previewImage && (
            <button
              type="button"
              onClick={removeImage}
              aria-label="Remove new photo"
              className="absolute right-1 top-1 rounded-full bg-destructive p-1 text-white"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <div>
          <Input ref={fileInputRef} type="file" accept="image/*" onChange={onImageChange} className="hidden" id="avatar-upload" />
          <Label
            htmlFor="avatar-upload"
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[var(--brand-gold)]/45 px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-[var(--brand-ink)]/75"
          >
            <Upload size={15} aria-hidden="true" /> Change photo
          </Label>
          <p className="mt-1.5 text-[11px] text-[var(--brand-ink)]/60">JPG, PNG or GIF. Max 5MB.</p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="profile-name" className={labelCls}>Your name</Label>
        <Input
          id="profile-name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
          required
        />
      </div>

      <div className="space-y-2">
        <Label className={labelCls}>Gender</Label>
        <Select value={showGender} onValueChange={setGender}>
          <SelectTrigger className={cn(inputCls, "text-left")}>
            <SelectValue placeholder="Select gender" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="female">Female</SelectItem>
            <SelectItem value="male">Male</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg bg-[var(--brand-cream)]/70 p-4">
        <p className={labelCls}>Email</p>
        <p className="mt-1 text-sm text-[var(--brand-ink)]">{profile.email || "No email added"}</p>
      </div>

      {saveBar("profile", "Save profile")}
    </form>
  );

  const savedMobile = profile.mobile ? String(profile.mobile) : "";

  const mobilePanel = (
    <div className="space-y-6">
      {backButton()}
      <div>
        <h2 className="display-heading text-xl">Mobile number</h2>
        <p className="mt-1 text-sm text-[var(--brand-ink)]/65">
          One number for your account. This is also your WhatsApp sign-in number.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--brand-gold)]/30 bg-[var(--brand-cream)]/70 p-4">
        <p className="text-lg font-medium text-[var(--brand-ink)]">
          {savedMobile ? `+91 ${savedMobile}` : "No number saved yet"}
        </p>
        {mobileVerified ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--brand-gold)]/40 bg-white px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--brand-plum)]">
            <BadgeCheck size={12} aria-hidden="true" /> Verified
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full border border-[var(--brand-mauve)]/40 bg-white px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--brand-mauve)]">
            Not verified yet
          </span>
        )}
      </div>

      {mobileVerified ? (
        <p className="text-sm text-[var(--brand-ink)]/70">
          This verified number is locked here. It protects your sign-in. Contact support if you need a new number.
        </p>
      ) : (
        <>
          <form onSubmit={saveMobile} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="mobile-number" className={labelCls}>Mobile number</Label>
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="text-sm text-[var(--brand-ink)]/60">+91</span>
                <Input
                  id="mobile-number"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="Enter mobile number"
                  className={inputCls}
                />
              </div>
              <p className="text-[12px] text-[var(--brand-ink)]/60">
                You can save a number without a code. Verify it later to use it for sign-in.
              </p>
            </div>
            {saveBar("mobile", "Save mobile number")}
          </form>

          <div className="space-y-3 rounded-lg border border-[var(--brand-gold)]/25 p-4">
            <div>
              <p className="font-medium text-[var(--brand-ink)]">Verify this number</p>
              <p className="mt-1 text-sm text-[var(--brand-ink)]/65">
                {savedMobile
                  ? `We will send a one-time code on WhatsApp to +91 ${savedMobile}.`
                  : "Save a number first, then verify it."}
              </p>
            </div>
            {savedMobile && !showVerify && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowVerify(true)}
                className="min-h-11 w-full rounded-full border-[var(--brand-gold)]/45 text-[11px] uppercase tracking-[0.16em] text-[var(--brand-plum)] sm:w-auto sm:px-6"
              >
                Verify now
              </Button>
            )}
            {savedMobile && showVerify && (
              <WhatsAppSignIn
                key={savedMobile}
                purpose="link"
                initialPhone={savedMobile}
                onComplete={() => {
                  setShowVerify(false);
                  setSavedNote("Number verified.");
                  toast.success("Mobile number verified");
                  void queryClient.invalidateQueries({ queryKey: userKeys.profile() });
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );

  const addressPanel = (
    <form onSubmit={saveAddress} className="space-y-5">
      {backButton()}
      <div>
        <h2 className="display-heading text-xl">Delivery address</h2>
        <p className="mt-1 text-sm text-[var(--brand-ink)]/65">
          We fill this address at checkout. You can still change it there.
        </p>
      </div>

      {addressLine ? (
        <p className="rounded-lg bg-[var(--brand-cream)]/70 p-4 text-sm text-[var(--brand-ink)]/80">
          Saved address: {addressLine}
        </p>
      ) : (
        <p className="rounded-lg bg-[var(--brand-cream)]/70 p-4 text-sm text-[var(--brand-ink)]/70">
          No saved address yet. Add one below and checkout will fill it for you.
        </p>
      )}

      <div className="space-y-2">
        <Label htmlFor="addr-pincode" className={labelCls}>PIN code</Label>
        <Input
          id="addr-pincode"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="Enter PIN code"
          className={inputCls}
        />
        {lookup.isFetching && <p className="text-[12px] text-[var(--brand-ink)]/60">Looking up this PIN code...</p>}
        {lookup.data && <p className="text-[12px] text-[var(--brand-ink)]/60">Area, city and state filled from PIN. You can edit them.</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="addr-street" className={labelCls}>Street address</Label>
        <Input id="addr-street" autoComplete="street-address" value={street} onChange={(e) => setStreet(e.target.value)} placeholder="House or flat number and street" className={inputCls} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="addr-area" className={labelCls}>Area / locality</Label>
          <Input id="addr-area" autoComplete="address-level2" value={area} onChange={(e) => setArea(e.target.value)} placeholder="Area or locality" className={inputCls} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="addr-city" className={labelCls}>City</Label>
          <Input id="addr-city" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className={inputCls} />
        </div>
      </div>

      <div className="space-y-2">
        <Label className={labelCls}>State</Label>
        <Select value={stateName || undefined} onValueChange={setStateName}>
          <SelectTrigger className={cn(inputCls, "text-left")}>
            <SelectValue placeholder="Select state" />
          </SelectTrigger>
          <SelectContent>
            {INDIAN_STATES.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="addr-notes" className={labelCls}>Delivery instructions (optional)</Label>
        <Textarea
          id="addr-notes"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="Add any special delivery instructions"
          rows={3}
          className={cn(inputCls, "resize-none")}
        />
      </div>

      {saveBar("address", "Save address")}
    </form>
  );

  const ordersPanel = (
    <div>
      {backButton()}
      <h2 className="display-heading mb-5 text-xl md:hidden">My orders</h2>
      <MyOrders />
    </div>
  );

  const settingsPanel = (
    <div>
      {backButton()}
      <p className="eyebrow mb-1.5 text-[10px]"><span className="mr-1.5">✦</span>Account</p>
      <h2 className="display-heading mb-6 text-xl">Account settings</h2>
      <SettingsSection data={profile as UserDetails} />
    </div>
  );

  const panels: Record<Exclude<SectionId, "menu">, React.ReactNode> = {
    profile: profilePanel,
    mobile: mobilePanel,
    address: addressPanel,
    orders: ordersPanel,
    settings: settingsPanel,
  };

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto w-full max-w-6xl px-3 py-5 sm:px-6 md:py-12">
        <div className="mb-5 flex items-center gap-4 rounded-xl border border-[var(--brand-gold)]/25 bg-white p-4 sm:p-6">
          <Avatar className="size-14 shrink-0 border border-[var(--brand-gold)]/40 sm:size-16">
            {profile.avatar && (
              <Image src={profile.avatar} alt="" width={64} height={64} className="h-full w-full object-cover" />
            )}
            <AvatarFallback className="bg-[var(--brand-cream)] text-[var(--brand-mauve)]">
              {(profile.name || "M").slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-1 text-[10px]"><span className="mr-1.5">✦</span>Member profile</p>
            <h1 className="display-heading truncate text-xl sm:text-2xl">{profile.name || "My account"}</h1>
            <p className="truncate text-[12.5px] text-[var(--brand-ink)]/65">
              {profile.email || (mobile ? `+91 ${mobile}` : "")}
              {mobileVerified && <span className="ml-2 font-medium text-[var(--brand-plum)]">Mobile verified</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openSection("profile")}
            aria-label="Change profile photo"
            className="shrink-0 rounded-full border border-[var(--brand-gold)]/40 bg-[var(--brand-plum)] p-2.5 text-[var(--brand-cream)]"
          >
            <Camera size={15} aria-hidden="true" />
          </button>
        </div>

        {mobileVerified && !profile.email && (
          <aside className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--brand-gold)]/30 bg-[var(--brand-cream)] p-5">
            <div>
              <h2 className="display-heading text-lg">Add your Gmail to secure your account</h2>
              <p className="mt-1 text-sm text-muted-foreground">Use Google to sign in if you lose access to WhatsApp.</p>
            </div>
            <div className="w-full sm:w-auto"><GoogleLoginBtn mode="link" /></div>
          </aside>
        )}

        <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)] md:gap-8">
          <nav aria-label="Account" className="hidden md:block">
            <div className="space-y-1.5">
              {SECTIONS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id || (section === "menu" && item.id === "profile");
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSection(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-3 rounded-full px-4 py-3 text-left text-[11px] uppercase tracking-[0.14em] transition-colors",
                      active
                        ? "bg-[var(--brand-plum)] text-[var(--brand-cream)]"
                        : "text-[var(--brand-ink)]/70 hover:bg-[var(--brand-cream)]",
                    )}
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="min-w-0">
            {section === "menu" && (
              <nav aria-label="Account sections" className="overflow-hidden rounded-xl border border-[var(--brand-gold)]/25 bg-white md:hidden">
                {SECTIONS.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openSection(item.id)}
                      className={cn(
                        "flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-3 text-left",
                        index > 0 && "border-t border-[var(--brand-gold)]/20",
                      )}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-[var(--brand-gold)]/35 bg-[var(--brand-cream)] text-[var(--brand-plum)]">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium text-[var(--brand-ink)]">{item.label}</span>
                        <span className="block truncate text-[12px] text-[var(--brand-ink)]/60">{item.desc}</span>
                      </span>
                      <ChevronRight size={18} className="shrink-0 text-[var(--brand-ink)]/45" aria-hidden="true" />
                    </button>
                  );
                })}
                <div className="flex items-center gap-2 border-t border-[var(--brand-gold)]/20 bg-[var(--brand-cream)]/60 px-4 py-3 text-[12px] text-[var(--brand-ink)]/65">
                  <Home size={14} aria-hidden="true" />
                  {addressLine ? `Delivery address: ${addressLine}` : "No delivery address saved yet."}
                </div>
              </nav>
            )}
            {/* On desktop the menu is not shown, so open the Profile panel by default. */}
            <section
              className={cn(
                "rounded-xl border border-[var(--brand-gold)]/25 bg-white p-5 sm:p-8",
                section === "menu" && "hidden md:block",
              )}
              aria-label={SECTIONS.find((s) => s.id === (section === "menu" ? "profile" : section))?.label}
            >
              {panels[section === "menu" ? "profile" : section]}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
