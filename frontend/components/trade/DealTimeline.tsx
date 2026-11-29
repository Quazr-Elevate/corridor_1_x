"use client";

import { useEffect, useState } from "react";
import { trade, type Timeline } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Card } from "@/components/ui/Surface";

/**
 * Where the deal is, from contract to close (CX-119): your own next step,
 * the vessel and ETA once shipped, and your own bill of lading number.
 */
export function DealTimeline({ dealCode }: { dealCode: string }) {
  const [data, setData] = useState<Timeline | null>(null);
  useEffect(() => {
    let live = true;
    trade.timeline(dealCode).then((t) => live && setData(t)).catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [dealCode]);
  if (!data || !data.steps.some((s) => s.state !== "upcoming")) return null;

  return (
    <Card as="section" aria-labelledby="tl-title" className="rounded-[26px] p-5 sm:p-6">
      <h2 id="tl-title" className="t-title3 text-fg">Where your deal is</h2>
      <p className="t-body mt-2 text-fg">{data.nextStep}</p>
      {data.vessel ? (
        <p className="t-sub mt-1 text-fg-3">
          {data.vessel}
          {data.eta ? ` · arriving ${formatDay(data.eta)}` : ""}
          {data.blNumber ? (
            <>
              {" "}· your bill of lading <span className="t-code">{data.blNumber}</span>
            </>
          ) : null}
        </p>
      ) : null}
      <ol className="mt-4 grid gap-2 sm:grid-cols-5">
        {data.steps.map((s) => (
          <li
            key={s.status}
            aria-current={s.state === "current" ? "step" : undefined}
            className={`rounded-[14px] p-3 ${s.state === "current" ? "relief" : "well"}`}
          >
            <p className={`t-sub ${s.state === "upcoming" ? "text-fg-3" : "text-fg"}`}>
              {s.state === "done" ? "✓ " : ""}
              {s.label}
            </p>
            {s.reachedAt ? <p className="t-sub text-fg-3">{formatDay(s.reachedAt)}</p> : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}
