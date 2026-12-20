import type { Metadata } from "next";
import { filtersFromRecord } from "@/lib/productFilters";
import { MarketPage } from "./MarketPage";

export const metadata: Metadata = {
  title: "The market — Corridor One X",
  description:
    "Rice, sugar, wheat, pulses, spices and more from sellers verified by Corridor ops.",
};

export const dynamic = "force-dynamic";

export default async function Market({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <MarketPage filters={filtersFromRecord(await searchParams)} />;
}
