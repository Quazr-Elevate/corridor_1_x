import { useEffect, useState } from "react";
import { MARKET_PAGE_SIZE, searchParamsFromFilters } from "@/lib/productFilters";
import { publicApi, type CatalogFilters, type PublicProductDetail, type PublicProductList } from "@/lib/publicApi";
import type { Initial } from "./model";

// The server's initial batch can supply several screen-sized pages. Subsequent
// queries use the cookie of the current viewer and discard superseded responses.
export function useCatalogue(initial: Initial, filters: CatalogFilters, viewer: string) {
  const key = searchParamsFromFilters(filters);
  const [page, setPage] = useState<{ key: string; viewer: string; data: PublicProductList | null }>({
    key: searchParamsFromFilters(initial.filters), viewer: "", data: initial.page,
  });
  const [facets, setFacets] = useState(initial.facets);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!viewer) return;
    const controller = new AbortController();
    const query = { ...Object.fromEntries(new URLSearchParams(key)), limit: MARKET_PAGE_SIZE };
    publicApi.listProducts(query, controller).then(data => {
      if (!controller.signal.aborted) setPage({ key, viewer, data });
    }).catch(() => { if (!controller.signal.aborted) setPage({ key, viewer, data: null }); });
    return () => controller.abort();
  }, [key, viewer, attempt]);
  useEffect(() => {
    if (initial.facets && !attempt) return;
    const controller = new AbortController();
    publicApi.facets(controller).then(data => { if (!controller.signal.aborted) setFacets(data); }).catch(() => {});
    return () => controller.abort();
  }, [attempt, initial.facets]);
  const data = page.key === key && (!page.viewer || page.viewer === viewer) ? page.data : undefined;
  return { data, facets, reload: () => retry(n => n + 1), attempt };
}

export function useDetail(initial: Initial, id: string | undefined, viewer: string, attempt: number) {
  const [result, set] = useState<{ key: string; data: PublicProductDetail | null }>();
  const key = viewer + "/" + id;
  useEffect(() => {
    if (!id || !viewer) return;
    const controller = new AbortController();
    publicApi.getProduct(id, controller).then(data => {
      if (!controller.signal.aborted) set({ key, data });
    }).catch(() => { if (!controller.signal.aborted) set({ key, data: null }); });
    return () => controller.abort();
  }, [key, id, viewer, attempt]);
  return result?.key === key ? result.data : !viewer && initial.id === id ? initial.detail ?? undefined : undefined;
}
