"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage } from "@/lib/adminApi";
import type { Production } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

/**
 * A deal's production as the desk and logistics see it (CX-115): the
 * seller's ready dates, any shipment at risk and its notice, and, for
 * logistics, "production started".
 */
export function DeskProductionPanel({ dealCode, canManage }: { dealCode: string; canManage: boolean }) {
  const toast = useToast();
  const [data, setData] = useState<Production | null>(null);
  const [starting, setStarting] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setData(await adminApi.dealProduction(dealCode));
    } catch {
      setLoadFailed(true);
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || data === null) return <PanelLoad failed={loadFailed} retry={load} />;
  const risk = data.risk;
  return (
    <section aria-labelledby={`prod-${dealCode}`} className="well rounded-[18px] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`prod-${dealCode}`} className="t-title3 text-fg">Production</h3>
        <Chip tone={risk ? "frozen" : "neutral"}>{risk ? "Shipment at risk" : data.dealStatus.replace("_", " ").toLowerCase()}</Chip>
      </div>
      <p className="t-sub mt-1 text-fg-3">Latest shipment under the purchase contract: {formatDay(data.latestShipment)}.</p>
      {risk ? (
        <div className="mt-3">
          <Notice tone="frozen" title={`Ready ${formatDay(risk.readyDate)}`}>
            {risk.noticeFiledAt
              ? `Force-majeure notice given ${formatDay(risk.noticeFiledAt)}: ${risk.noticeReason}`
              : risk.noticeMissedAt
                ? `No notice by ${formatDay(risk.noticeDueAt)}; recorded as evidence.`
                : `Notice due by ${formatDay(risk.noticeDueAt)}.`}
          </Notice>
        </div>
      ) : null}
      <ul className="mt-3 space-y-1">
        {data.updates.map((u) => (
          <li key={u.createdAt} className="t-sub text-fg-2">
            <span className="t-code">{formatDay(u.readyDate)}</span> · {u.note}
            {u.held ? " · held by the leak filter" : ""} · {formatDay(u.createdAt)}
          </li>
        ))}
        {!data.updates.length ? <li className="t-sub text-fg-3">No updates from the seller yet.</li> : null}
      </ul>
      {canManage && data.dealStatus === "ADVANCE_PAID" ? (
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={() => setStarting(true)}>Production started…</Button>
        </div>
      ) : null}
      <RejectSheet
        open={starting}
        onClose={() => setStarting(false)}
        title="Production started"
        description="How you know the seller has started: a call, photos, the mill's confirmation."
        submitLabel="Confirm"
        onSubmit={async (note) => {
          try {
            setData(await adminApi.productionStarted(dealCode, note));
            toast("The deal is in production", "verified");
          } catch (e) {
            toast(errorMessage(e, "Couldn’t move the deal."), "frozen");
          }
        }}
      />
    </section>
  );
}
