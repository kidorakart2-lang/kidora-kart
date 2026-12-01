"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OrderData } from "@/lib/types";

export default function ManualFulfillment({ order, onUpdated }: { order: OrderData; onUpdated: () => void }) {
  const [carrier, setCarrier] = useState(order.shipping?.carrier ?? "");
  const [trackingNumber, setTrackingNumber] = useState(order.shipping?.trackingNumber ?? "");
  const [trackingUrl, setTrackingUrl] = useState(order.shipping?.trackingUrl ?? "");
  const [shiprocketOrderId, setShiprocketOrderId] = useState("");
  const [fulfillmentCost, setFulfillmentCost] = useState("");
  const [collectionReference, setCollectionReference] = useState("");
  const [remittanceReference, setRemittanceReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const due = order.pricing?.dueOnDeliveryPaise ?? 0;
  const cod = order.payment?.collectionMethod === "cod" && due > 0;

  const submit = async (path: string, body: Record<string, unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await api.post(`/api/admin/orders/manual/${path}`, { orderId: order.orderId, ...body });
      setNotice("Order record updated");
      onUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update order");
    } finally { setBusy(false); }
  };

  return <section className="space-y-4 rounded-lg border p-4" aria-label="Manual fulfillment">
    <h3 className="font-medium">Manual fulfillment</h3>
    <p className="text-sm text-muted-foreground">Create the shipment in Shiprocket yourself, then record the courier and tracking details here.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {["confirmed", "processing"].includes(order.status) && <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor="manual-carrier">Courier</Label><Input id="manual-carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)} placeholder="Delhivery" /></div>
      <div><Label htmlFor="manual-tracking">Tracking number</Label><Input id="manual-tracking" value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} /></div>
      <div><Label htmlFor="manual-url">Tracking URL (optional)</Label><Input id="manual-url" type="url" value={trackingUrl} onChange={(event) => setTrackingUrl(event.target.value)} placeholder="https://" /></div>
      <div><Label htmlFor="manual-shiprocket-id">Shiprocket order ID (optional)</Label><Input id="manual-shiprocket-id" type="number" min="1" value={shiprocketOrderId} onChange={(event) => setShiprocketOrderId(event.target.value)} /></div>
      <div><Label htmlFor="manual-cost">Fulfillment cost (₹, optional)</Label><Input id="manual-cost" type="number" min="0" step="0.01" value={fulfillmentCost} onChange={(event) => setFulfillmentCost(event.target.value)} /></div>
      <div className="flex items-end"><Button disabled={busy || !carrier.trim() || !trackingNumber.trim()} onClick={() => void submit("shipment", {
        carrier: carrier.trim(), trackingNumber: trackingNumber.trim(),
        ...(trackingUrl.trim() ? { trackingUrl: trackingUrl.trim() } : {}),
        ...(shiprocketOrderId ? { shiprocketOrderId: Number(shiprocketOrderId) } : {}),
        ...(fulfillmentCost ? { fulfillmentCostPaise: Math.round(Number(fulfillmentCost) * 100) } : {}),
      })}>Record shipment</Button></div>
    </div>}
    {cod && <div className="space-y-3 border-t pt-4">
      <p className="text-sm">COD balance: <strong>₹{(due / 100).toFixed(2)}</strong> due on delivery.</p>
      {order.payment?.codCollectedAt
        ? <p className="text-sm">Collected {new Date(order.payment.codCollectedAt).toLocaleString("en-IN")}{order.payment.codCollectionReference ? ` · ${order.payment.codCollectionReference}` : ""}</p>
        : ["shipped", "delivered"].includes(order.status) && <>
          <div><Label htmlFor="cod-reference">Collection reference (optional)</Label><Input id="cod-reference" value={collectionReference}
            onChange={(event) => setCollectionReference(event.target.value)} placeholder="Cash receipt or courier reference" /></div>
          <Button disabled={busy} onClick={() => void submit("collect-cod", { amountPaise: due,
            ...(collectionReference.trim() ? { reference: collectionReference.trim() } : {}) })}>Record ₹{(due / 100).toFixed(2)} collected</Button>
        </>}
      {order.payment?.codCollectedAt && !order.payment.codRemittedAt && <>
        <div><Label htmlFor="cod-remittance">Remittance reference</Label><Input id="cod-remittance" value={remittanceReference}
          onChange={(event) => setRemittanceReference(event.target.value)} /></div>
        <Button variant="outline" disabled={busy || remittanceReference.trim().length < 3}
          onClick={() => void submit("remit-cod", { reference: remittanceReference.trim() })}>Record remittance</Button>
      </>}
      {order.payment?.codRemittedAt && <p className="text-sm">Remitted {new Date(order.payment.codRemittedAt).toLocaleString("en-IN")}</p>}
    </div>}
  </section>;
}
