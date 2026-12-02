// Render checks for the color-only admin upload flow; no files are uploaded.
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
globalThis.React = React;
const { default: ProductForm } = await import("../components/product/ProductForm.tsx");
const { INITIAL_FORM_STATE, buildProductFormData } = await import("../lib/products-api.ts");
const { getCategoryHref } = await import("../../web/src/lib/category-nav.ts");
const noop = () => {};
const render = (selectedColors) => renderToStaticMarkup(React.createElement(ProductForm, {
  formData: INITIAL_FORM_STATE, setFormData: noop, selectedCategory: [], setSelectedCategory: noop,
  selectedSubCategory: [], setSelectedSubCategory: noop, selectedColors, setSelectedColors: noop,
  removeImagesUrl: [], toggleRemoveImagesUrl: noop, removeGiftImagesUrl: [], toggleRemoveGiftImagesUrl: noop,
  categories: [], subCategories: [], colors: [{ _id: "red", name: "Red", code: "#ff0000" }, { _id: "blue", name: "Blue", code: "#0000ff" }],
  tagLoading: false, handleAutoTag: noop, handleMainImageChange: noop, handleAdditionalImageChange: noop,
  handleGiftImageChange: noop, removeMainImage: noop, removeAdditionalImage: noop, removeGiftImage: noop,
  isMobile: false, isSaving: false, editingProduct: false, closeDrawer: noop, handleSubmit: noop,
}));
assert.equal((render([]).match(/type="file"/g) ?? []).length, 0);
assert.equal((render(["red"]).match(/type="file"/g) ?? []).length, 4);
assert.equal((render(["red", "blue"]).match(/type="file"/g) ?? []).length, 8);
const red = new File(["red"], "red.webp", { type: "image/webp" });
const blue = new File(["blue"], "blue.webp", { type: "image/webp" });
const form = { ...INITIAL_FORM_STATE, additionalImages: [null, red, null, blue],
  additionalImagePreviews: ["", "blob:red", "", "blob:blue"],
  colorGalleries: [{ colorId: "blue", images: ["@additional:3"] }, { colorId: "red", images: ["@additional:1"] }],
};
const data = buildProductFormData(form, [], [], ["red", "blue"], []);
assert.deepEqual(JSON.parse(data.get("colorGalleries")), [
  { colorId: "red", images: [{ upload: "images", index: 0 }] },
  { colorId: "blue", images: [{ upload: "images", index: 1 }] },
]);
assert.equal(data.get("image"), null, "no separate main upload required");
assert.deepEqual(data.getAll("images").map((file) => file.name), ["red.webp", "blue.webp"]);
const onlyBlue = buildProductFormData(form, [], [], ["blue"], []);
assert.deepEqual(onlyBlue.getAll("images").map((file) => file.name), ["blue.webp"]);
assert.deepEqual(JSON.parse(onlyBlue.get("colorGalleries")), [{ colorId: "blue", images: [{ upload: "images", index: 0 }] }]);
console.log("Color photo regressions passed: 0/4/8 inputs, selection order, file-reference mapping and cover without a separate upload.");
const categories = [{ name: "Ring", slug: "ring" }, { name: "Earrings", slug: "earrings" }, { name: "Chain Pendant", slug: "chain-pendant" }];
assert.equal(getCategoryHref(categories, "earring"), "/category/earrings");
assert.equal(getCategoryHref(categories, "chains"), "/category/chain-pendant");
assert.equal(getCategoryHref(categories, "bangles"), "/category/shop-by-category?q=bangles");
assert.equal(getCategoryHref([]), "/category/shop-by-category");
console.log("Category link regressions passed: singular/plural terms, compound categories and safe collection fallback.");
