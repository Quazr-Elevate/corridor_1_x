"use client";

import { Suspense } from "react";
import { useMe } from "@/lib/useMe";
import { Settings } from "@/components/settings/Settings";
import "@/components/seller/seller.css";
import "@/components/settings/settings.css";

export default function SettingsPage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <Suspense fallback={<div role="status">Loading settings…</div>}>
      <Settings key={me.userId + ":" + me.businessId} me={me} />
    </Suspense>
  );
}
