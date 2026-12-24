"use client";

import { Recovery } from "@/components/landing/Recovery";

export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string"
    ? error.digest
    : undefined;
  return <Recovery retry={retry} digest={digest} />;
}
