"use client";

import { Suspense } from "react";
import { useMe } from "@/lib/useMe";
import { CreditWallet } from "@/components/wallet/CreditWallet";
import "@/components/seller/seller.css";
import "@/components/wallet/wallet.css";

export default function WalletPage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <Suspense fallback={<div role="status">Loading wallet…</div>}>
      <CreditWallet key={me.userId + me.businessId} me={me} />
    </Suspense>
  );
}
