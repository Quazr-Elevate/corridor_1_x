"use client";

import { BuyerHome } from "@/components/buyer/BuyerHome";
import { SellerHome } from "@/components/seller/SellerHome";
import { useLens } from "@/components/trader/lens";
import { useMe } from "@/lib/useMe";

export default function CorridorPage() {
  const { me } = useMe();
  const { lens } = useLens();
  if (!me) return null;
  const Home = lens === "selling" ? SellerHome : BuyerHome;
  return <Home key={me.businessId} me={me} />;
}
