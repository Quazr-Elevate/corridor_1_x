"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, type Production } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Field";
import { Card, Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";

/**
 * The seller's production card (CX-115): when the goods will be ready.
 * A date past the contract's latest shipment date puts the shipment at
 * risk; the seller then gives force-majeure notice within the window, or
 * its absence is recorded.
 */
export function DealProduction({ dealCode }: { dealCode: string }) {
  const toast = useToast();
  const [data, setData] = useState<Production | null>(null);
  const [readyDate, setReadyDate] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await trade.production(dealCode));
    } catch {
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return null;
  const open = ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION"].includes(data.dealStatus);
  const risk = data.risk;

  return (
    <Card as="section" aria-labelledby="prod-title" className="rounded-[26px] p-5 sm:p-6">
      <h2 id="prod-title" className="t-title3 text-fg">Production</h2>
      <p className="t-sub mt-1 text-fg-3">
        Tell Corridor One X when the goods will be ready. The contract’s latest shipment date is{" "}
        <span className="t-code">{formatDay(data.latestShipment)}</span>.
      </p>

      {risk ? (
        <div className="mt-4">
          <Notice tone="frozen" title="Shipment at risk">
            Your ready date ({formatDay(risk.readyDate)}) is after the latest shipment date.{" "}
            {risk.noticeFiledAt
              ? `Your force-majeure notice was received on ${formatDay(risk.noticeFiledAt)}.`
              : risk.noticeMissedAt
                ? `No force-majeure notice was given by ${formatDay(risk.noticeDueAt)}; that is on record. You can still give notice.`
                : `If an event outside your control caused this, give force-majeure notice by ${formatDay(risk.noticeDueAt)}.`}
          </Notice>
          {!risk.noticeFiledAt ? (
            <div className="mt-3 space-y-2">
              <Textarea label="Force-majeure notice" value={reason} onChange={(e) => setReason(e.target.value)}
                hint="What happened, when, and how it stops you shipping on time." />
              <div className="flex justify-end">
                <Button size="sm" variant="secondary" loading={busy} disabled={reason.trim().length < 10} onClick={async () => {
                  setBusy(true);
                  try {
                    setData(await trade.forceMajeureNotice(dealCode, reason.trim()));
                    setReason("");
                    toast("Notice given");
                  } catch (e) {
                    toast(e instanceof ApiError ? e.message : "Couldn’t send the notice.", "frozen");
                  } finally {
                    setBusy(false);
                  }
                }}>
                  Give notice
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {open ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <Input label="Ready on" type="date" value={readyDate} onChange={(e) => setReadyDate(e.target.value)} />
            <Input label="Update" value={note} placeholder="Milling started; first lot bagged." onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex justify-end">
            <Button size="sm" loading={busy} disabled={!readyDate || note.trim().length < 3} onClick={async () => {
              setBusy(true);
              try {
                const r = await trade.postProductionUpdate(dealCode, { readyDate, note: note.trim() });
                setData(r);
                setNote("");
                toast(r.risk ? "Sent. The shipment is now at risk." : "Update sent", r.risk ? "frozen" : "verified");
              } catch (e) {
                toast(e instanceof ApiError ? e.message : "Couldn’t send the update.", "frozen");
              } finally {
                setBusy(false);
              }
            }}>
              Send update
            </Button>
          </div>
        </div>
      ) : null}

      {data.updates.length ? (
        <ul className="mt-4 space-y-2">
          {data.updates.map((u) => (
            <li key={u.createdAt} className="well rounded-[18px] p-4">
              <p className="t-body text-fg">
                Ready <span className="t-code">{formatDay(u.readyDate)}</span> · {u.note}
              </p>
              <p className="t-sub mt-1 text-fg-3">
                {formatDay(u.createdAt)}
                {u.held ? " · held for review" : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
