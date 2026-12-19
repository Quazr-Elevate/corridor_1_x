"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerContract } from "@/components/contract/SellerContract";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/loi/letter.css";
import "@/components/contract/contract.css";

export default function SellerContractPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerContract key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
