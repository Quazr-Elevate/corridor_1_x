"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, type CompanyRating, type OwnRating } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { Card } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";

/**
 * Rate the other company once the deal has closed (CX-126). Changeable
 * until it locks 30 days after the close; the other side never sees it,
 * only the company's average once it has three locked ratings.
 */
export function DealRating({ dealCode }: { dealCode: string }) {
  const toast = useToast();
  const [data, setData] = useState<OwnRating | null>(null);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await trade.ownRating(dealCode);
      setData(r);
      setScore(r.score ?? 0);
      setComment(r.comment ?? "");
    } catch {
      setData(null);
    }
  }, [dealCode]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!data || (!data.canRate && data.score === null)) return null;
  const save = async () => {
    setBusy(true);
    try {
      setData(await trade.rateDeal(dealCode, score, comment.trim() || null));
      toast("Rating saved", "verified");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn’t save the rating.", "frozen");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card as="section" aria-labelledby="rate-title" className="rounded-[26px] p-5 sm:p-6">
      <h2 id="rate-title" className="t-title3 text-fg">Rate the other company</h2>
      <p className="t-sub mt-1 text-fg-3">
        {data.canRate
          ? `You can change it until ${formatDay(data.locksAt)}. They never see what you wrote; others see only an average once a company has three ratings.`
          : `Locked on ${formatDay(data.locksAt)}.`}
      </p>
      <div className="mt-4 flex gap-1" role="radiogroup" aria-label="Score out of 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={score === n} aria-label={`${n} of 5`}
            disabled={!data.canRate} onClick={() => setScore(n)}
            className={`t-title3 h-11 w-11 rounded-full ${n <= score ? "text-amber" : "text-fg-3"} disabled:cursor-default`}>
            ★
          </button>
        ))}
      </div>
      {data.canRate ? (
        <div className="mt-3 space-y-2">
          <Textarea label="Comment" optional value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)}
            hint="About the trade itself. No names or contact details." />
          <div className="flex justify-end">
            <Button size="sm" disabled={score < 1} loading={busy} onClick={() => void save()}>
              {data.score === null ? "Save rating" : "Update rating"}
            </Button>
          </div>
        </div>
      ) : data.comment ? <p className="t-body mt-3 text-fg">{data.comment}</p> : null}
    </Card>
  );
}

/** "★ 4.2 · 7 ratings" beside a company code, or nothing until it has three. */
export function CompanyRatingBadge({ companyCode }: { companyCode: string | null }) {
  const [r, setR] = useState<CompanyRating | null>(null);
  useEffect(() => {
    if (!companyCode) return;
    trade.companyRating(companyCode).then(setR).catch(() => setR(null));
  }, [companyCode]);
  if (!r?.rated) return null;
  return (
    <span className="t-sub text-fg-2" aria-label={`Rated ${r.average} out of 5 from ${r.count} deals`}>
      ★ {r.average?.toFixed(1)} · {r.count} ratings
    </span>
  );
}
