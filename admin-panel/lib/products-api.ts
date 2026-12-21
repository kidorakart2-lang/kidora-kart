import { api } from "./api";
import type { Product, PaginatedResponse, ProductFormData } from "@/lib/types";

const YOUTUBE_RE = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/;
const VIMEO_RE = /^(https?:\/\/)?(www\.)?(vimeo\.com|player\.vimeo\.com)\/.+$/;
const DIRECT_VIDEO_RE = /^(https?:\/\/).+\.(mp4|webm|ogg|mov)(\?.*)?$/i;

export function isValidVideoUrl(url: string): boolean {
  return YOUTUBE_RE.test(url) || VIMEO_RE.test(url) || DIRECT_VIDEO_RE.test(url);
}

export const INITIAL_FORM_STATE: ProductFormData = {
  name: "", description: "",
  sku: "", tags: [], videoUrl: "", code: "", price: "",
  discount_price: "", stock: "", estimated_delivery_time: "", status: "draft",
  isNewArrival: false, isBestSeller: false, isPersonalized: false, isGift: false,
  order: 0, variants: [], colorGalleries: [], mainImage: null, additionalImages: Array(9).fill(null),
  mainImagePreview: "", additionalImagePreviews: Array(9).fill(""),
  giftImages: [null, null, null, null, null], giftImagePreviews: ["", "", "", "", ""],
};

export async function fetchColors(): Promise<{ _id: string; name: string; code: string }[]> {
  try { return (await api.post("/api/admin/color/view", {})) || []; } catch { return []; }
}

export async function fetchCategories(): Promise<{ _id: string; name: string }[]> {
  try { return (await api.post("/api/admin/category/view", {})) || []; } catch { return []; }
}

export async function fetchSubCategories(): Promise<{ _id: string; name: string }[]> {
  try { return (await api.post("/api/admin/subCategory/view", {})) || []; } catch { return []; }
}

function colorUploads(formData: ProductFormData, selectedColors: string[]) {
  const refs = new Set([
    ...formData.colorGalleries.filter((entry) => selectedColors.includes(entry.colorId)).flatMap((entry) => entry.images),
    ...formData.variants.map((variant) => variant.image).filter(Boolean) as string[],
  ]);
  return formData.additionalImages.flatMap((file, slot) => file && refs.has(`@additional:${slot}`) ? [{ file, slot }] : []);
}

/** Turn a variant photo reference into an upload index the server understands. */
function variantJson(formData: ProductFormData, uploads: { slot: number }[]) {
  return JSON.stringify(formData.variants.map((variant) => {
    if (!variant.image) return { ...variant, image: "" };
    if (variant.image.startsWith("@additional:")) {
      const slot = Number(variant.image.slice("@additional:".length));
      const index = uploads.findIndex((upload) => upload.slot === slot);
      if (index < 0) throw new Error("Choose the variant photo again");
      return { ...variant, image: `@upload:${index}` };
    }
    return variant;
  }));
}

function appendColorGalleries(fd: FormData, formData: ProductFormData, selectedColors: string[], removeImagesUrl: string[]) {
  const uploads = colorUploads(formData, selectedColors);
  const available = new Set([
    formData.mainImage ? "@main" : formData.mainImagePreview,
    ...formData.additionalImagePreviews.map((preview, slot) =>
      formData.additionalImages[slot] ? `@additional:${slot}` : preview),
  ].filter((ref) => ref && !removeImagesUrl.includes(ref)));
  const gallery = selectedColors.flatMap((colorId) => formData.colorGalleries.filter((entry) => entry.colorId === colorId))
    .map((entry) => ({
      colorId: entry.colorId,
      images: entry.images.filter((ref) => available.has(ref)).map((ref) => {
        if (ref === "@main") return { upload: "image" };
        if (ref.startsWith("@additional:")) {
          const slot = Number(ref.slice("@additional:".length));
          const index = uploads.findIndex((upload) => upload.slot === slot);
          if (!formData.additionalImages[slot]) throw new Error("A selected colour photo was removed");
          return { upload: "images", index };
        }
        return { url: ref };
      }),
    }));
  fd.append("colorGalleries", JSON.stringify(gallery));
}

export async function fetchProducts(isDeletedAt?: string, page = 1, limit = 50, search = "") {
  const response = await api.postRaw<PaginatedResponse<Product>>(
    "/api/admin/product/view", { isDeletedAt, page, limit, search },
  );
  return { products: response._data || [], pagination: response._pagination };
}

export async function deleteProduct(id: string) {
  return api.put("/api/admin/product/delete/" + id, { id });
}

export async function changeProductStatus(id: string) {
  return api.put("/api/admin/product/change-status/" + id);
}

export async function restoreProduct(id: string) {
  return api.put("/api/admin/product/restore/" + id);
}

export async function saveProduct({ formData, editingProduct }: { formData: FormData; editingProduct: Product | null }) {
  const url = editingProduct
    ? `/api/admin/product/update/${editingProduct._id}`
    : "/api/admin/product/create";
  return editingProduct ? api.put(url, formData) : api.post(url, formData);
}

export function buildProductFormData(
  formData: ProductFormData,
  selectedCategory: string[],
  selectedSubCategory: string[],
  selectedColors: string[],
  removeImagesUrl: string[],
  removeGiftImagesUrl: string[] = [],
): FormData {
  const fd = new FormData();
  fd.append("name", formData.name);
  fd.append("description", formData.description);
  if (formData.sku) fd.append("sku", formData.sku);
  if (formData.tags.length > 0) formData.tags.forEach((tag) => fd.append("tags[]", tag));
  if (formData.videoUrl) fd.append("videoUrl", formData.videoUrl);
  fd.append("code", formData.code);
  fd.append("price", formData.price);
  fd.append("discount_price", formData.discount_price);
  fd.append("stock", formData.stock);
  fd.append("estimated_delivery_time", formData.estimated_delivery_time);
  fd.append("order", String(formData.order));
  fd.append("status", formData.status);
  fd.append("isNewArrival", String(formData.isNewArrival));
  fd.append("isPersonalized", String(formData.isPersonalized));
  fd.append("isGift", String(formData.isGift));
  fd.append("isBestSeller", String(formData.isBestSeller));
  selectedCategory.forEach((cat) => fd.append("category[]", cat));
  selectedSubCategory.forEach((sub) => fd.append("subCategory[]", sub));
  selectedColors.forEach((c) => fd.append("colors[]", c));
  appendColorGalleries(fd, formData, selectedColors, removeImagesUrl);
  if (formData.mainImage) fd.append("image", formData.mainImage);
  const uploads = colorUploads(formData, selectedColors);
  uploads.forEach(({ file }) => fd.append("images", file));
  formData.giftImages?.forEach((file) => { if (file) fd.append("giftImages", file); });
  removeImagesUrl.forEach((url) => fd.append("removeImagesUrl[]", url));
  removeGiftImagesUrl.forEach((url) => fd.append("removeGiftImagesUrl[]", url));
  // Variants are sent as a single JSON string (FormData has no nested arrays)
  fd.append("variants", variantJson(formData, uploads));
  return fd;
}

/**
 * Fields that should always be included in the update FormData,
 * regardless of whether they changed (files, removal requests).
 */
const ALWAYS_INCLUDE_FIELDS = new Set([
  "mainImage",
  "additionalImages",
  "giftImages",
]);

/**
 * Build a FormData containing ONLY the fields that differ from the initial
 * snapshot. Used for updates so we don't send 20+ fields when only 1 changed.
 *
 * @param formData       Current form values
 * @param initialData    Snapshot of form values when the drawer opened
 * @param selections     Current multi-select arrays
 * @param initialSelections Initial multi-select snapshots
 * @param removeUrls     Current removal URL arrays
 */
export function buildUpdateFormData(
  formData: ProductFormData,
  initialData: ProductFormData,
  selections: {
    category: string[];
    subCategory: string[];
    colors: string[];
  },
  initialSelections: {
    category: string[];
    subCategory: string[];
    colors: string[];
  },
  removeImagesUrl: string[],
  removeGiftImagesUrl: string[] = [],
): FormData {
  const fd = new FormData();

  // Compare scalar fields (string, number, boolean) and include if changed
  const scalarFields: (keyof ProductFormData)[] = [
    "name", "description", "sku",
    "videoUrl", "code", "price", "discount_price", "stock",
    "estimated_delivery_time", "status", "order",
    "isNewArrival", "isBestSeller", "isPersonalized", "isGift",
  ];

  for (const field of scalarFields) {
    const curr = formData[field];
    const init = initialData[field];
    if (String(curr) !== String(init)) {
      fd.append(field, String(curr));
    }
  }

  // Tags array
  if (JSON.stringify(formData.tags) !== JSON.stringify(initialData.tags)) {
    formData.tags.forEach((tag) => fd.append("tags[]", tag));
  }

  // Multi-select arrays
  const selectionKeys: (keyof typeof selections)[] = ["category", "subCategory", "colors"];
  for (const key of selectionKeys) {
    const curr = selections[key];
    const init = initialSelections[key];
    if (JSON.stringify([...curr].sort()) !== JSON.stringify([...init].sort())) {
      curr.forEach((id) => fd.append(`${key}[]`, id));
    }
  }

  // Files — always include if present
  if (formData.mainImage) fd.append("image", formData.mainImage);
  const uploads = colorUploads(formData, selections.colors);
  uploads.forEach(({ file }) => fd.append("images", file));
  formData.giftImages?.forEach((file) => { if (file) fd.append("giftImages", file); });
  appendColorGalleries(fd, formData, selections.colors, removeImagesUrl);

  // Removal URLs — always include if non-empty
  removeImagesUrl.forEach((url) => fd.append("removeImagesUrl[]", url));
  removeGiftImagesUrl.forEach((url) => fd.append("removeGiftImagesUrl[]", url));

  // Variants — compare JSON and include only when changed
  if (JSON.stringify(formData.variants) !== JSON.stringify(initialData.variants)) {
    fd.append("variants", variantJson(formData, uploads));
  }

  return fd;
}
