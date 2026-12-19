"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerProduction } from "@/components/production/SellerProduction";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/production/production.css";

export default function SellerProductionPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerProduction key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
