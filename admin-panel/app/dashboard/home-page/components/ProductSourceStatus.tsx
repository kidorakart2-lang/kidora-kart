"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { SectionConfig } from "../types"

export default function ProductSourceStatus({ config }: { config: SectionConfig }) {
  const source = config.source
  const slug = String(config.categorySlug ?? "").trim()
  const enabled = (source === "category" || source === "subcategory") && !!slug
  const { data, isError, isPending } = useQuery({
    queryKey: ["home-product-source", source, slug],
    enabled,
    queryFn: async () => {
      let path = slug
      if (source === "subcategory" && !slug.includes("/")) {
        const categories = await api.get<{ slug: string; subCategories?: { slug: string }[] }[]>("/api/website/nav")
        const parent = categories.find((category) => category.subCategories?.some((sub) => sub.slug === slug))
        if (!parent) return 0
        path = `${parent.slug}/${slug}`
      }
      if (!path.includes("/")) path += "/all"
      const result = await api.postRaw(`/api/website/product/get-by-category/${path.split("/").map(encodeURIComponent).join("/")}?limit=1`, {}) as { _data?: unknown[]; _pagination?: { total: number } }
      return result._pagination?.total ?? result._data?.length ?? 0
    },
    staleTime: 30_000,
  })

  if (source !== "category" && source !== "subcategory") return null
  if (!slug) return <p className="text-xs text-destructive">Choose a category before publishing this product section.</p>
  if (isPending) return <p className="text-xs text-muted-foreground">Checking published products…</p>
  if (isError) return <p className="text-xs text-destructive">Could not check products. Check the category listing before publishing.</p>
  return <p className={`text-xs ${data ? "text-muted-foreground" : "text-destructive"}`}>
    {data ? `${data} published product${data === 1 ? "" : "s"} available.` : "This category has no published products. Assign active products to it or choose another source. The storefront will show an empty collection message."}
  </p>
}
