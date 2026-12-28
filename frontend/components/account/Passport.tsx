"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "framer-motion";
import { api, ApiError, assetUrl, type Me, type Wallet } from "@/lib/api";
import { PASSPORT_PATH, statusMeta } from "@/lib/verification";
import { useDirtyFlag, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useToast } from "@/components/ui/Toast";
import { Icon } from "@/components/ui/Icon";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { ProfileDialog } from "@/components/business/ProfileDialog";
import { countryName } from "./countries";
import { sections, accountValues, legalName, saveSection, type Section, type Values } from "./account";
import { AccountEditor } from "./AccountEditor";
import { DigitalPassport } from "./DigitalPassport";
import { BuyerPreview, Seal } from "./BuyerPreview";

const anchors: Record<string, Section> = {
  "full-name": "primary",
  position: "primary",
  phone: "primary",
  "entity-type": "company",
  industry: "company",
  "operating-countries": "company",
  website: "company",
  "google-business-url": "company",
  "facebook-url": "company",
  "trade-position": "business",
  "seller-type": "business",
  "export-status": "business",
  "target-markets": "markets",
  "buyer-types": "markets",
  "company-introduction": "introduction",
};
const businessAnchors = ["country", "legal-name", "address-line", "state", "section-kyb", "branding"];
const privacy =
  "On a public listing, buyers see your company code, region and verified badge. Your name, phone, email, address and verification files stay off the listing.";

function PassportView({ buyer, children }: { buyer: boolean; children: ReactNode }) {
  const present = useIsPresent();
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={"pp-view" + (buyer ? " public-view" : "")}
      inert={!present}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: reduce ? 0 : 0.25, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

export function Passport({ me, refetch }: { me: Me; refetch: () => Promise<void> }) {
  const params = useSearchParams();
  const router = useRouter();
  const [dark, setDark] = useTraderTheme();
  const toast = useToast();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [help, setHelp] = useState<{ title: string; copy: string }>();
  const [buyer, setBuyer] = useState(params.get("view") === "buyer");
  const [section, setSection] = useState<Section>("primary");
  const [editing, setEditing] = useState(false);
  const [web, setWeb] = useState(false);
  const [patch, setPatch] = useState<Partial<Values>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const base = accountValues(me);
  const value = { ...base, ...patch };
  const dirty = JSON.stringify(value) !== JSON.stringify(base);
  useDirtyFlag(dirty);
  const { confirmIfDirty, isDirty } = useUnsavedGuard();
  const verified = me.verification.status === "verified";
  const seller = {
    companyCode: verified ? me.companyCode : null,
    state: verified ? me.business.state || null : null,
    verified,
  };
  const owner = {
    name: legalName(me) || "Your business",
    place: [me.business.state, countryName(me.business.country)].filter(Boolean).join(", "),
    verification: me.verification,
  };
  const logo = assetUrl(me.branding?.logoUrl);
  const toggle = () => setDark(!dark);
  const showHelp = (title: string, copy: string) => setHelp({ title, copy });
  const summaries = {
    primary: base.fullName || "Name and contact",
    company: base.industry.replace(/^Agri commodities · /, "") || "Industry and countries",
    business:
      ({ seller: "Selling", buyer: "Buying", both: "Selling and buying" } as Record<string, string>)[
        base.tradePosition
      ] || "Choose how you trade",
    markets:
      base.targetMarkets.length === 1
        ? countryName(base.targetMarkets[0])
        : base.targetMarkets.length + " markets",
    introduction: base.companyIntroduction ? "About your business" : "Add a description",
  };

  useEffect(() => {
    let active = true;
    api
      .getWallet()
      .then((w) => {
        if (active) setWallet(w);
      })
      .catch(() => {
        if (active) setWallet(null);
      });
    return () => {
      active = false;
    };
  }, [me.businessId]);
  useEffect(() => {
    function search(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        setPanel("search");
      }
    }
    window.addEventListener("keydown", search);
    return () => window.removeEventListener("keydown", search);
  }, []);

  // Keep the old Passport deep links working while verification lives in Business profile.
  useEffect(() => {
    function follow() {
      const tab = params.get("tab");
      const doc = params.get("doc");
      const key = params.get("focus") || location.hash.slice(1);
      if (key === "__guard" || pending.current) return;
      const target = doc
        ? "doc-" + doc
        : key.startsWith("doc-") || businessAnchors.includes(key)
          ? key
          : tab === "certifications" || key === "section-certifications"
            ? "section-kyb"
            : "";
      if (target) {
        router.replace(PASSPORT_PATH + "#" + encodeURIComponent(target));
        return;
      }
      const choice = Object.hasOwn(anchors, key)
        ? anchors[key]
        : sections.find((s) => s.key === tab || key === "section-" + s.key)?.key;
      if (!choice) return;
      setSection(choice);
      setEditing(true);
      setBuyer(false);
      setWeb(["website", "google-business-url", "facebook-url"].includes(key));
      if (key) requestAnimationFrame(() => document.getElementById(key)?.focus({ preventScroll: true }));
    }
    const frame = requestAnimationFrame(follow);
    window.addEventListener("hashchange", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", follow);
    };
  }, [params, router]);

  function discard() {
    setPatch({});
    setError("");
  }
  function leave(fn: () => void) {
    if (!pending.current)
      confirmIfDirty(() => {
        discard();
        fn();
      });
  }
  function select(key: Section) {
    if (key === section) {
      setEditing(true);
      return;
    }
    leave(() => {
      setWeb(false);
      setSection(key);
      setEditing(true);
    });
  }
  async function save() {
    if (pending.current || !dirty) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await saveSection(me, section, value);
      await refetch();
      discard();
      setEditing(false);
      toast("Changes saved", "verified");
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? "Too many saves. Wait a moment before trying again."
          : e instanceof Error
            ? e.message
            : "Could not save changes. Try again.",
      );
      if (section === "company" && (!value.industry || !value.operatingCountries.length)) setWeb(false);
    } finally {
      setSaving(false);
      pending.current = false;
    }
  }
  const flip = (next: boolean) => {
    if (next !== buyer)
      leave(() => {
        setEditing(false);
        setBuyer(next);
      });
  };
  const status = me.verification.status;
  return (
    <div
      className={"seller-home pp" + (buyer ? " buyer" : "") + (editing ? " editing" : "")}
      data-mode={dark ? "dark" : "light"}
      onClickCapture={(e) => {
        const link = (e.target as Element).closest("a");
        if (!link || link.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        if (pending.current) { e.preventDefault(); e.stopPropagation(); return; }
        if (isDirty) {
          e.preventDefault();
          e.stopPropagation();
          confirmIfDirty(() => {
            discard();
            setPanel(null);
            router.push(link.href);
          });
        }
      }}
    >
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        masked={buyer}
        alerts={Number(status === "rejected" || status === "pending_verification")}
        credits={wallet?.balance ?? null}
      />
      <section className="hero">
        <div className="heroBody" key={String(buyer)}>
          <span
            className="brand"
            style={!buyer && logo ? { backgroundImage: `url(${JSON.stringify(logo)})` } : undefined}
          >
            {buyer ? <Icon name="eye" /> : !logo && <Icon name="building" />}
          </span>
          <div>
            <h1>{buyer ? "What buyers see" : "Account & Passport"}</h1>
            <div className="subline">
              {buyer ? (
                "Preview of your seller identity"
              ) : (
                <>
                  <span>{owner.name}</span>
                  {verified ? <Seal /> : <span className="sample">{statusMeta(status).label}</span>}
                </>
              )}
            </div>
          </div>
        </div>
        <div className="heroTools">
          <Theme {...{ dark, toggle }} />
        </div>
      </section>
      <div className="pp-body">
        <div className="viewSlot">
          <AnimatePresence initial={false}>
            <PassportView key={String(buyer)} buyer={buyer}>
              {buyer ? (
                <BuyerPreview seller={seller} privacy={() => showHelp("What stays private?", privacy)} />
              ) : (
                <>
                  <aside aria-label="Account details" className="panel account">
                    <div className="heading">
                      <h2>Account</h2>
                    </div>
                    <div className="rows">
                      {sections.map(({ title, key, icon }, i) => (
                        <button
                          type="button"
                          className="item"
                          aria-current={key === section}
                          key={key}
                          onClick={() => select(key)}
                        >
                          <i className={"tile t" + i}>
                            <Icon name={icon} />
                          </i>
                          <span>
                            <b>{title}</b>
                            <small>{summaries[key]}</small>
                          </span>
                          <Icon name="chevron-right" />
                        </button>
                      ))}
                    </div>
                    <Link className="wide mild" href={PASSPORT_PATH}>
                      <Icon name="building" />
                      Business profile
                      <Icon name="arrow-up-right" />
                    </Link>
                  </aside>
                  <AccountEditor
                    {...{ dark, section, value, dirty, saving, error, web, setWeb, save, discard, showHelp }}
                    hasName={!!legalName(me)}
                    email={me.email}
                    change={(fields) => {
                      setPatch((p) => ({ ...p, ...fields }));
                      setError("");
                    }}
                    back={() => leave(() => setEditing(false))}
                    goTrade={() => select("business")}
                  />
                </>
              )}
            </PassportView>
          </AnimatePresence>
        </div>
        <DigitalPassport {...{ buyer, seller, owner, flip }} />
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
      {help && (
        <ProfileDialog title={help.title} close={() => setHelp(undefined)}>
          <p>{help.copy}</p>
        </ProfileDialog>
      )}
    </div>
  );
}
