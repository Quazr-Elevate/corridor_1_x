import { Children, isValidElement, type ReactNode } from "react";
import { PublicShell } from "@/components/landing/PublicShell";
import { PolicyReader } from "./PolicyReader";

type Props = {
  title: string;
  updated: string;
  subtitle: string;
  contact: string;
  media: "portDay" | "warehouse";
  children: ReactNode;
};

// Derive the index from the original server-rendered clauses so it cannot drift from the text.
export function PolicyShell({ children, ...props }: Props) {
  const sections = Children.toArray(children);
  const titles = sections.map(section =>
    isValidElement<{ title?: string }>(section) && section.props.title || "Overview"
  );
  return (
    <PublicShell>
      <PolicyReader {...props} titles={titles}>{sections}</PolicyReader>
    </PublicShell>
  );
}
