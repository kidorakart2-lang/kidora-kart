"use client";

import { useState } from "react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";

export interface ProductData {
  _id: string;
  name: string;
  slug: string;
  image: string;
  images: string[];
  colorGalleries?: { colorId: string; images: string[] }[];
  colors?: { _id: string; name: string; code: string }[];
  category?: { _id: string; name: string }[];
  subCategory?: { _id: string; name: string }[];
  description: string;
  code: string;
  sku?: string;
  tags?: string[];
  price: number;
  discount_price?: number;
  stock: number;
  status: "active" | "inactive" | "draft";
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isPersonalized?: boolean;
  isGift?: boolean;
  estimated_delivery_time?: string;
}

const formatPrice = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);

export default function ProductDetails({ product }: { product: ProductData }) {
  const [colorId, setColorId] = useState(product.colors?.[0]?._id ?? "");
  const [selectedImage, setSelectedImage] = useState("");
  const gallery = product.colorGalleries?.find((entry) => String(entry.colorId) === colorId)?.images;
  const images = gallery?.length ? gallery : [product.image, ...(product.images ?? [])].filter(Boolean);
  const mainImage = images.includes(selectedImage) ? selectedImage : images[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-label="Product photos" className="space-y-3">
          <div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
            {mainImage && <Image src={mainImage} alt={product.name} fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover" priority />}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {images.map((image, index) => (
              <button key={image} type="button" aria-label={`Show photo ${index + 1}`}
                aria-pressed={mainImage === image}
                onClick={() => setSelectedImage(image)}
                className={`relative aspect-square overflow-hidden rounded-md border-2 focus-visible:outline-2 ${mainImage === image ? "border-primary" : "border-transparent"}`}>
                <Image src={image} alt="" fill sizes="120px" className="object-cover" />
              </button>
            ))}
          </div>
        </section>
        <section className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{product.status}</Badge>
            {product.isNewArrival && <Badge>New arrival</Badge>}
            {product.isBestSeller && <Badge>Best seller</Badge>}
          </div>
          <div>
            <h1 className="text-3xl font-semibold">{product.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{product.slug}</p>
          </div>
          <div className="flex items-baseline gap-3">
            <strong className="text-2xl">{formatPrice(product.discount_price ?? product.price)}</strong>
            {product.discount_price != null && product.discount_price < product.price &&
              <span className="text-muted-foreground line-through">{formatPrice(product.price)}</span>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted-foreground">Stock</dt><dd>{product.stock}</dd></div>
            <div><dt className="text-muted-foreground">Code</dt><dd>{product.code}</dd></div>
            {product.sku && <div><dt className="text-muted-foreground">SKU</dt><dd>{product.sku.replace(/^TOY-/i, "RAT-")}</dd></div>}
            {product.estimated_delivery_time && <div><dt className="text-muted-foreground">Delivery estimate</dt><dd>{product.estimated_delivery_time}</dd></div>}
            <div><dt className="text-muted-foreground">Category</dt><dd>{product.category?.map((entry) => entry.name).join(", ") || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Subcategory</dt><dd>{product.subCategory?.map((entry) => entry.name).join(", ") || "—"}</dd></div>
          </dl>
          {product.colors?.length ? (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Colours</legend>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((color) =>
                  <button key={color._id} type="button" aria-pressed={colorId === color._id}
                    onClick={() => { setColorId(color._id); setSelectedImage(""); }}
                    className={`rounded-full border px-3 py-2 text-sm focus-visible:outline-2 ${colorId === color._id ? "border-primary bg-primary/10" : "border-border"}`}>
                    {color.name}
                  </button>)}
              </div>
            </fieldset>
          ) : null}
          <div>
            <h2 className="font-medium">Description</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted-foreground">{product.description}</p>
          </div>
          {product.tags?.length ? <p className="text-sm text-muted-foreground">Tags: {product.tags.join(", ")}</p> : null}
        </section>
      </div>
    </main>
  );
}
