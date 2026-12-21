"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import NewMultiSelect from "../NewMultiSelect";
import TagsInput from "../TagsInput";
import AiAssistButton from "@/components/ai-assist-button";
import { Cloud, ChevronDown, X, Sparkles, Loader2, Plus } from "lucide-react";
import ColorPhotoGallery from "./ColorPhotoGallery";
import type { ProductFormData, BooleanKeys, ProductVariant } from "@/lib/types";
import { useState } from "react";

type VariantField = keyof Pick<ProductVariant, "name" | "quantity" | "price" | "mrp">;

/** Preview for a variant photo reference. */
function variantPhotoPreview(formData: ProductFormData, ref?: string) {
  if (!ref) return "";
  if (ref === "@main") return formData.mainImagePreview || "";
  if (ref.startsWith("@additional:")) {
    return formData.additionalImagePreviews[Number(ref.slice("@additional:".length))] || "";
  }
  return ref;
}

/** Update one field of a variant row (name as string, numbers as numbers). */
const updateVariant = (
  formData: ProductFormData,
  setFormData: (d: ProductFormData | ((prev: ProductFormData) => ProductFormData)) => void,
  index: number,
  field: VariantField,
  value: string,
) => {
  const variants = formData.variants.map((v, i) => {
    if (i !== index) return v;
    if (field === "name") return { ...v, name: value };
    const num = value === "" ? null : Number(value);
    return { ...v, [field]: num } as ProductVariant;
  });
  setFormData({ ...formData, variants });
};

interface ProductFormProps {
  formData: ProductFormData;
  setFormData: (d: ProductFormData | ((prev: ProductFormData) => ProductFormData)) => void;
  selectedCategory: string[];
  setSelectedCategory: (v: string[]) => void;
  selectedSubCategory: string[];
  setSelectedSubCategory: (v: string[]) => void;
  selectedColors: string[];
  setSelectedColors: (v: string[]) => void;
  removeGiftImagesUrl: string[];
  toggleRemoveGiftImagesUrl: (url: string) => void;
  categories: { _id: string; name: string }[];
  subCategories: { _id: string; name: string }[];
  colors: { _id: string; name: string; code: string }[];
  tagLoading: boolean;
  handleAutoTag: () => void;
  handleGiftImageChange: (e: React.ChangeEvent<HTMLInputElement>, index: number) => void;
  removeGiftImage: (index: number) => void;
  isMobile: boolean;
  isSaving: boolean;
  editingProduct: boolean;
  closeDrawer: () => void;
  handleSubmit: (e: React.FormEvent) => void;
}

const TOGGLES: { id: BooleanKeys; label: string }[] = [
  { id: "isNewArrival", label: "New Arrival" },
  { id: "isBestSeller", label: "Best Seller" },
  { id: "isPersonalized", label: "Personalized" },
  { id: "isGift", label: "Gift" },
];

function FormSection({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <>
      <Collapsible defaultOpen={defaultOpen}>
        <CollapsibleTrigger className="flex items-center justify-between w-full py-3 text-left group">
          <h3 className="text-lg font-medium">{title}</h3>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>{children}</CollapsibleContent>
      </Collapsible>
      <Separator />
    </>
  );
}

export default function ProductForm({
  formData, setFormData,
  selectedCategory, setSelectedCategory,
  selectedSubCategory, setSelectedSubCategory,
  selectedColors, setSelectedColors,

  removeGiftImagesUrl, toggleRemoveGiftImagesUrl,
  categories, subCategories, colors,
  tagLoading, handleAutoTag,
  handleGiftImageChange,
  removeGiftImage,
  isMobile, isSaving, editingProduct, closeDrawer, handleSubmit,
}: ProductFormProps) {
  const [galleryUploadError, setGalleryUploadError] = useState("");
  const u = (val: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFormData({ ...formData, [val]: e.target.value });

  const colorImageLimit = 4;

  /** Append one photo to a colour gallery in a free upload slot. */
  const addColorPhoto = (colorId: string, file: File) => {
    setGalleryUploadError("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setGalleryUploadError("Choose a JPG, PNG or WebP image up to 5 MB.");
      return;
    }
    setFormData((previous) => {
      const current = previous.colorGalleries.find((entry) => entry.colorId === colorId)?.images ?? [];
      if (current.length >= colorImageLimit) return previous;
      const additionalImages = [...previous.additionalImages];
      const additionalImagePreviews = [...previous.additionalImagePreviews];
      let slot = additionalImagePreviews.findIndex((preview, index) => !preview && !additionalImages[index]);
      if (slot < 0) slot = additionalImages.length;
      additionalImages[slot] = file;
      additionalImagePreviews[slot] = URL.createObjectURL(file);
      return {
        ...previous,
        additionalImages,
        additionalImagePreviews,
        colorGalleries: [
          ...previous.colorGalleries.filter((entry) => entry.colorId !== colorId),
          { colorId, images: [...current, `@additional:${slot}`].slice(0, colorImageLimit) },
        ],
      };
    });
  };

  /** Remove one photo and free its upload slot. */
  const removeColorPhoto = (colorId: string, ref: string) => {
    setGalleryUploadError("");
    setFormData((previous) => {
      const additionalImages = [...previous.additionalImages];
      const additionalImagePreviews = [...previous.additionalImagePreviews];
      if (ref.startsWith("@additional:")) {
        const slot = Number(ref.split(":")[1]);
        if (additionalImagePreviews[slot]?.startsWith("blob:")) URL.revokeObjectURL(additionalImagePreviews[slot]);
        additionalImages[slot] = null;
        additionalImagePreviews[slot] = "";
      }
      return {
        ...previous,
        additionalImages,
        additionalImagePreviews,
        colorGalleries: previous.colorGalleries.map((entry) =>
          entry.colorId === colorId ? { ...entry, images: entry.images.filter((item) => item !== ref) } : entry,
        ),
      };
    });
  };

  /** Replace the photo order of one colour. The first photo is the cover. */
  const reorderColorPhotos = (colorId: string, images: string[]) => {
    setFormData((previous) => {
      const exists = previous.colorGalleries.some((entry) => entry.colorId === colorId);
      return {
        ...previous,
        colorGalleries: exists
          ? previous.colorGalleries.map((entry) =>
              entry.colorId === colorId ? { ...entry, images: images.slice(0, colorImageLimit) } : entry,
            )
          : [...previous.colorGalleries, { colorId, images: images.slice(0, colorImageLimit) }],
      };
    });
  };
  /** Put a chosen photo in the next free upload slot and attach it to a variant. */
  const addVariantPhoto = (index: number, file: File) => {
    setGalleryUploadError("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setGalleryUploadError("Choose a JPG, PNG or WebP image up to 5 MB.");
      return;
    }
    setFormData((previous) => {
      const slot = previous.additionalImages.findIndex((current, i) =>
        !current && !previous.additionalImagePreviews[i] && !previous.variants.some((v) => v.image === `@additional:${i}`));
      if (slot < 0) {
        setGalleryUploadError("No free upload slot left. Remove a colour or variant photo first.");
        return previous;
      }
      const additionalImages = [...previous.additionalImages];
      const additionalImagePreviews = [...previous.additionalImagePreviews];
      additionalImages[slot] = file;
      additionalImagePreviews[slot] = URL.createObjectURL(file);
      const variants = previous.variants.map((variant, i) => i === index ? { ...variant, image: `@additional:${slot}` } : variant);
      return { ...previous, additionalImages, additionalImagePreviews, variants };
    });
  };

  const removeVariantPhoto = (index: number) => {
    setFormData((previous) => {
      const target = previous.variants[index]?.image ?? "";
      const additionalImages = [...previous.additionalImages];
      const additionalImagePreviews = [...previous.additionalImagePreviews];
      if (target.startsWith("@additional:")) {
        const slot = Number(target.slice("@additional:".length));
        const stillUsed = previous.variants.some((v, i) => i !== index && v.image === target)
          || previous.colorGalleries.some((entry) => entry.images.includes(target));
        if (!stillUsed) {
          if (additionalImagePreviews[slot]?.startsWith("blob:")) URL.revokeObjectURL(additionalImagePreviews[slot]);
          additionalImages[slot] = null;
          additionalImagePreviews[slot] = "";
        }
      }
      return {
        ...previous,
        additionalImages,
        additionalImagePreviews,
        variants: previous.variants.map((variant, i) => i === index ? { ...variant, image: "" } : variant),
      };
    });
  };

  const previewFor = (ref?: string) => !ref ? "" : ref === "@main"
    ? formData.mainImagePreview : ref.startsWith("@additional:")
      ? formData.additionalImagePreviews[Number(ref.split(":")[1])] : ref;

  return (
    <form onSubmit={handleSubmit} className="space-y-0">
      {/* Section 1: Basic Information */}
      <FormSection title="Basic Information" defaultOpen>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4">
          <div className="space-y-2">
            <Label htmlFor="name">Product Name *</Label>
            <Input id="name" value={formData.name} onChange={u("name")} placeholder="Enter product name" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="price">Price *</Label>
            <Input type="number" id="price" value={formData.price} onChange={u("price")} placeholder="Enter price" min="0" step="0.01" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="discount_price">Discount Price *</Label>
            <Input type="number" id="discount_price" value={formData.discount_price} onChange={u("discount_price")} placeholder="Enter discount price" min="0" step="0.01" required />
          </div>
        </div>
      </FormSection>

      {/* Section 2: Description */}
      <FormSection title="Description" defaultOpen={!isMobile}>
        <div className="space-y-2 pb-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="description">Full Description *</Label>
            <AiAssistButton
              context={{
                name: formData.name,
                category: selectedCategory.length ? categories.filter((c) => selectedCategory.includes(c._id)).map((c) => c.name).join(", ") : "",

                 price: formData.price,
              }}
              onResult={(text) => setFormData({ ...formData, description: text })}
            />
          </div>
          <Textarea id="description" value={formData.description} onChange={u("description")} placeholder="Enter full description" className="min-h-[120px]" required />
        </div>
      </FormSection>

      {/* Section 3: Categories & Tags */}
      <FormSection title="Categories & Tags" defaultOpen={!isMobile}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4">
          <div className="space-y-2">
            <Label>Category *</Label>
            <NewMultiSelect category={categories} categoryId={selectedCategory} setCategoryId={setSelectedCategory} placeholder="Select categories..." />
          </div>
          <div className="space-y-2">
            <Label>Subcategory</Label>
            <NewMultiSelect category={subCategories} categoryId={selectedSubCategory} setCategoryId={setSelectedSubCategory} placeholder="Select subcategories..." disabled={selectedCategory.length === 0} />
          </div>
          <div className="space-y-2">
            <Label>Colors</Label>
            <NewMultiSelect category={colors} categoryId={selectedColors} setCategoryId={setSelectedColors} placeholder="Select colors..." />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Tags</Label>
              <Button type="button" variant="outline" size="sm" disabled={!formData.name || tagLoading} onClick={handleAutoTag} className="gap-2">
                {tagLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {tagLoading ? "Generating..." : "Auto-tag with AI"}
              </Button>
            </div>
            <div className="max-w-md">
              <TagsInput value={formData.tags} onChange={(tags) => setFormData({ ...formData, tags })} placeholder="Type a tag and press Enter" label="Product Tags" />
            </div>
          </div>
        </div>
      </FormSection>

      {/* Section 4: Product details */}
      <FormSection title="Product details" defaultOpen={!isMobile}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
          <div className="space-y-2">
            <Label htmlFor="sku">SKU</Label>
            <Input
              id="sku"
              value={formData.sku}
              onChange={u("sku")}
              placeholder={editingProduct ? "Edit SKU" : "Auto-generated on save"}
              readOnly={!editingProduct}
              className={!editingProduct ? "bg-muted/50 cursor-not-allowed" : ""}
            />
            {!editingProduct && (
              <p className="text-xs text-muted-foreground">SKU is auto-generated server-side (format: <span className="font-mono">YYMMDD-XXXX</span>). You can edit it after creating the product.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="videoUrl">Video URL</Label>
            <div className="flex gap-2">
              <Input
                id="videoUrl"
                value={formData.videoUrl}
                onChange={u("videoUrl")}
                placeholder="e.g. https://youtube.com/watch?v=..."
                className="flex-1"
              />
              {formData.videoUrl && editingProduct && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setFormData({ ...formData, videoUrl: "" })}
                  title="Clear video URL"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">YouTube, Vimeo, or direct .mp4 / .webm link</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="stock">Stock *</Label>
            <Input type="number" id="stock" value={formData.stock} onChange={u("stock")} placeholder="Enter available stock" min="0" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="estimated_delivery_time">Estimated Delivery Time *</Label>
            <Input id="estimated_delivery_time" value={formData.estimated_delivery_time} onChange={u("estimated_delivery_time")} placeholder="e.g., 3-5 business days" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="order">Display Order</Label>
            <Input type="number" id="order" value={formData.order} onChange={(e) => setFormData({ ...formData, order: parseInt(e.target.value) || 0 })} placeholder="Enter display order" min="0" />
          </div>
        </div>
      </FormSection>


      {/* Section 6: Buy Now Variants (quantity tiers & add-ons) */}
      <FormSection title="Buy Now Variants (Offers)" defaultOpen={false}>
        <div className="space-y-4 pb-4">
          <p className="text-sm text-muted-foreground">
            Optional pack offers shown on the product page (Buy Now only — not
            available in cart). A pack like &ldquo;Pack of 5 @ ₹100&rdquo; lets
            customers buy more for a better per-unit price.
          </p>

          {formData.variants.map((variant, index) => (
            <div
              key={index}
              className="border border-border rounded-lg p-4 space-y-3 bg-muted/20"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Variant {index + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      variants: formData.variants.filter((_, i) => i !== index),
                    })
                  }
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 w-8 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label>Name *</Label>
                  <Input
                    value={variant.name}
                    onChange={(e) =>
                      updateVariant(formData, setFormData, index, "name", e.target.value)
                    }
                    placeholder="e.g. Pack of 5"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Quantity (pcs) *</Label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={variant.quantity}
                    onChange={(e) =>
                      updateVariant(formData, setFormData, index, "quantity", e.target.value)
                    }
                    placeholder="e.g. 5"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Pack Price (₹) *</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.price}
                    onChange={(e) =>
                      updateVariant(formData, setFormData, index, "price", e.target.value)
                    }
                    placeholder="e.g. 100"
                  />
                </div>
                <div className="col-span-2 lg:col-span-4 space-y-1.5">
                  <Label>MRP (₹) — optional strikethrough</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={variant.mrp ?? ""}
                    onChange={(e) =>
                      updateVariant(formData, setFormData, index, "mrp", e.target.value)
                    }
                    placeholder="e.g. 125 (original pack price)"
                  />
                </div>
                <div className="col-span-2 lg:col-span-4 space-y-2">
                  <Label>Variant photo — optional</Label>
                  <div className="flex items-center gap-3">
                    {variant.image ? (
                      <div className="relative size-16 overflow-hidden rounded-md border bg-muted">
                        {variantPhotoPreview(formData, variant.image) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={variantPhotoPreview(formData, variant.image)} alt={`Variant ${index + 1}`} className="size-full object-cover" />
                        ) : null}
                        <button
                          type="button"
                          onClick={() => removeVariantPhoto(index)}
                          aria-label={`Remove photo for variant ${index + 1}`}
                          className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ) : null}
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                      <Cloud className="size-4" />
                      {variant.image ? "Change photo" : "Upload photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) addVariantPhoto(index, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setFormData({
                ...formData,
                variants: [
                  ...formData.variants,
                  { name: "", quantity: 1, price: 0, mrp: null, image: "" },
                ],
              })
            }
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Variant
          </Button>
        </div>
      </FormSection>

      {/* Section 7: Status Toggles */}
      <FormSection title="Status Toggles" defaultOpen={!isMobile}>
        <div className="space-y-4 pb-4">
          <div className="max-w-xs">
            <Label htmlFor="product-status">Listing Status</Label>
            <Select value={formData.status} onValueChange={(val: "active" | "inactive" | "draft") => setFormData({ ...formData, status: val })}>
              <SelectTrigger id="product-status" className="mt-1"><SelectValue placeholder="Select status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active — Visible on website</SelectItem>
                <SelectItem value="inactive">Inactive — Hidden from website</SelectItem>
                <SelectItem value="draft">Draft — Not published yet</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {TOGGLES.map((toggle) => (
              <div key={toggle.id} className="flex items-center space-x-2">
                <Checkbox id={toggle.id} checked={formData[toggle.id] ?? false}
                  onCheckedChange={(checked: boolean) => setFormData({ ...formData, [toggle.id]: checked })} />
                <Label htmlFor={toggle.id} className="cursor-pointer">{toggle.label}</Label>
              </div>
            ))}
          </div>
        </div>
      </FormSection>

      {selectedColors.length > 0 && (
        <FormSection title="Photos by colour" defaultOpen>
          <div className="space-y-5 pb-4">
            <p className="text-sm text-muted-foreground">Add up to four photos per colour. Drag a photo to reorder it. The first photo is the cover; the first selected colour supplies the product cover.</p>
            {galleryUploadError && <p role="alert" className="text-sm text-destructive">{galleryUploadError}</p>}
            {selectedColors.map((colorId) => {
              const color = colors.find((item) => item._id === colorId);
              const selected = formData.colorGalleries.find((entry) => entry.colorId === colorId)?.images ?? [];
              return <section key={colorId} className="space-y-3 rounded-lg border p-4" aria-label={`${color?.name ?? "Colour"} photos`}>
                <h4 className="flex items-center gap-2 font-medium"><span className="size-4 rounded-full border" style={{ backgroundColor: color?.code }} />{color?.name ?? "Colour"}</h4>
                <ColorPhotoGallery
                  colorName={color?.name ?? "Colour"}
                  images={selected}
                  limit={colorImageLimit}
                  disabled={isSaving}
                  previewFor={previewFor}
                  onAdd={(file) => addColorPhoto(colorId, file)}
                  onRemove={(ref) => removeColorPhoto(colorId, ref)}
                  onReorder={(images) => reorderColorPhotos(colorId, images)}
                />
              </section>;
            })}
          </div>
        </FormSection>
      )}
      {selectedColors.length > 0 && formData.isGift && (
      <FormSection title="Gift Images" defaultOpen={!isMobile}>
        <div className="space-y-4 pb-4">
          <p className="text-sm text-muted-foreground">Upload images related to gift packaging / presentation. Displayed below the product description.</p>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {formData.giftImages?.map((_, index) => (
              <div key={index} className="flex flex-col items-center gap-2">
                <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed rounded-lg cursor-pointer bg-muted hover:bg-accent transition border-amber-200">
                  <div className="flex flex-col items-center justify-center"><Cloud /><p className="text-xs text-muted-foreground mt-1">Gift Image {index + 1}</p></div>
                  <input type="file" className="hidden" accept="image/*" onChange={(e) => handleGiftImageChange(e, index)} />
                </label>
                {formData.giftImagePreviews[index] && (
                  <div className="relative w-16 h-16">
                    <img src={formData.giftImagePreviews[index]} alt={`Gift ${index + 1}`} className="w-full h-full object-cover rounded" />
                    <button type="button" onClick={() => removeGiftImage(index)} className="absolute -top-2 -right-2 bg-destructive text-white rounded-full p-1 hover:bg-destructive/90"><X className="w-3 h-3" /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {formData.giftImagePreviews?.some((url) => url?.startsWith(`https://${process.env.NEXT_PUBLIC_CDN_HOST || "cdn.ratnavya.in"}/`)) && (
            <div className="space-y-2">
              <Label>Gift Images to Remove</Label>
              <div className="flex flex-col space-y-2">
                {formData.giftImagePreviews?.map((url, index) =>
                  url?.startsWith(`https://${process.env.NEXT_PUBLIC_CDN_HOST || "cdn.ratnavya.in"}/`) && (
                    <div key={index} className="flex items-center space-x-2">
                      <input type="text" value={url} readOnly className="flex-1 border border-input rounded px-2 py-1 bg-background text-sm" />
                      <button type="button" onClick={() => toggleRemoveGiftImagesUrl(url)} className="bg-destructive text-white rounded px-2 py-1 text-sm hover:bg-destructive/90">
                        {removeGiftImagesUrl.includes(url) ? "Undo" : "Remove"}
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </FormSection>

      )}

      {/* Form Actions */}
      <div className="flex justify-end space-x-4 py-4">
        <Button type="button" variant="outline" onClick={closeDrawer}>Cancel</Button>
        <Button disabled={isSaving} type="submit">
          {isSaving ? "Saving..." : editingProduct ? "Update Product" : "Create Product"}
        </Button>
      </div>
    </form>
  );
}
