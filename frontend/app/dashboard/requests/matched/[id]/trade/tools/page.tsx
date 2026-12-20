"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { disputePath, paymentPath, shippingPath, productionPath, contractPath, itemPath, letterPath, samplePath, termPath } from "@/lib/sellerHome";
import { loadRequest } from "@/components/quotation/model";
import { trade, type DealChat as Chat } from "@/lib/trade";
import { Notice, Skeleton } from "@/components/ui/Surface";
import { ReportApproach } from "@/components/trade/ReportApproach";
import { DealRating } from "@/components/trade/DealRating";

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
          <Link className="t-callout block font-medium" href={contractPath(id)}>Purchase contract →</Link>
          <Link id="prod-title" className="t-callout block font-medium" href={productionPath(id)}>Production and shipment readiness →</Link>
          <Link className="t-callout block font-medium" href={shippingPath(id)}>Shipping documents and tracking →</Link>
          <Link className="t-callout block font-medium" href={paymentPath(id, "tools")}>Payment schedule and payouts →</Link>
          <Link className="t-callout block font-medium" href={disputePath(id, "tools")}>Disputes and claims →</Link>
          <DealRating dealCode={chat.dealCode} />
          <ReportApproach dealCode={chat.dealCode} />
        </>
      )}
    </div>
  );
}
