"use client";

import { Suspense } from "react";
import { useMe } from "@/lib/useMe";
import { BusinessProfile } from "@/components/business/BusinessProfile";
import "@/components/seller/seller.css";
import "@/components/business/profile.css";

export default function BusinessProfilePage() {
  const { me, refetch } = useMe();
  if (!me) return null;
  return (
    <Suspense fallback={<div role="status">Loading business profile…</div>}>
      <BusinessProfile key={me.businessId} me={me} refetch={refetch} />
    </Suspense>
  );
}
