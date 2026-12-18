"use client";

import { Suspense } from "react";
import { useMe } from "@/lib/useMe";
import { Listings } from "@/components/listings/Listings";
import "@/components/seller/seller.css";
import "@/components/listings/listings.css";

export default function ListingsPage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <Suspense fallback={<div role="status">Loading listings…</div>}>
      <Listings key={me.userId + ":" + me.businessId} me={me} />
    </Suspense>
  );
}
