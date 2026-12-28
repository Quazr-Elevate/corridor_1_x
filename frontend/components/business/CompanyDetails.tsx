import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { DETAILS_PATH, MANDATORY_FIELDS } from "@/lib/verification";
import { countryName } from "@/components/account/countries";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Logo, XMark } from "@/components/ui/Logo";
import { useToast } from "@/components/ui/Toast";
import { useReviewConfirm } from "./ReviewConfirm";
import { companyValues, type Company, type Profile } from "./useProfile";

function Credential({ code }: { code: string }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast("Company code copied", "verified");
    } catch {
      toast("Select the company code to copy it.", "default");
    }
  }
  return (
    <div className="credential">
      <svg className="engraved" viewBox="0 0 460 160" preserveAspectRatio="none" fill="none" aria-hidden="true">
        {Array.from({ length: 58 }, (_, i) => (
          <path
            key={i}
            stroke="currentColor"
            strokeWidth=".68"
            d={`M -15 ${81 + i * 2.6} C 145 ${278 - i * 2}, 185 ${12 + i * 3}, 258 ${73 + i * 1.6} S 417 ${-54 + i * 2.5}, 492 ${43 + i * 2.5}`}
          />
        ))}
      </svg>
      <div className="codeTop">
        <Logo href={null} variant="bare" className="wordmark" />
        <span>
          <Icon name="shield" /> Verified
        </span>
      </div>
      <div className="codeLine">
        <div>
          <small>Company code</small>
          <button className="copy" onClick={copy} aria-label="Copy company code">
            {code}
            <Icon name="copy" />
          </button>
        </div>
        <div className="etched">
          <XMark size={54} />
        </div>
      </div>
    </div>
  );
}

export function CompanyDetails({
  me,
  edit,
  brand,
  documents,
  review,
  location,
}: {
  me: Me;
  edit: () => void;
  brand: () => void;
  documents: () => void;
  review: () => void;
  location: string;
}) {
  const value = companyValues(me);
  const verified = me.verification.status === "verified";
  const rejected = me.verification.status === "rejected";
  return (
    <div className="sheetContent summary">
      <div className="head">
        <h2>Company details</h2>
        <button className="smallPill" onClick={edit}>
          <Icon name="pen" />
          Edit
        </button>
      </div>
      {verified && me.companyCode ? (
        <Credential code={me.companyCode} />
      ) : rejected ? (
        <button className="notice warning" onClick={review}>
          <Icon name="alert" />
          Review requested changes <Icon name="chevron-right" />
        </button>
      ) : (
        <div className="notice">
          <Icon name="info" />
          <p>
            {me.status === "pending_verification"
              ? "Corridor is reviewing your business."
              : verified
                ? "Your business is verified."
                : "Company details saved. Continue to your documents."}
          </p>
        </div>
      )}
      <div className="facts">
        {[
          ["Registered name", value.legalName],
          ["Country", location],
          ["State / region", value.state],
          ["Registered address", value.addressLine],
        ].map(([label, text]) => (
          <div key={label}>
            <small>{label}</small>
            <b title={text}>{text || "—"}</b>
          </div>
        ))}
      </div>
      <div className="actions">
        <button onClick={brand} className="soft">
          <Icon name="image" />
          Manage branding
        </button>
        <button onClick={documents} className="contrast">
          View documents <Icon name="arrow-right" />
        </button>
      </div>
    </div>
  );
}

export function CompanyForm({
  me,
  value,
  profile,
  change,
  saved,
  cancel,
  review,
  welcome,
}: {
  me: Me;
  value: Company;
  profile: Profile;
  change: (patch: Partial<Company>) => void;
  saved: () => Promise<void>;
  cancel: () => void;
  review: () => void;
  welcome: boolean;
}) {
  const confirmReview = useReviewConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initial = companyValues(me);
  const countries = profile.countries.map((c) => ({ value: c.code, label: `${c.flag ?? ""} ${c.name}`.trim() }));
  if (initial.country && !countries.some((c) => c.value === initial.country)) {
    countries.push({ value: initial.country, label: countryName(initial.country) || initial.country });
  }
  const flagged = me.verification.status === "rejected" ? (me.verification.rejectedItems ?? []) : [];
  const correction = MANDATORY_FIELDS.find((f) => flagged.includes(f.key) && me.verification.missing.includes(f.key));
  const mark = (key: keyof Company) =>
    flagged.includes(key) && initial[key] === value[key] ? "bp-field flagged" : "bp-field";
  const complete = !MANDATORY_FIELDS.some((f) => me.verification.missing.includes(f.key));
  const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
  const changed = (["legalName", "country", "addressLine"] as const).some((k) => norm(initial[k]) !== norm(value[k]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const data = {
      legalName: value.legalName.trim(),
      addressLine: value.addressLine.trim(),
      country: value.country,
      state: value.state.trim(),
    };
    if (data.legalName.length < 2 || !data.country || !data.addressLine) {
      const field = data.legalName.length < 2 ? "legal-name" : !data.country ? "country" : "address-line";
      document.getElementById(field)?.focus();
      return toast("Enter the registered name, country and address.", "frozen");
    }
    if (correction && !changed && value.state === initial.state) {
      document.getElementById(correction.anchor)?.focus();
      return setError("Update the highlighted field before resubmitting.");
    }
    if (changed && !(await confirmReview("your company details"))) return;
    setBusy(true);
    try {
      await api.saveBusinessProfileV2(data);
      await saved();
      toast("Company details saved", "verified");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn’t save your details. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="companyForm" onSubmit={submit} className="sheetContent" aria-busy={busy}>
      <div className="bp-intro">
        <div className="head">
          <h2>Company details</h2>
          {me.status === "rejected" && (
            <button className="fixCount" type="button" onClick={review}>
              Review note
            </button>
          )}
        </div>
        <p>
          {correction
            ? "Correct the highlighted details before resubmitting."
            : welcome
              ? "Welcome. Use your registered business details."
              : "Use the details on your business registration."}
        </p>
      </div>
      <fieldset className="formFields" disabled={busy} onInput={() => setError("")}>
        <Input
          id="legal-name"
          name="legalName"
          className={mark("legalName")}
          label="Company name"
          autoComplete="organization"
          required
          maxLength={200}
          value={value.legalName}
          onChange={(e) => change({ legalName: e.target.value })}
        />
        <div className="split">
          <Select
            id="country"
            name="country"
            className={mark("country")}
            label="Country"
            required
            options={countries}
            value={value.country}
            onChange={(e) => { setError(""); change({ country: e.target.value }); }}
          />
          <Input
            id="state"
            name="state"
            label="State / region"
            className={mark("state")}
            placeholder="Optional"
            maxLength={100}
            autoComplete="address-level1"
            value={value.state}
            onChange={(e) => change({ state: e.target.value })}
          />
        </div>
        <Textarea
          id="address-line"
          name="addressLine"
          className={mark("addressLine")}
          autoComplete="street-address"
          label="Registered address"
          placeholder="Street, city and postal code"
          required
          maxLength={400}
          counter={false}
          value={value.addressLine}
          onChange={(e) => change({ addressLine: e.target.value })}
        />
        <span className="formHint">
          <Icon name="info" />
          {profile.preview ? "Save the country before adding its documents." : "Document requirements vary by country."}
        </span>
      </fieldset>
      {error && <p role="alert" className="issueMsg">{error}</p>}
      <div className="actions">
        <button type="button" className="quiet" disabled={busy} onClick={cancel}>
          {welcome || !complete ? "Finish later" : "Cancel"}
        </button>
        <button type="submit" className="mainAction" disabled={busy}>
          {busy ? "Saving…" : me.status === "verified" ? "Save changes" : "Save & continue"} <Icon name="arrow-right" />
        </button>
      </div>
    </form>
  );
}

export function PassportLink() {
  return (
    <Link className="textlink" href={DETAILS_PATH}>
      Contact and trade details in Passport <Icon name="chevron-right" />
    </Link>
  );
}
