import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { day, groups, shippingPath, remaining, sellerApi, type Group, type SellerItem, type Summary } from "@/lib/sellerHome";
import { Glyph } from "./Navigation";

interface Props { summary: Summary; show: (key: Group) => void }
const rows = ["matches", "quotes", "samples", "negotiations", "fulfilment", "health"] as const;
const symbols = {
  matches: <Icon name="match" />, quotes: <Glyph name="receipt" />, samples: <Glyph name="box" />,
  negotiations: <Icon name="relay" />, fulfilment: <Icon name="truck" />, health: <Icon name="grid" />,
};
const prompt = {
  matches: "New match", quotes: "Ready to quote", samples: "Review request",
  negotiations: "Check terms", fulfilment: "Track progress", health: "Review listings",
};

export function ActionList({ summary, show }: Props) {
  const [priority, setPriority] = useState(false);
  const q = summary.queues;
  const rank = (key: Group) => {
    const first = q[key].items[0];
    return first?.deadline ? Date.parse(first.deadline) : first ? Number.MAX_SAFE_INTEGER : Infinity;
  };
  const ordered = priority ? [...rows].sort((a, b) => rank(a) - rank(b)) : rows;
  return (
    <section className="paper attention">
      <div className="title-row">
        <h2>Needs attention</h2>
        <button onClick={() => setPriority(!priority)} aria-label={priority ? "By deadline, sort by type" : "By type, sort by deadline"}>
          <Icon name="sort" size={15} />{priority ? "By deadline" : "By type"}
        </button>
      </div>
      {ordered.map(key => {
        const { total, items: [item] } = q[key];
        const due = item?.deadline;
        const urgent = !!due && Date.parse(due) - Date.parse(summary.asOf) <= 86400000;
        const hint = due ? remaining(due, summary.asOf) + (urgent ? " left" : "") : prompt[key];
        return (
          <button key={key} className="task" data-group={key} data-urgent={urgent} onClick={() => show(key)}>
            <span className="symbol">{symbols[key]}</span>
            <span className="description"><b>{groups[key]}</b>
              <small>{item ? <><span className="wide">{item.product} · </span><span>{hint}</span></> : "All clear"}</small>
            </span>
            <span className="count">{total}</span><Icon name="chevron-right" size={15} />
          </button>
        );
      })}
    </section>
  );
}

// This is a time-based illustration. Only plot ports covered by the local
// relief map. Other routes use a schematic without geographical coordinates.
export function Voyage({ item, elapsed }: { item: Pick<SellerItem, "origin" | "destination">; elapsed: number | null }) {
  const gulf = !!item.origin?.toLowerCase().includes("mundra") && !!item.destination?.toLowerCase().includes("jebel ali");
  const track = gulf
    ? "M452 212 Q416 227 421 247 C393 324 298 302 232 224 C202 188 203 167 164 160 Q126 148 124 108 Q116 76 106 99 Q98 125 80 143"
    : "M494 185 C370 350 230 72 106 185";
  const line = useRef<SVGPathElement>(null);
  const ship = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const path = line.current;
    const boat = ship.current;
    if (!path || !boat || elapsed === null) return;
    const distance = path.getTotalLength() * elapsed / 100;
    const pos = path.getPointAtLength(distance);
    const a = path.getPointAtLength(distance - 5);
    const b = path.getPointAtLength(distance + 5);
    boat.style.left = pos.x / 6 + "%";
    boat.style.top = pos.y / 3.6 + "%";
    boat.style.rotate = `atan2(${(a.y - b.y) / 3.6}cqh, ${(a.x - b.x) / 6}cqw)`;
    boat.style.opacity = "1";
  }, [track, elapsed]);
  return (
    <span className="atlas" data-gulf={gulf} aria-hidden="true">
      <svg viewBox="0 0 600 360" preserveAspectRatio="none" fill="none" strokeLinecap="round">
        <path d={track} stroke="var(--route-halo)" strokeWidth="6" />
        <path d={track} stroke="currentColor" strokeWidth="2.5" strokeDasharray="3 7" className="trace" />
        <path ref={line} d={track} stroke="currentColor" strokeWidth="2.5" pathLength="100"
          strokeDasharray={`${elapsed ?? 0} 100`} />
      </svg>
      <span className="origin"><b>{item.origin || "Departure"}</b></span>
      <span className="destination"><b>{item.destination || "Arrival"}</b></span>
      {elapsed !== null && <span className="vessel" ref={ship} />}
      <span className="map-caption">{gulf ? "Arabian Sea" : "Route illustration"}</span>
    </span>
  );
}

export function Shipments({ summary, show }: Props) {
  const { items, total } = summary.queues.shipments;
  const [index, setIndex] = useState(0);
  const [extra, setExtra] = useState<SellerItem>();
  const [failed, setFailed] = useState(false);
  const current = index < total ? index : 0;
  const item = items[current] ?? extra;
  useEffect(() => {
    if (current < items.length || !total) return;
    const req = new AbortController();
    sellerApi.items("shipments", summary.period, current, 1, req.signal).then(data => {
      if (!req.signal.aborted) { setExtra(data.items[0]); setFailed(!data.items.length); }
    }).catch(() => { if (!req.signal.aborted) setFailed(true); });
    return () => req.abort();
  }, [current, items, total, summary.period]);
  function move(direction: number) {
    setExtra(undefined);
    setFailed(false);
    setIndex((current + direction + total) % total);
  }
  const start = Date.parse(item?.shippedAt ?? "");
  const arrival = Date.parse(item?.eta ?? "");
  const elapsed = arrival > start ? Math.round(Math.max(0, Math.min(1, (Date.parse(summary.asOf) - start) / (arrival - start))) * 100) : null;

  return (
    <section className="paper shipments" aria-label="Active shipments">
      <div className="title-row">
        <h2><button onClick={() => show("shipments")}>Active shipments</button></h2>
        <div className="cycle">
          <button aria-label="Previous shipment" disabled={total < 2} onClick={() => move(-1)}><Icon name="chevron-left" /></button>
          <span>{total ? current + 1 : 0} / {total}</span>
          <button aria-label="Next shipment" disabled={total < 2} onClick={() => move(1)}><Icon name="chevron-right" /></button>
        </div>
      </div>
      {item ? (
        <Link className="cargo" key={item.id} href={shippingPath(item.id)} aria-live="polite"
          aria-label={`${item.product}, ${item.origin} to ${item.destination}, estimated arrival ${item.eta ?? "pending"}`}>
          <Voyage item={item} elapsed={elapsed} />
          <div className="cargo-info">
            <div><b>{item.product}</b><small>{item.quantity}</small><em>● In transit</em></div>
            <div className="ports"><span>{item.origin || "Departure"}</span><Icon name="arrow-right" /><span>{item.destination || "Arrival"}</span>
              {elapsed !== null && <small>{elapsed}% elapsed</small>}
            </div>
            {elapsed !== null && <span className="journey"><i style={{ width: elapsed + "%" }} /></span>}
            <div className="arrival"><Icon name="ship" /><span>{item.vessel || "Sea freight"}</span>
              <span>{item.eta ? `ETA ${day(item.eta)}` : "ETA pending"}</span></div>
          </div>
        </Link>
      ) : <div className="empty"><Icon name="ship" size={34} />
        <b>{total ? failed ? "Shipment unavailable" : "Loading shipment…" : "No shipments in transit"}</b>
        <button onClick={() => show("trades")}>View active trades →</button></div>}
    </section>
  );
}
