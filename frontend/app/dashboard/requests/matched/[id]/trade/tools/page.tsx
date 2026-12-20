"use client";

import { useParams } from "next/navigation";
import { useMe } from "@/lib/useMe";
import { SellerReview } from "@/components/review/SellerReview";
import "@/components/seller/seller.css";
import "@/components/terms/terms.css";
import "@/components/payments/payments.css";
import "@/components/review/review.css";

export default function SellerReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  return me ? <SellerReview key={[me.userId, me.businessId, id].join(":")} {...{ id, me }} /> : null;
}
