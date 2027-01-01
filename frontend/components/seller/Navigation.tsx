import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { homePath, useLens } from "@/components/trader/lens";
import { Logo, XMark } from "@/components/ui/Logo";
import { Icon } from "@/components/ui/Icon";
import { assetUrl, type Me } from "@/lib/api";
import { amount, day, paymentPath, listingsPath, matchedPath, periods, type Group, type Sales, type Summary } from "@/lib/sellerHome";
import { DETAILS_PATH, PASSPORT_PATH, statusMeta, verificationCounts } from "@/lib/verification";
import type { Panel } from "./SellerPanel";

const paths = {
  home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  box: "m3 7 9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10M7 5l9 5",
  receipt: "M5 3h14v18l-4-3-3 3-3-3-4 3Zm4 5h6m-6 4h4",
  trades: "M3 7h18m-5-5 5 5-5 5m5 5H3m5 5-5-5 5-5",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20.5 14A9 9 0 0 1 10 3a9 9 0 1 0 10.5 11Z",
  sales: "m3 17 7-7 4 4 7-9m-6 0h6v6",
  payment: "M3 4h18v16H3ZM3 9h18M7 15h4",
};

export function Glyph({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

interface Base { me: Me; dark: boolean; toggle: () => void }
export function Theme({ dark, toggle }: Pick<Base, "dark" | "toggle">) {
  return <button className="theme" onClick={toggle} aria-label={dark ? "Night Passage, switch to Daybreak" : "Daybreak, switch to Night Passage"}>
    <Glyph name={dark ? "moon" : "sun"} /><span>{dark ? "Night Passage" : "Daybreak"}</span>
  </button>;
}

function PortalSwitch({ dual, buyer }: { dual: boolean; buyer: boolean }) {
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    if (!switching) return;
    const reset = () => setSwitching(false);
    const timer = setTimeout(reset, 1070);
    window.addEventListener("focus", reset);
    return () => { clearTimeout(timer); window.removeEventListener("focus", reset); };
  }, [switching]);
  const buying = buyer !== switching;
  if (!dual) return <Link href="/dashboard/account" className="seller-label"><XMark size={12} /> {buyer ? "Buying" : "Selling"}</Link>;
  return (
    <div className="segment portal" data-buying={buying} data-buyer={buyer} role="group" aria-label="Trading mode">
      <motion.span className="thumb" animate={{ x: buying ? "100%" : "0%" }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }} />
      {buyer ? <a href="/dashboard" target="_blank" rel="noopener noreferrer" aria-label="Selling, opens in a new tab" onClick={() => setSwitching(true)}>Selling</a> : <span aria-current="page">Selling</span>}
      {buyer ? <span aria-current="page">Buying</span> :
      <a href="/dashboard/buying" target="_blank" rel="noopener noreferrer"
        aria-label="Buying, opens in a new tab" onClick={() => setSwitching(true)}>Buying</a>}
      <motion.span className="seam" animate={{ rotate: buying ? 90 : 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}><XMark size={11} /></motion.span>
    </div>
  );
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(n => Array.from(n)[0]).join("").toUpperCase();
}

export function Navigation({ me, dark, toggle, credits, setPanel, alerts, masked }: Base & {
  masked?: boolean; credits: number | null; setPanel: (key: Panel) => void; alerts: number;
}) {
  const { lens } = useLens();
  const pathname = usePathname();
  const account = pathname === DETAILS_PATH;
  const profile = pathname === PASSPORT_PATH || account;
  const wallet = pathname === "/dashboard/wallet";
  const listings = pathname === listingsPath || pathname.startsWith(listingsPath + "/");
  const matches = pathname === matchedPath || pathname.startsWith(matchedPath + "/");
  const negotiating = matches && (pathname.endsWith("/trade") || pathname.endsWith("/trade/samples") || pathname.endsWith("/trade/terms") || pathname.endsWith("/trade/loi") || pathname.endsWith("/trade/contract") || pathname.endsWith("/trade/production") || pathname.endsWith("/trade/shipping") || pathname.endsWith("/trade/payments") || pathname.endsWith("/trade/disputes") || pathname.endsWith("/trade/tools"));
  const shared = profile || wallet || pathname === "/dashboard/settings";
  const market = pathname === "/products" || pathname.startsWith("/products/");
  const buyerHome = (pathname === "/dashboard" || pathname === "/dashboard/buying") && lens === "buying";
  const buyer = market || buyerHome || (shared && lens === "buying");
  const balance = credits?.toLocaleString();
  const shortBalance = credits != null && credits >= 10000
    ? new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(credits)
    : balance;
  const walletLabel = balance == null ? "Credit balance unavailable"
    : shortBalance === balance ? `${balance} credits, open wallet`
    : `${shortBalance} credits, open wallet. Exact balance ${balance}`;
  const home = homePath(me, market ? "buying" : lens);
  return (
    <header className="topline">
      <Logo href={home} variant="bare" className="wordmark" label={buyerHome ? "Corridor One X — home" : undefined} />
      <nav className="segment primary-nav" aria-label={buyer ? "Buyer navigation" : "Seller navigation"}>
        <Link href={home} aria-current={market || shared || listings || matches ? undefined : "page"}><Glyph name="home" />Home</Link>
        {buyer ? <>
          <Link href="/products" aria-current={market ? "page" : undefined}><Icon name="grain" />Market</Link>
          <Link href="/dashboard/requests"><Glyph name="receipt" />Requests</Link>
          {buyerHome || market ? <button onClick={() => setPanel("trades")}><Glyph name="trades" />Trades</button> :
            <Link href={DETAILS_PATH} aria-current={account ? "page" : profile ? "location" : undefined}><Icon name="passport" />Passport</Link>}
        </> : <>
          <Link href={listingsPath} aria-current={listings ? "page" : undefined}><Glyph name="box" />Listings</Link>
          <Link href={matchedPath} aria-current={matches && !negotiating ? "page" : undefined}><Glyph name="receipt" />Requests</Link>
          <button aria-current={negotiating ? "page" : undefined} onClick={() => setPanel("trades")}><Glyph name="trades" />Trades</button>
        </>}
      </nav>
      <PortalSwitch buyer={buyer} dual={me.business.tradePosition === "both"} />
      <button aria-label={pathname === matchedPath ? "Search RFQ matches" : pathname === listingsPath ? "Search listings" : shared || buyerHome || market ? "Search" : "Search Seller Home"} className="tool search" onClick={() => setPanel("search")}><Icon name="search" /></button>
      <Link href="/dashboard/wallet" className="tool balance" aria-current={wallet ? "page" : undefined} title={balance && `${balance} credits`} aria-label={walletLabel}>
        <Icon name="vault" />{shortBalance ?? "—"}<span> credits</span>
      </Link>
      <Theme {...{ dark, toggle }} />
      <button className="tool alerts" aria-label={alerts > 0 ? `Notifications, ${alerts}` : "Notifications"} onClick={() => setPanel("alerts")}>
        <Icon name="bell" />{alerts > 0 && <b>{alerts}</b>}
      </button>
      <button className="profile" aria-current={profile ? "page" : undefined} onClick={() => setPanel("profile")} aria-label={masked ? "Profile menu" : `Profile menu, ${initials(me.primary.fullName || me.email)}`}>
        {masked ? <Icon name="user" /> : initials(me.primary.fullName || me.email)}
      </button>
    </header>
  );
}

export function Figure({ money, currency }: { money: number; currency: string }) {
  const value = amount(money, currency);
  return <strong title={value}>
    <span className="wide">{value.length > 12 ? amount(money, currency, true) : value}</span>
    <span className="short">{amount(money, currency, true)}</span>
  </strong>;
}

export function CompanyBanner({ me, dark, toggle, action, children }: Base & {
  action: React.ReactNode; children: React.ReactNode;
}) {
  const [hour] = useState(() => new Date().getHours());
  const greeting = hour < 5 || hour >= 17 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon";
  const name = me.primary.fullName?.trim().split(/\s+/)[0];
  const company = me.businessName || "Your business";
  const { filled, total } = verificationCounts(me.verification);
  const hero = me.branding?.bannerUrl ? assetUrl(me.branding.bannerUrl) : null;
  const logo = me.branding?.logoUrl ? assetUrl(me.branding.logoUrl) : null;
  const verified = me.status === "verified";
  return (
    <section className="business" aria-label="Business overview">
      <div className="cover" style={hero ? { backgroundImage: `url(${JSON.stringify(hero)})` } : undefined} />
      <div className="identity">
        <Link className="business-logo" href={PASSPORT_PATH} aria-label={logo ? "Business profile" : `Business profile, ${initials(company)}`}
          style={logo ? { backgroundImage: `url(${JSON.stringify(logo)})` } : undefined}>{!logo && initials(company)}</Link>
        <div className="intro">
          <h1 dir="auto" title={company}>{company}</h1>
          <span>{greeting}{name && `, ${name}`}</span>
          <Link className="verification" data-status={me.status} href={PASSPORT_PATH}>
            <b>{verified && <Icon name="check" size={13} />}{statusMeta(me.status).label}</b>
            Profile {filled}/{total}<Icon name="chevron-right" size={13} />
          </Link>
        </div>
        <Theme {...{ dark, toggle }} />
        {action}
      </div>
      <div className="metrics">{children}</div>
    </section>
  );
}

export function BusinessBanner({ me, dark, toggle, summary, series, cycle, show }: Base & {
  summary: Summary | null; series?: Sales; cycle: () => void; show: (group: Group) => void;
}) {
  const { queues: q, payment, period = "30d" } = summary ?? {};
  const sales = series?.amountsMinor.reduce((a,b) => a+b, 0) ?? 0;
  const delta = series?.previousMinor ? Math.round(100 * (sales / series.previousMinor - 1)) : null;
  const multiple = (summary?.sales.length ?? 0) > 1;
  const verified = me.status === "verified";
  const payout = payment?.dueAt ? day(payment.dueAt) : payment && ({
    contract_effective: "Contract terms", shipment: "Shipment terms", documents: "Document terms", acceptance: "Acceptance terms",
  }[payment.dueEvent] ?? "Date pending");
  return (
    <CompanyBanner {...{ me, dark, toggle }} action={
        <Link href={verified ? listingsPath + "/new" : PASSPORT_PATH} className="primary"
          aria-label={verified ? "New listing" : "Review business profile"}>
          <Icon name={verified ? "plus" : "passport"} /><span>{verified ? "New listing" : "View profile"}</span>
        </Link>
    }>
      <button onClick={cycle} disabled={!multiple} title={multiple ? "Show next currency" : "Effective seller contracts"}>
        <span><Glyph name="sales" />Sales<span className="wide">value</span><span className="short">· {multiple ? series?.currency : period}</span></span>
        {series ? <Figure money={sales} currency={series.currency} /> : <strong>{summary ? "0" : "—"}</strong>}
        <small>{multiple ? `${series?.currency} ⇄` : `Last ${periods[period]}`}</small>
        {delta !== null && <em>{delta > 0 ? "+" : ""}{delta}%</em>}
      </button>
      <button onClick={() => show("trades")}><span><Glyph name="trades" /><span className="wide">Active trades</span><span className="short">Trades</span></span>
        <strong>{q?.trades.total ?? "—"}</strong><small>{q && `${q.shipments.total} in transit`}</small>
      </button>
      <Link href={matchedPath}><span><Glyph name="receipt" /><span className="wide">Matched</span> RFQs</span>
        <strong>{q ? q.matches.total + q.quotes.total : "—"}</strong><small>{q && `${q.due.total} due in 24h`}</small>
      </Link>
      <Link href={payment ? paymentPath(payment.rfqId, "home") : matchedPath}>
        <span><Glyph name="payment" /><span className="wide">Upcoming payment</span><span className="short">Payout{payment?.dueAt && " · " + payout}</span></span>
        {payment ? <Figure money={payment.amountMinor} currency={payment.currency} /> : <strong>—</strong>}
        <small>{payout || (q && "None scheduled")}</small>
      </Link>
    </CompanyBanner>
  );
}
