"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { api, ApiError, type Wallet, type Me } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { matchedPath, samplePath, sellerApi, type Group, type Period, type Summary } from "@/lib/sellerHome";
import { QuickTour } from "@/components/business/QuickTour";
import { BusinessBanner, Navigation } from "./Navigation";
import { Performance } from "./Performance";
import { ActionList, Shipments } from "./Workspace";
import { SellerPanel, type Panel } from "./SellerPanel";
import "./seller.css";

// Keep the prior period on screen while the next one loads. Ignore late
// responses from earlier requests, including requests started on tab focus.
function useOverview(period: Period, refresh: number) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let pending: AbortController | undefined;
    function load() {
      if (document.hidden) return;
      pending?.abort();
      const request = new AbortController();
      const { signal } = request;
      pending = request;
      sellerApi.summary(period, signal).then(data => {
        if (!signal.aborted) { setSummary(data); setError(""); }
      }).catch(e => {
        if (!signal.aborted) setError(e instanceof ApiError && e.status === 404
          ? "Seller Home is awaiting a server update."
          : "Couldn’t refresh Seller Home.");
      });
      api.getWallet().then(w => { if (!signal.aborted) setWallet(w); })
        .catch(() => { if (!signal.aborted) setWallet(null); });
    }
    load();
    const id = setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      pending?.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [period, refresh]);
  return { summary, wallet, error };
}

export function SellerHome({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const [period, setPeriod] = useState<Period>("30d");
  const [currency, setCurrency] = useState(me.displayCurrency);
  const [view, setView] = useState<"shipments" | "performance">("shipments");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPanel(current => current === "search" ? null : "search");
      }
    };
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, []);
  const { summary, wallet, error } = useOverview(period, refresh);
  const series = summary?.sales.find(s => s.currency === currency) ?? summary?.sales[0];
  const cycle = () => {
    if (!summary || !series) return;
    setCurrency(summary.sales[(summary.sales.indexOf(series) + 1) % summary.sales.length].currency);
  };
  const router = useRouter();
  const show = (group: Group) => {
    const first = summary?.queues.samples.items[0];
    if (group === "samples" && first) router.push(samplePath(first.id));
    else setPanel(group);
  };
  const alerts = (["due", "matches", "samples", "health", "missed"] as const)
    .filter(key => summary?.queues[key].total);
  const toggle = () => setDark(!dark);
  const retry = () => setRefresh(r => r + 1);

  return (
    <div className="seller-home" data-mode={dark ? "dark" : "light"}>
      <Navigation {...{ me, dark, toggle, credits: wallet?.balance ?? null, setPanel }} alerts={alerts.length + Number(me.status !== "verified")} />
      <BusinessBanner {...{ me, dark, toggle, summary, series, cycle, show }} />
      {summary ? (
        <div className="workspace" aria-busy={period !== summary.period && !error}>
          <ActionList {...{ summary, show }} />
          <div className="insights" data-view={view}>
            <div className="segment deck-switch" role="group" aria-label="Overview">
              {(["shipments", "performance"] as const).map(key =>
                <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>
                  {view === key && <motion.span layoutId="seller-view" className="slider"
                    transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                  {key === "shipments" ? "Shipments" : "Performance"}
                </button>)}
            </div>
            <Shipments {...{ summary, show }} />
            <Performance {...{ dark, summary, series, show, setPeriod }} />
          </div>
          {error && <button role="status" className="stale" onClick={retry}>{error} Retry</button>}
        </div>
      ) : (
        <section className="paper empty" role="status">
          {error ? <><h2>{error}</h2><Link href={matchedPath}>View matched requests →</Link>
            <button className="primary" onClick={retry}>Try again</button></>
            : <span className="loading">Loading your trades…</span>}
        </section>
      )}
      <QuickTour />
      {panel && <SellerPanel {...{ me, panel, setPanel, summary, alerts, wallet }} />}
    </div>
  );
}
