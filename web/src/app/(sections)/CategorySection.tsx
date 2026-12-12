import { getNavCategories } from "@/lib/home-data";
import CategorySectionView, {
  type CategoryItem,
  type CategoryLayout,
  type CategoryStyle,
} from "./CategorySectionView";

interface CategoryConfigItem {
  _id?: string;
  name?: string;
  slug?: string;
  image?: string;
}

export interface CategorySectionProps {
  heading?: string;
  eyebrow?: string;
  layout?: CategoryLayout;
  style?: CategoryStyle;
  /** `catalog` lists every category (or subcategory); `custom` uses the picks. */
  source?: "catalog" | "custom";
  catalogLevel?: "category" | "subcategory";
  limit?: number;
  picked?: CategoryConfigItem[];
  viewAllHref?: string;
}

const DEFAULT_VIEW_ALL = "/category/shop-by-category";

/**
 * Category section. Shows top-level categories or subcategories, either from the
 * catalog or the items picked in the admin panel, in a slider or a grid.
 */
export default async function CategorySection({
  heading,
  eyebrow,
  layout = "slider",
  style = "medallion",
  source = "catalog",
  catalogLevel = "category",
  limit,
  picked,
  viewAllHref = DEFAULT_VIEW_ALL,
}: CategorySectionProps) {
  const categories = await getNavCategories();

  let items: { id: string; name: string; slug: string; image?: string }[] = [];

  if (source === "custom") {
    items = (picked ?? []).flatMap((item) =>
      item?.name && item?.slug
        ? [{ id: item._id ?? item.slug, name: item.name, slug: item.slug, image: item.image }]
        : [],
    );
  } else if (catalogLevel === "subcategory") {
    items = categories.flatMap((cat) =>
      (cat.subCategories ?? []).flatMap((sub) =>
        sub?.name && sub?.slug && cat.slug
          ? [
              {
                id: sub._id ?? `${cat.slug}/${sub.slug}`,
                name: sub.name,
                slug: `${cat.slug}/${sub.slug}`,
                image: sub.image,
              },
            ]
          : [],
      ),
    );
  } else {
    items = categories.flatMap((cat) =>
      cat?.name && cat?.slug
        ? [{ id: cat._id ?? cat.slug, name: cat.name, slug: cat.slug, image: cat.image }]
        : [],
    );
  }

  if (typeof limit === "number" && limit > 0) items = items.slice(0, limit);

  const cards: CategoryItem[] = items.map(({ id, name, slug, image }) => ({
    id,
    name,
    href: `/category/${slug}`,
    image: image || "",
  }));

  return (
    <CategorySectionView
      items={cards}
      layout={layout}
      style={style}
      heading={heading}
      eyebrow={eyebrow}
      viewAllHref={viewAllHref}
    />
  );
}
