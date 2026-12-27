"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Recovery as PublicRecovery } from "./Recovery";
import { Recovery as PortalRecovery } from "@/components/procurement/Recovery";

const subscribe = () => () => {};

// Next serves one pre-rendered 404 for unmatched paths. Keep its first render
// consistent, then select the portal controls using the actual browser path.
export function RouteNotFound() {
  const path = usePathname();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return ready && path.startsWith("/dashboard/") ? <PortalRecovery /> : <PublicRecovery />;
}
