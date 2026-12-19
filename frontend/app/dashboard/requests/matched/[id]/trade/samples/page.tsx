"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { Samples } from "@/components/samples/Samples";
import "@/components/seller/seller.css";
import "@/components/samples/samples.css";

export default function SellerSamplesPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <Samples key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
