"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage } from "@/lib/adminApi";
import { money } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";

type Overview = Awaited<ReturnType<typeof adminApi.financeOverview>>;
type Ledger = Awaited<ReturnType<typeof adminApi.dealLedger>>;

/**
 * The finance console's head (CX-123): what is waiting anywhere, payouts
 * that can go now, and deals ready to settle, each with the action that
 * clears it.
 */
export function FinanceToday({ canRequest, canSettle, onChanged, onQueue, statements }: { onQueue:(tool:string)=>void; statements:boolean; canRequest: boolean; canSettle: boolean; onChanged?: () => void }) {
  const toast = useToast();
  const [o, setO] = useState<Overview | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setO(await adminApi.financeOverview());
    } catch {
      setLoadFailed(true);
      setO(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (loadFailed || o === null) return <PanelLoad failed={loadFailed} retry={load} />;

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast(done, "verified");
      await load();
      onChanged?.();
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };
  const counts: [string, number, string][] = [
    ["Payments to match", o.unmatchedLines, statements ? "Unmatched lines" : ""], ["Payouts to approve", o.payoutsToApprove, "Payouts"],
    ["Payouts to record", o.payoutsToRecord, "Payouts"], ["Document releases", o.documentReleases, "Documents"],
    ["Escrow releases", o.escrowReleases, "Escrow"], ["Alerts", o.openAlerts, "Alerts"],
  ];

  return (
    <section aria-labelledby="today-h" className="relief rounded-[26px] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-h" className="t-title3 text-fg">Waiting for finance</h2>
        <Button size="sm" variant="quiet" icon="refresh" onClick={() => void load()}>Refresh</Button>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {counts.map(([label, n, tool]) => (
          <li key={label}><button className="op-finance-cell" disabled={!tool} onClick={() => onQueue(tool)}>
            <span className={`t-title3 ${n ? "text-fg" : "text-fg-3"}`}>{n}</span>
            <span className="t-sub text-fg-3">{label}</span></button>
          </li>
        ))}
      </ul>

      {o.payoutsDue.length ? (
        <div className="mt-4">
          <h3 className="t-body text-fg">Payouts that can go now</h3>
          <ul className="mt-2 space-y-2">
            {o.payoutsDue.map((d) => (
              <li key={d.milestoneId} className="well flex flex-wrap items-center justify-between gap-2 rounded-[14px] p-3">
                <span className="t-sub text-fg">
                  <span className="t-code">{d.dealCode}</span> · {d.kind.replace(/_/g, " ")} · <span className="t-code">{money(d.amountMinor, d.currency)}</span>
                </span>
                {canRequest ? <Button size="sm" onClick={() => act(() => adminApi.requestPayout(d.milestoneId), "Payout asked for; two approvals next")}>Ask for payout</Button> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {o.toSettle.length ? (
        <div className="mt-4">
          <h3 className="t-body text-fg">Accepted deals to settle</h3>
          <ul className="mt-2 space-y-2">
            {o.toSettle.map((t) => (
              <li key={t.dealCode} className="well rounded-[14px] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="t-code t-sub text-fg">{t.dealCode}</span>
                  {t.problems.length ? <Chip tone="frozen">Not yet</Chip>
                    : canSettle ? <Button size="sm" onClick={() => act(() => adminApi.settleDeal(t.dealCode), "Deal settled")}>Settle</Button>
                      : <Chip tone="verified">Ready</Chip>}
                </div>
                {t.problems.map((x) => <p key={x} className="t-sub mt-1 text-fg-3">{x}</p>)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** A deal's books (CX-111, CX-123): both legs, every transaction, and whether each currency nets to zero. */
export function DealBooks() {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [books, setBooks] = useState<Ledger | null>(null);
  return (
    <section aria-labelledby="books-h" className="relief rounded-[26px] p-5">
      <h2 id="books-h" className="t-title3 text-fg">Deal books</h2>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => {
        e.preventDefault();
        try {
          setBooks(await adminApi.dealLedger(code.trim().toUpperCase()));
        } catch (err) {
          setBooks(null);
          toast(errorMessage(err, "No deal with that code."), "frozen");
        }
      }}>
        <Input label="Deal code" value={code} placeholder="DL-12345678" onChange={(e) => setCode(e.target.value)} inputClassName="t-code" />
        <Button size="sm" variant="secondary" type="submit">Open books</Button>
      </form>
      {books ? (
        <div className="mt-4 space-y-3">
          <Chip tone={books.balanced ? "verified" : "frozen"}>{books.balanced ? "Every currency nets to zero" : "Out of balance"}</Chip>
          <div className="grid gap-3 sm:grid-cols-3">
            {books.legs.map((l) => (
              <div key={l.leg} className="well rounded-[14px] p-3">
                <p className="t-body text-fg">{l.leg === "buyer" ? "Buy leg" : l.leg === "seller" ? "Sell leg" : "Corridor One X"}</p>
                <ul className="mt-1 space-y-1">
                  {Object.entries(l.balances).flatMap(([account, byCcy]) => Object.entries(byCcy).map(([ccy, amt]) => (
                    <li key={`${account}-${ccy}`} className="t-sub flex justify-between gap-2 text-fg-2">
                      <span>{account.replace(/_/g, " ")}</span><span className="t-code">{money(amt, ccy)}</span>
                    </li>
                  )))}
                </ul>
              </div>
            ))}
          </div>
          <ul className="space-y-1">
            {books.transactions.map((t) => (
              <li key={t.id} className="t-sub text-fg-2">
                {formatDay(t.createdAt)} · {t.memo}{t.reversed ? " · reversed" : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
