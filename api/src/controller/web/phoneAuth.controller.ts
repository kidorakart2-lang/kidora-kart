import type { Request, Response } from "express";
import User from "../../models/user.js";
import { authBrowserKey } from "../../lib/customerAuthFlow.js";
import { normalizeIndianPhone } from "../../lib/phone.js";
import { invalidateUserCache } from "../../middleware/authMiddleware.js";
import {
  isDuplicateKey, phoneAuthAvailable, PhoneAuthError, sendPhoneAuthCode,
  verifyPhoneAuthCode, type PhoneAuthPurpose,
} from "../../services/phoneAuth.service.js";
import { fail, success } from "../../utils/responses.js";
import { setSessionCookies } from "./user.controller.js";

const purposes = new Set<PhoneAuthPurpose>(["login", "checkout", "tracking", "link"]);

function scopeFrom(req: Request, res: Response, starting: boolean) {
  const national = normalizeIndianPhone(req.body?.phone);
  if (!national) throw new PhoneAuthError("Enter a valid 10-digit Indian mobile number.", 400);
  const purpose: PhoneAuthPurpose = req.body?.purpose;
  if (!purposes.has(purpose)) throw new PhoneAuthError("Select how you want to use this number.", 400);
  if (purpose === "link" && (req.user?.role !== "user" || !req.user._id)) {
    throw new PhoneAuthError("Sign in before linking a mobile number.", 401);
  }
  if (purpose !== "link" && req.user) {
    throw new PhoneAuthError("You are already signed in. Sign out to use another account.", 409);
  }
  const browserKey = authBrowserKey(req, starting ? res : undefined);
  if (!browserKey) throw new PhoneAuthError("Request a new WhatsApp code from this browser.", 400);
  return {
    phone: `+91${national}`, national, browserKey, purpose,
    ...(purpose === "link" ? { linkUserId: String(req.user?._id) } : {}),
  };
}

function phoneAuthFailure(res: Response, error: unknown) {
  if (error instanceof PhoneAuthError) {
    return res.status(error.status).json({ _status: false, _message: error.message, retryAt: error.retryAt });
  }
  if (isDuplicateKey(error)) return fail(res, "This mobile number is already linked. Sign in with it or contact support.", 409);
  throw error;
}

export function getPhoneAuthConfig(_req: Request, res: Response) {
  return success(res, { available: phoneAuthAvailable });
}

export async function startPhoneAuth(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (req.body?.consent !== true) return fail(res, "Agree to receive a WhatsApp code to continue.", 400);
  try {
    return success(res, await sendPhoneAuthCode(scopeFrom(req, res, true)));
  } catch (error) {
    return phoneAuthFailure(res, error);
  }
}

export async function verifyPhoneAuth(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  try {
    const scope = scopeFrom(req, res, false);
    const { challengeId, code } = req.body ?? {};
    if (typeof challengeId !== "string" || !/^[\da-f-]{36}$/.test(challengeId) ||
        typeof code !== "string" || !/^\d{6}$/.test(code)) {
      return fail(res, "Enter the six-digit WhatsApp code.", 400);
    }
    await verifyPhoneAuthCode(scope, challengeId, code);
    const fields = { verifiedPhone: scope.phone, mobile: Number(scope.national), isMobileVerified: true };
    let user;
    if (scope.linkUserId) {
      user = await User.findOneAndUpdate({
        _id: scope.linkUserId, role: "user", deletedAt: null, status: { $ne: false },
        $or: [{ verifiedPhone: null }, { verifiedPhone: scope.phone }],
      }, { $set: fields }, { new: true, runValidators: true });
      if (!user) return fail(res, "The mobile number couldn't be linked. Contact support to change a linked number.", 409);
    } else {
      try {
        user = await User.findOneAndUpdate({ verifiedPhone: scope.phone }, {
          $setOnInsert: { ...fields, name: "Customer", role: "user" },
        }, { new: true, upsert: true, runValidators: true });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        user = await User.findOne({ verifiedPhone: scope.phone });
      }
    }
    if (!user || user.role !== "user" || user.status === false || user.deletedAt) {
      return fail(res, "This account is unavailable. Contact support.", 403);
    }
    invalidateUserCache(user._id);
    const token = await setSessionCookies(res, user, "user");
    const { password, googleId, emailIdentity, deletedAt, ...cleanUser } = user.toObject();
    return success(res, { user: { ...cleanUser, hasGoogleSignIn: Boolean(googleId) } }, scope.linkUserId ? "Mobile number linked" : "Signed in", 200, { _token: token });
  } catch (error) {
    return phoneAuthFailure(res, error);
  }
}
