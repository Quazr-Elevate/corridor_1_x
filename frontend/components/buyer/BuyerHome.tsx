"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { api, type Me, type Wallet } from "@/lib/api";
import { day } from "@/lib/sellerHome";
import { money } from "@/lib/trade";
import { PASSPORT_PATH, statusMeta } from "@/lib/verification";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Icon } from "@/components/ui/Icon";
import { QuickTour } from "@/components/business/QuickTour";
import { CompanyBanner, Figure, Glyph, Navigation } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Decision, Pager, Queue, Tabs } from "./Decisions";
import { Incoming, Spend } from "./Insights";
import { active, decisions, dueOrder, label, newRequest, open, purchases, requestPath, requests, spending, type Purchase } from "./model";
import "../seller/seller.css";
import "./buyer.css";

function usePurchases() {
  const [rows, setRows] = useState<Purchase[]>();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let checked = Infinity;
    api.getWallet().then(w => { if (!signal.aborted) setWallet(w); }).catch(() => {
      if (!signal.aborted) setWallet(null);
    });
    purchases(signal, (batch, done) => {
      if (signal.aborted) return;
      setRows(old => !old || done || old.some(r => r.pending) ? batch : old);
      if (done) {
        setLoading(false);
        setFailed(false);
        checked = Date.now();
      }
    }).catch(() => {
      if (signal.aborted) return;
      checked = Date.now();
      setFailed(true);
      setLoading(false);
    });
    const tick = () => {
      if (document.hidden) return;
      setNow(new Date().toISOString());
      if (Date.now() - checked > 300000) refresh(r => r + 1);
    };
    const focus = () => {
      if (!document.hidden && Date.now() - checked > 30000) refresh(r => r + 1);
    };
    const timer = setInterval(tick, 30000);
    window.addEventListener("focus", focus);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [revision]);
  return { rows, now, loading, failed, wallet, retry: () => refresh(r => r + 1) };
}

export function TradeList({ rows, me, alerts }: { rows: Purchase[]; me: Me; alerts: boolean }) {
  const [offset, set] = useState(0);
  const count = Math.ceil(rows.length / 3);
  const page = Math.max(0, Math.min(count - 1, offset));
  return <>
    {alerts && <Link href={PASSPORT_PATH} className="line">Business profile · {statusMeta(me.status).label}<Icon name="chevron-right" /></Link>}
    {!rows.length && <p>{alerts ? "No purchase alerts." : "No active trades."}</p>}
    {rows.slice(page * 3, page * 3 + 3).map(r => <Link key={r.rfq.id} href={requestPath(r)} className="line">
      <span>{r.rfq.productName}<small>{label(r)}{r.payment?.dueAt && " · " + money(r.payment.amountMinor, r.payment.currency)}</small></span>
      <Icon name="chevron-right" />
    </Link>)}
    <Pager {...{ page, count, set, noun: "page" }} />
    <Link className="line" href={requests}>All requests <Icon name="arrow-right" /></Link>
  </>;
}

export function BuyerHome({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [tab, setTab] = useState(1);
  const [selected, select] = useState("");
  const [period, setPeriod] = useState(0);
  const [unit, setUnit] = useState("");
  const { wallet, rows, now, loading, failed, retry } = usePurchases();
  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPanel(old => old === "search" ? null : "search");
      }
    };
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, []);
  const toggle = () => setDark(!dark);
  const all = rows ?? [];
  const partial = failed || all.some(r => r.failed);
  const ready = !partial && !loading;
  const queue = decisions(all, now);
  const current = queue.find(r => r.rfq.id === selected) ?? queue[0];
  function pick(row: Purchase) {
    select(row.rfq.id);
    setTab(1);
  }
  const trades = all.filter(active).sort(dueOrder);
  const shipments = trades.filter(r => r.timeline?.status === "SHIPPED");
  const due = trades.find(r => r.payment);
  const currencies = [...new Set(all.flatMap(r => r.contract ? [r.contract.currency] : []))];
  const currency = currencies.includes(unit) ? unit : currencies[0];
  const cycle = currencies.length > 1 ? () => setUnit(currencies[(currencies.indexOf(currency) + 1) % currencies.length]) : undefined;
  const value = spending(all, now, false, currency).reduce((sum, item) => sum + item.total, 0);
  const alerts = queue.filter(r => r.action || r.offers?.length || r.payment?.dueAt || r.rfq.tracking === "rejected" ||
    ["DISPUTED", "DELIVERED", "ARRIVED"].includes(r.timeline?.status ?? ""));
  const payment = due?.payment;
  const payDate = payment?.dueAt ? day(payment.dueAt) : "";
  const next = queue.length > 1 ? () => pick(queue[(queue.indexOf(current) + 1) % queue.length]) : undefined;
  return <MotionConfig reducedMotion="user">
    <div className="seller-home buyer-home" data-mode={dark ? "dark" : "light"}>
      <Navigation {...{ me, dark, toggle, setPanel, credits: wallet?.balance ?? null }} alerts={alerts.length + Number(me.status !== "verified")} />
      <CompanyBanner {...{ me, dark, toggle }} action={
        <Link href={newRequest} className="primary" aria-label="New RFQ"><Icon name="plus" /><span>New RFQ</span></Link>
      }>
        <button onClick={cycle ?? (() => {
          setTab(2);
          if (matchMedia("(min-width:901px) and (min-height:576px)").matches) setPeriod(p => 1 - p);
        })} title={cycle ? "Show next currency" : "Effective contracts in the last 30 days"}>
          <span><Glyph name="sales" /><span className="wide">Purchase value</span><span className="short">Spend · 30d</span></span>
          {ready && currency ? <Figure money={value} currency={currency} /> : <strong>{ready ? "0" : "—"}</strong>}
          <small>{cycle ? currency + " ⇄" : "Last 30 days"}</small>
        </button>
        <Link href={requests}><span><Glyph name="receipt" /><span className="wide">Open</span> RFQs</span>
          <strong>{ready ? all.filter(open).length : "—"}</strong>
          {ready && <small>{queue.reduce((n, r) => n + (r.offers?.length ?? 0), 0)} live offers</small>}</Link>
        <button onClick={() => setPanel("trades")}><span><Glyph name="trades" /><span className="wide">Active trades</span><span className="short">Trades</span></span>
          <strong>{ready ? trades.length : "—"}</strong>{ready && <small>{shipments.length} in transit</small>}</button>
        <Link href={ready && due ? requestPath(due) : requests}>
          <span><Glyph name="payment" /><span className="wide">Next payment</span><span className="short">Due {payDate}</span></span>
          {ready && payment ? <Figure money={payment.amountMinor} currency={payment.currency} /> : <strong>—</strong>}
          <small>{ready ? payment ? payDate || "Date pending" : "None due" : ""}</small>
        </Link>
      </CompanyBanner>
      {rows ? <div className="buyer-grid" aria-busy={loading}>
        <Tabs name="Buyer Home" items={["Queue", current?.offers?.length ? "Compare" : "Details", "Insights"]} value={tab} set={setTab} />
        <div className="zone" data-on={tab === 0}><Queue {...{ rows: queue, current, now, pick }} /></div>
        <div className="zone" data-on={tab === 1}>
          <Decision key={current?.rfq.id} row={current} {...{ next, now }} placeholder={all.length ? "No open decisions" : "What do you need to buy?"} />
        </div>
        <div className="zone stack" data-on={tab === 2}>
          <Incoming rows={shipments} {...{ dark, now }} />
          <Spend rows={all} {...{ currency, now, loading, partial, cycle, period, setPeriod }} />
        </div>
        {partial && <button className="stale" onClick={retry}>Some details unavailable · Retry</button>}
      </div> : <section className="paper empty" role="status">
        {failed ? <><h2>Couldn’t load purchases</h2><button className="primary" onClick={retry}>Try again</button></>
          : <span className="loading">Loading purchases…</span>}
      </section>}
      <QuickTour buying />
      {panel && <SellerPanel {...{ me, panel, setPanel, summary: null, alerts: [], wallet }}>
        {panel === "trades" || panel === "alerts" ? <TradeList me={me} alerts={panel === "alerts"}
          rows={panel === "trades" ? trades : alerts} /> : null}
      </SellerPanel>}
    </div>
  </MotionConfig>;
}
