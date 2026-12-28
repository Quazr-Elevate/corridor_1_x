import { useState, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Icon } from "@/components/ui/Icon";
import { Input, Textarea } from "@/components/ui/Field";
import { DEAL_CURRENCIES, paymentLabel, type RfqSellerView } from "@/lib/trade";
import {
  sections,
  minDate,
  limitLabel,
  meets,
  units,
  type Draft,
  type Limit,
  type Section,
  type SheetName,
} from "./model";

export type EditorProps = {
  r: RfqSellerView;
  d: Draft;
  limits: Limit[];
  change: (patch: Partial<Draft>) => void;
  show: (sheet: SheetName) => void;
};
export function Title({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sect-title">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function Tabs({ step, go }: { step: Section; go: (s: Section) => void }) {
  const reduced = useReducedMotion();
  return (
    <nav className="seg tabs" aria-label="Quotation sections">
      {sections.map((s) => (
        <button key={s} aria-pressed={step === s} onClick={() => go(s)}>
          {step === s && (
            <motion.i
              layoutId="quote-tab"
              transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
            />
          )}
          {s}
        </button>
      ))}
    </nav>
  );
}

function Shipping({ d, change }: EditorProps) {
  return (
    <div className="twins shipping">
      <div className="control">
        <label htmlFor="port">Loading port</label>
        <div className="input">
          <Input
            id="port"
            value={d.port}
            placeholder="Optional"
            maxLength={100}
            onChange={(e) => change({ port: e.target.value })}
          />
        </div>
      </div>
      <div className="control">
        <label htmlFor="valid">Valid until</label>
        <div className="input">
          <Input
            id="valid"
            type="date"
            min={minDate()}
            value={d.until}
            onChange={(e) => change({ until: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
export function Pricing(props: EditorProps) {
  const { r, d, change, show } = props;
  const max = r.quantity ? Number(r.quantity) : null,
    qty = Number(d.quantity);
  const pct = max ? Math.round((qty / max) * 1000) / 10 : 0;
  const bump = (n: number) =>
    change({ quantity: String(Math.max(0, Math.min(max ?? Infinity, Math.round(((qty || 0) + n) * 100) / 100))) });
  return (
    <div className="content pricing">
      <Title title="Pricing & supply">Enter the price per {r.unit} you can supply.</Title>
      <div className="control price">
        <div className="between">
          <label htmlFor="unit-price">Price per {r.unit}</label>
          <small>Currency</small>
        </div>
        <div className="priceControl input">
          <Input
            id="unit-price"
            inputMode="decimal"
            value={d.price}
            onChange={(e) => change({ price: e.target.value })}
            placeholder="0.00"
            maxLength={15}
          />
          <div className="seg units" role="group" aria-label="Currency">
            {Array.from(new Set([...DEAL_CURRENCIES, d.currency])).map((c) => (
              <button key={c} aria-pressed={c === d.currency} onClick={() => change({ currency: c })}>
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="control quantity">
        <div className="between">
          <label htmlFor="qty">Offer quantity</label>
          {max !== null && (
            <small className="tag">
              {qty > max
                ? "Over limit"
                : qty > 0 && qty < max
                  ? "Partial · " + pct + "%"
                  : qty === max
                    ? "Full request"
                    : units(r.quantity, r.unit)}
            </small>
          )}
        </div>
        <div className="input">
          <button aria-label="Reduce quantity" className="mini" disabled={!(qty > 0)} onClick={() => bump(-1)}>
            <Icon name="minus" />
          </button>
          <Input
            id="qty"
            inputMode="decimal"
            value={d.quantity}
            onChange={(e) => change({ quantity: e.target.value })}
            maxLength={13}
            placeholder="0"
          />
          <b>{r.unit}</b>
          <button
            aria-label="Increase quantity"
            className="mini"
            disabled={max !== null && qty >= max}
            onClick={() => bump(1)}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>
      <div className="twins">
        <div className="control">
          <span>Incoterm</span>
          <button aria-label="Choose Incoterm" className="input" onClick={() => show("Incoterm")}>
            {d.trade || "Choose"}
            <Icon name="chevron-down" />
          </button>
        </div>
        <div className="control">
          <label htmlFor="days">Lead time</label>
          <div className="input">
            <Input
              id="days"
              inputMode="numeric"
              value={d.lead}
              maxLength={3}
              onChange={(e) => change({ lead: e.target.value })}
              placeholder="0–730"
            />
            <small>days</small>
          </div>
        </div>
      </div>
      <Shipping {...props} />
    </div>
  );
}

export function Pager({ page, count, set }: { page: number; count: number; set: (p: number) => void }) {
  if (count < 2) return null;
  return (
    <div className="q-pager">
      <button aria-label="Previous page" disabled={!page} onClick={() => set(page - 1)}>
        <Icon name="chevron-left" />
      </button>
      {page + 1} / {count}
      <button aria-label="Next page" disabled={page + 1 >= count} onClick={() => set(page + 1)}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

export function Quality({ d, limits, change, show }: EditorProps) {
  const [index, select] = useState(0);
  const [cap, resize] = useState(4);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = list.current!;
    function measure() {
      resize(Math.max(1, Math.min(6, Math.floor(el.clientHeight / (el.clientHeight < 175 ? 38 : 54)))));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  const start = Math.floor(index / cap) * cap;
  const flags = limits.filter((s) => meets(s, d.answers[s.parameterId]) === false).length;
  const missing = limits.filter((s) => !d.answers[s.parameterId]?.trim()).length;
  return (
    <div className="content quality">
      <Title title="Quality check">Compare your values with the buyer’s limits.</Title>
      <div className="matrix">
        <div className="spec headings">
          <span>Specification</span>
          <span>Limit</span>
          <span>Yours</span>
          <span>Result</span>
        </div>
        <div ref={list} className="specList">
          {limits.length === 0 && <p>No required limits for this request.</p>}
          {limits.slice(start, start + cap).map((s) => {
            const value = d.answers[s.parameterId] ?? "",
              ok = meets(s, value);
            return (
              <div key={s.parameterId} className="spec">
                <button title={s.name} onClick={() => show("Quality limits")}>
                  <b>{s.name}</b>
                </button>
                <button title={limitLabel(s)} onClick={() => show("Quality limits")}>
                  <span>{limitLabel(s)}</span>
                </button>
                <div className="input">
                  <Input
                    aria-label={s.name}
                    value={value}
                    inputMode={s.kind === "number" ? "decimal" : "text"}
                    maxLength={200}
                    placeholder="—"
                    onChange={(e) => change({ answers: { ...d.answers, [s.parameterId]: e.target.value } })}
                  />
                </div>
                <span className={ok === null ? "pending" : ok ? "ok" : "warn"}>
                  {ok === null ? (
                    "Enter"
                  ) : (
                    <>
                      <Icon name={ok ? "check" : "alert"} />
                      {ok ? "Met" : "Flag"}
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="between quality-foot">
        <button className={flags ? "warn" : "inline"} onClick={() => show("Quality limits")}>
          <Icon name={flags ? "alert" : "info"} />
          {flags ? flags + " flagged" : missing ? missing + " required" : "View limits"}
        </button>
        <Pager page={start / cap} count={Math.ceil(limits.length / cap)} set={(p) => select(p * cap)} />
      </div>
    </div>
  );
}
export function Terms(props: EditorProps) {
  const { d, change, r, show } = props;
  return (
    <div className="content terms">
      <Title title="Payment & terms">
        {r.paymentTerms
          ? "Buyer preference · " + paymentLabel(r.paymentTerms)
          : "Choose the payment methods you accept."}
      </Title>
      <Shipping {...props} />
      <div className="control">
        <span>Accepted payment</span>
        <button className="input payments" onClick={() => show("Payment methods")}>
          <span>{d.payment.map(paymentLabel).join(" · ") || "Choose payment methods"}</span>
          <Icon name="chevron-down" />
        </button>
      </div>
      <div className="control note-field">
        <label htmlFor="quote-notes">
          Notes <small>Optional</small>
        </label>
        <Textarea
          id="quote-notes"
          rows={2}
          maxLength={2000}
          value={d.notes}
          placeholder="Packing or delivery details"
          onChange={(e) => change({ notes: e.target.value })}
        />
      </div>
      <small className="inline">
        <Icon name="lock" />
        Keep names and contact details private.
      </small>
    </div>
  );
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="quote-dialog"
      data-placement={title === "Submitted" || title === "Cancel revision" ? "decision" : "drawer"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="q-sheet">
        <button className="dismiss" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
