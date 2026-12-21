import { Router } from "express";
import StoreSettings, { SETTINGS_ID, DEFAULT_MARQUEE_ITEMS } from "../../models/storeSettings.js";

const router = Router();

/** Public storefront settings, currently the scrolling announcement strip. */
router.get("/", async (_req, res) => {
  try {
    const settings = await StoreSettings.findById(SETTINGS_ID).lean();
    const marquee = settings?.marquee;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      _status: true,
      _data: {
        marquee: {
          enabled: marquee?.enabled ?? true,
          items: marquee?.items?.length ? marquee.items : DEFAULT_MARQUEE_ITEMS,
        },
      },
    });
  } catch {
    res.status(500).json({ _status: false, _message: "Could not load store settings" });
  }
});

export default router;
