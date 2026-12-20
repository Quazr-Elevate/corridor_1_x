"use client";
import { Recovery } from "@/components/procurement/Recovery";
export default function TraderError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Recovery retry={reset} reference={error.digest} />;
}
