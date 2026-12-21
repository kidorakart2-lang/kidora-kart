import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const productSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Please Enter A Name"],
      minlength: 3,
    },
    slug: {
      type: String,
      required: [true, "Please Enter A Slug"],
      unique: true,
    },
    image: {
      type: String,
      required: [true, "Please Enter A Image"],
    },
    images: [
      {
        type: String,
        default: "",
        required: [true, "Please Enter A Image"],
      },
    ],
    colorGalleries: [{
      colorId: { type: Schema.Types.ObjectId, ref: "colors", required: true },
      images: { type: [String], default: [] },
    }],
    colors: [
      {
        type: Schema.Types.ObjectId,
        ref: "colors",
        required: [true, "Please Enter A Color"],
      },
    ],
    category: [
      {
        type: Schema.Types.ObjectId,
        ref: "Categories",
        required: [true, "Category is required"],
      },
    ],
    subCategory: [
      {
        type: Schema.Types.ObjectId,
        ref: "SubCategories",
        required: [true, " Sub Category is required"],
      },
    ],
    description: {
      type: String,
      required: [true, "Please enter a description"],
    },
    sku: {
      type: String,
      unique: true,
      sparse: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    videoUrl: {
      type: String,
    },
    code: {
      type: String,
      required: [true, "Please enter a code"],
      unique: true,
      sparse: true,
    },
    price: {
      type: Number,
      required: [true, "Please enter a price"],
      validate: {
        validator: (v: number) => v > 0,
        message: "Price must be greater than 0",
      },
    },
    discount_price: {
      type: Number,
      required: [true, "Please enter a discount price"],
    },
    stock: {
      type: Number,
      required: [true, "Please enter a stock"],
      min: [0, "Stock cannot be negative"],
    },
    // Buy Now variants — quantity tiers (e.g. "Pack of 5 @ ₹100") and
    // option add-ons (e.g. "With Stand"). Stored as a pack price: for a
    // quantity tier, `price` is the total for `quantity` units.
    variants: [
      {
        name: {
          type: String,
          required: [true, "Variant name is required"],
          trim: true,
        },
        quantity: {
          type: Number,
          required: [true, "Variant quantity is required"],
          min: [1, "Variant quantity must be at least 1"],
        },
        price: {
          type: Number,
          required: [true, "Variant price is required"],
          min: [0, "Variant price cannot be negative"],
        },
        mrp: {
          type: Number,
          default: null,
        },
        /** Optional cover photo for this variant; falls back to the colour photo. */
        image: {
          type: String,
          default: "",
        },
      },
    ],
    estimated_delivery_time: {
      type: String,
      required: [true, "Please enter a estimated delivery time"],
    },
    status: {
      type: String,
      enum: ["active", "inactive", "draft"],
      default: "draft",
      required: [true, "Please enter a status"],
    },
    giftImages: {
      type: [String],
      default: [],
      validate: {
        validator: (v: string[]) => v.length <= 10,
        message: "Gift images cannot exceed 10 images",
      },
    },
    isPersonalized: { type: Boolean, default: false },
    isGift: { type: Boolean, default: false },
    isNewArrival: { type: Boolean, default: false },
    isBestSeller: { type: Boolean, default: false },
    rating: { type: Number, default: null },
    reviewCount: { type: Number, default: 0 },
    order: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000,
    },
    deletedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  },
);

// Primary query indexes
productSchema.index({ slug: 1, status: 1, deletedAt: 1 });
productSchema.index({ deletedAt: 1, status: 1, order: -1, createdAt: -1 });

// Category hierarchy indexes
productSchema.index({ category: 1, status: 1, deletedAt: 1, order: -1, createdAt: -1 });
productSchema.index({ subCategory: 1, status: 1, deletedAt: 1, order: -1, createdAt: -1 });

// Filter indexes
productSchema.index({ colors: 1, status: 1, deletedAt: 1 });

// Feature flag indexes
productSchema.index({ deletedAt: 1, status: 1, isNewArrival: 1, order: -1, createdAt: -1 });
productSchema.index({ deletedAt: 1, status: 1, isBestSeller: 1, order: -1, createdAt: -1 });

// Price filter index
productSchema.index({ deletedAt: 1, status: 1, discount_price: 1, order: -1, createdAt: -1 });

// Common indexes
productSchema.index({ name: 1 });
productSchema.index({ order: -1, createdAt: -1 });

// Existing production text index is retained in MongoDB until a backed-up migration.

export type IProduct = InferSchemaType<typeof productSchema>;

const productModel: Model<IProduct> = mongoose.model<IProduct>(
  "products",
  productSchema,
);

export default productModel;
