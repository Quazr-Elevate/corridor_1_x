"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api, type Me } from "@/lib/api";
import { type OwnRating } from "@/lib/trade";
import {
  contractPath,
  day,
  disputePath,
  itemPath,
  letterPath,
  paymentPath,
  productionPath,
  samplePath,
  shippingPath,
  termPath,
} from "@/lib/sellerHome";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Dialog } from "@/components/quotation/Fields";
import { Contract } from "@/components/payments/Contract";
import { stamp } from "@/components/production/model";
import { loadReview, ownRating, reportsFor, type Review } from "./model";
import { ClosureSeal } from "./Marks";
import { Rating, Reports } from "./Feedback";

const tabs = ["Overview", "Rating", "Reports"] as const;
type Tab = (typeof tabs)[number];

export function SellerReview({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const { data, failed, reload } = useResource(useCallback(() => loadReview(id), [id]));
  const fromQuote = useSearchParams().get("from") === "quote";
  const [tools, showTools] = useState(false);
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms payments review">
        <div className="ts-bar">
          <Link className="ts-circle" href={itemPath(id) + (fromQuote ? "" : "/trade")} aria-label="Back">
            <Icon name="arrow-left" />
          </Link>
          <h1>Trade review</h1>
          {data && <small>{data.code}</small>}
          <Theme {...{ dark, toggle }} />
          {data && (
            <button className="ts-circle rv-tools" aria-label="Trade tools" onClick={() => showTools(true)}>
              <Icon name="grid" />
              <span>Trade tools</span>
            </button>
          )}
          <button className="ts-circle" onClick={reload} aria-label="Refresh trade">
            <Icon name="refresh" />
          </button>
        </div>
        {data ? (
          <Workspace key={data.code} data={data} tools={() => showTools(true)} />
        ) : (
          <section className="paper ts-blank" role="status">
            <h2>{failed ? "Trade unavailable" : "Checking trade…"}</h2>
            {failed && (
              <button className="ts-pill" onClick={reload}>
                Try again
              </button>
            )}
          </section>
        )}
        {tools && data && (
          <Dialog title="Trade tools" close={() => showTools(false)}>
            <div className="rv-links">
              {[
                ["Negotiation", itemPath(id) + "/trade"],
                ["Samples", samplePath(id)],
                ["Term sheet", termPath(id)],
                ["Letter of intent", letterPath(id)],
                ["Purchase contract", contractPath(id)],
                ["Production", productionPath(id)],
                ["Shipping", shippingPath(id)],
                ["Payments", paymentPath(id, "tools")],
                ["Disputes & claims", disputePath(id, "tools")],
              ].map(([label, href]) => (
                <Link className="ts-second" key={href} href={href}>
                  {label}
                </Link>
              ))}
            </div>
          </Dialog>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

function Journey({ data }: { data: Review }) {
  const events = data.timeline?.steps.filter((s) => s.reachedAt && s.state !== "upcoming").slice(-3);
  if (!events?.length) return null;
  return (
    <ol className="rv-history" aria-label="Latest milestones">
      {events.map((s) => (
        <li key={s.status}>
          <i>
            <Icon name="check" size={15} />
          </i>
          <b>{s.label}</b>
          <small>{day(s.reachedAt!)}</small>
        </li>
      ))}
    </ol>
  );
}

function Deadline({ rating, now }: { rating: OwnRating; now: number }) {
  if (!rating.locksAt) return null;
  const days = Math.max(0, Math.ceil((Date.parse(rating.locksAt) - now) / 86400000));
  return (
    <div className="rv-deadline">
      {rating.canRate && days > 0 && (
        <div>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" />
            <circle cx="60" cy="60" r="52" pathLength="30" strokeDasharray={Math.min(30, days) + " 30"} />
          </svg>
          <strong>{days}</strong>
        </div>
      )}
      <span>
        <b>
          {rating.canRate && days > 0 ? (days === 1 ? "Day to edit" : "Days to edit") : "Rating period ended"}
        </b>
        <small>{stamp(rating.locksAt)}</small>
      </span>
    </div>
  );
}

function Workspace({ data, tools }: { data: Review; tools: () => void }) {
  const { code, status, sheet } = data;
  const [tab, select] = useState<Tab>("Overview");
  const rating = useResource(useCallback(() => ownRating(data.code), [data]));
  const reports = useResource(useCallback(() => reportsFor(data.code), [data]));
  const [now, tick] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const closed = status === "CLOSED";
  const lock = rating.data?.locksAt;
  useEffect(() => {
    const interval = window.setInterval(() => tick(Date.now()), 60000);
    const delay = lock ? Date.parse(lock) - Date.now() : 0;
    const timer =
      delay > 0 && delay < 2147483647 ? window.setTimeout(() => tick(Date.now()), delay + 5) : undefined;
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [lock]);
  const editable = !!(closed && rating.data?.canRate && lock && now < Date.parse(lock));
  const holds = reports.data?.some((r) => r.status === "open");
  const label = status.toLowerCase().replaceAll("_", " ");
  const route =
    sheet?.portOfLoading && sheet.destinationPort
      ? sheet.portOfLoading + " → " + sheet.destinationPort
      : code;
  return (
    <div className="rv-grid">
      <Contract data={data} badge={closed ? "Closed" : undefined} />
      <section className="paper rv-center">
        <div
          className="rv-tabs"
          role="group"
          aria-label="Trade views"
          style={{ "--index": tabs.indexOf(tab) } as CSSProperties}
        >
          {tabs.map((t) => (
            <button key={t} disabled={busy} aria-pressed={tab === t} onClick={() => select(t)}>
              {t}
            </button>
          ))}
        </div>
        {tab === "Overview" && (
          <div className="rv-flow rv-overview">
            <Link href={shippingPath(data.id)} className="rv-port">
              <span className="sr-only">Shipment tracking · </span>
              {closed && <ClosureSeal />}
              <span>
                <Icon name="ship" />
                {route}
              </span>
            </Link>
            <div className="rv-heading">
              <h2>{closed ? "Trade completed" : label}</h2>
              <p>
                {closed
                  ? editable
                    ? "Your business can rate the buyer until " + stamp(lock!) + "."
                    : rating.data?.score
                      ? "Your saved rating is available to review."
                      : "Check your rating status or review trade records."
                  : status === "CANCELLED"
                    ? "This trade was cancelled."
                    : "Ratings open once the trade closes."}
              </p>
            </div>
            <Journey data={data} />
            <button className="ts-main" onClick={closed ? () => select("Rating") : tools}>
              {closed
                ? editable && !rating.data?.score
                  ? "Rate the buyer"
                  : "View rating"
                : "Open trade tools"}
              <Icon name="arrow-right" />
            </button>
          </div>
        )}
        <Rating {...{ data, editable, busy, setBusy }} resource={rating} visible={tab === "Rating"} />
        <Reports {...{ code, busy, setBusy }} resource={reports} visible={tab === "Reports"} />
      </section>
      <aside className="paper rv-side">
        <div className="ts-line">
          <h3>Review details</h3>
          <span className="rv-badge">{label}</span>
        </div>
        {rating.data && <Deadline rating={rating.data} now={now} />}
        {tab !== "Overview" && <Journey data={data} />}
        <div className="rv-note">
          <i>
            <Icon name="shield" />
          </i>
          <div>
            <b>Private feedback</b>
            <p>
              The buyer never sees your individual rating or comment. A company average appears after three
              ratings lock.
            </p>
          </div>
        </div>
        <div className="rv-protect">
          <b>Asked to trade directly?</b>
          <p>
            {holds
              ? "Your report is with the desk."
              : "Report off-platform contact privately to Corridor One X."}
          </p>
          <button className="ts-second" disabled={busy} onClick={() => select("Reports")}>
            {reports.data?.length ? "View reports" : "Report privately"} <Icon name="chevron-right" />
          </button>
        </div>
      </aside>
    </div>
  );
}
