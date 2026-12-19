"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerShipping } from "@/components/shipping/SellerShipping";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/shipping/shipping.css";

export default function SellerShippingPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerShipping key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
