import type { Metadata } from "next";
import { Recovery } from "@/components/landing/Recovery";

export const metadata: Metadata = { title: "Page not found — Corridor One X" };

export default function NotFound() {
  return <Recovery />;
}
