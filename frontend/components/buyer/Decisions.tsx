import Link from "next/link";
import { useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Icon } from "@/components/ui/Icon";
import { commodityPhoto, MEDIA } from "@/lib/media";
import { money, type Offer } from "@/lib/trade";
import { day, remaining } from "@/lib/sellerHome";
import { deadline, offerExpiry, label, newRequest, orderTotal, quantity, requestPath, requests, type Purchase } from "./model";

export function Pager({ page, count, set, noun }: {
  page: number; count: number; set: (i: number) => void; noun: string;
}) {
  if (count < 2) return null;
  return <div className="cycle">
    <button aria-label={"Previous " + noun} onClick={() => set((page + count - 1) % count)}><Icon name="chevron-left" size={16} /></button>
    <span>{page + 1} / {count}</span>
    <button aria-label={"Next " + noun} onClick={() => set((page + 1) % count)}><Icon name="chevron-right" size={16} /></button>
  </div>;
}

export function Tabs({ items, value, set, name }: {
  items: string[]; value: number; set: (i: number) => void; name: string;
}) {
  return <div className="segment buyer-tabs" role="group" aria-label={name}>
    {items.map((item, i) => <button key={i} aria-pressed={i === value} onClick={() => set(i)}>
      {value === i && <motion.span className="slider" layoutId={name} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
      {item}
    </button>)}
  </div>;
}

function photo(r: Purchase) {
  return "url(" + (commodityPhoto(r.rfq.category) ?? MEDIA.warehouse).webp[640] + ")";
}

type QueueProps = { rows: Purchase[]; current: Purchase | undefined; now: string; pick: (r: Purchase) => void };

export function Queue({ rows, current, now, pick }: QueueProps) {
  const [offset, setOffset] = useState(0);
  const page = Math.min(offset, Math.max(0, Math.ceil(rows.length / 5) - 1));
  return <section className="paper pile">
    <div className="buyer-heading"><h2>Decision queue</h2>
      {rows.length > 5 ? <Pager page={page} count={Math.ceil(rows.length / 5)} set={setOffset} noun="queue page" />
        : <span className="badge">{rows.length} items</span>}
    </div>
    <div className="rows">
      {rows.slice(page * 5, page * 5 + 5).map(r => <button key={r.rfq.id} className="entry" onClick={() => pick(r)}
        aria-pressed={r === current} title={r.rfq.productName + " · " + label(r)}>
        <span className="thumb-photo" style={{ backgroundImage: photo(r) }} />
        <span><b>{r.rfq.productName}</b><small>{label(r)}</small></span>
        <small className={r.offers?.length || r.payment?.dueAt ? "soon" : ""}>{deadline(r, now)}</small>
        <Icon name="chevron-right" size={15} />
      </button>)}
      {!rows.length && <p className="quiet">Your requests and active trades will appear here.</p>}
    </div>
    <Link className="sub" href={requests}>All requests <Icon name="arrow-up-right" size={16} /></Link>
  </section>;
}

function Facts({ row }: { row: Purchase }) {
  const { rfq, timeline, payment } = row;
  const values = [
    ["Reference", rfq.dealCode ?? label(row)],
    ["Destination", rfq.destinationPort || rfq.deliveryCountry || "To be confirmed"],
    row.counter ? ["Counteroffer", money(row.counter.priceMinor, row.counter.currency)] :
    payment ? [payment.dueAt ? "Due " + day(payment.dueAt) : "Next payment", money(payment.amountMinor, payment.currency)]
      : timeline ? ["Vessel", timeline.vessel ?? "Not assigned"]
        : ["Delivery by", rfq.deliveryTo ? day(rfq.deliveryTo) : "To be confirmed"],
  ];
  return <>
    <div className="buyer-heading"><h2>{label(row)}</h2></div>
    <div className="rows">{values.map(([key, v]) =>
      <div className="entry" key={key}><small>{key}</small><b title={v}>{v}</b></div>)}</div>
    <div className="foot"><small>{rfq.tracking === "draft" ? "Draft" : rfq.category}</small>
      <Link className="primary go" href={requestPath(row)}>
        {timeline ? "View trade" : rfq.tracking === "draft" ? "Edit draft" : "View request"} <Icon name="arrow-right" size={17} />
      </Link></div>
  </>;
}

function Offers({ row, offers, selected, select }: {
  row: Purchase; offers: Offer[]; selected: Offer; select: (id: string) => void;
}) {
  const start = Math.floor(offers.indexOf(selected) / 3);
  const visible = offers.filter(o => o.unlocked && o.priceMinor != null && o.currency && o.unit);
  const comparable = visible.length > 1 && visible.every(o => o.currency === visible[0].currency &&
    o.unit === visible[0].unit && o.incoterm === visible[0].incoterm);
  const lowest = comparable ? Math.min(...visible.map(o => o.priceMinor!)) : null;
  const fastest = offers.length > 1 ? Math.min(...offers.map(o => o.leadTimeDays)) : null;
  return <>
    <div className="buyer-heading">
      <h2>{offers.length === 1 ? "Review offer" : "Compare " + offers.length + " offers"}</h2>
      {offers.length > 3 ? <Pager noun="offer page" count={Math.ceil(offers.length / 3)} page={start} set={i => select(offers[i * 3].id)} />
        : <span className="unit">{selected.unlocked ? selected.currency + " / " + selected.unit : "Credit cost"}</span>}
    </div>
    <div className="rows">
      {offers.slice(3 * start, 3 * start + 3).map(o => {
        const price = o.unlocked ? money(o.priceMinor, o.currency) : o.unlockCost + " cr";
        const code = o.sellerCode || "Offer " + (offers.indexOf(o) + 1);
        const tag = lowest != null && o.unlocked && o.priceMinor === lowest && visible.length === offers.length ? "Lowest"
          : o.leadTimeDays === fastest ? "Fastest" : null;
        return <button key={o.id} className="entry quote" onClick={() => select(o.id)} aria-pressed={o === selected}
          title={code + " · " + price + (o.unlocked ? " / " + o.unit : " to unlock")}>
          <span className="radio" /><span className="code">{code}</span>
          {tag && <span className="badge">{tag}</span>}
          <small>{o.leadTimeDays} days</small>
          <b>{!o.unlocked && <Icon name="lock" size={14} />}{price}</b>
        </button>;
      })}
    </div>
    <div className="foot">
      <span aria-live="polite"><small>{selected.unlocked ? "Order total · " + selected.currency : "Unlock cost"}</small>
        <b key={selected.id}>{selected.unlocked ? orderTotal(selected) : selected.unlockCost + " credits"}</b>
      </span>
      <Link className="primary go" href={requestPath(row) + "#offer-" + selected.id}>Review offer <Icon name="arrow-right" size={17} /></Link>
    </div>
  </>;
}

export function Decision({ row, next, now, placeholder }: {
  row?: Purchase; next?: () => void; now: string; placeholder: ReactNode;
}) {
  const [choice, select] = useState("");
  if (!row) return <section className="paper empty">
    <Icon name="inbox" size={36} /><h2>{placeholder}</h2>
    <Link className="primary" href={newRequest}>New RFQ</Link>
  </section>;
  const { rfq, offers } = row;
  const selected = offers?.find(o => o.id === choice) ?? offers?.[0];
  const at = selected ? remaining(offerExpiry(selected.validUntil), now) : deadline(row, now);
  const details = selected?.unlocked ? quantity(selected.quantity, selected.unit) : quantity(rfq.quantity, rfq.unit);
  const closingSoon = selected && Date.parse(offerExpiry(selected.validUntil)) - Date.parse(now) < 86400000;
  const badge = selected ? (closingSoon ? "Offer closes in " : "Offer closes ") + at
    : at ? label(row) + " · " + at : label(row);
  return <section className="paper decision">
    <div className="product" style={{ backgroundImage: "linear-gradient(90deg,#110f08ce,#20160846 85%)," + photo(row) }}>
      <div><span className="time"><Icon name="clock" size={14} />{badge}</span>
        <h2 title={rfq.productName}>{rfq.productName}</h2>
        <p>{details} · {[selected?.incoterm, rfq.destinationPort || rfq.deliveryCountry].filter(Boolean).join(" ") || rfq.category}</p>
      </div>
      {next && <button aria-label="Next decision" onClick={next}><Icon name="chevron-right" /></button>}
    </div>
    <div className="choices">
      {offers && selected ? <Offers {...{ row, offers, selected, select }} /> : <Facts row={row} />}
    </div>
  </section>;
}
