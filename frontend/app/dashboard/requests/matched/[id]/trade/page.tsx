"use client";
import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { Negotiation } from "@/components/negotiation/Negotiation";
import "@/components/seller/seller.css";
import "@/components/negotiation/trade.css";

export default function SellerTradePage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <Negotiation key={[me.userId, me.businessId, id].join(":")} {...{ me, id }} /> : null;
}
