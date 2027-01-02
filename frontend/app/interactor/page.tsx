import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Interactor } from "@/components/interactor/Interactor";

export const metadata: Metadata = { title: "Component interactor — Corridor One X", robots: { index: false } };

export default function InteractorPage() {
  if (!process.env.COMPONENT_INTERACTOR) notFound();
  return <Interactor />;
}
