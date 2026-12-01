import type { Request, Response } from "express";
import mongoose from "mongoose";
import Cart from "../../models/cart.js";
import Product from "../../models/product.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { success, fail } from "../../utils/responses.js";
import { logger } from "../../lib/logger.js";
import { checkProductQuantity } from "../../services/cartValidation.service.js";
import { isDuplicateKey } from "../../services/phoneAuth.service.js";

export const getCart = asyncHandler(async (req: Request, res: Response) => {
  const cart = await Cart.findOne({ user: req.user?._id }).populate("items.color").lean();
  if (!cart?.items.length) return success(res, { items: [], totalItems: 0, totalPrice: 0 }, "Your cart is empty");
  const products = await Product.find({
    _id: { $in: cart.items.map((item) => item.product) }, status: "active", deletedAt: null,
  }).select("name price discount_price image colorGalleries slug stock").lean();
  const byId = new Map(products.map((product) => [String(product._id), product]));
  const items = cart.items.flatMap((item) => {
    const product = byId.get(String(item.product));
    const colorId = String((item.color as { _id?: unknown })?._id ?? item.color);
    const colorImage = product?.colorGalleries?.find((entry) => String(entry.colorId) === colorId)?.images[0];
    return product ? [{
      _id: item._id, product: { ...product, image: colorImage ?? product.image }, color: item.color, quantity: item.quantity,
      itemTotal: (product.discount_price || product.price) * item.quantity,
    }] : [];
  });
  return success(res, {
    items,
    totalItems: items.reduce((total, item) => total + item.quantity, 0),
    totalPrice: Math.round(items.reduce((total, item) => total + item.itemTotal, 0) * 100) / 100,
  }, "Cart retrieved successfully");
});

const validId = (id: unknown): id is string => typeof id === "string" && mongoose.Types.ObjectId.isValid(id);
const cartChanged = () => new Error("The cart changed. Please try again.");
const isCartWriteConflict = (error: unknown) => isDuplicateKey(error) || error instanceof mongoose.Error.VersionError;

export const addToCart = asyncHandler(async (req: Request, res: Response) => {
  const { productId, colorId, quantity = 1 } = req.body ?? {};
  const user = req.user?._id;
  if (!validId(productId) || !Number.isSafeInteger(quantity) || quantity < 1) {
    return fail(res, "Choose a valid product and quantity", 400);
  }
  const product = await Product.findOne({ _id: productId, status: "active", deletedAt: null })
    .select("name stock colors").lean();
  if (!product) return fail(res, "Product is unavailable", 404);
  const selectedColor = colorId ?? (product.colors.length === 1 ? String(product.colors[0]) : null);
  if (!validId(selectedColor) || !product.colors.some((color) => String(color) === selectedColor)) {
    return fail(res, "Choose an available colour", 422);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const cart = await Cart.findOne({ user }) ?? new Cart({ user, items: [] });
    const productLines = cart.items.filter((line) => String(line.product) === productId);
    const total = productLines.reduce((sum, line) => sum + line.quantity, quantity);
    const limit = checkProductQuantity(total, product.stock, product.name);
    if (limit) return res.status(422).json({ _status: false, _message: limit.message, code: limit.type });
    const existing = productLines.find((line) => String(line.color) === selectedColor);
    if (existing) existing.quantity += quantity;
    else cart.items.push({ product: new mongoose.Types.ObjectId(productId), quantity, color: new mongoose.Types.ObjectId(selectedColor) } as never);
    try {
      await cart.save();
      return success(res, { cartId: cart._id, totalItems: cart.items.reduce((sum, line) => sum + line.quantity, 0) },
        existing ? "Cart quantity updated" : "Product added to cart");
    } catch (error) {
      if (!isCartWriteConflict(error)) throw error;
    }
  }
  return fail(res, cartChanged().message, 409);
});

export const updateCartItem = asyncHandler(async (req: Request, res: Response) => {
  const itemId = req.params.itemId;
  const { quantity } = req.body ?? {};
  if (!validId(itemId) || !Number.isSafeInteger(quantity) || quantity < 1) {
    return fail(res, "Choose a valid cart item and quantity", 400);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const cart = await Cart.findOne({ user: req.user?._id });
    const item = cart?.items.find((line) => String(line._id) === itemId);
    if (!cart || !item) return fail(res, "Item not found in cart", 404);
    if (quantity > item.quantity) {
      const product = await Product.findOne({ _id: item.product, status: "active", deletedAt: null }).select("name stock").lean();
      if (!product) return fail(res, "Product is unavailable", 404);
      const total = cart.items.reduce((sum, line) => line.product.equals(item.product) ? sum + line.quantity : sum, quantity - item.quantity);
      const limit = checkProductQuantity(total, product.stock, product.name);
      if (limit) return res.status(422).json({ _status: false, _message: limit.message, code: limit.type });
    }
    item.quantity = quantity;
    try {
      await cart.save();
      return success(res, { itemId, newQuantity: quantity }, "Cart updated successfully");
    } catch (error) {
      if (!isCartWriteConflict(error)) throw error;
    }
  }
  return fail(res, cartChanged().message, 409);
});

export const removeFromCart = asyncHandler(
  async (req: Request, res: Response) => {
    try {
      const { itemId: rawItemId } = req.params;
      const itemId = Array.isArray(rawItemId) ? rawItemId[0] : rawItemId;
      const userId = req.user?._id;

      if (!itemId || !mongoose.Types.ObjectId.isValid(itemId)) {
        return fail(res, "Invalid item ID", 400);
      }

      const cart = await Cart.findOne({ user: userId });
      if (!cart) {
        return fail(res, "Cart not found", 404);
      }

      const initialCount = cart.items.length;
      cart.items = cart.items.filter(
        (item) => item._id.toString() !== itemId,
      ) as unknown as typeof cart.items;

      if (cart.items.length === initialCount) {
        return fail(res, "Item not found in cart", 404);
      }

      await cart.save();

      return success(
        res,
        { itemId, remainingItems: cart.items.length },
        "Item removed from cart",
      );
    } catch (error) {
      logger.error({ err: error }, "Error in removeFromCart");
      return fail(
        res,
        "Failed to remove item from cart",
        500,
      );
    }
  },
);

// Remove items from cart by product ID (and optional colorId)
// Used by the checkout page when cart validation fails (invalid_color, deleted, etc.)
export const removeFromCartByProduct = asyncHandler(
  async (req: Request, res: Response) => {
    try {
      const { productId, colorId } = req.body as {
        productId?: string;
        colorId?: string;
      };
      const userId = req.user?._id;

      if (!productId) {
        return fail(res, "Product ID is required", 400);
      }

      const cart = await Cart.findOne({ user: userId });
      if (!cart) {
        return fail(res, "Cart not found", 404);
      }

      const beforeCount = cart.items.length;

      cart.items = cart.items.filter((item) => {
        const sameProduct = String(item.product) === productId;
        if (colorId) {
          return !(sameProduct && String(item.color) === colorId);
        }
        return !sameProduct;
      }) as unknown as typeof cart.items;

      if (cart.items.length === beforeCount) {
        return fail(res, "Item not found in cart", 404);
      }

      await cart.save();

      return success(
        res,
        { productId, remainingItems: cart.items.length },
        "Item removed from cart",
      );
    } catch (error) {
      logger.error({ err: error }, "Error in removeFromCartByProduct");
      return fail(
        res,
        "Failed to remove item from cart",
        500,
      );
    }
  },
);

// Clear cart
export const clearCart = asyncHandler(async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;

    const result = await Cart.findOneAndUpdate(
      { user: userId },
      { $set: { items: [] } },
      { new: true },
    );

    if (!result) {
      return fail(res, "Cart not found", 404);
    }

    return success(res, null, "Cart cleared successfully");
  } catch (error) {
    logger.error({ err: error }, "Error in clearCart");
    return fail(
      res,
      "Failed to clear cart",
      500,
    );
  }
});
