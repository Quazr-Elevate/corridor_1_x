import Link from "next/link";
import { useState } from "react";
import { ENTITY_TYPE_SHORT, type EntityType } from "@/lib/api";
import { PASSPORT_PATH } from "@/lib/verification";
import { Icon, type IconName } from "@/components/ui/Icon";
import { COUNTRIES, DIAL_OPTIONS, countryName } from "./countries";
import {
  INDUSTRIES,
  SELLER_TYPES,
  EXPORT_STATUSES,
  BUYER_TYPES,
  sections,
  type Section,
  type Values,
} from "./account";

const help = {
  primary: "Use your own contact details. To sign in, use your work email.",
  company: "Your legal name, registered address and country are managed in Business profile.",
  business: "Select both to open Selling and Buying in separate tabs.",
  markets: "Choose the markets you trade with and the types of buyers you supply.",
  introduction: "Use this space to tell Corridor what you trade and where you operate.",
};

type EditorProps = {
  section: Section;
  value: Values;
  change: (patch: Partial<Values>) => void;
  dirty: boolean;
  saving: boolean;
  error: string;
  email: string;
  hasName: boolean;
  save: () => void;
  discard: () => void;
  back: () => void;
  showHelp: (title: string, copy: string) => void;
  web: boolean;
  setWeb: (active: boolean) => void;
  goTrade: () => void;
};

function Options({
  label,
  id,
  options,
  selected,
  update,
}: {
  label: string;
  id: string;
  options: string[];
  selected: string[];
  update: (v: string[]) => void;
}) {
  const [page, setPage] = useState(0);
  const codes = [...new Set([...options, ...selected])];
  const pages = Math.ceil(codes.length / 6);
  const current = Math.min(page, pages - 1);
  return (
    <fieldset id={id} tabIndex={-1}>
      <legend>
        {label} <span className="count">{selected.length}</span>
      </legend>
      {pages > 1 && (
        <div className="pager">
          <button
            type="button"
            aria-label={"Previous " + label}
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <Icon name="chevron-left" />
          </button>
          <small>
            {current + 1} / {pages}
          </small>
          <button
            type="button"
            aria-label={"Next " + label}
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <Icon name="chevron-right" />
          </button>
        </div>
      )}
      <div className="choices">
        {codes.slice(current * 6, current * 6 + 6).map((code) => {
          const active = selected.includes(code);
          return (
            <button
              key={code}
              type="button"
              aria-pressed={active}
              onClick={() => update(active ? selected.filter((c) => c !== code) : [...selected, code])}
            >
              {active && <Icon name="check" />}
              {countryName(code)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
const codes = COUNTRIES.map((c) => c.code);
const hints = {
  primary: "Only you and Corridor can see these contact details.",
  company: "Manage legal details in Business profile.",
  business: "This preference applies to your whole business.",
  markets: "Select all that apply.",
  introduction: "Corridor uses this introduction to understand your business.",
};

export function AccountEditor(props: EditorProps) {
  const { section, value: v, change, web, setWeb, saving, error, dirty } = props;
  const title = sections.find((s) => s.key === section)!.title;
  const needsName = section === "company" && !props.hasName;
  const needsTrade = (section === "markets" || section === "introduction") && !v.tradePosition;
  const locked = needsName || needsTrade;
  function field(
    id: string,
    label: string,
    key: "fullName" | "position" | "websiteUrl" | "googleBusinessUrl" | "facebookUrl",
    icon: IconName,
    maxLength: number,
  ) {
    return (
      <label className="account-field">
        <span>{label}</span>
        <span className="control">
          <Icon name={icon} />
          <input
            id={id}
            maxLength={maxLength}
            autoComplete="off"
            value={v[key]}
            onChange={(e) => change({ [key]: e.target.value })}
          />
        </span>
      </label>
    );
  }
  function select(id: string, label: string, key: "industry" | "exportStatus" | "sellerType", list: string[]) {
    return (
      <label className="account-field">
        <span>{label}</span>
        <span className="control picker">
          <select id={id} value={v[key]} onChange={(e) => change({ [key]: e.target.value })}>
            <option value="">Select</option>
            {[...new Set([...list, v[key]])].filter(Boolean).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Icon name="chevron-down" />
        </span>
      </label>
    );
  }
  function fields() {
    if (needsName)
      return (
        <div className="blocked">
          <p>Add your company name before setting up operations.</p>
          <Link href={PASSPORT_PATH + "#legal-name"} className="wide mild">
            Business profile <Icon name="arrow-right" />
          </Link>
        </div>
      );
    if (needsTrade)
      return (
        <div className="blocked">
          <p>Choose how you trade before adding these details.</p>
          <button type="button" className="wide mild" onClick={props.goTrade}>
            Trading preferences <Icon name="arrow-right" />
          </button>
        </div>
      );
    switch (section) {
      case "primary":
        return (
          <>
            {field("full-name", "Full name", "fullName", "user", 100)}
            {field("position", "Position / role", "position", "sack", 120)}
            <label className="account-field">
              <span>Work email</span>
              <span className="control">
                <Icon name="mail" />
                <input readOnly value={props.email} />
                <Icon name="lock" />
              </span>
            </label>
            <div className="account-field">
              <label htmlFor="phone">Phone</label>
              <span className="control phone">
                <select
                  value={v.dial}
                  aria-label="Calling code"
                  onChange={(e) => change({ dial: e.target.value })}
                >
                  {DIAL_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value}
                    </option>
                  ))}
                </select>
                <Icon name="chevron-down" />
                <input
                  id="phone"
                  type="tel"
                  maxLength={16}
                  autoComplete="tel-national"
                  value={v.phone}
                  onChange={(e) => change({ phone: e.target.value })}
                />
              </span>
            </div>
          </>
        );
      case "company":
        return web ? (
          <>
            {field("website", "Website", "websiteUrl", "globe", 300)}
            {field("google-business-url", "Google Business URL", "googleBusinessUrl", "external", 300)}
            {field("facebook-url", "Facebook URL", "facebookUrl", "external", 300)}
          </>
        ) : (
          <>
            <label className="account-field">
              <span>Entity type</span>
              <span className="control picker">
                <select
                  id="entity-type"
                  value={v.entityType ?? ""}
                  onChange={(e) => change({ entityType: (e.target.value || null) as EntityType | null })}
                >
                  <option value="">Select</option>
                  {Object.entries(ENTITY_TYPE_SHORT).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
                <Icon name="chevron-down" />
              </span>
            </label>
            {select("industry", "Industry", "industry", INDUSTRIES)}
            <Options
              id="operating-countries"
              label="Operating countries"
              options={codes}
              selected={v.operatingCountries}
              update={(operatingCountries) => change({ operatingCountries })}
            />
          </>
        );
      case "business":
        return (
          <>
            <fieldset id="trade-position" tabIndex={-1}>
              <legend>How do you trade?</legend>
              <div className="chooseRole">
                {Object.entries({ seller: "Selling", buyer: "Buying", both: "Both" }).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={v.tradePosition === k}
                    onClick={() => change({ tradePosition: k })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            {v.tradePosition === "buyer" ? (
              <p>Target markets are the countries you want to source from.</p>
            ) : (
              <>
                {select("seller-type", "Seller type", "sellerType", SELLER_TYPES)}
                {select("export-status", "Export status", "exportStatus", EXPORT_STATUSES)}
              </>
            )}
          </>
        );
      case "markets":
        return (
          <>
            <Options
              id="target-markets"
              label="Target markets"
              options={codes}
              selected={v.targetMarkets}
              update={(targetMarkets) => change({ targetMarkets })}
            />
            {v.tradePosition !== "buyer" && (
              <Options
                id="buyer-types"
                label="Buyer types"
                options={BUYER_TYPES}
                selected={v.targetBuyerTypes}
                update={(targetBuyerTypes) => change({ targetBuyerTypes })}
              />
            )}
          </>
        );
      case "introduction":
        return (
          <>
            <label className="account-field">
              <span>About your business</span>
              <textarea
                id="company-introduction"
                placeholder="Describe what you supply and where you trade."
                maxLength={5000}
                value={v.companyIntroduction}
                onChange={(e) => change({ companyIntroduction: e.target.value })}
              />
            </label>
            <small className="counter">{v.companyIntroduction.length.toLocaleString()} / 5,000</small>
          </>
        );
    }
  }
  return (
    <form
      className="editor panel"
      aria-label={title}
      aria-busy={saving}
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !locked && !saving) props.save();
      }}
    >
      <div className="heading">
        <button type="button" className="round backEdit" onClick={props.back} aria-label="Back to account">
          <Icon name="arrow-left" />
        </button>
        <h2>{title}</h2>
        <button
          type="button"
          className="round more"
          aria-label="About this section"
          onClick={() => props.showHelp(title, help[section])}
        >
          <Icon name="info" />
        </button>
      </div>
      {section === "company" && !locked && (
        <div className="seg steps">
          <button type="button" aria-pressed={!web} className={!web ? "active" : ""} onClick={() => setWeb(false)}>
            Operations
          </button>
          <button type="button" aria-pressed={web} className={web ? "active" : ""} onClick={() => setWeb(true)}>
            Web links
          </button>
        </div>
      )}
      <div className="fields" key={section + web} inert={saving}>
        {fields()}
      </div>
      {!locked && (
        <div className="foot">
          {error && (
            <div className="problem" role="alert">
              {error}
            </div>
          )}
          {dirty ? (
            <div className="actions">
              <button type="button" className="mild" disabled={saving} onClick={props.discard}>
                Discard
              </button>
              <button className="lime" type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
                <Icon name="check" />
              </button>
            </div>
          ) : (
            <div className="hint">
              <Icon name={section === "primary" ? "lock" : "info"} />
              {hints[section]}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
