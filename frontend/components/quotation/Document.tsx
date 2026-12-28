import { PASSPORT_PATH } from "@/lib/verification";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Icon } from "@/components/ui/Icon";
import { XMark } from "@/components/ui/Logo";
import { HoldButton } from "@/components/ui/Controls";
import { LotCover } from "@/components/market/LotPhoto";
import { destination } from "@/components/matches/model";
import { paymentLabel, money, type Quote, type RfqSellerView } from "@/lib/trade";
import {
  total,
  units,
  priceOf,
  formatDate,
  limitLabel,
  meets,
  validations,
  type Draft,
  type Limit,
  type Section,
  type SheetName,
} from "./model";
import { Pager } from "./Fields";

type Common = {
  r: RfqSellerView;
  d: Draft;
  limits: Limit[];
  show: (s: SheetName) => void;
  go: (s: Section) => void;
};
const shipTo = (r: RfqSellerView) =>
  [r.destinationPort, r.deliveryCountry && destination(r.deliveryCountry)].filter(Boolean).join(", ") ||
  "Not specified";
const refCode = (r: RfqSellerView) => r.dealCode || "RFQ · " + r.id.slice(0, 8).toUpperCase();

function Deadline({ expires, now }: { expires: string | null; now: number }) {
  if (!expires) return null;
  const min = Math.ceil((Date.parse(expires) - now) / 60000);
  const text =
    min <= 0
      ? "Closed"
      : min >= 1440
        ? Math.floor(min / 1440) + "d " + Math.floor((min % 1440) / 60) + "h"
        : (min >= 60 ? Math.floor(min / 60) + "h " : "") + (min % 60) + "m";
  return (
    <span className="badge clock" title={new Date(expires).toLocaleString()}>
      <Icon name="clock" />
      {text}
      {min > 0 ? " left" : ""}
    </span>
  );
}

function requestPairs(r: RfqSellerView) {
  return [
    ["Quantity", units(r.quantity, r.unit)],
    ["Destination", shipTo(r)],
    ["Deliver by", r.deliveryTo ? formatDate(r.deliveryTo) : "Not specified"],
    ["Packaging", r.packaging || "Not specified"],
    ["Incoterms", r.incoterms.join(", ")],
    ["Payment", r.paymentTerms ? paymentLabel(r.paymentTerms) : "Not specified"],
  ];
}

export function Request({
  r,
  show,
  now,
  mobile,
}: {
  r: RfqSellerView;
  show: Common["show"];
  now: number;
  mobile: boolean;
}) {
  const clock = <Deadline expires={r.expiresAt} now={now} />;
  if (mobile)
    return (
      <button className="strip panel" onClick={() => show("Request")}>
        <span className="thumbnail">
          <LotCover category={r.category} sizes="70px" />
        </span>
        <span className="thumb-title">
          <b>{r.productName}</b>
          <small>
            {units(r.quantity, r.unit)} · {shipTo(r)}
          </small>
        </span>
        {clock}
        <Icon name="chevron-right" />
      </button>
    );
  return (
    <section className="panel request">
      <div className="hero">
        <LotCover category={r.category} sizes="35vw" priority />
        {clock}
        <div className="heroTitle">
          <span>{refCode(r)}</span>
          <h2 title={r.productName}>{r.productName}</h2>
          <span>{[r.variety, r.grade].filter(Boolean).join(" · ") || r.category}</span>
        </div>
      </div>
      <div className="requirements">
        <div className="between">
          <h3>Buyer request</h3>
          <button className="mini" aria-label="Request details" onClick={() => show("Request")}>
            <Icon name="external" />
          </button>
        </div>
        <div className="pairs">
          {requestPairs(r).map(([k, v]) => (
            <div className="pair" key={k}>
              <small>{k}</small>
              <b title={v}>{v}</b>
            </div>
          ))}
        </div>
        <div className="buyer">
          <Icon name="lock" />
          Buyer {r.buyerCode || "private"}
        </div>
      </div>
    </section>
  );
}

function Amount({ d }: { d: Draft }) {
  const value = total(d),
    reduced = useReducedMotion();
  return (
    <motion.h2
      className={value.length > 12 ? "long-value" : ""}
      title={value}
      key={value}
      initial={reduced ? false : { opacity: 0.72, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.19 }}
    >
      {value}
    </motion.h2>
  );
}

export function Summary({ d, r, go, limits, mobile }: Common & { mobile: boolean }) {
  const pct = r.quantity ? Math.min(100, Math.max(0, (Number(d.quantity) / Number(r.quantity)) * 100)) || 0 : 0;
  const errors = validations(d, r, limits);
  const warnings = limits.some((s) => meets(s, d.answers[s.parameterId]) === false);
  const graph = r.quantity && (
    <div className="supply">
      <div className="between">
        <span>Fulfilment</span>
        <b>{Math.round(pct * 10) / 10}%</b>
      </div>
      <div className="ticks">
        <i style={{ "--pct": pct + "%" } as CSSProperties} />
      </div>
      <div className="between">
        <small>{units(d.quantity, r.unit)}</small>
        <small>{units(r.quantity, r.unit)}</small>
      </div>
    </div>
  );
  const review = (
    <button className="cta" onClick={() => go("Review")}>
      Review{mobile ? "" : " quotation"}
      <Icon name="arrow-right" />
    </button>
  );
  if (mobile)
    return (
      <div className="minisum">
        <div className="amount">
          <span>Quote value · {d.currency}</span>
          <Amount d={d} />
        </div>
        {graph}
        {review}
      </div>
    );
  return (
    <div className="aside">
      <div className="metal">
        <div className="etch" />
        <div className="between">
          <span className="kicker">
            <Icon name="file" />
            Quote value · {d.currency}
          </span>
          <span className="xmark">
            <XMark size={25} />
          </span>
        </div>
        <div className="sum">
          <Amount d={d} />
          <small>
            {units(d.quantity, r.unit)} × {money(priceOf(d.price), d.currency)}
          </small>
        </div>
        {graph}
      </div>
      <section className="panel readiness">
        <h3>Quote checks</h3>
        <div className="checks">
          {(["Pricing", "Quality", "Terms"] as const).map((s, i) => {
            const flag = s === "Quality" && warnings;
            const ready = !errors[s] && !flag;
            return (
              <button className="checkRow" key={s} onClick={() => go(s)}>
                <i className={ready ? "ok" : flag ? "warn" : "pending"}>
                  <Icon
                    name={ready ? "check" : flag ? "alert" : "minus"}
                    label={ready ? "Complete" : flag ? "Deviation" : "Incomplete"}
                  />
                </i>
                <span>{["Pricing & supply", "Quality limits", "Payment terms"][i]}</span>
                <Icon name="chevron-right" />
              </button>
            );
          })}
        </div>
        {review}
      </section>
    </div>
  );
}

type ReviewProps = Common & {
  verified: boolean;
  company: string;
  sent: boolean;
  quote: Quote | null;
  busy: boolean;
  closed: boolean;
  submit: () => Promise<void>;
  revise: () => void;
  back: () => void;
};
export function Review({
  verified,
  r,
  d,
  go,
  show,
  limits,
  company,
  sent,
  quote,
  busy,
  closed,
  submit,
  revise,
  back,
}: ReviewProps) {
  const part = r.quantity && Number(d.quantity) < Number(r.quantity);
  const count = sent && quote ? quote.specs.length : limits.length;
  const flags =
    sent && quote
      ? quote.specs.filter((s) => !s.meets).length
      : limits.filter((s) => !meets(s, d.answers[s.parameterId])).length;
  const locked = closed || quote?.editable === false;
  function change(s: Section) {
    if (sent) show("Quotation details");
    else go(s);
  }
  function line(k: string, v: string, s: Section, warning = false) {
    return (
      <button className={"docLine" + (warning ? " warn" : "")} key={k} onClick={() => change(s)} disabled={busy}>
        <span>{k}</span>
        <i />
        <b title={v}>{v}</b>
        <Icon name="chevron-right" />
      </button>
    );
  }
  return (
    <div className="pageWrap">
      <article className="panel quote-paper">
        <div className="letter">
          <div>
            <span className="kicker">
              {sent ? (locked ? "Read only" : "Submitted") : quote ? "Revision" : "Seller draft"}
            </span>
            <h2>Quotation</h2>
          </div>
          <div>
            <b>{refCode(r)}</b>
            <small>{formatDate(sent && quote ? quote.updatedAt : new Date().toISOString())}</small>
          </div>
        </div>
        <div className="addressee">
          <div>
            <small>Prepared for</small>
            <b>Corridor One X</b>
          </div>
          <div>
            <small>From</small>
            <b>{company}</b>
          </div>
        </div>
        <button className="productline" onClick={() => change("Pricing")} disabled={busy}>
          <span>
            <b>{r.productName}</b>
            <small>{r.grade || r.category}</small>
          </span>
          <span>
            <b>{units(d.quantity, r.unit)}</b>
            <small>{!r.quantity ? "Offered" : part ? "Partial offer" : "Full offer"}</small>
          </span>
          <span>
            <b>{money(priceOf(d.price), d.currency)}</b>
            <small>
              {d.currency} per {r.unit}
            </small>
          </span>
          <Icon name="chevron-right" />
        </button>
        <div className="clauses">
          {line("Shipment", [d.trade, d.port].filter(Boolean).join(" ") + " · " + d.lead + " days", "Pricing")}
          {line(
            "Quality",
            flags
              ? flags + " of " + count + " flagged"
              : count
                ? count + " of " + count + " met"
                : "No required limits",
            "Quality",
            !!flags,
          )}
          {line("Payment", d.payment.map(paymentLabel).join(", "), "Terms")}
          {line("Valid until", formatDate(d.until), "Terms")}
        </div>
        <div className="docTotal">
          <div>
            <span className="kicker">
              <Icon name="lock" />
              Seller price · {d.currency}
            </span>
            <small>Private to Corridor One X</small>
          </div>
          <Amount d={d} />
        </div>
      </article>
      <div className="actions docActions">
        <small className="privacy">
          {locked
            ? closed
              ? "Request closed"
              : "The desk has started review."
            : !verified
              ? "Verification required."
              : sent
                ? "Editable until desk review."
                : "Review your terms before submitting."}
        </small>
        <button className="ghost" onClick={() => show("Quotation details")} disabled={busy}>
          Details
        </button>
        {!verified && !locked ? (
          <Link className="cta" href={PASSPORT_PATH}>
            Verify business
          </Link>
        ) : sent ? (
          locked ? (
            <span className="badge">
              <Icon name="lock" />
              {closed ? "Closed" : "Desk review"}
            </span>
          ) : (
            <button className="cta" onClick={revise}>
              Revise quote
            </button>
          )
        ) : (
          <>
            <button className="ghost" disabled={busy} onClick={back}>
              Back
            </button>
            <HoldButton className="cta submit" tone="commit" loading={busy} disabled={locked} onCommit={submit}>
              {quote ? "Update quote" : "Submit quote"}
            </HoldButton>
          </>
        )}
      </div>
    </div>
  );
}

// Keep words together when paging notes. A single long token can still wrap.
function lines(text: string) {
  const result: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/u)) {
    if (line && line.length + 1 + word.length > 64) {
      result.push(line);
      line = "";
    }
    const parts = word.match(/.{1,64}/gu) ?? [];
    const last = parts.pop() ?? "";
    result.push(...parts);
    line = line ? line + " " + last : last;
  }
  if (line) result.push(line);
  return result;
}

// Show every value, including long notes and test methods, without a scrolling sheet.
export function Readout({
  r,
  d,
  limits,
  kind,
  quote,
}: {
  r: RfqSellerView;
  d: Draft;
  limits: Limit[];
  kind: SheetName;
  quote: Quote | null;
}) {
  const [page, set] = useState(0);
  const request = kind === "Request";
  const facts = request
    ? [
        ["Product", r.productName],
        ["Grade", [r.variety, r.grade].filter(Boolean).join(" · ")],
        ...requestPairs(r),
        ["Delivery from", r.deliveryFrom ? formatDate(r.deliveryFrom) : ""],
        ["Closing time", r.expiresAt ? new Date(r.expiresAt).toLocaleString() : ""],
        ["Certificates", r.certificates.map((c) => c.name).join(", ")],
        ["Buyer code", r.buyerCode || ""],
        ["Request", refCode(r)],
        ["Notes", r.notes || ""],
      ]
    : kind === "Quality limits"
      ? []
      : [
          ["Product", r.productName],
          ["Offer", units(d.quantity, r.unit) + " × " + money(priceOf(d.price), d.currency)],
          ["Total", total(d) + " " + d.currency],
          ["Shipment", d.trade + " " + d.port + " · " + d.lead + " days"],
          ["Payment", d.payment.map(paymentLabel).join(", ")],
          ["Valid until", formatDate(d.until)],
          ["Notes", d.notes],
        ];
  const specs = request ? r.specs : limits;
  for (const s of specs) {
    const required = limits.find((l) => l.parameterId === s.parameterId);
    const a = d.answers[s.parameterId];
    const met = quote?.specs.find((x) => x.parameterId === s.parameterId)?.meets ?? meets(s, a);
    facts.push([
      s.name,
      [
        limitLabel(s),
        required?.method,
        request
          ? required
            ? "Required"
            : "Reference only"
          : a
            ? "Offered " + a + " · " + (met ? "Met" : "Deviation")
            : "Awaiting value",
      ]
        .filter(Boolean)
        .join(" · "),
    ]);
  }
  const chunks = facts.filter(([, v]) => v).flatMap(([label, v]) => lines(label + " · " + v));
  const pages = Math.ceil(chunks.length / 4);
  return (
    <>
      <div className="readout">
        {chunks.slice(page * 4, page * 4 + 4).map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        {!chunks.length && <p>No required specifications.</p>}
      </div>
      <Pager page={page} count={pages} set={set} />
    </>
  );
}
