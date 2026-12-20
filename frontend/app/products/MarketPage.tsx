import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { BuyerMarket } from "@/components/market/buyer/BuyerMarket";
import { MARKET_PAGE_SIZE } from "@/lib/productFilters";
import { publicApi, PublicApiError, type CatalogFilters } from "@/lib/publicApi";

// Keep the catalogue and shared lot URLs server-rendered, including the
// viewer's price permissions. The browser handles subsequent inspections.
export async function MarketPage({ filters, id }: { filters: CatalogFilters; id?: string }) {
  const viewer = { cookie: (await cookies()).toString() };
  const [page, facets, detail] = await Promise.allSettled([
    publicApi.listProducts({ ...filters, limit: MARKET_PAGE_SIZE }, viewer),
    publicApi.facets(viewer),
    id ? publicApi.getProduct(id, viewer) : null,
  ]);
  if (detail.status === "rejected" && detail.reason instanceof PublicApiError &&
      [404, 422].includes(detail.reason.status)) notFound();
  return <BuyerMarket initial={{
    filters, id,
    page: page.status === "fulfilled" ? page.value : null,
    facets: facets.status === "fulfilled" ? facets.value : null,
    detail: detail.status === "fulfilled" ? detail.value : null,
  }} />;
}
