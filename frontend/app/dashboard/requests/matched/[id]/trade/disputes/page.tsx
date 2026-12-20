"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerDisputes } from "@/components/disputes/SellerDisputes";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/shipping/shipping.css";
import "@/components/payments/payments.css";
import "@/components/disputes/disputes.css";

export default function SellerDisputesPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerDisputes key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
