import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/ui/Logo";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { TradeList } from "@/components/buyer/BuyerHome";
import { active, decisions, dueOrder, purchases, type Purchase } from "@/components/buyer/model";
import { api, type Me, type Wallet } from "@/lib/api";
import { useMe } from "@/lib/useMe";

function Activity({ me, alerts }: { me: Me; alerts: boolean }) {
  const [rows, set] = useState<Purchase[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    purchases(controller.signal, (batch, done) => {
      if (done && !controller.signal.aborted) set(batch);
    }).catch(() => { if (!controller.signal.aborted) set(null); });
    return () => controller.abort();
  }, []);
  if (!rows) return rows === null ? <Link href="/dashboard/requests">View requests</Link> : <p>Loading…</p>;
  const items = alerts ? decisions(rows, new Date().toISOString()).filter(r => r.action || r.offers?.length ||
    r.payment?.dueAt || r.rfq.tracking === "rejected" || ["DISPUTED", "DELIVERED", "ARRIVED"].includes(r.timeline?.status ?? ""))
    : rows.filter(active).sort(dueOrder);
  return <TradeList {...{ me, alerts, rows: items }} />;
}

export function MarketHeader({ dark, toggle, search, returnTo }: { returnTo: string; dark: boolean; toggle: () => void; search: () => void }) {
  const { me, loading } = useMe();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [wallet, set] = useState<Wallet | null>(null);
  useEffect(() => {
    if (!me) return;
    let current = true;
    api.getWallet().then(w => { if (current) set(w); }).catch(() => { if (current) set(null); });
    return () => { current = false; };
  }, [me]);
  if (!me) return <header className="topline guest">
    <Logo href="/" variant="bare" className="wordmark" />
    <Theme dark={dark} toggle={toggle} />
    {!loading && <>
      <Link className="tool" href={"/login?next=" + encodeURIComponent(returnTo)}>Sign in</Link>
      <Link className="primary verify" href={"/signup?next=" + encodeURIComponent(returnTo)}>Get verified</Link>
    </>}
  </header>;
  return <>
    <Navigation {...{ me, dark, toggle, credits: wallet?.balance ?? null }} alerts={Number(me.status !== "verified")}
      setPanel={p => p === "search" ? search() : setPanel(p)} />
    {panel && <SellerPanel {...{ me, panel, setPanel, wallet, summary: null, alerts: [] }}>
      {panel === "trades" || panel === "alerts" ? <Activity me={me} alerts={panel === "alerts"} /> : null}
    </SellerPanel>}
  </>;
}
