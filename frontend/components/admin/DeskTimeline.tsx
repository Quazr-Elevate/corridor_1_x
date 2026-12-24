"use client";

import { adminApi } from "@/lib/adminApi";
import { ExecutionLoad, useExecutionRead } from "./ExecutionLoad";
import { formatDay } from "@/lib/verification";

/** Both legs' timeline for the desk and logistics (CX-119), with the next internal step. */
export function DeskTimelinePanel({ dealCode, changeDeal }: { dealCode: string; changeDeal: () => void }) {
  const { data, error, reload } = useExecutionRead(dealCode, adminApi.deskTimeline);
  if (!data) return <ExecutionLoad stage="Journey" error={error} changeDeal={changeDeal} retry={reload} />;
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
