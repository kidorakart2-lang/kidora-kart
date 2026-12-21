"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

type ScopeKind = "customer" | "product";
type ScopeOption = { id: string; label: string; detail?: string; variants?: { id: string; label: string }[] };
type PromotionKind = "fixed" | "percentage" | "first_order" | "buy_x_get_y" | "bundle";
type Promotion = {
  _id: string;
  code: string;
  title?: string;
  kind: PromotionKind;
  value: number;
  buyQuantity?: number | null;
  freeQuantity?: number | null;
  bundlePricePaise?: number | null;
  maximumDiscountPaise: number | null;
  minimumSubtotalPaise: number;
  status: "draft" | "active" | "paused" | "archived";
  startsAt: string | null;
  endsAt: string | null;
  customerIds: string[];
  productIds: string[];
  categoryIds: string[];
  variantIds: string[];
  maxUses: number | null;
  maxUsesPerCustomer: number | null;
  discoverable: boolean;
  redeemed?: number;
  reserved?: number;
  remaining?: number | null;
};
type CategoryOption = { _id: string; name: string };

const AUTOMATIC: PromotionKind[] = ["first_order", "buy_x_get_y", "bundle"];
const isAutomatic = (kind: PromotionKind) => AUTOMATIC.includes(kind);
const KIND_LABELS: Record<PromotionKind, string> = {
  fixed: "Fixed amount code",
  percentage: "Percent code",
  first_order: "First order discount (%)",
  buy_x_get_y: "Buy X, get Y free",
  bundle: "Any N pieces for a fixed price",
};

const blank = (): Promotion => ({
  _id: "new", code: "", title: "", kind: "percentage", value: 10,
  buyQuantity: 2, freeQuantity: 1, bundlePricePaise: null,
  maximumDiscountPaise: null, minimumSubtotalPaise: 0, status: "active",
  startsAt: null, endsAt: null, customerIds: [], productIds: [], categoryIds: [], variantIds: [],
  maxUses: null, maxUsesPerCustomer: 1, discoverable: true,
});
const rupees = (paise: number | null | undefined) => paise == null ? "" : String(paise / 100);
const paise = (value: string) => Math.round(Number(value || 0) * 100);
const dateInput = (value: string | null) => value ? new Date(value).toISOString().slice(0, 16) : "";
const toDate = (value: string) => value ? new Date(value).toISOString() : null;

function describe(promotion: Promotion) {
  if (promotion.kind === "first_order") return `${promotion.value}% off the first order`;
  if (promotion.kind === "buy_x_get_y") return `Buy ${promotion.buyQuantity}, get ${promotion.freeQuantity} free`;
  if (promotion.kind === "bundle") return `${promotion.buyQuantity} pieces for ₹${rupees(promotion.bundlePricePaise)}`;
  if (promotion.kind === "percentage") return `${promotion.value}% off`;
  return `₹${rupees(promotion.value)} off`;
}

export default function PromotionsPage() {
  const [list, setList] = useState<Promotion[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [scopeKind, setScopeKind] = useState<ScopeKind>("customer");
  const [scopeQuery, setScopeQuery] = useState("");
  const [scopeOptions, setScopeOptions] = useState<ScopeOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = async () => setList(await api.get<Promotion[]>("/api/admin/promotions"));
  useEffect(() => {
    void reload().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load promotions"));
    api.post<CategoryOption[]>("/api/admin/category/view", {})
      .then((rows) => setCategories(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, []);
  const update = (values: Partial<Promotion>) =>
    setEditing((current) => current ? { ...current, ...values } : current);
  const toggleId = (field: "customerIds" | "productIds" | "variantIds" | "categoryIds", id: string) => {
    if (!editing) return;
    update({ [field]: editing[field].includes(id)
      ? editing[field].filter((value) => value !== id) : [...editing[field], id] });
  };
  const searchScope = async () => {
    if (scopeQuery.trim().length < 2) return setScopeOptions([]);
    try {
      const query = new URLSearchParams({ kind: scopeKind, q: scopeQuery.trim() });
      setScopeOptions(await api.get<ScopeOption[]>(`/api/admin/promotions/scope?${query}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search failed");
    }
  };
  const save = async () => {
    if (!editing) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const automatic = isAutomatic(editing.kind);
      const payload = {
        code: automatic ? undefined : editing.code.trim().toUpperCase(),
        title: editing.title?.trim() ?? "",
        kind: editing.kind,
        value: editing.kind === "fixed" ? Math.round(editing.value)
          : editing.kind === "bundle" || editing.kind === "buy_x_get_y" ? 0 : Number(editing.value),
        buyQuantity: editing.kind === "buy_x_get_y" || editing.kind === "bundle" ? Number(editing.buyQuantity) : null,
        freeQuantity: editing.kind === "buy_x_get_y" ? Number(editing.freeQuantity) : null,
        bundlePricePaise: editing.kind === "bundle" ? editing.bundlePricePaise : null,
        maximumDiscountPaise: editing.maximumDiscountPaise,
        minimumSubtotalPaise: editing.minimumSubtotalPaise,
        status: editing.status, startsAt: editing.startsAt, endsAt: editing.endsAt,
        customerIds: editing.customerIds, productIds: editing.productIds,
        categoryIds: editing.categoryIds, variantIds: editing.variantIds,
        maxUses: editing.maxUses, maxUsesPerCustomer: editing.maxUsesPerCustomer,
        discoverable: automatic ? true : editing.discoverable,
      };
      await api.put(`/api/admin/promotions/${editing._id}`, payload);
      await reload();
      setEditing(null);
      setNotice("Promotion saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save promotion");
    } finally { setBusy(false); }
  };

  const automatic = editing ? isAutomatic(editing.kind) : false;

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-semibold">Promotions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Create typed codes, first-order discounts and category offers. Automatic offers apply without a code.</p></div>
      <Button onClick={() => { setEditing(blank()); setError(""); setNotice(""); }}>Create promotion</Button>
    </header>
    {error && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-md bg-primary/10 p-3 text-sm">{notice}</p>}
    {editing ? <section aria-label="Promotion editor" className="rounded-xl border bg-card p-4 md:p-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div><Label htmlFor="promo-kind">Offer type</Label>
          <select id="promo-kind" className="h-10 w-full rounded-md border bg-background px-3"
            value={editing.kind}
            onChange={(event) => update({ kind: event.target.value as PromotionKind })}>
            {(Object.keys(KIND_LABELS) as PromotionKind[]).map((kind) =>
              <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
          </select></div>
        {!automatic && <div><Label htmlFor="promo-code">Code</Label><Input id="promo-code" value={editing.code} maxLength={32}
          onChange={(event) => update({ code: event.target.value.toUpperCase() })} placeholder="WELCOME10" /></div>}
        <div><Label htmlFor="promo-title">Label shown to shoppers (optional)</Label>
          <Input id="promo-title" value={editing.title ?? ""} maxLength={80}
            onChange={(event) => update({ title: event.target.value })}
            placeholder={editing.kind === "first_order" ? "First order: 10% off" : "Leave blank to use the default text"} /></div>
        {(editing.kind === "fixed" || editing.kind === "percentage" || editing.kind === "first_order") && (
          <div><Label htmlFor="promo-value">{editing.kind === "fixed" ? "Discount (₹)" : "Discount (%)"}</Label>
            <Input id="promo-value" type="number" min="1" max={editing.kind === "percentage" || editing.kind === "first_order" ? "100" : undefined}
              value={editing.kind === "fixed" ? rupees(editing.value) : editing.value || ""}
              onChange={(event) => update({ value: editing.kind === "fixed" ? paise(event.target.value) : Number(event.target.value) })} /></div>
        )}
        {editing.kind === "buy_x_get_y" && <>
          <div><Label htmlFor="promo-buy">Buy (pieces)</Label><Input id="promo-buy" type="number" min="1"
            value={editing.buyQuantity ?? ""} onChange={(event) => update({ buyQuantity: Number(event.target.value) })} /></div>
          <div><Label htmlFor="promo-free">Get free (pieces)</Label><Input id="promo-free" type="number" min="1"
            value={editing.freeQuantity ?? ""} onChange={(event) => update({ freeQuantity: Number(event.target.value) })} /></div>
        </>}
        {editing.kind === "bundle" && <>
          <div><Label htmlFor="promo-pieces">Pieces in the bundle</Label><Input id="promo-pieces" type="number" min="1"
            value={editing.buyQuantity ?? ""} onChange={(event) => update({ buyQuantity: Number(event.target.value) })} /></div>
          <div><Label htmlFor="promo-bundle-price">Bundle price (₹)</Label><Input id="promo-bundle-price" type="number" min="1"
            value={rupees(editing.bundlePricePaise)}
            onChange={(event) => update({ bundlePricePaise: event.target.value ? paise(event.target.value) : null })} /></div>
        </>}
        <div><Label htmlFor="promo-minimum">Minimum matching subtotal (₹)</Label><Input id="promo-minimum" type="number" min="0"
          value={rupees(editing.minimumSubtotalPaise)} onChange={(event) => update({ minimumSubtotalPaise: paise(event.target.value) })} /></div>
        <div><Label htmlFor="promo-cap">Maximum discount (₹, optional)</Label><Input id="promo-cap" type="number" min="0"
          value={rupees(editing.maximumDiscountPaise)} onChange={(event) => update({ maximumDiscountPaise: event.target.value ? paise(event.target.value) : null })} /></div>
        <div><Label htmlFor="promo-status">Status</Label><select id="promo-status" className="h-10 w-full rounded-md border bg-background px-3"
          value={editing.status} onChange={(event) => update({ status: event.target.value as Promotion["status"] })}>
          <option value="draft">Draft</option><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select></div>
        <div><Label htmlFor="promo-start">Starts</Label><Input id="promo-start" type="datetime-local" value={dateInput(editing.startsAt)}
          onChange={(event) => update({ startsAt: toDate(event.target.value) })} /></div>
        <div><Label htmlFor="promo-end">Ends</Label><Input id="promo-end" type="datetime-local" value={dateInput(editing.endsAt)}
          onChange={(event) => update({ endsAt: toDate(event.target.value) })} /></div>
        <div><Label htmlFor="promo-uses">Total uses (blank is unlimited)</Label><Input id="promo-uses" type="number" min="1"
          value={editing.maxUses ?? ""} onChange={(event) => update({ maxUses: event.target.value ? Number(event.target.value) : null })} /></div>
        <div><Label htmlFor="promo-user-uses">Uses per customer</Label><Input id="promo-user-uses" type="number" min="1"
          value={editing.maxUsesPerCustomer ?? ""} onChange={(event) => update({ maxUsesPerCustomer: event.target.value ? Number(event.target.value) : null })} /></div>
      </div>
      {automatic ? <p className="mt-3 text-sm text-muted-foreground">No code needed. This offer applies by itself when the cart matches.</p> : (
        <label className="mt-4 flex items-center gap-2 text-sm"><Checkbox checked={editing.discoverable}
          onCheckedChange={(value) => update({ discoverable: value === true })} /> Apply this code automatically when eligible</label>
      )}
      <div className="mt-6 space-y-3 border-t pt-5">
        <h2 className="font-medium">Who and what it applies to</h2>
        <p className="text-sm text-muted-foreground">
          {editing.kind === "buy_x_get_y" || editing.kind === "bundle"
            ? "Pick the categories this quantity offer applies to. Leave empty to apply to the whole cart."
            : "Leave a scope empty for everyone or every product. Add both a customer and a product to require both."}
        </p>
        {(editing.kind === "buy_x_get_y" || editing.kind === "bundle" || editing.kind === "percentage" || editing.kind === "fixed" || editing.kind === "first_order") && (
          <div className="space-y-2">
            <Label>Categories</Label>
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
              {categories.map((category) => (
                <label key={category._id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={editing.categoryIds.includes(category._id)}
                    onCheckedChange={() => toggleId("categoryIds", category._id)} />
                  {category.name}
                </label>
              ))}
              {categories.length === 0 && <p className="text-xs text-muted-foreground">No categories loaded.</p>}
            </div>
            <p className="text-xs text-muted-foreground">Selected: {editing.categoryIds.length} categories.</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <select aria-label="Search scope type" className="h-10 rounded-md border bg-background px-3" value={scopeKind}
            onChange={(event) => { setScopeKind(event.target.value as ScopeKind); setScopeOptions([]); }}>
            <option value="customer">Customer</option><option value="product">Product</option></select>
          <Input aria-label="Search customers or products" className="max-w-sm" value={scopeQuery}
            onChange={(event) => setScopeQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void searchScope(); }}
            placeholder="Search name, email, phone or product" />
          <Button type="button" variant="outline" onClick={() => void searchScope()}>Search</Button>
        </div>
        {scopeOptions.length > 0 && <div className="grid gap-2 sm:grid-cols-2">
          {scopeOptions.map((option) => <div key={option.id} className="rounded-md border p-2 text-sm">
            <label className="flex items-center gap-2"><Checkbox
              checked={editing[scopeKind === "customer" ? "customerIds" : "productIds"].includes(option.id)}
              onCheckedChange={() => toggleId(scopeKind === "customer" ? "customerIds" : "productIds", option.id)} />
              <span>{option.label}<small className="ml-2 text-muted-foreground">{option.detail}</small></span></label>
            {scopeKind === "product" && option.variants?.map((variant) =>
              <label key={variant.id} className="ml-6 mt-2 flex items-center gap-2"><Checkbox checked={editing.variantIds.includes(variant.id)}
                onCheckedChange={() => toggleId("variantIds", variant.id)} />{variant.label}</label>)}
          </div>)}
        </div>}
        <p className="text-xs text-muted-foreground">Selected: {editing.customerIds.length} customers, {editing.productIds.length} products, {editing.variantIds.length} variants.</p>
      </div>
      <div className="mt-6 flex gap-2"><Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save promotion"}</Button>
        <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div>
    </section> : null}
    <section aria-label="Existing promotions" className="space-y-2">
      {list.map((promotion) => <div key={promotion._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div><strong>{promotion.title?.trim() || promotion.code}</strong>
          <p className="text-sm text-muted-foreground">
            {describe(promotion)} · {promotion.status} · {promotion.redeemed ?? 0} used
            {promotion.remaining != null ? ` · ${promotion.remaining} remaining` : ""}
            {isAutomatic(promotion.kind) ? " · automatic" : ` · code ${promotion.code}`}
          </p></div>
        <Button variant="outline" size="sm" onClick={() => { setEditing({ ...promotion, kind: promotion.kind as PromotionKind }); setError(""); setNotice(""); }}>Edit</Button>
      </div>)}
      {list.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No promotions yet.</p>}
    </section>
  </main>;
}
