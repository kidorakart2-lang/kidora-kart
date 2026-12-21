import type { Request, Response } from "express";
import StoreSettings, { SETTINGS_ID, DEFAULT_MARQUEE_ITEMS } from "../../models/storeSettings.js";
import { logger } from "../../lib/logger.js";

function marqueeView(settings: { marquee?: { enabled?: boolean; items?: string[] } | null } | null) {
  const m = settings?.marquee;
  return {
    enabled: m?.enabled ?? true,
    items: m?.items?.length ? m.items : [...DEFAULT_MARQUEE_ITEMS],
  };
}

function parseMarquee(body: unknown) {
  const raw = (body ?? {}) as { enabled?: unknown; items?: unknown };
  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") return { error: "Marquee switch must be true or false" };
  if (raw.items !== undefined && !Array.isArray(raw.items)) return { error: "Marquee lines must be a list" };
  const items = Array.isArray(raw.items)
    ? raw.items.map((line) => String(line ?? "").trim()).filter(Boolean).slice(0, 12).map((line) => line.slice(0, 120))
    : undefined;
  return { enabled: raw.enabled as boolean | undefined, items };
}

export const getSettings = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const settings = await StoreSettings.findById(SETTINGS_ID).lean();
    res.status(200).json({
      _status: true,
      _message: "Settings retrieved",
      _data: {
        storePickupPincode: settings?.storePickupPincode || "",
        marquee: marqueeView(settings),
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Get store settings error");
    res.status(500).json({ _status: false, _message: "Internal server error" });
  }
};

export const updateSettings = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { storePickupPincode } = req.body as {
      storePickupPincode?: string;
    };
    if (storePickupPincode !== undefined && storePickupPincode !== "") {
      if (!/^\d{6}$/.test(storePickupPincode)) {
        res.status(400).json({ _status: false, _message: "Pickup pincode must be a valid 6-digit pincode" });
        return;
      }
    }
    const marquee = parseMarquee(req.body?.marquee);
    if (marquee.error) {
      res.status(400).json({ _status: false, _message: marquee.error });
      return;
    }
    const before = await StoreSettings.findById(SETTINGS_ID).lean();
    const nextMarquee = {
      enabled: marquee.enabled ?? before?.marquee?.enabled ?? true,
      items: marquee.items && marquee.items.length ? marquee.items : before?.marquee?.items?.length ? before.marquee.items : DEFAULT_MARQUEE_ITEMS,
    };
    const saved = await StoreSettings.findByIdAndUpdate(
      SETTINGS_ID,
      {
        $set: {
          ...(storePickupPincode !== undefined ? { storePickupPincode: storePickupPincode || "" } : {}),
          marquee: nextMarquee,
        },
      },
      { upsert: true, new: true, runValidators: true },
    ).lean();
    res.status(200).json({
      _status: true,
      _message: "Settings updated successfully",
      _data: {
        storePickupPincode: saved?.storePickupPincode || "",
        marquee: marqueeView(saved),
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Update store settings error");
    res.status(500).json({ _status: false, _message: "Internal server error" });
  }
};
