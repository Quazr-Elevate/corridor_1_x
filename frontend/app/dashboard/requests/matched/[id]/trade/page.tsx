"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { itemPath } from "@/lib/sellerHome";
import { loadRequest } from "@/components/quotation/model";
import { trade, type DealChat as Chat } from "@/lib/trade";
import { Notice, Skeleton } from "@/components/ui/Surface";
import { DealChat } from "@/components/trade/DealChat";
import { DealCounters } from "@/components/trade/DealCounters";
import { DealSamples } from "@/components/trade/DealSamples";
import { DealTermSheet } from "@/components/trade/DealTermSheet";
import { DealDocuments } from "@/components/trade/DealDocuments";
import { DealPayments } from "@/components/trade/DealPayments";
import { DealShippingDocuments } from "@/components/trade/DealShippingDocuments";
import { DealTimeline } from "@/components/trade/DealTimeline";
import { ReportApproach } from "@/components/trade/ReportApproach";
import { DealRating } from "@/components/trade/DealRating";
import { DealProduction } from "@/components/trade/DealProduction";

export default function SellerTradePage() {
  const { id } = useParams<{ id: string }>();
  return <Trade key={id} id={id} />;
}

function Trade({ id }: { id: string }) {
  const [data, setData] = useState<{ chat: Chat; currency?: string }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    loadRequest(id)
      .then(async (result) => {
        if (!result?.rfq.dealCode) throw new Error("No trade");
        const chat = await trade.dealChat(result.rfq.dealCode);
        if (live) setData({ chat, currency: result.quote?.currency });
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
      <Link href={itemPath(id)} className="t-sub text-fg-2">
        ← View quotation
      </Link>
      {error ? (
        <Notice tone="frozen">This trade is unavailable. Return to the request to check its status.</Notice>
      ) : !chat ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          <DealChat chat={chat} />
          <DealCounters dealCode={chat.dealCode} canWrite={chat.canWrite} currency={data?.currency ?? null} />
          <DealProduction dealCode={chat.dealCode} />
          <DealTimeline dealCode={chat.dealCode} />
          <DealRating dealCode={chat.dealCode} />
          <ReportApproach dealCode={chat.dealCode} />
          <DealPayments dealCode={chat.dealCode} side="seller" />
          <DealShippingDocuments dealCode={chat.dealCode} />
          <DealDocuments dealCode={chat.dealCode} canWrite={!chat.suspended} />
          <DealTermSheet dealCode={chat.dealCode} canWrite={chat.canWrite} />
          <DealSamples dealCode={chat.dealCode} side="seller" canWrite={chat.canWrite} />
        </>
      )}
    </div>
  );
}
