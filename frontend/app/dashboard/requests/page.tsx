"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, type Rfq } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { countryName } from "@/components/account/countries";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { TrackingChip } from "@/components/trade/parts";

export default function RequestsPage() {
  const [mine, setMine] = useState<Rfq[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setMine((await trade.listRfqs()).items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn’t load your requests.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="pt-6 sm:pt-10">
      <header className="flex animate-rise flex-wrap items-end justify-between gap-4">
        <div>
          <p className="t-label text-fg-3">Trade</p>
          <h1 className="t-large mt-2 text-fg">Requests</h1>
          <p className="t-callout mt-2 max-w-xl text-fg-2">
            Ask the market for what you need, and answer requests matched to your listings.
          </p>
        </div>
        <LinkButton href="/dashboard/requests/new" variant="primary" icon="plus">
          New request
        </LinkButton>
      </header>

      <div className="mt-8">
        <LinkButton href="/dashboard/requests/matched" variant="secondary" iconRight="arrow-right">
          Matched to you
        </LinkButton>
      </div>

      {error ? (
        <Notice
          tone="frozen"
          title="Couldn’t load"
          className="mt-6"
          action={
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      ) : null}

      {mine === null ? (
        <Skeleton className="mt-6 h-28 w-full rounded-[24px]" />
      ) : mine.length === 0 ? (
        <EmptyState icon="inbox" title="No requests yet" className="mt-6">
          Start one from a listing in the market, or describe what you need.
        </EmptyState>
      ) : (
        <ul className="mt-6 space-y-3">
          {mine.map((r) => (
            <li key={r.id}>
              <Link
                href={`/dashboard/requests/${r.id}`}
                className="relief flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-5 py-4 transition-shadow hover:shadow-[var(--relief)]"
              >
                <div className="min-w-0">
                  <p className="t-code text-fg-3">{r.dealCode ?? "Draft"}</p>
                  <p className="t-headline truncate text-fg">{r.productName}</p>
                  <p className="t-sub text-fg-3">
                    {[
                      r.category,
                      r.quantity ? `${Number(r.quantity)} ${r.unit}` : null,
                      r.deliveryCountry ? countryName(r.deliveryCountry) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <TrackingChip tracking={r.tracking} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
