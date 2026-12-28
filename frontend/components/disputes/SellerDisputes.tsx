"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { money, trade, type Milestone } from "@/lib/trade";
import { contractPath, day, itemPath, paymentPath, shippingPath } from "@/lib/sellerHome";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { KIND, STATUS } from "@/components/trade/DealPayments";
import { Contract } from "@/components/payments/Contract";
import { condition, loadPaymentTrade, type Schedule } from "@/components/payments/model";
import { Reader } from "@/components/shipping/Reader";
import { fileKinds } from "@/components/shipping/model";

const tabs = ["Overview", "Payments", "Documents"] as const;
type Tab = (typeof tabs)[number];

function returnPath(id: string, source: string | null) {
  switch (source) {
    case "home":
      return "/dashboard";
    case "payments":
      return paymentPath(id, "disputes");
    case "shipping":
      return shippingPath(id);
    case "tools":
      return itemPath(id) + "/trade/tools";
    default:
      return itemPath(id) + "/trade";
  }
}

export function SellerDisputes({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const back = returnPath(id, useSearchParams().get("from"));
  const request = useCallback(async () => {
    try {
      return await loadPaymentTrade(id);
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return "unavailable";
      throw error;
    }
  }, [id]);
  const { data, failed, reload } = useResource(request);
  const record = data && typeof data !== "string" ? data : null;
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms shipping payments disputes">
        <div className="ts-bar">
          <Link className="ts-circle" href={back} aria-label="Back">
            <Icon name="arrow-left" />
          </Link>
          <h1>
            Disputes<span> &amp; claims</span>
          </h1>
          {record && <small>{record.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button className="ts-circle" onClick={reload} aria-label="Refresh trade">
            <Icon name="refresh" />
          </button>
        </div>
        {record ? (
          <Workspace key={record.code + record.timeline.status} data={record} />
        ) : (
          <section className="paper ts-blank" role="status">
            <h2>
              {failed ? "Status unavailable" : data ? "This trade is unavailable" : "Checking trade status…"}
            </h2>
            {failed || data ? (
              <button className="ts-pill" onClick={reload}>
                Try again
              </button>
            ) : (
              <div className="dc-skeleton" aria-hidden="true" />
            )}
          </section>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

function Workspace({ data }: { data: Schedule }) {
  const [tab, select] = useState<Tab>("Overview");
  const [terms, setTerms] = useState(false);
  const review = useCallback(() => setTerms(true), []);
  const risk = data.index?.risks.find((r) => r.number === 9);
  const clause = risk && data.contract?.body.slice(risk.offset).split("\n")[0];
  const disputed = data.timeline.status === "DISPUTED";
  return (
    <div className="dc-grid" data-tab={tab}>
      <Contract data={data} badge={disputed ? "On hold" : undefined} />
      <section className="paper dc-center">
        <div
          className="dc-tabs"
          role="group"
          aria-label="Trade views"
          style={{ "--at": tabs.indexOf(tab) } as CSSProperties}
        >
          {tabs.map((name) => (
            <button key={name} aria-pressed={tab === name} onClick={() => select(name)}>
              {name}
            </button>
          ))}
        </div>
        {tab === "Documents" ? (
          <Documents code={data.code} review={review} />
        ) : (
          <Overview data={data} review={review} payments={() => select("Payments")} />
        )}
      </section>
      <Impact data={data} held={disputed} />
      {terms && (
        <Dialog title="Purchase contract" close={() => setTerms(false)}>
          <TextPages
            text={clause || "Review the purchase contract for the terms that apply to this trade."}
          />
          <Link className="ts-second" href={contractPath(data.id)}>
            Full contract <Icon name="arrow-right" />
          </Link>
        </Dialog>
      )}
    </div>
  );
}

const statusTitles: Record<string, string> = {
  DISPUTED: "Claim raised",
  CANCELLED: "Trade cancelled",
  ACCEPTED: "Trade accepted",
  CLOSED: "Trade closed",
  SETTLED: "Trade settled",
};

function Overview({ data, review, payments }: { data: Schedule; review: () => void; payments: () => void }) {
  const { timeline, sheet } = data;
  const { status } = timeline;
  const held = status === "DISPUTED";
  const last = timeline.steps.filter((s) => s.state !== "upcoming" && s.reachedAt).slice(-3);
  const title = statusTitles[status] ?? "No active dispute";
  const route =
    sheet?.portOfLoading && sheet.destinationPort
      ? sheet.portOfLoading + " → " + sheet.destinationPort
      : timeline.vessel || data.code;
  return (
    <div className="dc-overview">
      <Link href={shippingPath(data.id)} className="dc-port">
        <span className="sr-only">Shipment tracking · </span>
        <Icon name="ship" />
        <span>{route}</span>
        <Icon name="arrow-up-right" />
      </Link>
      <div className="dc-lead">
        <h2>{title}</h2>
        {held && <p>Unpaid payouts for this trade are on hold.</p>}
      </div>
      {last.length > 0 && (
        <ol className="dc-history" aria-label="Latest confirmed milestones">
          {last.map((s) => (
            <li key={s.status}>
              <i>
                <Icon name={s.status === "SHIPPED" ? "ship" : "check"} size={17} />
              </i>
              <b>{s.label}</b>
              <small>{day(s.reachedAt!)}</small>
            </li>
          ))}
        </ol>
      )}
      <div className="dc-next" data-tone={held ? "hold" : "verified"}>
        <i>
          <Icon name={held ? "clock" : "info"} />
        </i>
        <div>
          <b>What happens next?</b>
          <p>{held ? "Corridor One X will contact you. No action is required here." : timeline.nextStep}</p>
        </div>
      </div>
      <button className="ts-main dc-terms" onClick={review}>
        Review claim terms <Icon name="file" />
      </button>
      <button className="ts-main dc-mobile" onClick={payments}>
        {held ? "Review paused payments" : "View payments"} <Icon name="arrow-right" />
      </button>
    </div>
  );
}

function tone(m: Milestone, held: boolean) {
  if (m.status !== "open") return m.status;
  return m.kind === "retention" ? "retention" : held ? "hold" : "open";
}

function shortName(item: Milestone) {
  const name = KIND[item.kind];
  return name.length > 12 ? "Instalment" : name;
}

function Gauge({ data, held, selected }: { data: Schedule; held: boolean; selected?: Milestone }) {
  const { total, items, currency } = data;
  const amount =
    selected?.amountMinor ?? items.reduce((sum, m) => sum + (m.status === "open" ? m.amountMinor : 0), 0);
  const label = selected ? shortName(selected) : held ? "On hold" : "Open";
  const display = money(amount, currency);
  return (
    <div className="dc-gauge" aria-live="polite" aria-label={selected && KIND[selected.kind]}>
      <svg viewBox="0 0 360 175" aria-hidden="true">
        {items.map((m, i) => {
          const start = items.slice(0, i).reduce((sum, part) => sum + part.amountMinor, 0);
          const share = (m.amountMinor / total) * 100;
          const gap = Math.min(0.9, share / 5);
          return (
            <path
              key={m.sequence}
              d="M35 160a145 145 0 0 1 290 0"
              pathLength="100"
              strokeDasharray={Math.max(0, share - gap) + " 100"}
              strokeDashoffset={(-100 * start) / total - gap / 2}
              data-tone={tone(m, held)}
              opacity={!selected || selected === m ? 1 : 0.28}
            />
          );
        })}
        {Array.from({ length: 51 }, (_, i) => (
          <line
            key={i}
            x1="55"
            x2={i % 5 ? 60 : 65}
            y1="160"
            y2="160"
            transform={"rotate(" + i * 3.6 + " 180 160)"}
          />
        ))}
      </svg>
      <div>
        <small>
          {label} · {currency}
        </small>
        <strong style={{ "--digits": display.length } as CSSProperties}>{display}</strong>
      </div>
    </div>
  );
}

function Impact({ data, held }: { data: Schedule; held: boolean }) {
  const [sequence, set] = useState<number>();
  const [details, show] = useState(false);
  const { items, currency } = data;
  const selected = items.find((m) => m.sequence === sequence);
  const label = (m: Milestone) => (held && m.status === "open" ? "On hold" : STATUS[m.status].label);
  return (
    <section className="paper dc-impact" aria-label="Payment impact">
      <div className="ts-line">
        <h3>Payment impact</h3>
        <button className="ts-pill" onClick={() => show(true)} aria-label="About payment amounts">
          <Icon name="info" />
        </button>
      </div>
      {data.total > 0 ? (
        <>
          <Gauge {...{ data, held, selected }} />
          <div className="dc-items">
            {items.map((m) => (
              <button
                key={m.sequence}
                aria-pressed={m === selected}
                data-tone={tone(m, held)}
                onClick={() => set(m === selected ? undefined : m.sequence)}
              >
                <i>
                  <Icon
                    name={
                      m.status === "void"
                        ? "close"
                        : m.status === "paid"
                          ? "check"
                          : m.kind === "retention"
                            ? "lock"
                            : "clock"
                    }
                    size={18}
                  />
                </i>
                <span>
                  <b>{KIND[m.kind]}</b>
                  <small>{label(m)}</small>
                </span>
                <strong>{money(m.amountMinor, currency)}</strong>
              </button>
            ))}
          </div>
          <button className="dc-note" onClick={() => show(true)}>
            {selected ? condition(selected) : "Before claim adjustments"}{" "}
            <Icon name="chevron-right" size={15} />
          </button>
        </>
      ) : (
        <p>No payments scheduled.</p>
      )}
      <Link className="ts-second" href={paymentPath(data.id, "disputes")}>
        Payment schedule <Icon name="arrow-right" />
      </Link>
      {details && (
        <Dialog title={selected ? KIND[selected.kind] : "Payment amounts"} close={() => show(false)}>
          <TextPages
            text={
              (selected
                ? [label(selected), money(selected.amountMinor, currency), condition(selected)].join(" · ") +
                  ". "
                : "") +
              "Amounts are before claim adjustments. A hold pauses unpaid payouts. Your bank confirms receipt."
            }
          />
        </Dialog>
      )}
    </section>
  );
}

function Documents({ code, review }: { code: string; review: () => void }) {
  const { data, failed, reload } = useResource(useCallback(() => trade.shippingDocuments(code), [code]));
  const [selected, set] = useState<string>();
  const [page, turn] = useState(0);
  const [opening, setOpening] = useState(false);
  const files = data ?? [];
  const current = Math.min(page, Math.max(0, Math.ceil(files.length / 3) - 1));
  const index = files.findIndex((f) => f.id === selected);
  const open = (n: number) => {
    setOpening(false);
    set(files[n].id);
    turn(Math.floor(n / 3));
  };
  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(() => {
      setOpening(false);
      review();
    }, 320);
    return () => window.clearTimeout(timer);
  }, [opening, review]);
  if (index >= 0)
    return (
      <Reader
        key={selected}
        file={files[index]}
        code={code}
        index={index}
        count={files.length}
        select={open}
        back={() => set(undefined)}
      />
    );
  const openContract = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) review();
    else setOpening(true);
  };
  return (
    <div className="dc-docs" data-opening={opening} data-paged={files.length > 3}>
      <div className="ts-line">
        <h3>Trade documents</h3>
        {files.length > 3 && <Pager page={current} count={Math.ceil(files.length / 3)} set={turn} />}
      </div>
      <button className="dc-folder" aria-label="Review purchase contract" onClick={openContract}>
        <span className="dc-case">
          <span className="dc-sheet">Purchase contract</span>
          <span className="dc-cover">
            <b>{code}</b>
            <span aria-hidden="true" />
          </span>
        </span>
      </button>
      <button className="ts-second" onClick={openContract}>
        Purchase contract <Icon name="chevron-right" />
      </button>
      {files.length ? (
        <div className="sh-files">
          {files.slice(current * 3, current * 3 + 3).map((f, i) => (
            <button key={f.id} onClick={() => open(current * 3 + i)}>
              <i data-type={f.kind}>{fileKinds[f.kind]?.[1] || "DOC"}</i>
              <span>
                <b>{fileKinds[f.kind]?.[0] || "Shipping document"}</b>
                <small>{f.number}</small>
              </span>
              <Icon name="chevron-right" />
            </button>
          ))}
        </div>
      ) : failed ? (
        <button className="ts-pill" onClick={reload}>
          Retry documents
        </button>
      ) : (
        <p role="status">{data ? "No shipping files issued." : "Loading documents…"}</p>
      )}
    </div>
  );
}
