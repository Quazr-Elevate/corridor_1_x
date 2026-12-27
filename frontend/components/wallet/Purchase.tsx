import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { XMark } from "@/components/ui/Logo";
import type { CreditPlan, Wallet } from "@/lib/api";
import { count, day, money } from "./wallet";
import { Counter, Pager, Pair, Sheet, Slab, Switch } from "./Controls";
import type { useCheckout } from "./useCheckout";

type Checkout = ReturnType<typeof useCheckout>;
const types = ["Top-up", "Plans"] as const;
function terms(p: CreditPlan, w: Wallet) {
  if (p.kind === "top_up") return "Top-up credits never expire. Your plan stays the same.";
  if (p.code === w.plan?.code && w.plan.state === "active")
    return "Extends your plan from " + day(w.plan.expiresAt) + ". Unused plan credits carry over.";
  return "Starts on payment. All plan credits share the new expiry date.";
}
function duration(p: CreditPlan) {
  return p.kind === "top_up" ? "Never expire" : p.periodDays ? p.periodDays + " days" : "Plan credits";
}
export function Purchase({
  verified,
  plans,
  wallet,
  manage,
  close,
  pay,
  masked,
}: {
  plans: CreditPlan[];
  verified: boolean;
  wallet: Wallet;
  manage: boolean;
  close: () => void;
  pay: Checkout["pay"];
  masked: boolean;
}) {
  const [selected, select] = useState(
    () =>
      plans.find((p) => (manage ? p.code === wallet.plan?.code : p.kind === "top_up")) ??
      plans.find((p) => p.kind === "plan") ??
      plans[0],
  );
  const [review, setReview] = useState(false);
  const offers = plans.filter((p) => p.kind === selected.kind);
  const index = Math.max(0, Math.floor(offers.findIndex((p) => p.code === selected.code) / 2));
  const price = money(selected.priceMinor, selected.currency);
  const after = masked ? "•••" : count(wallet.balance + selected.credits);
  const change = (type: (typeof types)[number]) => {
    const kind = type === "Plans" ? "plan" : "top_up";
    const match =
      plans.find((p) => p.kind === kind && p.code === wallet.plan?.code) ?? plans.find((p) => p.kind === kind);
    if (match) select(match);
  };
  const safety = (
    <div className="safety">
      <Icon name={selected.isPlaceholder ? "info" : "lock"} />
      {selected.isPlaceholder
        ? "Price to be confirmed"
        : wallet.checkoutAvailable
          ? "Secure checkout with Razorpay"
          : "Preview only"}
    </div>
  );
  if (review && wallet.checkoutAvailable)
    return (
      <Sheet step="review" title="Review purchase" close={close} back={() => setReview(false)}>
        <Slab
          value={"+" + count(selected.credits)}
          caption={selected.kind === "top_up" ? "One-time top-up" : selected.name}
        />
        <div className="summary">
          <Pair label="Current balance">{masked ? "•••" : count(wallet.balance)}</Pair>
          <Pair label="New balance">{after}</Pair>
          <Pair label={selected.kind === "plan" ? "Plan period" : "New credits"}>{duration(selected)}</Pair>
        </div>
        <div className="method">
          <b>Payment method</b>
          <p>Choose your payment method in Razorpay.</p>
        </div>
        <div className="end">
          <Pair label="Total due">{price}</Pair>
          <button className="cta lime main" disabled={!wallet.checkoutAvailable} onClick={() => pay(selected)}>
            Pay {price}
            <Icon name="arrow-right" />
          </button>
          {safety}
        </div>
      </Sheet>
    );
  return (
    <Sheet step="picker" title={manage ? "Manage plan" : "Add credits"} close={close}>
      <Slab value={masked ? "•••" : count(wallet.balance)} caption="Available now" />
      {offers.length !== plans.length ? (
        <Switch
          options={types}
          current={selected.kind === "plan" ? "Plans" : "Top-up"}
          label="Purchase type"
          onChange={change}
        />
      ) : (
        <h3>{selected.kind === "plan" ? "Plans" : "Top-up"}</h3>
      )}
      <div id="choices">
        {offers.slice(index * 2, index * 2 + 2).map((plan) => (
          <button
            className="pkg"
            aria-pressed={selected.code === plan.code}
            key={plan.code}
            onClick={() => select(plan)}
          >
            <i className="radio" />
            <span className="grow">
              <b title={plan.name}>{plan.name}</b>
              <small>
                {plan.kind === "plan" || plan.name !== count(plan.credits) ? count(plan.credits) + " · " : ""}
                {duration(plan)}
              </small>
            </span>
            <span>
              <b>{money(plan.priceMinor, plan.currency)}</b>
              <small>{money(plan.priceMinor / plan.credits, plan.currency)} / credit</small>
            </span>
          </button>
        ))}
        {offers.length > 2 && (
          <Pager index={index} pages={Math.ceil(offers.length / 2)} go={(i) => select(offers[i * 2])} />
        )}
        <p className="guidance">
          <Icon name="info" />
          <span>{terms(selected, wallet)}</span>
        </p>
      </div>
      <div id="cart">
        {wallet.checkoutAvailable ? (
          <>
            <Pair label="Balance after purchase">{after}</Pair>
            <button className="cta lime main" onClick={() => setReview(true)}>
              Continue · {price}
              <Icon name="arrow-right" />
            </button>
          </>
        ) : !verified ? (
          <>
            <p>Verify your business to buy credits.</p>
            <Link href="/dashboard/business" className="cta lime main">
              Business profile
            </Link>
          </>
        ) : (
          <>
            <p>Purchases aren’t available yet.</p>
            <button className="cta main" onClick={close}>
              Back to wallet
            </button>
          </>
        )}
        {safety}
      </div>
    </Sheet>
  );
}

export function Unavailable({
  verified,
  wallet,
  planError,
  load,
  close,
}: {
  verified: boolean;
  wallet: Wallet;
  planError: boolean;
  load: () => void;
  close: () => void;
}) {
  const verify = !wallet.checkoutAvailable && !verified;
  return (
    <Sheet step="unavailable" title="Add credits" close={close} center>
      <Icon name="info" size={34} />
      <p>
        {verify
          ? "Verify your business before buying credits."
          : !wallet.checkoutAvailable
            ? "Purchases aren’t available yet. You can still use your current credits."
            : planError
              ? "Couldn’t load plans. Try again."
              : "No plans or top-ups are available right now."}
      </p>
      {verify ? (
        <Link className="cta lime main" href="/dashboard/business">
          Business profile
        </Link>
      ) : (
        <button
          className="cta lime main"
          onClick={() => {
            load();
            close();
          }}
        >
          Refresh wallet
        </button>
      )}
    </Sheet>
  );
}
export function Confirmation({
  checkout,
  wallet,
  close,
  masked,
}: {
  checkout: Checkout;
  wallet: Wallet;
  close: () => void;
  masked: boolean;
}) {
  const { phase, message, added, retry } = checkout;
  const match = useSearchParams().get("match");
  if (!phase || phase === "hosted") return null;
  const title = {
    success: "Payment confirmed",
    opening: "Secure checkout",
    confirming: "Checking payment",
    error: "Checkout unavailable",
    waiting: "Payment pending",
  }[phase];
  return (
    <Sheet step={phase} title={title} close={close} locked={phase === "opening"} center>
      {phase === "success" ? (
        <>
          <div className="success">
            <svg viewBox="0 0 72 72" fill="none" aria-hidden="true">
              <circle cx="36" cy="36" r="31" stroke="currentColor" strokeWidth="3.4" />
              <path
                d="m21 36 10 10 20-21"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h3 role="status">{count(added)} added</h3>
          <div className="creditsChange">
            <span>New balance</span>
            <b>
              {masked ? "•••" : <Counter value={wallet.balance} from={Math.max(0, wallet.balance - added)} />}{" "}
              credits
            </b>
          </div>
          {match && /^[a-zA-Z0-9_-]{1,80}$/.test(match) ? (
            <Link className="cta lime main" href={`/dashboard/requests/matched#match-${match}`}>
              Return to RFQ
            </Link>
          ) : (
            <button className="cta lime main" onClick={close}>
              View wallet
            </button>
          )}
        </>
      ) : phase === "waiting" || phase === "error" ? (
        <>
          <Icon name="info" size={32} />
          <p role="status">
            {phase === "waiting"
              ? "Your payment hasn’t appeared in activity yet. Check again before making another payment."
              : message}
          </p>
          <button className="cta lime main" onClick={phase === "waiting" ? retry : close}>
            {phase === "waiting" ? "Check again" : "Back to wallet"}
          </button>
        </>
      ) : (
        <>
          <div className="spinner">
            <XMark size={32} />
          </div>
          <h3 role="status">{phase === "opening" ? "Opening Razorpay" : "Confirming payment"}</h3>
          <p>
            {phase === "opening" ? "Preparing your order…" : "Your balance updates once payment is confirmed."}
          </p>
        </>
      )}
    </Sheet>
  );
}
