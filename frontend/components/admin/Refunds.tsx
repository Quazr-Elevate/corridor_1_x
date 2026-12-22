"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import { adminApi, errorMessage, type AdminPermission, type ClaimRefund } from "@/lib/adminApi";
import { money } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

/**
 * Claim refunds (CX-124, A-088), the same rules as a seller payout: finance
 * asks from the claim, two finance managers approve, never the maker, and
 * finance records the bank's reference once it is sent.
 */
export function Refunds({ perms }: { perms: AdminPermission[] }) {
  const toast = useToast();
  const [items, setItems] = useState<ClaimRefund[] | null>(null);
  const [acting, setActing] = useState<{ refund: ClaimRefund; action: "approve" | "reject" | "paid" } | null>(null);
  const canRequest = perms.includes("payouts.request");
  const canApprove = perms.includes("payouts.approve");

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.refundQueue());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  if (!items || !items.length) return null;
  return (
    <section aria-labelledby="ref-h" className="relief rounded-[26px] p-5">
      <h2 id="ref-h" className="t-title3 text-fg">Claim refunds · {items.length}</h2>
      <p className="t-sub mt-1 text-fg-3">Settled claims owed to buyers. The person who asks never approves; two others do.</p>
      <ul className="mt-4 space-y-3">
        {items.map((r) => (
          <li key={r.id} className="well rounded-[18px] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="t-body text-fg">
                <span className="t-code">{r.dealCode}</span> · <span className="t-code">{money(r.amountMinor, r.currency)}</span> to{" "}
                <span className="t-code">{r.accountMasked}</span>
              </p>
              <span className="t-sub text-fg-3">asked {formatDay(r.requestedAt)} · {r.approvals.length} of 2 approvals</span>
            </div>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {r.status === "requested" && canApprove ? (
                <>
                  <Button size="sm" variant="danger" onClick={() => setActing({ refund: r, action: "reject" })}>Refuse…</Button>
                  <Button size="sm" variant="secondary" onClick={() => setActing({ refund: r, action: "approve" })}>Approve…</Button>
                </>
              ) : null}
              {r.status === "approved" ? (canRequest
                ? <Button size="sm" onClick={() => setActing({ refund: r, action: "paid" })}>Record as paid…</Button>
                : <Chip tone="verified">Approved</Chip>) : null}
            </div>
          </li>
        ))}
      </ul>
      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.action === "approve" ? "Approve this refund" : acting?.action === "reject" ? "Refuse this refund" : "Record the transfer"}
        description={acting?.action === "paid"
          ? "The bank’s reference for the transfer you made in its portal (UTR, SWIFT reference)."
          : acting?.action === "approve" ? "Say what you checked." : "Finance reads this and may ask again."}
        submitLabel={acting?.action === "approve" ? "Approve" : acting?.action === "reject" ? "Refuse" : "Record paid"}
        onSubmit={async (text) => {
          if (!acting) return;
          const { refund, action } = acting;
          try {
            const r = action === "approve" ? await adminApi.approveRefund(refund.id, text)
              : action === "reject" ? await adminApi.rejectRefund(refund.id, text)
                : await adminApi.recordRefundPaid(refund.id, text);
            toast(r.status === "paid" ? "Recorded; the ledger is updated" : r.status === "approved" ? "Approved; ready to pay"
              : r.status === "rejected" ? "Refused" : "Approved; one more needed");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record that."), "frozen");
          }
        }}
      />
    </section>
  );
}
