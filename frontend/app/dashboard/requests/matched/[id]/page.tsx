"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { Quotation } from "@/components/quotation/Quotation";
import "@/components/seller/seller.css";
import "@/components/quotation/quote.css";

export default function MatchedRequestPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <Quotation key={[me.userId, me.businessId, id].join(":")} me={me} id={id} /> : null;
}
