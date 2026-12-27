import type { Metadata } from "next";
import { RouteNotFound } from "@/components/landing/RouteNotFound";

export const metadata: Metadata = { title: "Page not found — Corridor One X" };

export default function NotFound() {
  return <RouteNotFound />;
}
