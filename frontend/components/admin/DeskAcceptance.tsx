"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type DeskAcceptance } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

/**
 * Arrival to close (CX-122): logistics records arrival and delivery; the
 * desk settles a claim; finance settles the deal only when its books net.
 */
export function DeskAcceptancePanel({ dealCode, canManage, canSettleClaim, canSettle }: {
  dealCode: string; canManage: boolean; canSettleClaim: boolean; canSettle: boolean;
}) {
  const toast = useToast();
  const [data, setData] = useState<DeskAcceptance | null>(null);
  const [settlingClaim, setSettlingClaim] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await adminApi.dealAcceptance(dealCode));
    } catch {
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast(done, "verified");
      await load();
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };

  if (!data || !["SHIPPED", "ARRIVED", "DELIVERED", "DISPUTED", "ACCEPTED", "SETTLED", "CLOSED"].includes(data.status)) return null;
  const open = data.claims.find((c) => c.status === "open");
  return (
    <section aria-labelledby={`acc-${dealCode}`} className="well rounded-[18px] p-4">
      <h3 id={`acc-${dealCode}`} className="t-title3 text-fg">Arrival, acceptance and settlement</h3>
      <p className="t-sub mt-1 text-fg-3">
        {data.arrivedAt ? `Arrived ${formatDay(data.arrivedAt)} · claims close ${formatDay(data.claimWindowEndsAt)}` : "Not arrived yet"}
        {data.deliveredAt ? ` · delivered ${formatDay(data.deliveredAt)}` : ""}
      </p>
      {open ? (
        <div className="mt-3">
          <Notice tone="frozen" title={`Claim raised ${formatDay(open.raisedAt)}`}>{open.reason}</Notice>
        </div>
      ) : null}
      {data.settlementProblems.length ? (
        <ul className="mt-3 space-y-1">
          {data.settlementProblems.map((x) => <li key={x} className="t-sub text-danger">{x}</li>)}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {canManage && data.status === "SHIPPED" ? <Button size="sm" onClick={() => act(() => adminApi.recordArrival(dealCode), "Arrival recorded; the claim window is open")}>Record arrival</Button> : null}
        {canManage && data.status === "ARRIVED" ? <Button size="sm" onClick={() => act(() => adminApi.recordDelivery(dealCode), "Delivery recorded")}>Record delivery</Button> : null}
        {canSettleClaim && open ? <Button size="sm" variant="secondary" onClick={() => setSettlingClaim(true)}>Settle claim…</Button> : null}
        {canSettle && data.status === "ACCEPTED" ? (
          <Button size="sm" onClick={() => act(async () => {
            const r = await adminApi.settleDeal(dealCode);
            if (!r.settled) throw new Error("Not settled: the books don’t net yet. Finance has an alert.");
          }, "Deal settled")}>Settle deal</Button>
        ) : null}
        {canSettle && data.status === "SETTLED" ? <Button size="sm" variant="secondary" onClick={() => act(() => adminApi.closeDeal(dealCode), "Deal closed")}>Close deal</Button> : null}
      </div>
      <RejectSheet
        open={settlingClaim}
        onClose={() => setSettlingClaim(false)}
        title="Settle the claim"
        description="How it was resolved. The deal moves to accepted and payouts can resume."
        submitLabel="Settle claim"
        onSubmit={async (note) => act(() => adminApi.settleClaim(dealCode, note), "Claim settled")}
      />
    </section>
  );
}
