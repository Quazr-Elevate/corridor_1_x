"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminApi, errorMessage, errorStatus, type AdminPermission, type DeskClaim } from "@/lib/adminApi";
import { money, toMinor } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

const LABEL: Record<DeskClaim["status"], string> = {
  raised: "Raised", review: "Under review", survey: "With the surveyor", offer: "Offer with the buyer",
  escalated: "In arbitration", settled: "Settled", withdrawn: "Withdrawn",
};
const OPEN = ["raised", "review", "survey", "offer", "escalated"];

type Form = { kind: "offer" | "award" | "child" | "shortfall"; amount: string; note: string; against: "seller" | "insurer"; currency: string };
type Sheet = { kind: "review" | "survey" | "escalate" | "drop" | "insurer"; id: string } | null;

/**
 * The claims ladder as the desk works it (CX-124, CX-125): move the claim,
 * add what will be recovered from the seller or the insurer, make the offer
 * or record the award. A finance manager approves settling above what will
 * be recovered; finance asks for the refund once it settles.
 */
export function DeskClaimPanel({ dealCode, perms }: { dealCode: string; perms: AdminPermission[] }) {
  const toast = useToast();
  const [claim, setClaim] = useState<DeskClaim | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [evidenceKind, setEvidenceKind] = useState("survey");
  const fileRef = useRef<HTMLInputElement>(null);
  const canManage = perms.includes("claims.manage");

  const [absent, setAbsent] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    setAbsent(false);
    try {
      setClaim(await adminApi.dealClaim(dealCode));
    } catch (err) {
      if (errorStatus(err) === 404) setAbsent(true);
      else setLoadFailed(true);
      setClaim(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast(done, "verified");
      setForm(null);
      await load();
    } catch (e) {
      toast(errorMessage(e, "Couldn’t do that."), "frozen");
    }
  };

  if (absent) return <p className="op-empty">No claim on this deal.</p>;
  if (loadFailed || claim === null) return <PanelLoad failed={loadFailed} retry={load} />;
  const c = claim;
  const isOpen = OPEN.includes(c.status);
  const formMinor = form ? toMinor(form.amount) : null;
  const submitForm = () => {
    if (!form || formMinor === null) return;
    const note = form.note.trim();
    if (form.kind === "offer") return act(() => adminApi.claimOffer(c.id, formMinor, note), "Offer sent to the buyer");
    if (form.kind === "award") return act(() => adminApi.claimAward(c.id, formMinor, note), "Award recorded; the claim is settled");
    if (form.kind === "shortfall") return act(() => adminApi.approveShortfall(c.id, formMinor, note), "Shortfall approved");
    return act(() => adminApi.addChildClaim(c.id, { against: form.against, recoverableMinor: formMinor, currency: form.currency, note }),
      "Child claim added");
  };
  const start = (kind: Form["kind"]) => setForm({ kind, amount: "", note: "", against: "seller", currency: c.currency ?? "INR" });

  return (
    <section aria-labelledby={`claim-${dealCode}`} className="well rounded-[18px] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`claim-${dealCode}`} className="t-title3 text-fg">Buyer’s claim</h3>
        <Chip tone={c.status === "settled" ? "verified" : isOpen ? "move" : "neutral"}>{LABEL[c.status]}</Chip>
      </div>
      <p className="t-sub mt-1 text-fg-3">
        Raised {formatDay(c.raisedAt)} for <span className="t-code">{money(c.amountMinor, c.currency)}</span>
        {c.offerMinor != null && c.status === "offer" ? <> · offered <span className="t-code">{money(c.offerMinor, c.currency)}</span></> : null}
        {c.settledMinor != null ? <> · settled at <span className="t-code">{money(c.settledMinor, c.currency)}</span></> : null}
      </p>
      <p className="t-body mt-2 whitespace-pre-line text-fg">{c.reason}</p>
      {c.offerNote ? <p className="t-sub mt-1 text-fg-3">Offer note: {c.offerNote}</p> : null}
      {c.settlementNote ? <p className="t-sub mt-1 text-fg-3">Settlement: {c.settlementNote}</p> : null}

      <div className="mt-4">
        <p className="t-body text-fg">
          Will recover <span className="t-code">{money(c.recoverableMinor, c.currency)}</span>
          {c.shortfallLimitMinor != null ? <> · shortfall approved up to <span className="t-code">{money(c.shortfallLimitMinor, c.currency)}</span></> : null}
        </p>
        {c.shortfallReason ? <p className="t-sub text-fg-3">{c.shortfallReason}</p> : null}
        <ul className="mt-2 space-y-1">
          {c.children.map((ch) => (
            <li key={ch.id} className="t-sub flex flex-wrap items-center gap-2 text-fg-2">
              <span>From the {ch.against}: <span className="t-code">{money(ch.recoverableMinor, ch.currency)}</span></span>
              <Chip tone={ch.status === "rejected" ? "neutral" : ch.status === "open" ? "move" : "verified"}>
                {ch.status === "applied" ? `taken off the seller’s payments: ${money(ch.appliedMinor, ch.currency)}` : ch.status}
              </Chip>
              <span className="text-fg-3">{ch.note}</span>
              {canManage && ch.status === "open" && isOpen ? (
                <Button size="sm" variant="quiet" onClick={() => setSheet({ kind: "drop", id: ch.id })}>Drop…</Button>
              ) : null}
              {perms.includes("statements.work") && ch.status === "open" && ch.against === "insurer" && c.status === "settled" ? (
                <Button size="sm" variant="secondary" onClick={() => setSheet({ kind: "insurer", id: ch.id })}>Insurer paid…</Button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4">
        <p className="t-body text-fg">Evidence</p>
        <ul className="mt-1 space-y-1">
          {c.evidence.map((e) => (
            <li key={e.id} className="t-sub text-fg-2">
              <a className="underline" href={adminApi.claimEvidenceUrl(c.id, e.id)} target="_blank" rel="noreferrer">{e.filename}</a>
              {" "}· {e.kind} · {e.byBuyer ? "from the buyer" : "desk"} · {formatDay(e.createdAt)}
            </li>
          ))}
          {!c.evidence.length ? <li className="t-sub text-fg-3">None yet.</li> : null}
        </ul>
        {canManage && isOpen ? (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Select label="Add" value={evidenceKind} className="w-44"
              options={[{ value: "survey", label: "Survey report" }, { value: "photo", label: "Photo" }, { value: "other", label: "Other" }]}
              onChange={(e) => setEvidenceKind(e.target.value)} />
            <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only"
              aria-label="Choose a file" onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) await act(() => adminApi.addClaimEvidence(c.id, evidenceKind, f), "Added; the buyer doesn’t see it");
              }} />
            <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>Choose file…</Button>
          </div>
        ) : null}
      </div>

      {c.refund ? (
        <div className="mt-4">
          <Notice tone={c.refund.status === "paid" ? "verified" : "move"} title={`Refund ${c.refund.status}`}>
            <span className="t-code">{money(c.refund.amountMinor, c.refund.currency)}</span> to {c.refund.accountMasked} ·
            {" "}{c.refund.approvals.length} of 2 approvals{c.refund.bankReference ? ` · ${c.refund.bankReference}` : ""}
          </Notice>
        </div>
      ) : null}

      {form ? (
        <div className="mt-4 space-y-2">
          {form.kind === "child" ? (
            <div className="flex flex-wrap gap-2">
              <Select label="Recover from" value={form.against} className="w-44"
                options={[{ value: "seller", label: "The seller" }, { value: "insurer", label: "The insurer" }]}
                onChange={(e) => setForm({ ...form, against: e.target.value as "seller" | "insurer" })} />
              <Select label="Currency" value={form.currency} className="w-32" options={["INR", "AED", "USD"]}
                onChange={(e) => setForm({ ...form, currency: e.target.value })} />
            </div>
          ) : null}
          <Input label={form.kind === "shortfall" ? "Settle up to" : form.kind === "child" ? "Amount to recover" : "Amount"}
            value={form.amount} inputMode="decimal" inputClassName="t-code" onChange={(e) => setForm({ ...form, amount: e.target.value })}
            hint={formMinor !== null ? money(formMinor, form.kind === "child" ? form.currency : c.currency) : undefined} />
          <Textarea label={form.kind === "shortfall" ? "Why Corridor One X carries the gap" : "Note"} value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="quiet" onClick={() => setForm(null)}>Cancel</Button>
            <Button size="sm" disabled={formMinor === null || form.note.trim().length < (form.kind === "shortfall" ? 10 : 3)}
              onClick={() => void submitForm()}>
              {form.kind === "offer" ? "Send offer" : form.kind === "award" ? "Record award" : form.kind === "shortfall" ? "Approve" : "Add"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {canManage && isOpen ? <Button size="sm" variant="quiet" onClick={() => start("child")}>Add child claim…</Button> : null}
          {perms.includes("claims.approve_shortfall") && isOpen ? (
            <Button size="sm" variant="quiet" onClick={() => start("shortfall")}>Approve shortfall…</Button>
          ) : null}
          {canManage && c.nextSteps.includes("review") ? <Button size="sm" variant="secondary" onClick={() => setSheet({ kind: "review", id: c.id })}>Start review…</Button> : null}
          {canManage && c.nextSteps.includes("survey") ? <Button size="sm" variant="secondary" onClick={() => setSheet({ kind: "survey", id: c.id })}>Send to survey…</Button> : null}
          {canManage && c.nextSteps.includes("escalated") ? <Button size="sm" variant="danger" onClick={() => setSheet({ kind: "escalate", id: c.id })}>Escalate…</Button> : null}
          {canManage && c.nextSteps.includes("offer") ? <Button size="sm" onClick={() => start("offer")}>Make offer…</Button> : null}
          {canManage && c.nextSteps.includes("settled") ? <Button size="sm" onClick={() => start("award")}>Record award…</Button> : null}
          {perms.includes("payouts.request") && c.status === "settled" && c.settledMinor && !c.refund ? (
            <Button size="sm" onClick={() => act(() => adminApi.requestRefund(c.id), "Refund asked for; two approvals next")}>Ask for refund</Button>
          ) : null}
        </div>
      )}

      <RejectSheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet?.kind === "drop" ? "Drop this child claim" : sheet?.kind === "insurer" ? "Record the insurer’s payment"
          : sheet?.kind === "escalate" ? "Escalate to arbitration" : sheet?.kind === "survey" ? "Send to a surveyor" : "Start the review"}
        description={sheet?.kind === "insurer" ? "The bank’s reference for the money received." : "What was decided and why; it is kept on the audit trail."}
        submitLabel={sheet?.kind === "drop" ? "Drop" : sheet?.kind === "insurer" ? "Record" : "Confirm"}
        onSubmit={async (text) => {
          if (!sheet) return;
          const s = sheet;
          await act(() => s.kind === "drop" ? adminApi.dropChildClaim(s.id, text)
            : s.kind === "insurer" ? adminApi.insurerPaid(s.id, text)
              : adminApi.claimStep(s.id, s.kind, text), "Done");
        }}
      />
    </section>
  );
}
