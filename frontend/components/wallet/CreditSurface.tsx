import { useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Wallet } from "@/lib/api";
import { useReducedMotion } from "framer-motion";
import { actions, count, day, planName, planNote } from "./wallet";
import { Compass, Counter, Pair, Slab, Tile } from "./Controls";

export function CreditSurface({
  wallet: w,
  masked,
  mask,
  details,
  buy,
  pending,
  highlight,
}: {
  wallet: Wallet;
  masked: boolean;
  mask: () => void;
  details: () => void;
  buy: (manage: boolean) => void;
  pending: boolean;
  highlight: boolean;
}) {
  const reduced = useReducedMotion();
  function tilt(e: PointerEvent<HTMLElement>) {
    if (reduced || e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    for (const [key, value] of Object.entries({
      rx: (0.5 - y) * 5 + "deg",
      ry: (x - 0.5) * 6 + "deg",
      lx: x * 100 + "%",
      ly: y * 100 + "%",
      deg: 40 + (x - 0.5) * 35 + (y - 0.5) * 10 + "deg",
    })) {
      e.currentTarget.style.setProperty("--" + key, value);
    }
  }
  const ratio = masked ? 50 : w.balance ? (w.planCredits / w.balance) * 100 : 0;
  return (
    <section
      id="balance"
      aria-label="Credit balance"
      onPointerMove={tilt}
      onPointerLeave={(e) => {
        for (const key of ["rx", "ry", "lx", "ly", "deg"]) e.currentTarget.style.removeProperty("--" + key);
      }}
    >
      <div aria-hidden="true" className="art shine" key={String(highlight)}>
        <Compass />
        <div className="gloss" />
      </div>
      <div className="front">
        <div className="available">
          Available balance
          <button aria-label={masked ? "Show balance" : "Hide balance"} onClick={mask}>
            <Icon name={masked ? "eye-off" : "eye"} />
          </button>
        </div>
        <div className={"amount" + (w.balance >= 10000 && !masked ? " large" : "")}>
          <strong>{masked ? "•••" : <Counter value={w.balance} />}</strong>
          <span>{!masked && w.balance === 1 ? "credit" : "credits"}</span>
        </div>
        <button id="breakdown" onClick={details}>
          <span className="sr-only">See balance breakdown · </span>
          <span
            className={"track" + (!w.balance && !masked ? " noCredits" : "")}
            style={{ "--ratio": ratio + "%" } as CSSProperties}
          >
            <i />
          </span>
          <span className={w.balance >= 10000 ? "legend wide" : "legend"}>
            <span>
              <i />
              <b>{masked ? "•••" : w.planCredits}</b>plan
            </span>
            <span>
              <i />
              <b>{masked ? "•••" : w.balance - w.planCredits}</b>non-expiring
            </span>
          </span>
        </button>
        <button className="miniPlan" onClick={details}>
          <Icon name="clock" />
          {planNote(w, masked)}
          <Icon name="chevron-right" />
        </button>
        <div className="ctas">
          <button className="cta lime" onClick={() => buy(false)}>
            <Icon name={pending ? "refresh" : "plus"} />
            {pending ? "Check payment" : "Add credits"}
          </button>
          <button className="cta ghost" onClick={() => buy(true)}>
            Manage plan
          </button>
        </div>
      </div>
    </section>
  );
}

export function Costs({
  verified,
  wallet: w,
  buyer,
  masked,
  rates,
  details,
}: {
  wallet: Wallet;
  verified: boolean;
  buyer: boolean;
  masked: boolean;
  rates: () => void;
  details: () => void;
}) {
  const [today] = useState(Date.now);
  const price = (action: "RFQ_VIEW" | "RFQ_POST" | "OFFER_UNLOCK") => w.prices.find((p) => p.action === action);
  const first = price(buyer ? "RFQ_POST" : "RFQ_VIEW"),
    unlock = price("OFFER_UNLOCK");
  function value(p: typeof first) {
    return !p ? "Unavailable" : (p.credits ? count(p.credits) : "Free") + (p.isPlaceholder ? "*" : "");
  }
  const free = buyer && w.freeRfqs?.remaining;
  return (
    <section id="costs" className="panel">
      <div className="sectionHead">
        <h2>{buyer ? "Buying" : "Selling"} costs</h2>
        <button className="textBtn" onClick={rates}>
          All costs <Icon name="arrow-up-right" />
        </button>
      </div>
      <div className="costsList">
        <div className="cost">
          <Tile icon="doc-check" color="azure" />
          <div className="grow">
            <b>{buyer ? "Post an RFQ" : "Open a matched RFQ"}</b>
            <p>
              {buyer
                ? free
                  ? free + " free, then " + value(first)
                  : !verified
                    ? "After verification"
                    : "Per request"
                : !masked && first?.credits
                  ? "Up to " + Math.floor(w.balance / first.credits) + " new requests"
                  : "First view of a new request"}
            </p>
          </div>
          <span className="rate">{free ? "Free" : value(first)}</span>
        </div>
        <div className="cost">
          <Tile icon={buyer ? "unlock" : "refresh"} color={buyer ? "violet" : "sage"} />
          <div className="grow">
            <b>{buyer ? "Unlock an offer" : "Reopen a request"}</b>
            <p>{buyer ? "First unlock only" : "Already viewed by your business"}</p>
          </div>
          <span className={"rate " + (buyer ? "" : "positive")}>{buyer ? value(unlock) : "Free"}</span>
        </div>
      </div>
      <button className="planNote" onClick={details}>
        <Icon name="clock" />
        <span className="grow">
          <b>
            {planName(w)} plan
            {w.plan?.state === "grace"
              ? " · Grace period"
              : w.plan
                ? " · " + Math.max(0, Math.ceil((Date.parse(w.plan.expiresAt) - today) / 86400000)) + " days left"
                : ""}
          </b>
          <small>
            {planNote(w, masked)}
            {w.planCredits > 0 && !masked ? ". Used first." : ""}
          </small>
        </span>
        <Icon name="chevron-right" />
      </button>
    </section>
  );
}
export function Breakdown({ wallet: w, masked, buy }: { wallet: Wallet; masked: boolean; buy: () => void }) {
  return (
    <>
      <Slab caption="Available balance" value={masked ? "•••" : count(w.balance)} />
      <div className="summary">
        <Pair label="Plan credits">{masked ? "•••" : w.planCredits}</Pair>
        <Pair label="Non-expiring credits">{masked ? "•••" : w.balance - w.planCredits}</Pair>
        <Pair label="Current plan">{planName(w)}</Pair>
        {w.plan && (
          <Pair label={w.plan.state === "grace" ? "Ended" : "Expires"}>{day(w.plan.expiresAt, true)}</Pair>
        )}
      </div>
      <p>
        {w.plan?.state === "grace"
          ? "Your plan is in its grace period. Renew to keep your benefits."
          : "Plan credits are used first. Top-up credits never expire."}
      </p>
      <button className="cta lime main" onClick={buy}>
        Manage plan
      </button>
    </>
  );
}
export function Rates({ wallet: w, verified }: { wallet: Wallet; verified: boolean }) {
  const free = w.freeRfqs;
  return (
    <>
      <div className="rateBlock">
        {w.prices.map((p) => (
          <Pair key={p.action} label={actions[p.action]}>
            {p.credits ? count(p.credits) : "Free"}
            {p.isPlaceholder ? "*" : ""}
          </Pair>
        ))}
      </div>
      <div className="rateBlock">
        <h3>Free requests</h3>
        <p>{free ? free.remaining + " of " + free.allowance + " left." : verified ? "No free quota assigned." : "Available after verification."}</p>
        <p>Reopening a matched RFQ is free.</p>
        {w.prices.some((p) => p.isPlaceholder) && <p>* Price to be confirmed.</p>}
      </div>
    </>
  );
}
