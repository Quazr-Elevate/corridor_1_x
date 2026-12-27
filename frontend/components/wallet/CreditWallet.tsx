"use client";

import { useState } from "react";
import { type Me, type LedgerLine } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useLens } from "@/components/trader/lens";
import { Icon } from "@/components/ui/Icon";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Activity, Transaction } from "./Activity";
import { CreditSurface, Costs, Rates, Breakdown } from "./CreditSurface";
import { Sheet, Switch } from "./Controls";
import { Confirmation, Purchase, Unavailable } from "./Purchase";
import { filters, type Filter } from "./wallet";
import { useWallet } from "./useWallet";
import { useCheckout } from "./useCheckout";

type PanelName = "rates" | "info" | "filters" | "add" | "manage" | LedgerLine | null;
const tabs = ["Activity", "Credit costs"] as const;

export function CreditWallet({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const verified = me.verification.status === "verified";
  const toggle = () => setDark(!dark);
  const { lens } = useLens();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [masked, mask] = useState(false);
  const [tab, switchTab] = useState<(typeof tabs)[number]>("Activity");
  const [filter, choose] = useState<Filter>("All");
  const [sheet, open] = useState<PanelName>(null);
  const data = useWallet();
  const { wallet, plans, error, load, planError } = data;
  const checkout = useCheckout(me.userId + ":" + me.businessId, data.settle);
  const [highlight, mark] = useState(0);
  const close = () => open(null);
  const details = () => open("info");
  function buy(manage: boolean) {
    if (checkout.pending) {
      close();
      checkout.retry();
      return;
    }
    mark(0);
    open(manage ? "manage" : "add");
  }
  function closeStatus() {
    if (checkout.phase === "success") {
      choose("All");
      switchTab("Activity");
      mark((n) => n + 1);
    }
    if (checkout.phase === "error") load();
    checkout.dismiss();
  }
  const company = me.business.legalName || me.businessName || me.companyCode || "My business";
  return (
    <div className="seller-home credit-wallet" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        alerts={Number(me.verification.status === "rejected")}
        credits={masked ? null : (wallet?.balance ?? null)}
      />
      <div className="cw">
        <div id="heading">
          <h1>Credit Wallet</h1>
          <div id="company">
            <span title={company}>{company}</span>
            {verified && <Icon name="shield" label="Verified" />}
          </div>
          <Theme {...{ dark, toggle }} />
        </div>
        {error || !wallet ? (
          <div className="rowNotice" role="status">
            {error ? (
              <>
                <p>Couldn’t load your wallet.</p>
                <button className="cta lime" onClick={load}>
                  Try again
                </button>
              </>
            ) : (
              "Loading wallet…"
            )}
          </div>
        ) : (
          <>
            <div id="surface" className={tab === "Credit costs" ? "showCosts" : ""}>
              <CreditSurface
                {...{ wallet, masked, details, buy }}
                mask={() => mask(!masked)}
                pending={!!checkout.pending}
                highlight={!!highlight}
              />
              <Costs verified={verified} {...{ wallet, masked, details }} buyer={lens === "buying"} rates={() => open("rates")} />
              <section id="activity" className="panel">
                <div id="mobileSwitch">
                  <Switch options={tabs} current={tab} onChange={switchTab} label="Wallet sections" />
                </div>
                <Activity
                  key={filter + highlight}
                  {...{ data, masked, filter, choose }}
                  open={open}
                  showFilters={() => open("filters")}
                  highlight={!!highlight}
                />
              </section>
            </div>
            {checkout.phase ? (
              <Confirmation {...{ checkout, wallet, masked }} close={closeStatus} />
            ) : sheet === "add" || sheet === "manage" ? (
              !plans && !planError ? (
                <Sheet step="loading" title="Add credits" close={close}>
                  <p role="status">Loading plans…</p>
                </Sheet>
              ) : planError || !plans?.length ? (
                <Unavailable verified={verified} {...{ wallet, planError, load, close }} />
              ) : (
                <Purchase
                  {...{ plans, wallet, verified, masked, close }}
                  manage={sheet === "manage"}
                  pay={(p) => {
                    close();
                    return checkout.pay(p);
                  }}
                />
              )
            ) : sheet === "rates" ? (
              <Sheet step="rates" title="Credit costs" close={close}>
                <Rates verified={verified} wallet={wallet} />
              </Sheet>
            ) : sheet === "info" ? (
              <Sheet step="info" title="Balance breakdown" close={close}>
                <Breakdown {...{ wallet, masked }} buy={() => buy(true)} />
              </Sheet>
            ) : sheet === "filters" ? (
              <Sheet step="filters" title="Show activity" close={close}>
                {filters.map((f) => (
                  <button
                    key={f}
                    className="action"
                    aria-pressed={filter === f}
                    onClick={() => {
                      choose(f);
                      close();
                    }}
                  >
                    <b className="grow">{f === "All" ? "All transactions" : "Credits " + f.toLowerCase()}</b>
                    {filter === f && <Icon name="check" />}
                  </button>
                ))}
              </Sheet>
            ) : sheet ? (
              <Sheet step="detail" title="Transaction details" close={close}>
                <Transaction row={sheet} masked={masked} />
              </Sheet>
            ) : null}
          </>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
