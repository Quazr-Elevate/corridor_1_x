"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerPayments } from "@/components/payments/SellerPayments";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/payments/payments.css";

export default function SellerPaymentsPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerPayments key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
