"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState, type CSSProperties } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { money, paymentLabel, type Milestone } from "@/lib/trade";
import { contractPath, itemPath, shippingPath } from "@/lib/sellerHome";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Dialog } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { LotCover } from "@/components/market/LotPhoto";
import { KIND, STATUS } from "@/components/trade/DealPayments";
import { condition, guidance, loadSchedule, settings, type Schedule } from "./model";

function returnPath(id: string, source: string | null) {
  switch (source) {
    case "contract": return contractPath(id);
    case "shipping": return shippingPath(id);
    case "home": return "/dashboard";
    case "tools": return itemPath(id) + "/trade/tools";
    default: return itemPath(id) + "/trade";
  }
}

export function SellerPayments({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const search = useSearchParams();
  const back = returnPath(id, search.get("from"));
  const request = useCallback(async () => {
    try {
      return await loadSchedule(id);
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return "unavailable";
      throw error;
    }
  }, [id]);
  const { data, failed, reload } = useResource(request);
  const schedule = data && typeof data !== "string" ? data : null;
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation {...{ me, dark, toggle, setPanel }} credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")} />
      <div className="terms payments">
        <div className="ts-bar">
          <Link className="ts-circle" href={back} aria-label="Back"><Icon name="arrow-left" /></Link>
          <h1>Payment schedule</h1>
          {schedule && <small>{schedule.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button className="ts-circle" onClick={reload} aria-label="Refresh payments"><Icon name="refresh" /></button>
        </div>
        {schedule?.items.length ? (
          <Journey key={schedule.code} data={schedule} />
        ) : (
          <section className="paper ts-blank" role="status">
            <Icon name={failed ? "refresh" : "clock"} size={36} />
            <h2>{failed ? "Schedule unavailable" : schedule ? "No payments scheduled" :
              data ? "This trade is unavailable" : "Loading payments…"}</h2>
            {schedule ? (
              <>
                <p>{schedule.timeline.status === "CANCELLED" ? "This trade was cancelled." :
                  "Your payment schedule appears here once the contract takes effect."}</p>
                <Link className="ts-pill" href={contractPath(id)}>Review contract <Icon name="arrow-right" /></Link>
              </>
            ) : (failed || data) && <button className="ts-pill" onClick={reload}>Try again</button>}
          </section>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

const compactKind: Partial<Record<Milestone["kind"], string>> = {
  cad: "CAD", da_payment: "D/A", lc_payment: "LC", escrow_funding: "Escrow",
};

function Kind({ item }: { item: Milestone }) {
  const short = compactKind[item.kind];
  return short ? (
    <>
      <span className="pay-full">{KIND[item.kind]}</span>
      <span className="pay-short" title={KIND[item.kind]}>{short}</span>
    </>
  ) : KIND[item.kind];
}

function Badge({ item }: { item: Milestone }) {
  return <span className="pay-badge">{STATUS[item.status].label}</span>;
}

function Contract({ data }: { data: Schedule }) {
  const { product, category, id, sheet, currency, total, code } = data;
  const value = money(total, currency);
  return (
    <section className="paper pay-contract">
      <Link className="pay-cover" href={contractPath(id)} aria-label={"Purchase contract for " + product}>
        <span className="pay-photo"><LotCover category={category} priority /></span>
        <div><small>{code} · SELLER</small><h2>{product}</h2></div>
        <b>{value}</b><Icon name="chevron-right" />
      </Link>
      <div className="pay-facts">
        <div><small>Contract value · {currency}</small><strong>{value}</strong></div>
        {sheet && <dl>
          <div><dt>Quantity</dt><dd>{sheet.quantity} {sheet.unit}</dd></div>
          <div><dt>Unit price</dt><dd>{money(sheet.priceMinor, currency)}</dd></div>
          <div><dt>Terms</dt><dd>{paymentLabel(sheet.paymentTerms)}</dd></div>
        </dl>}
        <Link className="ts-second" href={contractPath(id)}><Icon name="file" /> Purchase contract</Link>
      </div>
    </section>
  );
}

function Bank({ data }: { data: Schedule }) {
  const { bank, currency } = data;
  return (
    <Link className="pay-bank" href={settings}>
      <Icon name="vault" />
      <div>
        <small>Saved {currency} account</small>
        <b>{bank ? bank.bankName + " " + bank.accountMasked : bank === null ? "Account unavailable" : "Add bank account"}</b>
      </div>
      {bank && <span className="pay-badge" data-tone={bank.status}>{bank.status}</span>}
      <Icon name="chevron-right" />
    </Link>
  );
}

function tone(m: Milestone) {
  return m.status === "open" && m.kind === "retention" ? "retention" : m.status;
}

function Journey({ data }: { data: Schedule }) {
  const { items, total, currency, sheet } = data;
  const [selection, select] = useState<number>();
  const [dialog, show] = useState<"Payment record" | "Payment terms">();
  const firstOpen = items.find(m => m.status === "open");
  const active = items.find(m => m.sequence === selection) ?? firstOpen ?? items[items.length - 1];
  const cue = guidance(data, active);
  const amount = money(active.amountMinor, currency);
  const share = total ? new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 })
    .format(active.amountMinor / total) : "—";
  const disclaimer = "Contract amounts are shown before claim adjustments. Seller Home shows the next open amount after deductions.";
  const details = dialog === "Payment terms"
    ? [data.product, sheet && paymentLabel(sheet.paymentTerms), money(total, currency), disclaimer]
    : [KIND[active.kind], STATUS[active.status].label, amount, condition(active), share + " of contract", cue.note, disclaimer];
  const record = () => show("Payment record");
  return (
    <div className="pay-grid">
      <Contract data={data} />
      <section className="paper pay-schedule">
        <div className="ts-line">
          <h2>Payment journey</h2>
          <button className="ts-pill" onClick={() => show("Payment terms")}><Icon name="info" /> Terms</button>
        </div>
        <div className="pay-list" style={{ "--count": items.length, "--at": items.indexOf(active) } as CSSProperties}>
          {items.map(m => (
            <button key={m.sequence} aria-pressed={m === active} data-tone={tone(m)}
              onClick={() => select(m.sequence)} aria-label={[KIND[m.kind], money(m.amountMinor, currency), STATUS[m.status].label, condition(m)].join(", ")}>
              <i><Icon name={m.status === "paid" ? "check" : m.status === "void" ? "close" : m.kind === "retention" ? "lock" : "file"} /></i>
              <span><b><Kind item={m} /></b><small>{condition(m)}</small></span>
              <span className="pay-figure" data-long={money(m.amountMinor, currency).length > 12}><strong>{money(m.amountMinor, currency)}</strong><Badge item={m} /></span>
            </button>
          ))}
        </div>
        <button className="pay-note" onClick={() => show("Payment terms")}>
          <Icon name="info" size={16} /> Before claim adjustments <Icon name="chevron-right" size={16} />
        </button>
      </section>
      <section className="paper pay-detail" aria-label="Selected payment">
        <button className="pay-value" data-long={amount.length > 12} onClick={record} data-tone={tone(active)} aria-label={"Payment breakdown, " + KIND[active.kind] + ", " + amount}>
          <span className="ts-line"><b><Kind item={active} /><span className="pay-unit"> · {currency}</span></b><Badge item={active} /></span>
          <strong key={active.sequence}>{amount}</strong>
          <small>{condition(active)}</small>
          <span className="pay-bar" aria-hidden>
            {items.map(m => <i key={m.sequence} style={{ flex: m.amountMinor }} data-selected={m === active} />)}
          </span>
          <small className="pay-share">{share} of contract <Icon name="chevron-right" size={15} /></small>
        </button>
        <div className="pay-cue" key={active.sequence} data-tone={cue.tone} role="status">
          <b><Icon name={cue.tone === "paid" ? "check" : cue.tone === "hold" || cue.tone === "attention" ? "alert" : "info"} />{cue.title}</b>
          <p>{cue.note}</p>
        </div>
        <Bank data={data} />
        {"href" in cue ? (
          <Link className="ts-main" href={cue.href}>{cue.label}<Icon name="arrow-right" /></Link>
        ) : <button className="ts-main" onClick={record}>{cue.label}<Icon name="arrow-right" /></button>}
      </section>
      {dialog && <Dialog title={dialog} close={() => show(undefined)}>
        <TextPages key={dialog + active.sequence} text={details.filter(Boolean).join(" · ")} />
        <Link className="ts-second" href={contractPath(data.id)}>Purchase contract <Icon name="arrow-right" /></Link>
      </Dialog>}
    </div>
  );
}
