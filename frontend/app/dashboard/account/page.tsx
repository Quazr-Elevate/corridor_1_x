"use client";

import { Suspense } from "react";
import { useMe } from "@/lib/useMe";
import { Passport } from "@/components/account/Passport";
import "@/components/seller/seller.css";
import "@/components/account/passport.css";

export default function AccountPage() {
  const { me, refetch } = useMe();
  if (!me) return null;
  return (
    <Suspense fallback={<div role="status">Loading Passport…</div>}>
      <Passport key={me.userId + me.businessId} me={me} refetch={refetch} />
    </Suspense>
  );
}
