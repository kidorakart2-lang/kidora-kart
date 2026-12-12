import { getNavCategories } from "@/lib/home-data";
import type { CategoryData, SubCategoryData } from "@/types";
import CategoryCardsRail from "./CategoryCardsRail";

interface CategoryCardsSectionProps {
  heading?: string;
  sourceType?: string;
  selectedItemIds?: string[];
}

export default async function CategoryCardsSection({
  heading,
  sourceType,
  selectedItemIds,
}: CategoryCardsSectionProps) {
  const categories = await getNavCategories();

  if (sourceType && selectedItemIds && selectedItemIds.length > 0) {
    const displayItems: { _id: string; name: string; image: string; slug: string }[] = [];

    for (const cat of categories) {
      const catId = cat._id || "";
      const catName = cat.name || "";
      const catSlug = cat.slug || catId;

      if (sourceType === "category") {
        if (catId && selectedItemIds.includes(catId)) {
          displayItems.push({
            _id: catId,
            name: catName,
            image: cat.image || "",
            slug: catSlug,
          });
        }
      } else if (sourceType === "subCategory") {
        for (const sub of cat.subCategories || []) {
          const subId = sub._id || "";
          if (subId && selectedItemIds.includes(subId)) {
            displayItems.push({
              _id: subId,
              name: sub.name || "",
              image: sub.image || "",
              slug: `${catSlug}/${sub.slug || subId}`,
            });
          }
        }
      } else if (sourceType === "subSubCategory") {
        for (const sub of cat.subCategories || []) {
          const subId = sub._id || "";
          const subSlug = sub.slug || subId;
          const subSubs =
              (sub as { subSubCategories?: Array<{ _id?: string; name?: string; slug?: string; image?: string }> })
                .subSubCategories || [];
          for (const ssub of subSubs) {
            const ssubId = ssub._id || "";
            if (ssubId && selectedItemIds.includes(ssubId)) {
              displayItems.push({
                _id: ssubId,
                name: ssub.name || "",
                image: ssub.image || "",
                slug: `${catSlug}/${subSlug}/${ssub.slug || ssubId}`,
              });
            }
          }
        }
      }
    }

    if (displayItems.length === 0) return null;

    return (
      <div className="mx-auto w-full max-w-7xl overflow-hidden px-4 py-7">
        <div className="relative mb-6 text-center">
          <div className="inline-block relative">
            <h2 className="display-heading mb-2 text-3xl tracking-wide md:text-4xl">
              {heading || "Explore Our Collection"}
            </h2>
          </div>

          <p className="mt-2 text-sm text-muted-foreground md:text-base">
            Shop by Category
          </p>
        </div>

        <CategoryCardsRail
          variant="tile"
          items={displayItems.map((item) => ({
            id: item._id,
            name: item.name,
            href: `/category/${item.slug}`,
            image: item.image || "",
          }))}
        />
      </div>
    );
  }

  function getCategoryWithMensAndWomens(categories: CategoryData[]) {
    const categoryWithSubs = categories?.find(
      (cat: CategoryData) => cat?.subCategories && cat?.subCategories?.length > 0
    );

    if (!categoryWithSubs) {
      return [];
    }

    const filteredSubCategories = categoryWithSubs?.subCategories?.filter(
      (sub: SubCategoryData) => sub.name === "Mens" || sub.name === "Womens"
    );

    return [
      {
        ...categoryWithSubs,
        subCategories: filteredSubCategories,
      },
    ];
  }

  const result = getCategoryWithMensAndWomens(categories);

  if (!result[0]?.subCategories || result[0]?.subCategories?.length === 0) return null;

  return (
    <div className="w-full max-w-[100vw] mx-auto py-10 px-4 overflow-hidden">
      <div className="text-center mb-12 relative">
        <div className="inline-block relative">
          <h2 className="display-heading mb-3 text-4xl tracking-wide md:text-5xl">
            {heading || result[0].name}
          </h2>
        </div>

        <p className="mt-6 text-sm tracking-widest text-[var(--brand-ink)]/65 md:text-base">
            Shop by Category
          </p>
      </div>

      {result.map((category) => (
        <CategoryCardsRail
          key={category._id}
          variant="tile"
          items={(category.subCategories ?? []).map((subCategory) => ({
            id: subCategory._id ?? subCategory.slug ?? "",
            name: subCategory.name ?? "",
            href: `/category/${category.slug}/${subCategory.slug}`,
            image: subCategory.image ?? "",
          }))}
        />
      ))}
    </div>
  );
}
