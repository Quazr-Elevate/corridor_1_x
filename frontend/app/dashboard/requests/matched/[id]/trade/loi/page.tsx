"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerLetter } from "@/components/loi/SellerLetter";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/loi/letter.css";

export default function SellerLetterPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerLetter key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
