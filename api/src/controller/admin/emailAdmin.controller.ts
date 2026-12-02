import type { Request, Response } from "express";
import EmailLogModel from "../../models/emailLog.js";
import userModel from "../../models/user.js";
import { logger } from "../../lib/logger.js";
import {
  sendCustomEmail,
  isEmailProviderConfigured,
  getEmailProviderStatus,
  emailSenderForTemplate,
  EMAIL_PATTERN,
} from "../../lib/nodemailer.js";

/** Escape user input before it is used inside a RegExp. */
const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MAX_BULK_RETRY = 50;
const MAX_RECIPIENTS = 20;

const adminMeta = (req: Request): { adminId?: string; adminEmail?: string } => ({
  adminId: req.user?._id ? String(req.user._id) : undefined,
  adminEmail: req.user?.email ?? undefined,
});

const requireProvider = (res: Response): boolean => {
  if (isEmailProviderConfigured()) return true;
  res.status(503).json({
    _status: false,
    _message:
      "Email delivery is not configured. Set RESEND_API_KEY on the API server; production delivery requires Resend.",
  });
  return false;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Wrap a plain-text admin message in the branded shell used by the templates. */
const buildMessageHtml = (message: string, appName: string, supportEmail: string): string => {
  const paragraphs = escapeHtml(message)
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, "<br />"))
    .map(
      (block) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#3f3540;">${block}</p>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:32px 16px;background:#f6f2f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #eadfe4;">
      <tr>
        <td style="padding:24px 28px;background:#4a1f35;color:#f3dcb6;">
          <p style="margin:0;font-size:18px;font-weight:600;letter-spacing:0.02em;">${escapeHtml(appName)}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          ${paragraphs}
        </td>
      </tr>
      <tr>
        <td style="padding:20px 28px;border-top:1px solid #eadfe4;font-size:12px;color:#8a7f85;">
          Need help? Write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:#8a5a3b;">${escapeHtml(supportEmail)}</a>.
        </td>
      </tr>
    </table>
  </body>
</html>`;
};

/**
 * POST /api/admin/email/list
 * Paginated mailbox with optional status filter and search.
 */
export const list = async (request: Request, response: Response): Promise<void> => {
  try {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const status = typeof body.status === "string" ? body.status : "all";
    const search = typeof body.search === "string" ? body.search.trim() : "";
    const page = Math.max(1, Number(body.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(body.limit) || 20));

    const filter: Record<string, unknown> = {};
    if (status === "sent" || status === "failed") filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ to: rx }, { subject: rx }, { template: rx }, { error: rx }];
    }

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [items, total, sentCount, failedCount, failedLast24h] = await Promise.all([
      EmailLogModel.find(filter)
        .select("_id to subject template status deliveryStatus provider attempts createdAt")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      EmailLogModel.countDocuments(filter),
      EmailLogModel.countDocuments({ status: "sent" }),
      EmailLogModel.countDocuments({ status: "failed" }),
      EmailLogModel.countDocuments({ status: "failed", createdAt: { $gte: dayAgo } }),
    ]);

    response.status(200).json({
      _status: true,
      _message: "Emails fetched successfully",
      _data: {
        items,
        total,
        page,
        limit,
        stats: { total: sentCount + failedCount, sent: sentCount, failed: failedCount, failedLast24h },
      },
    });
  } catch (error) {
    logger.error({ err: error }, "emailAdmin.list error");
    response.status(500).json({ _status: false, _message: "Failed to fetch emails" });
  }
};

/** POST /api/admin/email/details — full record including the rendered body. */
export const details = async (request: Request, response: Response): Promise<void> => {
  try {
    const id = (request.body as { id?: string } | undefined)?.id;
    if (!id) {
      response.status(400).json({ _status: false, _message: "Email ID is required" });
      return;
    }
    const email = await EmailLogModel.findById(id).lean();
    if (!email) {
      response.status(404).json({ _status: false, _message: "Email not found" });
      return;
    }
    response.status(200).json({ _status: true, _message: "Email found", _data: email });
  } catch (error) {
    logger.error({ err: error }, "emailAdmin.details error");
    response.status(500).json({ _status: false, _message: "Failed to fetch email" });
  }
};

/**
 * POST /api/admin/email/retry
 * Resend previously failed emails from their stored body.
 * Accepts `{ id }` or `{ ids: string[] }`.
 */
export const retry = async (request: Request, response: Response): Promise<void> => {
  if (!requireProvider(response)) return;

  try {
    const body = (request.body ?? {}) as { id?: string; ids?: unknown };
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((value): value is string => typeof value === "string")
      : typeof body.id === "string"
        ? [body.id]
        : [];

    if (ids.length === 0) {
      response.status(400).json({ _status: false, _message: "Select at least one email to resend" });
      return;
    }
    if (ids.length > MAX_BULK_RETRY) {
      response.status(400).json({
        _status: false,
        _message: `You can resend at most ${MAX_BULK_RETRY} emails at a time`,
      });
      return;
    }

    const emails = await EmailLogModel.find({ _id: { $in: ids } });
    const results: { id: string; to: string; status: "sent" | "failed"; error?: string }[] = [];

    for (const email of emails) {
      if (!email.html) {
        email.status = "failed";
        email.error = "Original email body was not stored, so it cannot be resent";
        email.attempts += 1;
        email.lastAttemptAt = new Date();
        await email.save();
        results.push({ id: String(email._id), to: email.to, status: "failed", error: email.error });
        continue;
      }

      try {
        // `record: false` — this resend updates the existing row below instead
        // of inserting a duplicate entry into the mailbox.
        const sent = await sendCustomEmail(
          { to: email.to, fromEmail: email.fromEmail ?? emailSenderForTemplate(email.template), subject: email.subject, html: email.html },
          { source: "admin-retry", template: email.template, record: false, ...adminMeta(request) },
        );
        email.status = "sent";
        email.provider = sent.provider;
        email.providerId = sent.providerId;
        email.error = null;
        email.sentAt = new Date();
        email.attempts += 1;
        email.lastAttemptAt = new Date();
        // The previous delivery outcome no longer describes this attempt.
        email.deliveryStatus = null;
        email.deliveredAt = null;
        email.adminEmail = request.user?.email ?? email.adminEmail;
        await email.save();
        results.push({ id: String(email._id), to: email.to, status: "sent" });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown email error";
        email.status = "failed";
        email.error = message;
        email.attempts += 1;
        email.lastAttemptAt = new Date();
        await email.save();
        results.push({ id: String(email._id), to: email.to, status: "failed", error: message });
      }
    }

    const sentCount = results.filter((result) => result.status === "sent").length;

    response.status(200).json({
      _status: true,
      _message:
        sentCount === results.length
          ? "Email resent successfully"
          : `${sentCount} of ${results.length} emails resent`,
      _data: { results, sent: sentCount, failed: results.length - sentCount },
    });
  } catch (error) {
    logger.error({ err: error }, "emailAdmin.retry error");
    response.status(500).json({ _status: false, _message: "Failed to resend email" });
  }
};

/**
 * POST /api/admin/email/send
 * Compose a new email for one or more recipients.
 */
export const send = async (request: Request, response: Response): Promise<void> => {
  if (!requireProvider(response)) return;

  try {
    const body = (request.body ?? {}) as {
      to?: unknown;
      subject?: unknown;
      message?: unknown;
      html?: unknown;
      replyTo?: unknown;
    };

    const rawRecipients = Array.isArray(body.to)
      ? body.to
      : typeof body.to === "string"
        ? body.to.split(/[,;\s]+/)
        : [];
    const recipients = [
      ...new Set(
        rawRecipients
          .filter((value): value is string => typeof value === "string")
          .map((value) => value.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];

    if (recipients.length === 0) {
      response.status(400).json({ _status: false, _message: "Add at least one recipient" });
      return;
    }
    if (recipients.length > MAX_RECIPIENTS) {
      response.status(400).json({
        _status: false,
        _message: `You can send to at most ${MAX_RECIPIENTS} recipients at a time`,
      });
      return;
    }
    const invalid = recipients.filter((email) => !EMAIL_PATTERN.test(email));
    if (invalid.length > 0) {
      response.status(400).json({
        _status: false,
        _message: `Invalid email address: ${invalid.join(", ")}`,
      });
      return;
    }

    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    if (!subject) {
      response.status(400).json({ _status: false, _message: "Subject is required" });
      return;
    }

    const rawHtml = typeof body.html === "string" ? body.html.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const providerStatus = getEmailProviderStatus();

    if (!rawHtml && !message) {
      response.status(400).json({ _status: false, _message: "Email body is required" });
      return;
    }

    const html =
      rawHtml || buildMessageHtml(message, providerStatus.appName, providerStatus.supportEmail);
    const replyTo =
      typeof body.replyTo === "string" && EMAIL_PATTERN.test(body.replyTo.trim())
        ? body.replyTo.trim()
        : undefined;

    const results: { to: string; status: "sent" | "failed"; error?: string }[] = [];
    for (const to of recipients) {
      try {
        await sendCustomEmail(
          { to, subject, html, replyTo },
          { source: "admin-compose", template: "custom", ...adminMeta(request) },
        );
        results.push({ to, status: "sent" });
      } catch (error) {
        const text = error instanceof Error ? error.message : "Unknown email error";
        // Log the failure so it appears in the Failed tab and can be resent.
        try {
          await EmailLogModel.create({
            to,
            fromEmail: providerStatus.fromEmail,
            subject,
            // Same cap as recordEmail() — keep oversized bodies out of the doc.
            html: html.slice(0, 500_000),
            template: "custom",
            source: "admin-compose",
            status: "failed",
            error: text,
            attempts: 1,
            lastAttemptAt: new Date(),
            adminId: request.user?._id ?? null,
            adminEmail: request.user?.email ?? null,
          });
        } catch (logError) {
          logger.error({ err: logError, to }, "emailAdmin.send failed to record log");
        }
        results.push({ to, status: "failed", error: text });
      }
    }

    const sentCount = results.filter((result) => result.status === "sent").length;
    const allSent = sentCount === results.length;

    // `_status` stays true: the request itself succeeded and the per-recipient
    // outcome is in `_data`, so the admin UI can show which addresses failed.
    response.status(200).json({
      _status: true,
      _message: allSent
        ? `Email sent to ${sentCount} recipient${sentCount === 1 ? "" : "s"}`
        : `${sentCount} of ${results.length} emails sent — check the Failed tab`,
      _data: { results, sent: sentCount, failed: results.length - sentCount },
    });
  } catch (error) {
    logger.error({ err: error }, "emailAdmin.send error");
    response.status(500).json({ _status: false, _message: "Failed to send email" });
  }
};

/** POST /api/admin/email/recipients — user lookup for the compose recipient picker. */
export const recipients = async (request: Request, response: Response): Promise<void> => {
  try {
    const search = typeof (request.body as { search?: unknown } | undefined)?.search === "string"
      ? ((request.body as { search: string }).search ?? "").trim()
      : "";

    const filter: Record<string, unknown> = {
      deletedAt: null,
      email: { $type: "string", $ne: "" },
    };
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ email: rx }, { name: rx }, { mobile: rx }];
    }

    const users = await userModel
      .find(filter)
      .select("_id name email")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    response.status(200).json({
      _status: true,
      _message: "Recipients found",
      _data: users,
    });
  } catch (error) {
    logger.error({ err: error }, "emailAdmin.recipients error");
    response.status(500).json({ _status: false, _message: "Failed to fetch recipients" });
  }
};

/** GET /api/admin/email/status — provider configuration shown in the admin UI. */
export const status = async (_request: Request, response: Response): Promise<void> => {
  response.status(200).json({
    _status: true,
    _message: "Email provider status",
    _data: { ...getEmailProviderStatus(), configured: isEmailProviderConfigured() },
  });
};
