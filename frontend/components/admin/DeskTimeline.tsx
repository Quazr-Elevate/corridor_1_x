"use client";

import { useEffect, useState } from "react";
import { adminApi,errorMessage } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";

type DeskTimeline = Awaited<ReturnType<typeof adminApi.deskTimeline>>;

/** Both legs' timeline for the desk and logistics (CX-119), with the next internal step. */
export function DeskTimelinePanel({ dealCode }: { dealCode: string }) {
  const [data, setData] = useState<DeskTimeline | null>(null);
  const [error,setError]=useState("");
  useEffect(() => {
    let live = true;
    adminApi.deskTimeline(dealCode).then((t) => live && setData(t)).catch(e=>live&&setError(errorMessage(e,"Unable to find that deal.")));
    return () => {
      live = false;
    };
  }, [dealCode]);
  if (!data) return <div className="op-empty" role={error?"alert":"status"}>{error||"Loading shipment…"}</div>;
  return (
    <section aria-labelledby={`tl-${dealCode}`} className="well rounded-[18px] p-4">
      <h3 id={`tl-${dealCode}`} className="t-title3 text-fg">Timeline</h3>
      <p className="t-body mt-1 text-fg">{data.nextStep}</p>
      {data.vessel ? (
        <p className="t-sub mt-1 text-fg-3">
          {data.vessel}
          {data.eta ? ` · ETA ${formatDay(data.eta)}` : ""}
          {Object.entries(data.blNumbers).map(([leg, n]) => ` · ${leg}'s B/L ${n}`).join("")}
        </p>
      ) : null}
      <ol className="mt-3 flex flex-wrap gap-2">
        {data.steps.map((s) => (
          <li key={s.status} aria-current={s.state === "current" ? "step" : undefined}
            className={`t-sub rounded-full px-3 py-1 ${s.state === "current" ? "relief text-fg" : s.state === "done" ? "text-fg-2" : "text-fg-3"}`}>
            {s.state === "done" ? "✓ " : ""}{s.label}{s.reachedAt ? ` · ${formatDay(s.reachedAt)}` : ""}
          </li>
        ))}
      </ol>
    </section>
  );
}
