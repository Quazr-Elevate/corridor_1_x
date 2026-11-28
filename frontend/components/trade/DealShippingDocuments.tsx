"use client";

import { useEffect, useState } from "react";
import { trade } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Card } from "@/components/ui/Surface";

const KIND: Record<string, string> = {
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  bill_of_lading: "Bill of lading",
  insurance: "Insurance certificate",
};

/** This party's own shipping documents (CX-117): never the other side's. */
export function DealShippingDocuments({ dealCode }: { dealCode: string }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof trade.shippingDocuments>> | null>(null);
  useEffect(() => {
    let live = true;
    trade.shippingDocuments(dealCode).then((d) => live && setItems(d)).catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [dealCode]);
  if (!items?.length) return null;
  return (
    <Card as="section" aria-labelledby="shipdocs-title" className="rounded-[26px] p-5 sm:p-6">
      <h2 id="shipdocs-title" className="t-title3 text-fg">Shipping documents</h2>
      <ul className="mt-3 space-y-2">
        {items.map((d) => (
          <li key={d.id} className="well flex flex-wrap items-center justify-between gap-2 rounded-[18px] p-4">
            <a className="t-body text-fg underline" href={trade.shippingDocumentUrl(dealCode, d.id)} target="_blank" rel="noreferrer">
              {KIND[d.kind] ?? d.kind} · <span className="t-code">{d.number}</span>
            </a>
            <span className="t-sub text-fg-3">{formatDay(d.createdAt)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
