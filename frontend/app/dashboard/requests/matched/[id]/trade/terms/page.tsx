"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { Terms } from "@/components/terms/Terms";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";

export default function SellerTermsPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <Terms key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
