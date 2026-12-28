"use client";
import { PASSPORT_PATH } from "@/lib/verification";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, type Me } from "@/lib/api";
import { matchedPath, itemPath } from "@/lib/sellerHome";
import { trade, PAYMENT_TERMS, type Quote } from "@/lib/trade";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { useUnsavedGuard, useDirtyFlag } from "@/lib/useUnsavedGuard";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Dialog, Pricing, Quality, Tabs, Terms } from "./Fields";
import { Request, Summary, Review, Readout } from "./Document";
import {
  loadRequest,
  getSaved,
  requiredLimits,
  initial,
  payload,
  validations,
  sections,
  type RequestData,
  type Limit,
  type Section,
  type SheetName,
  type Draft,
} from "./model";

type Data = RequestData & { limits: Limit[] | null };
export function Quotation({ me, id }: { me: Me; id: string }) {
  const router = useRouter();
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [data, setData] = useState<Data>();
  const [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  const [hasTrade, setTrade] = useState<boolean | "closed">(false);
  const [mobile, compact] = useState(false);
  const { confirmIfDirty, isDirty } = useUnsavedGuard();
  const inbox = matchedPath + "#match-" + encodeURIComponent(id);
  useLayoutEffect(() => {
    const media = matchMedia("(max-width:900px), (max-height:535px)");
    const sync = () => compact(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    let live = true;
    loadRequest(id)
      .then(async (result) => {
        if (!live) return;
        if (!result) {
          router.replace(inbox);
          return;
        }
        const { rfq, quote } = result;
        if (rfq.dealCode && quote)
          void trade
            .dealChat(rfq.dealCode)
            .then((chat) => {
              if (live) setTrade(chat.dealStatus === "CLOSED" ? "closed" : true);
            })
            .catch((e) => {
              if (live && !(e instanceof ApiError && [403, 404].includes(e.status))) setTrade(true);
            });
        const limits = await requiredLimits(rfq).catch(() => null);
        if (!limits && !quote) throw new Error("Requirements unavailable");
        if (live) setData({ ...result, limits });
      })
      .catch((e) => {
        if (live)
          setError(
            e instanceof ApiError ? e.message : "Couldn’t load this request and its quotation requirements.",
          );
      });
    return () => {
      live = false;
    };
  }, [id, inbox, router, attempt]);
  const mode = dark ? "dark" : "light";
  return (
    <div
      className="seller-home quote-shell"
      data-mode={mode}
      onClickCapture={(e) => {
        const a = (e.target as Element).closest("a");
        if (a && a.target !== "_blank" && !e.metaKey && !e.ctrlKey && isDirty) {
          e.preventDefault();
          confirmIfDirty(() => router.push(a.href));
        }
      }}
    >
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="quote-body" data-mode={mode}>
        {data ? (
          <Workspace {...{ data, me, mobile, hasTrade, dark, toggle, inbox }} />
        ) : (
          <div className="loading panel" role="status">
            {error || "Opening request…"}
            {error && (
              <button
                className="cta"
                onClick={() => {
                  setError("");
                  retry(attempt + 1);
                }}
              >
                Try again
              </button>
            )}
            <Link href={inbox}>Back to matches</Link>
          </div>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

function Workspace({
  data,
  me,
  mobile,
  hasTrade,
  dark,
  toggle,
  inbox,
}: {
  data: Data;
  me: Me;
  mobile: boolean;
  hasTrade: boolean | "closed";
  dark: boolean;
  toggle: () => void;
  inbox: string;
}) {
  const verified = me.verification.status === "verified";
  const r = data.rfq,
    limits =
      data.limits ??
      r.specs.filter((spec) => data.quote?.specs.some((answer) => answer.parameterId === spec.parameterId));
  const [quote, setQuote] = useState(data.quote);
  const [d, setDraft] = useState(() => initial(r, quote, me.displayCurrency));
  const [editing, edit] = useState(!quote);
  const [step, setStep] = useState<Section>(quote ? "Review" : "Pricing");
  const [sheet, show] = useState<SheetName | null>(null);
  const [message, notify] = useState("");
  const [busy, working] = useState(false);
  const pending = useRef(false);
  const [now, tick] = useState(() => Date.now());
  const [unavailable, disable] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const closed = unavailable || (!!r.expiresAt && Date.parse(r.expiresAt) <= now);
  const dirty = editing && JSON.stringify(d) !== JSON.stringify(initial(r, quote, me.displayCurrency));
  useDirtyFlag(dirty || busy);
  function warn(text: string) {
    notify(text);
    show("Check quotation");
  }
  function go(next: Section) {
    if (busy) return;
    if (next === "Review") {
      const errors = validations(d, r, limits);
      for (const s of ["Pricing", "Quality", "Terms"] as const)
        if (errors[s]) {
          setStep(s);
          warn(errors[s]);
          return;
        }
    }
    setStep(next);
  }
  function advance() {
    if (step === "Review") return;
    const error = validations(d, r, limits)[step];
    if (error) warn(error);
    else go(sections[sections.indexOf(step) + 1]);
  }
  function display(saved: Quote) {
    setQuote(saved);
    setDraft(initial(r, saved, me.displayCurrency));
    edit(false);
    setStep("Review");
    show(null);
  }
  async function submit() {
    if (pending.current || !editing || !data.limits || closed || quote?.editable === false) return;
    if (r.expiresAt && Date.parse(r.expiresAt) <= Date.now()) {
      disable(true);
      warn("The request has closed.");
      return;
    }
    if (Object.values(validations(d, r, limits)).some(Boolean)) {
      go("Review");
      return;
    }
    pending.current = true;
    working(true);
    try {
      const saved = await trade.saveQuote(r.id, payload(d, r, limits));
      display(saved);
      show("Submitted");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const saved = await getSaved(r.id).catch(() => null);
        if (saved && !saved.editable) display(saved);
      }
      if (e instanceof ApiError && e.status === 404) disable(true);
      warn(
        e instanceof ApiError
          ? e.message
          : "Couldn’t confirm the submission. Your entries are still here. Check your connection and try again.",
      );
    } finally {
      pending.current = false;
      working(false);
    }
  }
  const change = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }));
  const close = () => show(null);
  const common = { d, r, limits, show, go };
  const request = <Request {...{ r, show, mobile, now }} />;
  const Editor = step === "Pricing" ? Pricing : step === "Quality" ? Quality : Terms;
  return (
    <>
      <div className="pagehead">
        <div className="pname">
          <Link className="mini" aria-label="Back to RFQ matches" href={inbox}>
            <Icon name="arrow-left" />
          </Link>
          <h1>
            {!editing
              ? "Submitted quote"
              : step === "Review"
                ? "Review quotation"
                : quote
                  ? "Revise quotation"
                  : "Prepare quotation"}
          </h1>
        </div>
        {hasTrade && (
          <Link className="ghost" href={itemPath(r.id) + (hasTrade === "closed" ? "/trade/tools?from=quote" : "/trade")}>
            {hasTrade === "closed" ? "Review" : "Trade"}
            <Icon name="arrow-right" />
          </Link>
        )}
        {editing && quote && (
          <button className="ghost" disabled={busy} onClick={() => show("Cancel revision")}>
            Cancel
          </button>
        )}
        <Theme {...{ dark, toggle }} />
      </div>
      <div className="q-desk">
        {mobile && request}
        {step === "Review" ? (
          <div className="doclayout">
            {!mobile && request}
            <Review
              verified={verified}
              {...common}
              company={me.businessName || me.companyCode || "Seller"}
              sent={!editing}
              {...{ quote, busy, closed, submit }}
              revise={() => {
                if (!data.limits) {
                  warn("Requirements unavailable. Reload before revising.");
                  return;
                }
                edit(true);
                go("Pricing");
              }}
              back={() => go("Terms")}
            />
          </div>
        ) : (
          <div className="workspace">
            {!mobile && request}
            <section className="editor panel">
              <Tabs {...{ step, go }} />
              <div className="editPane" key={step}>
                <Editor {...common} change={change} />
              </div>
              <div className="actions">
                <button
                  className="ghost"
                  onClick={() => (step === "Pricing" ? show("Request") : go(sections[sections.indexOf(step) - 1]))}
                >
                  {step === "Pricing" ? "Request" : "Back"}
                </button>
                {verified ? (
                  <button className="cta" onClick={advance}>
                    {step === "Pricing" ? "Check quality" : step === "Quality" ? "Payment terms" : "Review quote"}
                    <Icon name="arrow-right" />
                  </button>
                ) : (
                  <Link className="cta" href={PASSPORT_PATH}>
                    Verify business
                  </Link>
                )}
              </div>
            </section>
            <Summary {...common} mobile={mobile} />
          </div>
        )}
      </div>
      {sheet && (
        <Dialog key={sheet} title={sheet} close={close}>
          {sheet === "Incoterm" ? (
            <div className="options">
              {r.incoterms.map((t) => (
                <button
                  key={t}
                  aria-pressed={t === d.trade}
                  onClick={() => {
                    change({ trade: t });
                    close();
                  }}
                >
                  {t}
                  {t === d.trade && <Icon name="check" />}
                </button>
              ))}
            </div>
          ) : sheet === "Payment methods" ? (
            <>
              <small>Choose up to five · {d.payment.length} selected</small>
              <div className="options">
                {PAYMENT_TERMS.map(({ value, label }) => {
                  const selected = d.payment.includes(value);
                  return (
                    <button
                      key={value}
                      aria-pressed={selected}
                      disabled={!selected && d.payment.length >= 5}
                      onClick={() =>
                        change({ payment: selected ? d.payment.filter((t) => t !== value) : [...d.payment, value] })
                      }
                    >
                      {label}
                      {selected && <Icon name="check" />}
                    </button>
                  );
                })}
              </div>
              <button className="cta" onClick={close}>
                Done
              </button>
            </>
          ) : sheet === "Submitted" ? (
            <>
              <div className="seal">
                <Icon name="check" />
              </div>
              <p>Quotation received by Corridor One X.</p>
              <button className="cta" onClick={close}>
                View quotation
              </button>
            </>
          ) : sheet === "Cancel revision" && quote ? (
            <>
              <p>Discard your changes and return to the submitted quotation?</p>
              <button className="cta" onClick={() => display(quote)}>
                Discard changes
              </button>
            </>
          ) : sheet === "Check quotation" ? (
            <>
              <p role="alert">{message}</p>
              <button className="cta" onClick={close}>
                OK
              </button>
            </>
          ) : (
            <Readout {...common} kind={sheet} quote={editing ? null : quote} />
          )}
        </Dialog>
      )}
    </>
  );
}
