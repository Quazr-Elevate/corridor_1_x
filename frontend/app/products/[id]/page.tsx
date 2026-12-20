import type { Metadata } from "next";
import { MarketPage } from "../MarketPage";
import { joinDot } from "@/components/products/format";
import { publicApi } from "@/lib/publicApi";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  try {
    const p = await publicApi.getProduct(id);
    return {
      title: `${p.name} — Corridor One X`,
      description:
        p.description?.slice(0, 160) ||
        `${joinDot(p.variety || p.category, p.originState || "India")}. From a seller verified by Corridor ops.`,
    };
  } catch {
    return { title: "Lot — Corridor One X" };
  }
}

export default async function ProductDetailPage({ params }: Params) {
  return <MarketPage filters={{}} id={(await params).id} />;
}
