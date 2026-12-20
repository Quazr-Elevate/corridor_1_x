import { formatQty, priceRangeFigure } from "@/components/products/format";
import { commodityPhoto, MEDIA } from "@/lib/media";
import { photoUrl, type PublicProductCard, type PublicProductDetail, type CatalogFacets, type CatalogFilters, type PublicProductList } from "@/lib/publicApi";

export type Lot = PublicProductCard;
export type Initial = {
  filters: CatalogFilters; id?: string; detail: PublicProductDetail | null;
  page: PublicProductList | null; facets: CatalogFacets | null;
};
export function photo(lot: Lot, large = false) {
  const image = commodityPhoto(lot.category) ?? MEDIA.warehouse;
  return photoUrl(lot.photo) || image.webp[large ? 1280 : 640] || image.src;
}
export const origin = (lot: Lot) => [lot.originState, lot.originCountry].filter(Boolean).join(", ") || "—";
export const minimum = (lot: Lot) => formatQty(lot.moq, lot.unit) ?? "—";
export const listed = (lot: Lot) => formatQty(lot.quantity, lot.unit) ?? "—";
export const terms = (lot: Lot) => lot.incoterms.join(" · ") || "—";
export const price = (lot: Lot) => lot.priceVisible
  ? priceRangeFigure(lot.priceMin, lot.priceMax, lot.unit, lot.currency) : "Verified only";
export function warning(lot: Lot, amount?: string) {
  if (!amount) return "";
  if (lot.quantity && Number(amount) > Number(lot.quantity)) return "Only " + listed(lot) + " listed";
  if (lot.moq && Number(amount) < Number(lot.moq)) return "Minimum " + minimum(lot);
  return "";
}
export function lotUrl(lot: Lot) {
  return "/products/" + encodeURIComponent(lot.id);
}
