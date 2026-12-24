"use client";

import { ExecutionLoad, useExecutionRead } from "./ExecutionLoad";
import { adminApi, errorMessage } from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";

/**
 * Arrival to close (CX-122): logistics records arrival and delivery;
 * finance settles the deal only when its books net. A claim is worked in
 * its own panel (DeskClaimPanel, CX-124).
 */
export function DeskAcceptancePanel({ dealCode, canManage, canSettle }: {
  dealCode: string; canManage: boolean; canSettle: boolean;
}) {
  const toast = useToast();

  const { data, error, reload } = useExecutionRead(dealCode, adminApi.dealAcceptance);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast(done, "verified");
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };

  if (data === null) return <ExecutionLoad stage="Delivery" error={error} retry={reload} />;
  if (!["SHIPPED", "ARRIVED", "DELIVERED", "DISPUTED", "ACCEPTED", "SETTLED", "CLOSED"].includes(data.status)) {
    return (
      <p className="op-empty" role="status">
        {data.status === "CANCELLED" ? "This deal was cancelled before delivery." : "Delivery tracking begins when the shipment leaves port."}
      </p>
    );
  }
  const open = data.claims.find((c) => !["settled", "withdrawn"].includes(c.status));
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
        {canSettle && data.status === "ACCEPTED" ? (
          <Button size="sm" onClick={() => act(async () => {
            const r = await adminApi.settleDeal(dealCode);
            if (!r.settled) throw new Error("Not settled: the books don’t net yet. Finance has an alert.");
          }, "Deal settled")}>Settle deal</Button>
        ) : null}
        {canSettle && data.status === "SETTLED" ? <Button size="sm" variant="secondary" onClick={() => act(() => adminApi.closeDeal(dealCode), "Deal closed")}>Close deal</Button> : null}
      </div>
    </section>
  );
}
