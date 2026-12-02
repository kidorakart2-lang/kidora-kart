import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import path from "path";
import ejs from "ejs";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { env } from "../config/env.js";
import { logger } from "./logger.js";
import EmailLogModel from "../models/emailLog.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const renderFile = promisify(ejs.renderFile) as (
  path: string,
  data: Record<string, unknown>,
) => Promise<string>;

interface EmailTemplateConfig {
  subject: string;
  template: string;
}

const templates: Record<string, EmailTemplateConfig> = {
  passwordReset: {
    subject: "Password Reset OTP",
    template: "password-reset-otp.ejs",
  },
  verifyEmail: {
    subject: "Verify Your Email",
    template: "verify-email.ejs",
  },
  contactEmail: {
    subject: `New Contact Form Submission - ${env.APP_NAME}`,
    template: "contact-email.ejs",
  },
  orderConfirmed: {
    subject: `Your Order is Confirmed! - ${env.APP_NAME}`,
    template: "order-confirmed.ejs",
  },
  paymentFailed: {
    subject: `Payment Failed for Order - ${env.APP_NAME}`,
    template: "payment-failed.ejs",
  },
  orderShipped: {
    subject: `Your Order Has Been Shipped! - ${env.APP_NAME}`,
    template: "order-shipped.ejs",
  },
  orderDelivered: {
    subject: `Your Order Has Been Delivered! - ${env.APP_NAME}`,
    template: "order-delivered.ejs",
  },
  orderCancelled: {
    subject: `Order Cancellation Confirmation - ${env.APP_NAME}`,
    template: "order-cancelled.ejs",
  },
  orderDeliveryOTP: {
    subject: `Your Delivery OTP - ${env.APP_NAME}`,
    template: "order-delivery-otp.ejs",
  },
  refundProcessed: {
    subject: `Refund Processed - ${env.APP_NAME}`,
    template: "refund-processed.ejs",
  },
  reviewDeleted: {
    subject: `Your Review Has Been Removed - ${env.APP_NAME}`,
    template: "review-deleted.ejs",
  },
};

/** Optional context stored alongside the email log entry. */
export interface EmailMeta {
  source?: string;
  adminId?: string;
  adminEmail?: string;
}

/** A fully rendered email ready to be handed to a provider. */
export interface OutboundEmail {
  to: string;
  fromEmail?: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

interface DeliveryResult {
  provider: "resend" | "gmail";
  providerId: string;
}

const accountTemplates = new Set(["passwordReset", "verifyEmail"]);
const orderTemplates = new Set([
  "orderConfirmed", "paymentFailed", "orderShipped", "orderDelivered",
  "orderCancelled", "orderDeliveryOTP", "refundProcessed",
]);

export const emailSenderForTemplate = (template?: string | null): string =>
  accountTemplates.has(template ?? "") ? env.RESEND_FROM_ACCOUNTS
    : orderTemplates.has(template ?? "") ? env.RESEND_FROM_ORDER
      : env.RESEND_FROM_HELP;

// ponytail: Resend singleton — created once, reused across calls
let resendClient: Resend | null = null;

const getResendClient = (): Resend | null => {
  if (!env.RESEND_API_KEY) return null;
  if (!resendClient) resendClient = new Resend(env.RESEND_API_KEY);
  return resendClient;
};

// --- Create Gmail transporter (fallback) ---
let gmailTransporter: Transporter | null = null;

const getGmailTransporter = async (): Promise<Transporter> => {
  if (gmailTransporter) return gmailTransporter;

  if (!env.MY_GMAIL || !env.MY_GMAIL_PASSWORD) {
    throw new Error("Missing Gmail credentials in environment variables");
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: env.MY_GMAIL,
      pass: env.MY_GMAIL_PASSWORD,
    },
    connectionTimeout: 30000,
  });

  await transporter.verify();
  gmailTransporter = transporter;
  return transporter;
};

const renderTemplate = async (
  templateName: string,
  data: Record<string, unknown>,
): Promise<{ subject: string; html: string }> => {
  const template = templates[templateName];
  if (!template) throw new Error(`Template ${templateName} not found`);

  const templatePath = path.join(
    __dirname,
    "..",
    "views",
    "emails",
    template.template,
  );

  const html = await renderFile(templatePath, {
    ...data,
    year: new Date().getFullYear(),
    appName: env.APP_NAME,
    appUrl: env.APP_URL,
  });

  return { subject: template.subject, html };
};

/**
 * Production email must use Resend's HTTPS API. Gmail SMTP remains a local
 * development fallback only, so production requests never wait on SMTP.
 */
const deliver = async (mail: OutboundEmail): Promise<DeliveryResult> => {
  // Replies go to the support inbox by default — the sending identity
  // (order@ratnavya.in) is send-only and has no one reading it.
  const replyTo = mail.replyTo ?? env.SUPPORT_EMAIL;
  const resend = getResendClient();
  if (resend) {
    try {
      const { data: result, error } = await resend.emails.send({
        from: `"${env.APP_NAME}" <${mail.fromEmail ?? env.RESEND_FROM_EMAIL}>`,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        replyTo,
        ...(mail.text ? { text: mail.text } : {}),
      });

      if (error) {
        logger.error({ err: error }, "Resend API error");
        if (env.NODE_ENV === "production") throw new Error(`Resend delivery failed: ${error.message}`);
      } else {
        logger.info({ id: result?.id }, "Email sent via Resend");
        return { provider: "resend", providerId: result?.id ?? "" };
      }
    } catch (error) {
      logger.error({ err: error }, "Resend send failed");
      if (env.NODE_ENV === "production") throw new Error(`Resend delivery failed: ${errorMessage(error)}`);
    }
  } else if (env.NODE_ENV === "production") {
    throw new Error("Production email requires RESEND_API_KEY; SMTP fallback is disabled");
  }

  const transporter = await getGmailTransporter();
  const info = await transporter.sendMail({
    from: `"${env.APP_NAME}" <${mail.fromEmail ?? env.MY_GMAIL}>`,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    replyTo,
    ...(mail.text ? { text: mail.text } : {}),
  });
  logger.info({ messageId: info.messageId }, "Email sent via Gmail SMTP");
  return { provider: "gmail", providerId: info.messageId };
};

// Guard against multi-megabyte bodies: a single email beyond this is not a real
// email and would bloat every mailbox query.
const MAX_STORED_HTML = 500_000;

/** Persist an email log row. Never throws — logging must not break sending. */
const recordEmail = async (input: {
  to: string;
  fromEmail?: string;
  subject: string;
  html: string;
  template: string | null;
  source: string;
  status: "sent" | "failed";
  provider?: string | null;
  providerId?: string | null;
  error?: string | null;
  meta?: EmailMeta;
}): Promise<string | null> => {
  try {
    const doc = await EmailLogModel.create({
      to: input.to,
      fromEmail: input.fromEmail ?? null,
      subject: input.subject,
      html: input.html.slice(0, MAX_STORED_HTML),
      template: input.template,
      source: input.meta?.source ?? input.source,
      status: input.status,
      provider: input.provider ?? null,
      providerId: input.providerId ?? null,
      error: input.error ?? null,
      attempts: 1,
      lastAttemptAt: new Date(),
      sentAt: input.status === "sent" ? new Date() : null,
      adminId: input.meta?.adminId ?? null,
      adminEmail: input.meta?.adminEmail ?? null,
    });
    return String(doc._id);
  } catch (error) {
    logger.error({ err: error, to: input.to }, "Failed to record email log");
    return null;
  }
};

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "Unknown email error";
};

export const sendEmail = async (
  to: string,
  templateName: string,
  data: Record<string, unknown> = {},
  meta: EmailMeta = {},
): Promise<unknown> => {
  // Order receipts are optional at checkout, so a missing or malformed address
  // is expected here. Skip instead of logging a failed row with no recipient.
  if (!to || !EMAIL_PATTERN.test(to)) {
    logger.info({ template: templateName }, "Skipped email without a valid recipient");
    return null;
  }

  let rendered: { subject: string; html: string };
  try {
    rendered = await renderTemplate(templateName, data);
  } catch (error) {
    // Log it so a broken/misnamed template shows up in the admin mailbox
    // instead of only in the server logs.
    await recordEmail({
      to,
      subject: `(template: ${templateName})`,
      html: "",
      template: templateName,
      source: meta.source ?? "system",
      status: "failed",
      error: errorMessage(error),
      meta,
    });
    throw error;
  }

  // Contact-form notifications carry the customer's address in `data.replyTo`
  // so support can reply straight to them; everything else defaults to
  // SUPPORT_EMAIL inside deliver().
  const replyTo = typeof data.replyTo === "string" ? data.replyTo : undefined;
  const fromEmail = emailSenderForTemplate(templateName);

  try {
    const result = await deliver({ to, fromEmail, subject: rendered.subject, html: rendered.html, replyTo });
    await recordEmail({
      to,
      fromEmail,
      subject: rendered.subject,
      html: rendered.html,
      template: templateName,
      source: meta.source ?? "system",
      status: "sent",
      provider: result.provider,
      providerId: result.providerId,
      meta,
    });
    return result;
  } catch (error) {
    logger.error({ err: error }, "Error sending email via all providers");
    await recordEmail({
      to,
      fromEmail,
      subject: rendered.subject,
      html: rendered.html,
      template: templateName,
      source: meta.source ?? "system",
      status: "failed",
      error: errorMessage(error),
      meta,
    });
    throw error;
  }
};

/**
 * Send an already-rendered email (admin compose, retry of a failed email).
 * Records a log row and returns its id.
 */
export const sendCustomEmail = async (
  mail: OutboundEmail,
  meta: EmailMeta & { template?: string | null; record?: boolean } = {},
): Promise<{ logId: string | null; provider: string; providerId: string }> => {
  const outgoing = { ...mail, fromEmail: mail.fromEmail ?? env.RESEND_FROM_HELP };
  const result = await deliver(outgoing);

  // Resending an existing log row updates that row in place, so it must not
  // insert a second entry for the same email.
  if (meta.record === false) {
    return { logId: null, provider: result.provider, providerId: result.providerId };
  }

  const logId = await recordEmail({
    to: outgoing.to,
    fromEmail: outgoing.fromEmail,
    subject: outgoing.subject,
    html: outgoing.html,
    template: meta.template ?? "custom",
    source: meta.source ?? "admin",
    status: "sent",
    provider: result.provider,
    providerId: result.providerId,
    meta,
  });
  return { logId, provider: result.provider, providerId: result.providerId };
};

/** Single email address validator (kept in sync with the web forms). */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const isEmailProviderConfigured = (): boolean =>
  Boolean(env.RESEND_API_KEY) || (env.NODE_ENV !== "production" && Boolean(env.MY_GMAIL && env.MY_GMAIL_PASSWORD));

export const getEmailProviderStatus = (): {
  resendConfigured: boolean;
  gmailConfigured: boolean;
  fromEmail: string;
  orderFromEmail: string;
  accountsFromEmail: string;
  appName: string;
  supportEmail: string;
  templates: string[];
} => ({
  resendConfigured: Boolean(env.RESEND_API_KEY),
  gmailConfigured: Boolean(env.MY_GMAIL && env.MY_GMAIL_PASSWORD),
  fromEmail: env.RESEND_FROM_HELP,
  orderFromEmail: env.RESEND_FROM_ORDER,
  accountsFromEmail: env.RESEND_FROM_ACCOUNTS,
  appName: env.APP_NAME,
  supportEmail: env.SUPPORT_EMAIL,
  templates: Object.keys(templates),
});

export const availableTemplates = Object.keys(templates);
