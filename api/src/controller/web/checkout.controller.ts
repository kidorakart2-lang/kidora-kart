import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { authBrowserKey } from "../../lib/customerAuthFlow.js";
import { readCheckoutIntent, saveCheckoutIntent, submitCheckoutIntent } from "../../services/checkoutIntent.service.js";
import { prepareOrderPayment } from "../../services/orderPayment.service.js";
import {
  CheckoutQuoteError,
  checkoutConfig,
  createCheckoutQuote,
  type CreateCheckoutQuoteInput,
} from "../../services/checkoutQuote.service.js";

export const getCheckoutConfig = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json({ success: true, config: checkoutConfig() });
});

export const quoteCheckout = asyncHandler(async (req: Request, res: Response) => {
  try {
    const quote = await createCheckoutQuote(
      (req.body ?? {}) as CreateCheckoutQuoteInput,
      customerId(req), authBrowserKey(req, res),
    );
    res.status(201).json({ success: true, quote });
  } catch (error) {
    if (error instanceof CheckoutQuoteError) {
      res.status(error.status).json({
        success: false,
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      });
      return;
    }
    throw error;
  }
});

const customerId = (req: Request) => req.user?.role === "user" && req.user._id ? String(req.user._id) : undefined;

function checkoutHandler(handler: (req: Request, res: Response) => Promise<void>) {
  return asyncHandler(async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (!(error instanceof CheckoutQuoteError)) throw error;
      res.status(error.status).json({ success: false, code: error.code, message: error.message, details: error.details });
    }
  });
}

function requireBrowser(req: Request) {
  const key = authBrowserKey(req);
  if (!key) throw new CheckoutQuoteError("INTENT_EXPIRED", "Review your order again in this browser.", 409);
  return key;
}

export const saveIntent = checkoutHandler(async (req, res) => {
  const intent = await saveCheckoutIntent(req.body ?? {}, requireBrowser(req), customerId(req));
  res.status(201).json({ success: true, ...intent });
});

export const readIntent = checkoutHandler(async (req, res) => {
  const intent = await readCheckoutIntent(req.params.intentId, requireBrowser(req), customerId(req));
  res.json({ success: true, intent });
});

export const submitIntent = checkoutHandler(async (req, res) => {
  const userId = customerId(req);
  if (!userId) throw new CheckoutQuoteError("SIGN_IN_REQUIRED", "Sign in to place your order.", 401);
  const order = await submitCheckoutIntent(req.body?.intentId, requireBrowser(req), userId);
  const payment = await prepareOrderPayment(order, Boolean(order.payment?.razorpay?.orderId));
  res.json({ success: true, orderId: order.orderId, status: order.status, payment });
});
