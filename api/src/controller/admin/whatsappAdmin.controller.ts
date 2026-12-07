import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import WhatsAppMessage from "../../models/whatsappMessage.js";

const STATUSES = ["sent", "delivered", "read", "failed"] as const;

/** Escape user input before it is used inside a RegExp. */
const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const roundRupees = (value: number): number => Math.round(value * 100) / 100;

async function sumCost(filter: Record<string, unknown>): Promise<number> {
  const [row] = await WhatsAppMessage.aggregate<{ sum: number }>([
    { $match: filter },
    { $group: { _id: null, sum: { $sum: "$costInr" } } },
  ]);
  return roundRupees(row?.sum ?? 0);
}

/**
 * POST /api/admin/whatsapp/list
 * Paginated WhatsApp message log with status counts and an estimated Meta spend.
 */
export const list = async (request: Request, response: Response): Promise<void> => {
  try {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const status = typeof body.status === "string" ? body.status : "all";
    const search = typeof body.search === "string" ? body.search.trim() : "";
    const page = Math.max(1, Number(body.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(body.limit) || 20));

    const filter: Record<string, unknown> = {};
    if ((STATUSES as readonly string[]).includes(status)) filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ phone: rx }, { messageId: rx }, { template: rx }, { error: rx }];
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      items, total, sent, delivered, read, failed, estimatedCostInr, costLast30dInr,
    ] = await Promise.all([
      WhatsAppMessage.find(filter)
        .select("_id phone purpose template language status costInr error messageId sentAt deliveredAt readAt createdAt")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      WhatsAppMessage.countDocuments(filter),
      WhatsAppMessage.countDocuments({ status: "sent" }),
      WhatsAppMessage.countDocuments({ status: "delivered" }),
      WhatsAppMessage.countDocuments({ status: "read" }),
      WhatsAppMessage.countDocuments({ status: "failed" }),
      sumCost({}),
      sumCost({ createdAt: { $gte: thirtyDaysAgo } }),
    ]);

    response.status(200).json({
      _status: true,
      _message: "WhatsApp messages fetched successfully",
      _data: {
        items,
        total,
        page,
        limit,
        stats: {
          total: sent + delivered + read + failed,
          sent,
          delivered,
          read,
          failed,
          estimatedCostInr,
          costLast30dInr,
          costRate: env.META_WHATSAPP_AUTH_COST_INR,
        },
      },
    });
  } catch (error) {
    logger.error({ err: error }, "whatsappAdmin.list error");
    response.status(500).json({ _status: false, _message: "Failed to fetch WhatsApp messages" });
  }
};
