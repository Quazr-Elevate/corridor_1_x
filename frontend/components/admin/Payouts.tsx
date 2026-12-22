"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type AdminPermission, type Payable, type SellerPayout } from "@/lib/adminApi";
import { money } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

const KIND = (k: string) => k.replace(/_/g, " ");

/**
 * Seller payouts (CX-121). Finance asks (the maker); two finance managers
 * approve, never the maker; finance records the bank's reference once the
 * transfer is made in the bank portal. Every reason a payment can't go yet
 * is shown against it.
 */
export function Payouts({ perms }: { perms: AdminPermission[] }) {
  const toast = useToast();
  const [waiting, setWaiting] = useState<SellerPayout[] | null>(null);
  const [approved, setApproved] = useState<SellerPayout[]>([]);
  const [code, setCode] = useState("");
  const [payables, setPayables] = useState<Payable[] | null>(null);
  const [acting, setActing] = useState<{ payout: SellerPayout; action: "approve" | "reject" | "paid" } | null>(null);
  const canRequest = perms.includes("payouts.request");
  const canApprove = perms.includes("payouts.approve");

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const [w, a] = await Promise.all([adminApi.payoutQueue("requested"), adminApi.payoutQueue("approved")]);
      setWaiting(w);
      setApproved(a);
    } catch {
      setLoadFailed(true);
      setWaiting(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const lookup = async (c = code) => {
    try {
      setPayables(await adminApi.dealPayables(c.trim().toUpperCase()));
    } catch (e) {
      setPayables(null);
      toast(errorMessage(e, "No deal with that code."), "frozen");
    }
  };

  if (loadFailed || waiting === null) return <PanelLoad failed={loadFailed} retry={load} />;
  const row = (p: SellerPayout, actions: React.ReactNode) => (
    <li key={p.id} className="well rounded-[18px] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="t-body text-fg">
          <span className="t-code">{p.dealCode}</span> · {KIND(p.milestoneKind)} ·{" "}
          <span className="t-code">{money(p.amountMinor, p.currency)}</span> to <span className="t-code">{p.accountMasked}</span>
        </p>
        <span className="t-sub text-fg-3">asked {formatDay(p.requestedAt)} · {p.approvals.length} of 2 approvals</span>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">{actions}</div>
    </li>
  );

  return (
    <section aria-labelledby="pay-h" className="relief rounded-[26px] p-5">
      <h2 id="pay-h" className="t-title3 text-fg">Seller payouts · {waiting.length + approved.length}</h2>
      <p className="t-sub mt-1 text-fg-3">Paid only from money the buyer has paid. The person who asks never approves; two others do.</p>
      <ul className="mt-4 space-y-3">
        {waiting.map((p) => row(p, canApprove ? (
          <>
            <Button size="sm" variant="danger" onClick={() => setActing({ payout: p, action: "reject" })}>Refuse…</Button>
            <Button size="sm" variant="secondary" onClick={() => setActing({ payout: p, action: "approve" })}>Approve…</Button>
          </>
        ) : null))}
        {approved.map((p) => row(p, canRequest ? (
          <Button size="sm" onClick={() => setActing({ payout: p, action: "paid" })}>Record as paid…</Button>
        ) : <Chip tone="verified">Approved</Chip>))}
      </ul>

      {canRequest ? (
        <div className="mt-5 space-y-3">
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void lookup(); }}>
            <Input label="Deal code" value={code} placeholder="DL-12345678" onChange={(e) => setCode(e.target.value)} inputClassName="t-code" />
            <Button size="sm" variant="secondary" type="submit">Show seller payments</Button>
          </form>
          {payables?.map((x) => (
            <div key={x.milestoneId} className="well rounded-[18px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="t-body text-fg">
                  {KIND(x.kind)} · <span className="t-code">{money(x.amountMinor, x.currency)}</span> · due on {KIND(x.dueEvent)}
                </p>
                {x.status !== "open" ? <Chip tone="verified">Paid</Chip>
                  : x.payout ? <Chip tone="move">Payout {x.payout.status}</Chip>
                    : x.blockers.length ? <Chip tone="frozen">Can’t pay yet</Chip>
                      : (
                        <Button size="sm" onClick={async () => {
                          try {
                            await adminApi.requestPayout(x.milestoneId);
                            toast("Payout asked for; two approvals next", "verified");
                            await Promise.all([load(), lookup()]);
                          } catch (e) {
                            toast(errorMessage(e, "Couldn’t ask for it."), "frozen");
                          }
                        }}>
                          Ask for payout
                        </Button>
                      )}
              </div>
              {x.status === "open" && !x.payout ? x.blockers.map((b) => <p key={b} className="t-sub mt-1 text-fg-3">{b}</p>) : null}
            </div>
          ))}
        </div>
      ) : null}

      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.action === "approve" ? "Approve this payout" : acting?.action === "reject" ? "Refuse this payout" : "Record the transfer"}
        description={acting?.action === "paid"
          ? "The bank’s reference for the transfer you made in its portal (UTR, SWIFT reference)."
          : acting?.action === "approve" ? "Say what you checked." : "Finance reads this and may ask again."}
        submitLabel={acting?.action === "approve" ? "Approve" : acting?.action === "reject" ? "Refuse" : "Record paid"}
        onSubmit={async (text) => {
          if (!acting) return;
          const { payout, action } = acting;
          try {
            const r = action === "approve" ? await adminApi.approvePayout(payout.id, text)
              : action === "reject" ? await adminApi.rejectPayout(payout.id, text)
                : await adminApi.recordPayoutPaid(payout.id, text);
            toast(r.status === "paid" ? "Recorded; the ledger is updated" : r.status === "approved" ? "Approved; ready to pay" : r.status === "rejected" ? "Refused" : "Approved; one more needed");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record that."), "frozen");
          }
        }}
      />
    </section>
  );
}
