import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/trade";
import { amount, day } from "@/lib/sellerHome";
import { Pager, Tabs } from "./Decisions";
import { quantity, requestPath, spending, type Purchase } from "./model";

export function Vessel({ dark }: { dark: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);

  const src = "/media/seller/voyage-" + (dark ? "dark" : "light");
  useEffect(() => {
    const video = ref.current!;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const update = () => {
      if (visible && !document.hidden && !preference.matches) {
        if (!video.hasAttribute("src")) video.src = src + ".mp4";
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(video);
    preference.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);
  return <video ref={ref} aria-hidden="true" muted playsInline loop preload="none"
    poster={src + ".webp"} />;
}

export function Incoming({ rows, dark, now }: { rows: Purchase[]; dark: boolean; now: string }) {
  const [index, set] = useState(0);
  const page = Math.min(index, rows.length - 1);
  const r = rows[page];
  const t = r?.timeline;
  const departure = t?.steps.find(s => s.status === "SHIPPED")?.reachedAt;
  const start = Date.parse(departure ?? "");
  const end = Date.parse(t?.eta ?? "");
  const elapsed = end > start ? Math.min(100, Math.max(0, Math.round(100 * (Date.parse(now) - start) / (end - start)))) : null;
  return <section className="paper travel">
    <div className="buyer-heading"><h2>In transit</h2>
      <Pager {...{ page, set, count: rows.length, noun: "shipment" }} /></div>
    {t ? <Link href={requestPath(r)} className="voyage-link" aria-live="polite">
      <div className="view">
        <Vessel dark={dark} />
        <span className="film"><Icon name="ship" size={16} />{t.vessel || t.dealCode}</span>
      </div>
      <div className="route-foot">
        <div><b>{r.rfq.productName} <small>{quantity(r.rfq.quantity, r.rfq.unit)} requested</small></b>
          <span className="badge">{t.eta ? "ETA " + day(t.eta) : "ETA pending"}</span></div>
        {elapsed !== null && <div className="track"><i style={{ width: elapsed + "%" }} /></div>}
        <div><span>{r.rfq.destinationPort || r.rfq.deliveryCountry || "Destination pending"}</span>
          <small>{elapsed === null ? "Shipment details" : elapsed + "% time elapsed"}</small></div>
      </div>
    </Link> : <p className="quiet">No shipments in transit</p>}
  </section>;
}

export function Spend({ rows, currency, now, loading, partial, cycle, period: months, setPeriod }: {
  rows: Purchase[]; currency: string; now: string; loading: boolean; partial: boolean; cycle?: () => void;
  period: number; setPeriod: (value: number) => void;
}) {
  const [selected, setSelected] = useState<number>();
  const bars = spending(rows, now, !!months, currency);
  const peak = Math.max(...bars.map(b => b.total));
  const current = selected ?? bars.findIndex(b => b.total === peak);
  const total = bars.reduce((sum, b) => sum + b.total, 0);
  return <section className="paper graph" aria-label="Effective buyer contract value">
    <div className="buyer-heading">
      <h2>Spend</h2>
      {currency && <button className="money-chip" disabled={!cycle} onClick={cycle}
        title={money(total, currency) + " in effective contracts"}>{amount(total, currency, true)}{cycle && " ⇄"}</button>}
      <Tabs name="Spending period" items={["30D", "6M"]} value={months} set={i => { setPeriod(i); setSelected(undefined); }} />
    </div>
    {loading || partial || !peak ? <p className="quiet">{loading ? "Calculating purchases…" :
      partial ? "Incomplete totals · retry to refresh" : "No effective contracts in this period"}</p>
      : <div className="bars" key={months + currency}>
        {bars.map(({ total: value, date }, i) => <button key={i} aria-pressed={i === current}
          onClick={() => setSelected(i)} title={date + " · " + money(value, currency)}
          aria-label={date + " · " + money(value, currency)}>
          <span style={{ height: Math.max(2, value * 72 / peak) + "%", animationDelay: i * 35 + "ms" }}>
            <b>{amount(value, currency, true)}</b>
          </span><small>{date}</small>
        </button>)}
      </div>}
  </section>;
}
