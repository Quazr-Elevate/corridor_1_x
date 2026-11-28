"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { HoldButton } from "@/components/ui/Controls";
import { Textarea } from "@/components/ui/Field";
import { Card, Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";

type State = Awaited<ReturnType<typeof trade.acceptance>>;

/**
 * The buyer accepts the goods or raises a claim (CX-122). The claim window
 * runs from arrival; when it ends with no claim, the goods are accepted.
 */
export function DealAcceptance({ dealCode }: { dealCode: string }) {
  const toast = useToast();
  const [data, setData] = useState<State | null>(null);
  const [reason, setReason] = useState("");
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await trade.acceptance(dealCode));
    } catch {
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!data || !data.arrivedAt) return null;
  return (
    <Card as="section" aria-labelledby="acc-title" className="rounded-[26px] p-5 sm:p-6">
      <h2 id="acc-title" className="t-title3 text-fg">Accept the goods</h2>
      <p className="t-sub mt-1 text-fg-3">
        Arrived {formatDay(data.arrivedAt)}. Claims close {formatDay(data.claimWindowEndsAt)}; after that the goods count as accepted.
      </p>
      {data.claimOpen ? (
        <div className="mt-3"><Notice tone="move" title="Your claim is with Corridor One X">Payments to the seller are on hold until it is settled.</Notice></div>
      ) : null}
      {data.status === "ACCEPTED" || data.status === "SETTLED" || data.status === "CLOSED" ? (
        <p className="t-body mt-3 text-fg">Accepted.</p>
      ) : null}
      {data.canAccept ? (
        <div className="mt-4">
          <HoldButton onCommit={async () => {
            try {
              await trade.acceptGoods(dealCode);
              toast("Accepted", "verified");
              await load();
            } catch (e) {
              toast(e instanceof ApiError ? e.message : "Couldn’t accept.", "frozen");
            }
          }}>
            Hold to accept the goods
          </HoldButton>
        </div>
      ) : null}
      {data.canClaim && !data.claimOpen ? (
        claiming ? (
          <div className="mt-4 space-y-2">
            <Textarea label="Your claim" value={reason} onChange={(e) => setReason(e.target.value)}
              hint="What is wrong, in which containers, and the evidence you hold." />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="quiet" onClick={() => setClaiming(false)}>Cancel</Button>
              <Button size="sm" variant="danger" disabled={reason.trim().length < 10} onClick={async () => {
                try {
                  await trade.raiseClaim(dealCode, reason.trim());
                  toast("Claim raised");
                  setClaiming(false);
                  await load();
                } catch (e) {
                  toast(e instanceof ApiError ? e.message : "Couldn’t raise the claim.", "frozen");
                }
              }}>
                Raise claim
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex justify-end">
            <Button size="sm" variant="quiet" onClick={() => setClaiming(true)}>Raise a claim…</Button>
          </div>
        )
      ) : null}
    </Card>
  );
}
