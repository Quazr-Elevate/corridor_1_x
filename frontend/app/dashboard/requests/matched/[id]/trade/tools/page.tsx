"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { itemPath, letterPath, samplePath, termPath } from "@/lib/sellerHome";
import { loadRequest } from "@/components/quotation/model";
import { trade, type DealChat as Chat } from "@/lib/trade";
import { Notice, Skeleton } from "@/components/ui/Surface";
import { DealDocuments } from "@/components/trade/DealDocuments";
import { DealPayments } from "@/components/trade/DealPayments";
import { DealShippingDocuments } from "@/components/trade/DealShippingDocuments";
import { DealTimeline } from "@/components/trade/DealTimeline";
import { ReportApproach } from "@/components/trade/ReportApproach";
import { DealRating } from "@/components/trade/DealRating";
import { DealProduction } from "@/components/trade/DealProduction";

export default function SellerToolsPage() {
  const { id } = useParams<{ id: string }>();
  return <Trade key={id} id={id} />;
}

function Trade({ id }: { id: string }) {
  const [data, setData] = useState<{ chat: Chat }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    loadRequest(id)
      .then(async (result) => {
        if (!result?.rfq.dealCode) throw new Error("No trade");
        const chat = await trade.dealChat(result.rfq.dealCode);
        if (chat.side !== "seller") throw new Error("No seller access");
        if (live) setData({ chat });
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [id]);
  const chat = data?.chat;
  return (
    <div className="mx-auto max-w-4xl space-y-6 pt-6">
      <Link href={itemPath(id) + "/trade"} className="t-sub text-fg-2">
        ← Back to negotiation
      </Link>
      {error ? (
        <Notice tone="frozen">This trade is unavailable. Return to the request to check its status.</Notice>
      ) : !chat ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          <Link className="t-callout block font-medium" href={samplePath(id)}>
            Sample requests and dispatch →
          </Link>
          <Link className="t-callout block font-medium" href={termPath(id)}>Review term sheet →</Link>
          <Link className="t-callout block font-medium" href={letterPath(id)}>Letter of intent →</Link>
          <DealProduction dealCode={chat.dealCode} />
          <DealTimeline dealCode={chat.dealCode} />
          <DealRating dealCode={chat.dealCode} />
          <ReportApproach dealCode={chat.dealCode} />
          <DealPayments dealCode={chat.dealCode} side="seller" />
          <DealShippingDocuments dealCode={chat.dealCode} />
          <DealDocuments contractsOnly dealCode={chat.dealCode} canWrite={!chat.suspended} />
        </>
      )}
    </div>
  );
}
