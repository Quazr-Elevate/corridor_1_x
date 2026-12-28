import { useLens } from "@/components/trader/lens";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { api, type Me, type Wallet } from "@/lib/api";
import { DETAILS_PATH, PASSPORT_PATH, statusMeta } from "@/lib/verification";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { day, groups, disputePath, itemPath, shippingPath, samplePath, listingsPath, matchedPath, periods, sellerApi, type Group, type Period, type Queue, type SellerItem, type Summary } from "@/lib/sellerHome";

const menus = { search: "Search Seller Home", profile: "Profile", alerts: "Notifications", help: "Help and support" };
export type Panel = Group | keyof typeof menus;
type Choose = (panel: Panel | null) => void;
const links = {
  "Business profile": PASSPORT_PATH, "Account and passport": DETAILS_PATH, "Listings": listingsPath, "Matched requests": matchedPath,
  "Wallet and credits": "/dashboard/wallet", "Settings": "/dashboard/settings",
};
const titles = { ...groups, ...menus };
const pageSize = 4;

function QueueList({ group, period, wallet, setPanel }: {
  group: Group; period: Period; wallet: Wallet | null; setPanel: Choose;
}) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<Queue>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState<SellerItem>();
  useEffect(() => {
    const req = new AbortController();
    sellerApi.items(group, period, offset, pageSize, req.signal).then(data => {
      if (!req.signal.aborted) setPage(data);
    }).catch(() => { if (!req.signal.aborted) setFailed(true); });
    return () => req.abort();
  }, [group, period, offset, attempt]);
  function load(next: number) {
    setOffset(next);
    setFailed(false);
    setPage(undefined);
    setAttempt(n => n + 1);
  }
  const cost = wallet?.prices.find(p => p.action === "RFQ_VIEW")?.credits;
  if (confirm) return <>
    <h3>{confirm.product}</h3>
    <p>{cost === undefined ? "Check the current opening price in Requests."
      : `Opening this request uses ${cost} credit${cost !== 1 ? "s" : ""}. You can preview it for free before confirming.`}</p>
    {wallet && cost !== undefined
      ? wallet.balance >= cost
        ? <Link className="primary" prefetch={false} href={matchedPath + "#match-" + encodeURIComponent(confirm.id)}>Open for {cost} credit{cost !== 1 && "s"}</Link>
        : <Link className="primary" href={"/dashboard/wallet?match=" + encodeURIComponent(confirm.id)}>View wallet</Link>
      : <Link className="primary" href={matchedPath}>View requests</Link>}
    <button className="line" onClick={() => setConfirm(undefined)}>Cancel</button>
  </>;
  if (failed) return <button className="line" onClick={() => load(offset)}>Couldn’t load items. Retry</button>;
  if (!page) return <p role="status">Loading…</p>;
  return <>
    {group === "missed" && <p>Expired without a quotation in the last {periods[period]}.</p>}
    {group === "quotes" && <button className="line" onClick={() => setPanel("sent")}>Sent quotations →</button>}
    {!page.items.length && <p>Nothing here right now.</p>}
    {page.items.map(item => {
      const details = [item.dealCode, item.quantity, item.deadline && day(item.deadline),
        item.state === "new" ? "Unopened" : item.state.replaceAll("_", " ").toLowerCase()].filter(Boolean);
      const content = <span><b>{item.product}</b><small>{details.join(" · ")}</small></span>;
      if (group === "missed") return <div key={item.id} className="line">{content}</div>;
      const arrow = <Icon name="chevron-right" />;
      if (item.state === "new") return <button className="line" key={item.id} onClick={() => setConfirm(item)}>{content}{arrow}</button>;
      return <Link key={item.id} className="line" prefetch={false}
        href={group === "trades" && item.state === "DISPUTED" ? disputePath(item.id, "home") : group === "shipments" ? shippingPath(item.id) : group === "samples" ? samplePath(item.id) : group === "health" ? listingsPath + "/" + item.id : itemPath(item.id)}>{content}{arrow}</Link>;
    })}
    {(offset > 0 || page.total > pageSize) && <div className="cycle">
      <button aria-label="Previous page" disabled={!offset} onClick={() => load(offset-pageSize)}><Icon name="chevron-left" /></button>
      {offset+1}–{offset+page.items.length} of {page.total}
      <button aria-label="Next page" disabled={offset + pageSize >= page.total} onClick={() => load(offset+pageSize)}><Icon name="chevron-right" /></button>
    </div>}
  </>;
}

function Search({ setPanel }: { setPanel: Choose }) {
  const [query, setQuery] = useState("");
  const buyer = useLens().lens === "buying";
  const destinations: Record<string, string> = buyer ? {
    "Business profile": PASSPORT_PATH, Market: "/products", Requests: "/dashboard/requests",
    Passport: "/dashboard/account", Wallet: "/dashboard/wallet", Settings: "/dashboard/settings",
  } : links;
  const results = [...Object.keys(destinations), ...(buyer ? [] : Object.values(groups))]
    .filter(label => label.toLowerCase().includes(query.toLowerCase().trim())).slice(0, 5);
  return <>
    <input type="search" aria-label="Search pages and actions" placeholder="Search pages and actions" value={query} onChange={e => setQuery(e.target.value)} />
    {!results.length && <p>No matching pages or actions.</p>}
    {results.map(label => label in destinations
      ? <Link className="line" key={label} href={destinations[label]}>{label}</Link>
      : <button key={label} className="line" onClick={() => setPanel((Object.keys(groups) as Group[]).find(k => groups[k] === label)!)}>{label}</button>)}
  </>;
}

export function SellerPanel({ me, panel, setPanel, summary, alerts, wallet, children }: {
  children?: React.ReactNode;
  me: Me; panel: Panel; setPanel: Choose; summary: Summary | null; alerts: Group[]; wallet: Wallet | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { confirmIfDirty } = useUnsavedGuard();
  const path = usePathname();
  const profile = path === PASSPORT_PATH;
  const buyer = useLens().lens === "buying";
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    if (panel === "search") node.querySelector("input")?.focus();
    return () => node.close();
  }, [panel]);
  async function signOut() {
    try { await api.logout(); } finally { router.replace("/login"); }
  }
  return (
    <dialog ref={ref} className="paper seller-panel" data-placement="drawer" aria-labelledby="seller-panel-title"
      onCancel={() => setPanel(null)} onClick={e => { if (e.target === e.currentTarget) setPanel(null); }}>
      <div onClick={e => { if ((e.target as Element).closest("a")) setPanel(null); }}>
        <div className="title-row">
          <h2 id="seller-panel-title">{(buyer || path === DETAILS_PATH) && panel === "search" ? "Search" : titles[panel]}</h2>
          <button aria-label="Close" onClick={() => setPanel(null)}><Icon name="close" /></button>
        </div>
        {children ?? (panel === "profile" ? <>
          {path === matchedPath && me.business.tradePosition === "both" &&
            <a className="line rfq-profile-shortcut" href="/dashboard/buying" target="_blank" rel="noopener noreferrer">Buying · New tab <Icon name="arrow-right" /></a>}
          {profile ? <Link className="line" href={DETAILS_PATH}>Account and passport <Icon name="passport" /></Link>
            : <Link className="line" href={PASSPORT_PATH}>Business profile <Icon name="passport" /></Link>}
          <Link className="line" href="/dashboard/settings">Settings <Icon name="settings" /></Link>
          <button className="line" onClick={() => setPanel("help")}>Help and support <Icon name="info" /></button>
          <button className="line" onClick={() => confirmIfDirty(signOut)}>Sign out <Icon name="logout" /></button>
        </> : panel === "help" ? <>
          <p>Review your business profile for verification steps and feedback. Check your wallet for credit prices before opening a new RFQ.</p>
          <Link className="line" href={profile ? PASSPORT_PATH + "#section-kyb" : PASSPORT_PATH}>Verification and documents →</Link>
          <Link className="line" href="/dashboard/wallet">Credits and payments →</Link>
          <Link className="line" href="/terms">Terms and contact details →</Link>
        </> : panel === "alerts" ? <>
          <Link className="line" href={PASSPORT_PATH}>
            <span>Business profile · {statusMeta(me.status).label}<small>{me.verification.rejectedReason}</small></span>
            <Icon name="chevron-right" />
          </Link>
          {alerts.map(key => <button className="line" key={key} onClick={() => setPanel(key)}>
            {groups[key]} <b>{summary?.queues[key].total}</b>
          </button>)}
        </> : panel === "search" ? <Search setPanel={setPanel} /> :
          <QueueList group={panel} key={panel} period={summary?.period ?? "30d"} {...{ wallet, setPanel }} />)}
      </div>
    </dialog>
  );
}
