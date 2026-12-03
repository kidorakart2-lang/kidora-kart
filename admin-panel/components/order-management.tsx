"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { OrderData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const ADDRESS_FIELDS = [
  ["fullName", "Customer name"], ["phone", "Phone"], ["email", "Receipt email"],
  ["street", "House / street"], ["area", "Area / locality"], ["city", "City"],
  ["state", "State"], ["pincode", "PIN code"], ["landmark", "Landmark"], ["instructions", "Delivery instructions"],
] as const;

export default function OrderManagement({ order, onUpdated }: { order: OrderData; onUpdated: (order: OrderData) => void }) {
  const [address, setAddress] = useState(order.shippingAddress ?? {});
  const [note, setNote] = useState(order.notes?.internal ?? "");
  const [carrier, setCarrier] = useState(order.shipping?.carrier ?? "");
  const [trackingNumber, setTrackingNumber] = useState(order.shipping?.trackingNumber ?? "");
  const [trackingUrl, setTrackingUrl] = useState(order.shipping?.trackingUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const update = async (data: Record<string, unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const updated = await api.patch<OrderData>(`/api/admin/orders/manage/${encodeURIComponent(order.orderId)}`, data);
      onUpdated(updated);
      setNotice("Order updated");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Order update failed"); }
    finally { setBusy(false); }
  };
  const editableAddress = ["pending", "confirmed", "processing", "cod-advance"].includes(order.status) && !order.shipping?.shiprocketShipmentId;
  const paid = ["completed", "cod-advance"].includes(order.payment?.status ?? "");

  return <section aria-label="Order management" className="space-y-4 rounded-lg border p-4">
    <h3 className="font-medium">Manage order</h3>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      {order.status === "confirmed" && paid && <Button disabled={busy} onClick={() => void update({ action: "processing" })}>Start processing</Button>}
      {order.status === "processing" && paid && <Button disabled={busy} onClick={() => void update({ action: "shipped" })}>Mark shipped</Button>}
      {order.status === "shipped" && <Button disabled={busy} onClick={() => void update({ action: "out_for_delivery" })}>Out for delivery</Button>}
      {["shipped", "out_for_delivery"].includes(order.status) && <Button disabled={busy} onClick={() => { if (window.confirm("Confirm that this order was delivered? COD collection is recorded separately.")) void update({ action: "delivered" }); }}>Mark delivered</Button>}
      {order.status === "delivered" && <Button variant="outline" disabled={busy} onClick={() => { if (window.confirm("Record this order as returned? Refunds and stock reconciliation are handled separately.")) void update({ action: "returned" }); }}>Record return</Button>}
    </div>
    {editableAddress && <details className="border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">Edit delivery details</summary>
      <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void update({ action: "details", shippingAddress: address }); }}>
        {ADDRESS_FIELDS.map(([key, label]) => <div key={key}>
          <Label htmlFor={`order-address-${key}`}>{label}</Label>
          <Input id={`order-address-${key}`} value={address[key] ?? ""}
            type={key === "email" ? "email" : "text"} maxLength={key === "pincode" ? 6 : 200}
            required={!["email", "landmark", "instructions"].includes(key)}
            onChange={(event) => setAddress((previous) => ({ ...previous, [key]: event.target.value }))} />
        </div>)}
        <Button disabled={busy} type="submit" className="sm:col-span-2">Save delivery details</Button>
      </form>
    </details>}
    {order.shipping?.manual && ["shipped", "out_for_delivery", "delivered"].includes(order.status) && <details className="border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">Correct tracking details</summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void update({ action: "tracking", carrier, trackingNumber, trackingUrl }); }}>
        <div><Label htmlFor="edit-order-carrier">Courier</Label><Input id="edit-order-carrier" required value={carrier} onChange={(event) => setCarrier(event.target.value)} /></div>
        <div><Label htmlFor="edit-order-awb">Tracking number</Label><Input id="edit-order-awb" required value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} /></div>
        <div><Label htmlFor="edit-order-url">Tracking URL</Label><Input id="edit-order-url" type="url" value={trackingUrl} onChange={(event) => setTrackingUrl(event.target.value)} /></div>
        <Button disabled={busy} type="submit">Save tracking details</Button>
      </form>
    </details>}
    <form className="space-y-2 border-t pt-3" onSubmit={(event) => { event.preventDefault(); void update({ action: "note", note }); }}>
      <Label htmlFor="order-internal-note">Internal note</Label>
      <Textarea id="order-internal-note" required maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
      <Button variant="outline" disabled={busy || !note.trim()} type="submit">Save note</Button>
    </form>
  </section>;
}
