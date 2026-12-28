import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { XMark } from "@/components/ui/Logo";
import { LotCover } from "@/components/market/LotPhoto";
import { Voyage } from "@/components/seller/Workspace";
import { itemPath } from "@/lib/sellerHome";
import { money, paymentLabel, type Quote, type RfqSellerView } from "@/lib/trade";
import { price, quantity, time, sum, value, type Entry } from "./model";

type Context = { r: RfqSellerView; q: Quote };
export function Tag({ label }: { label: string }) {
  return (
    <span className="flag" data-state={label}>
      {label}
    </span>
  );
}
export function Pairs({ lines }: { lines: string[][] }) {
  return (
    <div className="pairs">
      {lines.map(([k, v]) => (
        <div className="row" key={k}>
          <small>{k}</small>
          <b title={v}>{v}</b>
        </div>
      ))}
    </div>
  );
}
export function Product({
  r,
  q,
  mobile,
  label,
  chat,
}: { mobile: boolean; label: string; chat: () => void } & Context) {
  const href = itemPath(r.id),
    lot = <LotCover category={r.category} sizes={mobile ? "66px" : "26vw"} priority />;
  if (mobile)
    return (
      <>
        <Link className="strip panel" href={href}>
          <span className="thumb">{lot}</span>
          <span className="productName">
            <b>{r.productName}</b>
            <small>
              {quantity(q.quantity, q.unit)} · {q.incoterm} {q.portOfLoading}
            </small>
          </span>
          <Tag label={label} />
          <Icon name="chevron-right" />
        </Link>
        <button className="circle openChat" aria-label="Messages" onClick={chat}>
          <Icon name="mail" />
        </button>
      </>
    );
  return (
    <aside className="product panel">
      <Link href={href} className="lotPhoto">
        {lot}
        <div className="lot">
          <span>TRADE · {r.dealCode}</span>
          <h2 title={r.productName}>{r.productName}</h2>
          <span>{[r.variety, r.grade].filter(Boolean).join(" · ") || r.category}</span>
        </div>
        <i>
          <Icon name="arrow-up-right" />
        </i>
      </Link>
      <div className="details">
        <div className="row">
          <h2 className="section-caption">Your quotation</h2>
          <Link className="circle" href={href} aria-label="Quotation details">
            <Icon name="file" />
          </Link>
        </div>
        <Pairs
          lines={[
            ["Unit price", price(q.priceMinor, q.currency) + " / " + q.unit],
            ["Quantity", quantity(q.quantity, q.unit)],
            ["Incoterm", [q.incoterm, q.portOfLoading].filter(Boolean).join(" ")],
            ["Lead time", q.leadTimeDays + " days"],
            ["Payment", q.paymentTerms.map(paymentLabel).join(", ")],
          ]}
        />
      </div>
      <Link
        href={href}
        className="proposedRoute"
        aria-label={`Proposed route from ${q.portOfLoading || "unspecified origin"} to ${r.destinationPort || r.deliveryCountry || "unspecified destination"}`}
      >
        <Voyage
          item={{ origin: q.portOfLoading, destination: r.destinationPort || r.deliveryCountry }}
          elapsed={null}
        />
      </Link>
    </aside>
  );
}
export function Amount({ entry, unit }: { entry: Entry; unit: string }) {
  const text = money(entry.priceMinor, entry.currency);
  return (
    <div className={"amount" + (text.length > 12 ? " long" : "")} key={text} title={text}>
      <b>{text}</b>
      <small>/ {unit}</small>
    </div>
  );
}
function Chart({ items, current, unit }: { items: Entry[]; current: Entry; unit: string }) {
  const [id, select] = useState<string>();
  const points = items.filter((a) => a.currency === current.currency).slice(-4);
  const selected =
    points.find((a) => a.id === id) ?? points.find((a) => a.id === current.id) ?? points[points.length - 1];
  const high = Math.max(...points.map((a) => a.priceMinor)),
    low = Math.min(...points.map((a) => a.priceMinor));
  const coords = points.map((a, i) => ({
    x: points.length === 1 ? 50 : 7 + (86 * i) / (points.length - 1),
    y: low === high ? 50 : 25 + (50 * (high - a.priceMinor)) / (high - low),
  }));
  const path = coords.map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y).join(" ");
  return (
    <section className="metal" aria-label="Price history">
      <div className="etch" />
      <div className="row">
        <span className="legend">
          <Icon name="chart" /> {items.length > 4 ? "Recent prices" : "Price history"} · {current.currency} / {unit}
        </span>
        <i className="symbol">
          <XMark size={24} />
        </i>
      </div>
      <div className="readout">
        <span>
          {selected.kind} · {time(selected.createdAt)}
        </span>
        <Amount entry={selected} unit={unit} />
      </div>
      <div className="graph">
        <svg key={path} viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="ng-fade" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#daef63" stopOpacity=".23" />
              <stop offset="1" stopColor="#daef63" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={path + " L93 100H7Z"} fill="url(#ng-fade)" />
          <path
            d={path}
            stroke="#d5e94e"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
        {points.map((a, i) => (
          <button
            key={a.id}
            aria-pressed={a.id === selected.id}
            aria-label={a.kind + " " + money(a.priceMinor, a.currency)}
            className={"pin" + (a.id === selected.id ? " selected" : "")}
            style={{ left: coords[i].x + "%", top: coords[i].y + "%" }}
            onClick={() => select(a.id)}
          >
            <span>{price(a.priceMinor, a.currency)}</span>
            <i />
          </button>
        ))}
      </div>
      <div className="axis">
        {points.map((a) => (
          <small key={a.id}>{a.kind === "Buyer offer" ? "Buyer" : "You"}</small>
        ))}
      </div>
    </section>
  );
}
type Review = {
  q: Quote;
  items: Entry[];
  current: Entry;
  label: string;
  inspect: (item: Entry) => void;
  children: ReactNode;
};
export function Market({ q, items, current: a, label, inspect, children }: Review) {
  const before = sum(q.priceMinor, q.quantity),
    after = sum(a.priceMinor, a.quantity);
  const diff = after !== null && before !== null && a.currency === q.currency ? after - before : null;
  const lines = [
    ["Per " + q.unit, price(q.priceMinor, q.currency), price(a.priceMinor, a.currency)],
    ["Quantity", quantity(q.quantity, q.unit), quantity(a.quantity, q.unit)],
    ["Total", value(before, q.currency), value(after, a.currency)],
  ];
  return (
    <div className="market">
      <Chart items={items} current={a} unit={q.unit} />
      <section className="compare panel">
        <div className="row">
          <h2 className="section-caption">{a.kind}</h2>
          <Tag label={label} />
        </div>
        <div className="matrix">
          <div>
            <small>Terms</small>
            <small>Quoted</small>
            <small>Current</small>
          </div>
          {lines.map(([k, base, offer]) => (
            <div key={k}>
              <span>{k}</span>
              <span title={base}>{base}</span>
              <b title={offer}>{offer}</b>
            </div>
          ))}
        </div>
        <button className="diff" onClick={() => inspect(a)}>
          <span>{diff === null ? "View details" : "Change in total"}</span>
          <b>{value(diff, a.currency, true)}</b>
          <Icon name="chevron-right" />
        </button>
        {children}
      </section>
    </div>
  );
}
export function History({
  r,
  q,
  items,
  current,
  label,
  inspect,
  children,
  chat,
  mobile,
}: { chat: () => void; mobile: boolean } & Review & Context) {
  const [selected, setSelected] = useState<string>();
  const i = items.findIndex((a) => a.id === (selected ?? current.id));
  const index = i < 0 ? items.indexOf(current) : i;
  const a = items[index],
    prev = items[index - 1];
  const end = items.length - Math.floor((items.length - index - 1) / 4) * 4;
  const rows = items.slice(Math.max(0, end - 4), end);
  const active = current.id === a.id;
  function pick(row: Entry) {
    setSelected(row.id);
  }
  return (
    <>
      {!mobile && (
        <div className="banner panel">
          <LotCover category={r.category} sizes="96vw" />
          <div className="lot">
            <span>TRADE · {r.dealCode}</span>
            <h2 title={r.productName}>{r.productName}</h2>
            <small>
              {items.length - 1} counter-offer{items.length === 2 ? "" : "s"} · {q.currency} per {q.unit}
            </small>
          </div>
          <button className="secondary" onClick={chat}>
            <Icon name="mail" />
            Messages
          </button>
        </div>
      )}
      <section className="timeline panel">
        <div className="row">
          <h3>History</h3>
          <div className="pager">
            <button
              className="circle"
              aria-label="Older offers"
              disabled={end <= 4}
              onClick={() => pick(items[end - 5])}
            >
              <Icon name="chevron-left" />
            </button>
            <button className="mini" onClick={() => pick(items[items.length - 1])}>
              Latest
            </button>
            <button
              className="circle"
              aria-label="Newer offers"
              disabled={end === items.length}
              onClick={() => pick(items[end])}
            >
              <Icon name="chevron-right" />
            </button>
          </div>
        </div>
        <div className="events">
          {rows.map((row) => (
            <button
              key={row.id}
              className={"event" + (row.id === a.id ? " active" : "")}
              aria-pressed={row.id === a.id}
              onClick={() => (row.id === a.id ? inspect(a) : pick(row))}
            >
              <time title={new Date(row.createdAt).toLocaleString()}>{time(row.createdAt)}</time>
              <i />
              <span>
                {row.kind}
                <small>{row.label}</small>
              </span>
              <b>{price(row.priceMinor, row.currency)}</b>
              <Icon name="chevron-right" />
            </button>
          ))}
        </div>
      </section>
      <section className="doc panel" key={a.id}>
        <div className="row">
          <span className="legend">
            <Icon name="file" />
            {index ? "Round " + index : "Original"} · {time(a.createdAt)}
          </span>
          <Tag label={active ? label : a.label} />
        </div>
        <button className="titleline" onClick={() => inspect(a)}>
          <h2>{a.kind}</h2>
          <Amount entry={a} unit={q.unit} />
        </button>
        <p className="comment">{a.decisionNote || a.note || "No additional notes."}</p>
        <Pairs
          lines={[
            ["Quantity", quantity(a.quantity, q.unit)],
            [
              "Change per " + q.unit,
              prev && prev.currency === a.currency
                ? value(BigInt(a.priceMinor - prev.priceMinor), a.currency, true)
                : "—",
            ],
            ["Offer value", value(sum(a.priceMinor, a.quantity), a.currency)],
          ]}
        />
        {active ? (
          children
        ) : (
          <div className="actions">
            <button className="secondary" onClick={() => inspect(a)}>
              Details
            </button>
            <button className="commit" onClick={() => pick(current)}>
              Current offer <Icon name="arrow-right" />
            </button>
          </div>
        )}
      </section>
    </>
  );
}
