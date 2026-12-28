import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { api, type Me } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { DETAILS_PATH, PASSPORT_PATH, formatDay, statusMeta } from "@/lib/verification";
import { initials, memberCode } from "@/components/trader/format";
import { useFx } from "@/components/fx/FxContext";
import { Glyph, Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Feedback, Arrow, Info, Labels, Sheet, Tile, useResource } from "./Controls";
import { Security } from "./Security";
import { BankAccounts, BankStatus, currentAccounts } from "@/components/trader/BankAccounts";
import { Preferences, Closure } from "./Preferences";

const sections = {
  overview: ["Overview", "grid", "slate"],
  security: ["Security & access", "shield", "mint"],
  banks: ["Bank accounts", "building", "blue"],
  preferences: ["Preferences", "settings", "violet"],
  closure: ["Account closure", "user", "slate"],
} satisfies Record<string, [string, IconName, string]>;
type Section = keyof typeof sections;
const aliases: Record<string, Section> = {
  password: "security",
  currency: "preferences",
  session: "security",
  "bank-accounts": "banks",
  "delete-account": "closure",
};
const sectionKeys = Object.keys(sections) as Section[];
function currentHash() {
  const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  if (Object.hasOwn(aliases, hash)) return aliases[hash];
  return sectionKeys.find((k) => k === hash) ?? "overview";
}

export function Settings({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const { displayCurrency } = useFx();
  const [section, setSection] = useState<Section>(currentHash);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [profile, setProfile] = useState(false);
  const [password, setPassword] = useState(() => typeof window !== "undefined" && location.hash === "#password");
  const view = useRef<HTMLElement>(null);
  const security = useResource(api.security);
  const accounts = useResource(api.listBankAccounts);
  const { data: wallet } = useResource(api.getWallet);
  const linked = currentAccounts(accounts.data ?? []);
  const toggle = () => setDark(!dark);
  const company = me.business.legalName || me.businessName || me.companyCode || "My business";
  const theme = dark ? "Night Passage" : "Daybreak";
  const count = security.data?.devices.length;
  const devices = count === undefined ? "Devices" : count === 1 ? "1 device" : count + " devices";
  const summaries: Partial<Record<Section, string>> = {
    security: count === undefined ? "Manage devices" : devices + " signed in",
    banks: !accounts.data
      ? "Payment details"
      : linked.length === 1
        ? "1 linked account"
        : linked.length + " linked accounts",
    preferences: theme + " · " + displayCurrency,
  };

  const sync = useCallback(() => {
    setPassword(location.hash === "#password");
    setSection(currentHash());
    setProfile(false);
  }, []);
  useEffect(() => {
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [sync]);
  function go(next: Section) {
    if (section !== next || location.hash === "#password") history.pushState(null, "", "#" + next);
    sync();
    view.current?.focus({ preventScroll: true });
  }
  function closePassword() {
    if (location.hash === "#password") history.replaceState(null, "", "#security");
    setPassword(false);
  }
  function menu(k: Section) {
    const [title, name, tone] = sections[k];
    return (
      <button
        key={k}
        className={"row menuItem " + k}
        aria-current={section === k ? "page" : undefined}
        onClick={() => go(k)}
      >
        <Tile name={name} tone={tone} />
        <Labels title={title} sub={summaries[k]} />
        <Icon name="chevron-right" />
      </button>
    );
  }
  const who = (
    <button className="who row" onClick={() => setProfile(true)}>
      <span className="userBadge">{initials(me)}</span>
      <Labels title={me.primary.fullName || "Your account"} sub={me.email} />
      <Icon name="chevron-right" />
    </button>
  );
  function quick(k: "banks" | "preferences", content: ReactNode) {
    const [title, name, tone] = sections[k];
    return (
      <button className="panel quick wide" onClick={() => go(k)}>
        <span className="quickTop">
          <Tile name={name} tone={tone} />
          {title}
          <Arrow />
        </span>
        {content}
      </button>
    );
  }
  return (
    <div className="seller-home trader-settings" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        alerts={Number(me.verification.status === "rejected")}
        credits={wallet?.balance ?? null}
      />
      <div className="settingsBody">
        <div id="heading">
          <h1>
            <span className="desktopTitle">Settings</span>
            <span className="mobileTitle">
              {section !== "overview" ? (
                <>
                  <button className="circle" aria-label="Back to settings" onClick={() => go("overview")}>
                    <Icon name="arrow-left" />
                  </button>
                  {sections[section][0]}
                </>
              ) : (
                "Settings"
              )}
            </span>
          </h1>
          <div id="company">
            <span title={company}>{company}</span>
            {me.verification.status === "verified" && <Icon name="shield" label="Verified" />}
          </div>
          <Theme {...{ dark, toggle }} />
        </div>
        <div id="surface">
          <aside className="panel rail" aria-label="Settings navigation">
            {who}
            <div className="menuBlock">{sectionKeys.slice(0, 4).map(menu)}</div>
            {menu("closure")}
          </aside>
          <section ref={view} id="view" tabIndex={-1} className={section} aria-label={sections[section][0]}>
            <Feedback key={section}>
              <div className={"page " + (section === "overview" ? "backward" : "")}>
                {section === "overview" && (
                  <div className="overviewGrid">
                    <div className="mobile panel mobileWho">{who}</div>
                    <div className="panel hero">
                      <div className="waves" />
                      <div className="lock object" />
                      <div className="heroCopy">
                        <div className="kicker">
                          <Icon name="shield" />
                          Security &amp; access
                        </div>
                        <h2>
                          {count === undefined ? "Your" : devices}
                          <br />
                          {count === undefined ? "security" : "signed in"}
                        </h2>
                        <p>
                          {security.data
                            ? "Using " + count + " of " + security.data.maxDevices + " device slots"
                            : security.failed
                              ? "Devices unavailable"
                              : "Loading devices…"}
                        </p>
                        <button className="pill cta" onClick={() => go("security")}>
                          Review devices <Icon name="arrow-right" />
                        </button>
                      </div>
                    </div>
                    {quick(
                      "banks",
                      <span className="quickData">
                        {linked.length ? (
                          linked.map((a) => (
                            <span className="bankLabel" key={a.id}>
                              <b>{a.currency}</b>
                              <small>{a.accountMasked}</small>
                              <BankStatus status={a.status} />
                            </span>
                          ))
                        ) : (
                          <small>
                            {accounts.failed
                              ? "Accounts unavailable"
                              : accounts.data
                                ? "No accounts linked"
                                : "Loading accounts…"}
                          </small>
                        )}
                      </span>,
                    )}
                    {quick(
                      "preferences",
                      <span className="ocean">
                        <span>
                          <Glyph name={dark ? "moon" : "sun"} />
                          {theme}
                        </span>
                        <strong>{displayCurrency}</strong>
                      </span>,
                    )}
                    <div className="mobile panel quickList">
                      {menu("banks")}
                      {menu("preferences")}
                    </div>
                    <div className="mobile panel lastRow">{menu("closure")}</div>
                  </div>
                )}
                {section === "security" && (
                  <Security
                    data={security}
                    email={me.email}
                    password={password}
                    openPassword={() => setPassword(true)}
                    closePassword={closePassword}
                  />
                )}
                {section === "banks" && (
                  <BankAccounts accounts={accounts} verified={me.verification.status === "verified"} />
                )}
                {section === "preferences" && <Preferences dark={dark} setDark={setDark} />}
                {section === "closure" && <Closure me={me} company={company} keep={() => go("overview")} />}
              </div>
            </Feedback>
          </section>
        </div>
        {profile && (
          <Sheet
            drawer title="Signed in as"
            close={() => setProfile(false)}
            footer={
              <>
                <Link className="pill secondary" href={PASSPORT_PATH}>
                  Business profile
                </Link>
                <Link className="pill cta" href={DETAILS_PATH}>
                  My account
                </Link>
              </>
            }
          >
            <Info title="Member ID">{memberCode(me.userId)}</Info>
            <Info title="Email">{me.email}</Info>
            <Info title="Confirmed">{me.emailVerifiedAt ? formatDay(me.emailVerifiedAt) : "Not confirmed"}</Info>
            <Info title="Verification">{statusMeta(me.verification.status).label}</Info>
          </Sheet>
        )}
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
