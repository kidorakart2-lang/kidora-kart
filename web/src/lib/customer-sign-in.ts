"use client";

import { useDispatch, useStore } from "react-redux";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { login, setProfile } from "@/redux/features/auth";
import { getAuthToken } from "@/lib/cookies";
import { cartKeys } from "@/lib/useCart";
import { wishlistKeys } from "@/lib/useWishlist";
import { orderKeys } from "@/lib/useOrders";
import { userKeys } from "@/lib/useProfile";
import { syncGuestCartToServer, syncGuestWishlistToServer } from "@/lib/syncGuestData";
import type { RootState } from "@/redux/store/store";
import type { UserDetails } from "@/types";

export function safeReturnPath(value: string | null | undefined, fallback = "/profile") {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(value)) {
    return fallback;
  }
  const base = "https://ratnavya.in";
  const url = new URL(value, base);
  return url.origin === base && !/^\/(?:api|auth|login|signup)(?:\/|$)/.test(url.pathname)
    ? `${url.pathname}${url.search}${url.hash}`
    : fallback;
}

export function useCompleteCustomerSignIn() {
  const dispatch = useDispatch();
  const store = useStore<RootState>();
  const queryClient = useQueryClient();

  return async (user: UserDetails, { keepCart = false, linked = false } = {}) => {
    if (!getAuthToken()) throw new Error("Your session could not be restored. Please sign in again.");
    const previous = store.getState();
    const sameAccount = linked || previous.auth.details._id === user._id;
    const token = getAuthToken()!;
    if (!sameAccount) {
      queryClient.removeQueries({ queryKey: orderKeys.all });
      queryClient.removeQueries({ queryKey: cartKeys.all });
      queryClient.removeQueries({ queryKey: wishlistKeys.all });
      const guestCart = previous.cart.cartItems.filter((item) => item.isGuest !== false);
      const wishlist = previous.auth.isLogin ? [] : previous.wishlist.wishlistItems;
      if (!keepCart) {
        const [cartResult, wishlistResult] = await Promise.all([
          syncGuestCartToServer(token, guestCart), syncGuestWishlistToServer(token, wishlist),
        ]);
        if (!cartResult.success || !wishlistResult.success) {
          toast.error("Some items couldn't be saved to your account. Review your cart and wishlist.");
        }
      }
    }
    queryClient.setQueryData(userKeys.profile(), user);
    dispatch(setProfile(user));
    dispatch(login());
    void queryClient.invalidateQueries({ queryKey: cartKeys.all });
    void queryClient.invalidateQueries({ queryKey: wishlistKeys.all });
    if (user.verifiedPhone && !user.email && !linked) {
      toast("Add your Gmail to secure your account", {
        action: { label: "Profile", onClick: () => { window.location.href = "/profile"; } },
      });
    }
  };
}
