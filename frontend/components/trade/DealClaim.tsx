"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { money, trade, type BuyerClaim, type ClaimEvidenceKind, type ClaimStatus } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { HoldButton } from "@/components/ui/Controls";
import { Select, Textarea } from "@/components/ui/Field";
import { Card, Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";

// A survey is optional, and the card has no history of whether one happened,
// so it shows only while the claim is with the surveyor (in review's place).
const RUNGS: ClaimStatus[] = ["raised", "review", "offer", "settled"];
const LABEL: Record<ClaimStatus, string> = {
  raised: "Raised", review: "Under review", survey: "With the surveyor", offer: "Offer made",
  escalated: "In arbitration", settled: "Settled", withdrawn: "Withdrawn",
};
const KINDS: { value: ClaimEvidenceKind; label: string }[] = [
  { value: "photo", label: "Photo" }, { value: "survey", label: "Survey report" }, { value: "other", label: "Other" },
];

/**
 * The buyer's claim (CX-124, CX-125): where it is on the ladder, the
 * evidence, an offer to accept or turn down, and the refund once settled.
 */
export function DealClaim({ dealCode, version, onChanged }: { dealCode: string; version: number; onChanged: () => void }) {
  const toast = useToast();
  const [claim, setClaim] = useState<BuyerClaim | null>(null);
  const [kind, setKind] = useState<ClaimEvidenceKind>("photo");
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setClaim(await trade.claim(dealCode));
    } catch {
      setClaim(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load, version]);

  const act = async (fn: () => Promise<BuyerClaim>, done: string) => {
    try {
      setClaim(await fn());
      toast(done, "verified");
      onChanged();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn’t do that.", "frozen");
    }
  };

  if (!claim) return null;
  const reached = RUNGS.indexOf(claim.status === "survey" ? "review" : claim.status);
  return (
    <Card as="section" aria-labelledby="claim-title" className="rounded-[26px] p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="claim-title" className="t-title3 text-fg">Your claim</h2>
        <Chip tone={claim.status === "settled" ? "verified" : claim.status === "withdrawn" ? "neutral" : "move"}>
          {LABEL[claim.status]}
        </Chip>
      </div>
      <p className="t-sub mt-1 text-fg-3">
        Raised {formatDay(claim.raisedAt)} for <span className="t-code">{money(claim.amountMinor, claim.currency)}</span>.
        Payments to the seller are on hold while it is open.
      </p>
      <p className="t-body mt-3 whitespace-pre-line text-fg">{claim.reason}</p>

      {claim.status !== "withdrawn" && claim.status !== "escalated" ? (
        <ol className="mt-4 flex flex-wrap gap-x-4 gap-y-1" aria-label="Where the claim is">
          {RUNGS.map((r, i) => (
            <li key={r} className={`t-sub ${i <= reached ? "text-fg" : "text-fg-3"}`} aria-current={i === reached ? "step" : undefined}>
              {i < reached ? "✓ " : ""}{r === "review" && claim.status === "survey" ? LABEL.survey : LABEL[r]}
            </li>
          ))}
        </ol>
      ) : null}
      {claim.status === "escalated" ? (
        <div className="mt-3"><Notice tone="move" title="In arbitration">Corridor One X records the award when it comes, and the claim settles on it.</Notice></div>
      ) : null}

      {claim.canRespond ? (
        <div className="well mt-4 rounded-[18px] p-4">
          <p className="t-body text-fg">
            Corridor One X offers <span className="t-code">{money(claim.offerMinor, claim.currency)}</span>.
          </p>
          {claim.offerNote ? <p className="t-sub mt-1 text-fg-3">{claim.offerNote}</p> : null}
          {declining ? (
            <div className="mt-3 space-y-2">
              <Textarea label="Why it isn’t enough" value={why} onChange={(e) => setWhy(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="quiet" onClick={() => setDeclining(false)}>Cancel</Button>
                <Button size="sm" variant="secondary" disabled={why.trim().length < 3} onClick={() => act(async () => {
                  const r = await trade.rejectClaimOffer(dealCode, why.trim());
                  setDeclining(false);
                  return r;
                }, "Sent back for review")}>Turn down</Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="quiet" onClick={() => setDeclining(true)}>Turn down…</Button>
              <HoldButton onCommit={() => act(() => trade.acceptClaimOffer(dealCode), "Offer accepted; the refund follows")}>
                Hold to accept the offer
              </HoldButton>
            </div>
          )}
        </div>
      ) : null}

      {claim.status === "settled" ? (
        <div className="mt-4">
          <Notice tone="verified" title={`Settled for ${money(claim.settledMinor, claim.currency)}`}>
            {!claim.settledMinor ? "Nothing is refunded." : claim.refund?.status === "paid"
              ? `Refunded to your account on ${formatDay(claim.refund.paidAt)}.`
              : claim.refund ? "The refund is being approved. It goes to your verified bank account."
                : "Finance will refund it to your verified bank account."}
          </Notice>
        </div>
      ) : null}

      <div className="mt-5">
        <h3 className="t-body font-semibold text-fg">Evidence</h3>
        {claim.evidence.length ? (
          <ul className="mt-2 space-y-1">
            {claim.evidence.map((e) => (
              <li key={e.id} className="t-sub text-fg-2">
                <a className="underline" href={trade.claimEvidenceUrl(dealCode, e.id)} target="_blank" rel="noreferrer">{e.filename}</a>
                {" "}· {KINDS.find((k) => k.value === e.kind)?.label} · {formatDay(e.createdAt)}
              </li>
            ))}
          </ul>
        ) : <p className="t-sub mt-1 text-fg-3">Nothing added yet. Photos and a survey report help the claim along.</p>}
        {claim.canAddEvidence ? (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Select label="Add" value={kind} options={KINDS} className="w-48"
              onChange={(e) => setKind(e.target.value as ClaimEvidenceKind)} />
            <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only"
              aria-label="Choose a file" onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) await act(() => trade.addClaimEvidence(dealCode, kind, f), "Added");
              }} />
            <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>Choose file…</Button>
            <span className="t-sub text-fg-3">PDF, JPG, PNG or WEBP, up to 10 MB.</span>
          </div>
        ) : null}
      </div>

      {claim.canWithdraw ? (
        <div className="mt-5 flex justify-end">
          <HoldButton onCommit={() => act(() => trade.withdrawClaim(dealCode), "Claim withdrawn; the goods are accepted")}>
            Hold to withdraw the claim
          </HoldButton>
        </div>
      ) : null}
    </Card>
  );
}
