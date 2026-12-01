"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

type ScopeKind = "customer" | "product";
type ScopeOption = { id: string; label: string; detail?: string; variants?: { id: string; label: string }[] };
type Promotion = {
  _id: string;
  code: string;
  kind: "fixed" | "percentage";
  value: number;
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

const blank = (): Promotion => ({
  _id: "new", code: "", kind: "fixed", value: 0, maximumDiscountPaise: null,
  minimumSubtotalPaise: 0, status: "draft", startsAt: null, endsAt: null,
  customerIds: [], productIds: [], categoryIds: [], variantIds: [],
  maxUses: null, maxUsesPerCustomer: 1, discoverable: true,
});
const rupees = (paise: number | null | undefined) => paise == null ? "" : String(paise / 100);
const paise = (value: string) => Math.round(Number(value || 0) * 100);
const dateInput = (value: string | null) => value ? new Date(value).toISOString().slice(0, 16) : "";
const toDate = (value: string) => value ? new Date(value).toISOString() : null;
const ids = (value: string) => value.split(",").map((id) => id.trim()).filter(Boolean);

export default function PromotionsPage() {
  const [list, setList] = useState<Promotion[]>([]);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [scopeKind, setScopeKind] = useState<ScopeKind>("customer");
  const [scopeQuery, setScopeQuery] = useState("");
  const [scopeOptions, setScopeOptions] = useState<ScopeOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = async () => setList(await api.get<Promotion[]>("/api/admin/promotions"));
  useEffect(() => { void reload().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load promotions")); }, []);
  const update = (values: Partial<Promotion>) =>
    setEditing((current) => current ? { ...current, ...values } : current);
  const toggleId = (field: "customerIds" | "productIds" | "variantIds", id: string) => {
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
      const payload = {
        code: editing.code.trim().toUpperCase(), kind: editing.kind,
        value: editing.kind === "fixed" ? Math.round(editing.value) : editing.value,
        maximumDiscountPaise: editing.maximumDiscountPaise,
        minimumSubtotalPaise: editing.minimumSubtotalPaise,
        status: editing.status, startsAt: editing.startsAt, endsAt: editing.endsAt,
        customerIds: editing.customerIds, productIds: editing.productIds,
        categoryIds: editing.categoryIds, variantIds: editing.variantIds,
        maxUses: editing.maxUses, maxUsesPerCustomer: editing.maxUsesPerCustomer,
        discoverable: editing.discoverable,
      };
      await api.put(`/api/admin/promotions/${editing._id}`, payload);
      await reload();
      setEditing(null);
      setNotice("Promotion saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save promotion");
    } finally { setBusy(false); }
  };

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-semibold">Promotions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Set a public code or limit it to chosen customers, products and variants.</p></div>
      <Button onClick={() => { setEditing(blank()); setError(""); setNotice(""); }}>Create promotion</Button>
    </header>
    {error && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-md bg-primary/10 p-3 text-sm">{notice}</p>}
    {editing ? <section aria-label="Promotion editor" className="rounded-xl border bg-card p-4 md:p-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div><Label htmlFor="promo-code">Code</Label><Input id="promo-code" value={editing.code} maxLength={32}
          onChange={(event) => update({ code: event.target.value.toUpperCase() })} placeholder="WELCOME10" /></div>
        <div><Label htmlFor="promo-kind">Discount type</Label><select id="promo-kind" className="h-10 w-full rounded-md border bg-background px-3"
          value={editing.kind} onChange={(event) => update({ kind: event.target.value as Promotion["kind"], value: 0 })}>
          <option value="fixed">Fixed amount</option><option value="percentage">Percentage</option></select></div>
        <div><Label htmlFor="promo-value">{editing.kind === "fixed" ? "Discount (₹)" : "Discount (%)"}</Label>
          <Input id="promo-value" type="number" min="1" max={editing.kind === "percentage" ? "100" : undefined}
            value={editing.kind === "fixed" ? rupees(editing.value) : editing.value || ""}
            onChange={(event) => update({ value: editing.kind === "fixed" ? paise(event.target.value) : Number(event.target.value) })} /></div>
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
      <label className="mt-4 flex items-center gap-2 text-sm"><Checkbox checked={editing.discoverable}
        onCheckedChange={(value) => update({ discoverable: value === true })} /> Show eligible shoppers this code automatically</label>
      <div className="mt-6 space-y-3 border-t pt-5">
        <h2 className="font-medium">Who and what it applies to</h2>
        <p className="text-sm text-muted-foreground">Leave a scope empty for everyone or every product. Add both a customer and a product to require both.</p>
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
        <div><Label htmlFor="promo-categories">Category IDs (optional, comma separated)</Label>
          <Input id="promo-categories" value={editing.categoryIds.join(", ")}
            onChange={(event) => update({ categoryIds: ids(event.target.value) })} /></div>
      </div>
      <div className="mt-6 flex gap-2"><Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save promotion"}</Button>
        <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div>
    </section> : null}
    <section aria-label="Existing promotions" className="space-y-2">
      {list.map((promotion) => <div key={promotion._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div><strong>{promotion.code}</strong><p className="text-sm text-muted-foreground">
          {promotion.kind === "fixed" ? `₹${rupees(promotion.value)} off` : `${promotion.value}% off`} · {promotion.status} · {promotion.redeemed ?? 0} used
          {promotion.remaining != null ? ` · ${promotion.remaining} remaining` : ""}</p></div>
        <Button variant="outline" size="sm" onClick={() => { setEditing({ ...promotion }); setError(""); setNotice(""); }}>Edit</Button>
      </div>)}
      {list.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No promotions yet.</p>}
    </section>
  </main>;
}
