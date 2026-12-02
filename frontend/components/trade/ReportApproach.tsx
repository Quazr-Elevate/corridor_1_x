"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, type ApproachReport } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";

const STATUS: Record<ApproachReport["status"], string> = {
  open: "With the desk", confirmed: "Confirmed", rejected: "Not confirmed",
};

/**
 * Tell Corridor One X the other side of this deal asked to trade directly
 * (CX-127). Only the desk reads it; a confirmed report earns credits.
 */
export function ReportApproach({ dealCode }: { dealCode: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [mine, setMine] = useState<ApproachReport[]>([]);
  const load = useCallback(async () => {
    try {
      setMine((await trade.ownApproachReports()).filter((r) => r.dealCode === dealCode));
    } catch {
      setMine([]);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby={`approach-${dealCode}`} className="px-1">
      <h2 id={`approach-${dealCode}`} className="sr-only">Report a direct approach</h2>
      {mine.map((r) => (
        <p key={r.id} className="t-sub text-fg-3">
          You reported a direct approach on {formatDay(r.createdAt)} · {STATUS[r.status]}
          {r.credited ? ` · ${r.credited} credits added` : ""}
        </p>
      ))}
      {open ? (
        <div className="mt-2 space-y-2">
          <Textarea label="What happened" value={text} onChange={(e) => setText(e.target.value)}
            hint="Who got in touch, when and how. Paste the message if you have it; only Corridor One X reads this." />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="quiet" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={text.trim().length < 20} onClick={async () => {
              try {
                await trade.reportApproach(dealCode, text.trim());
                toast("Reported; the desk will look into it", "verified");
                setOpen(false);
                setText("");
                await load();
              } catch (e) {
                toast(e instanceof ApiError ? e.message : "Couldn’t send the report.", "frozen");
              }
            }}>Send report</Button>
          </div>
        </div>
      ) : !mine.some((r) => r.status === "open") ? (
        <div className="flex justify-end">
          <Button size="sm" variant="quiet" onClick={() => setOpen(true)}>Asked to trade outside Corridor One X? Report it…</Button>
        </div>
      ) : null}
    </section>
  );
}
