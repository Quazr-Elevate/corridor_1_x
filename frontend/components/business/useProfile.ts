import { useEffect, useState } from "react";
import { api, type KybCountry, type KybDocType, type Me, type VerificationDoc, type Wallet } from "@/lib/api";
import { MANDATORY_FIELDS, previewVerification } from "@/lib/verification";

export interface Entry {
  key: string;
  label: string;
  type?: KybDocType;
  doc?: VerificationDoc;
}

export function companyValues(me: Me) {
  return {
    legalName: me.business.legalName ?? me.businessName ?? "",
    country: me.business.country ?? "",
    addressLine: me.business.addressLine ?? "",
    state: me.business.state ?? "",
  };
}
export type Company = ReturnType<typeof companyValues>;

interface Catalog {
  source: Me;
  country: string;
  types: KybDocType[];
  documents: VerificationDoc[];
}

export function useProfile(me: Me, country: string) {
  const [countries, setCountries] = useState<KybCountry[] | null>(null);
  const [catalog, setCatalog] = useState<Catalog>();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const retry = () => setRevision((r) => r + 1);
  const saved = me.business.country ?? "";
  const preview = country !== saved;

  useEffect(() => {
    let current = true;
    api
      .getWallet()
      .then((w) => {
        if (current) setWallet(w);
      })
      .catch(() => {
        if (current) setWallet(null);
      });
    return () => {
      current = false;
    };
  }, [me.businessId]);

  useEffect(() => {
    let current = true;
    // Never apply the previous country's response to a new selection. The
    // business can preview a different list, but edits use the saved country.
    Promise.all([
      api.kybCountries(),
      api.kybDocTypes(country || undefined),
      preview ? Promise.resolve([]) : api.listVerificationDocs(),
    ])
      .then(([options, types, documents]) => {
        if (!current) return;
        setCountries(options);
        setCatalog({ country, types, documents, source: me });
        setError("");
      })
      .catch(() => {
        if (current) setError("Couldn’t load verification requirements.");
      });
    return () => {
      current = false;
    };
  }, [country, me, preview, revision]);

  const active = catalog?.country === country ? catalog : undefined;
  const types = active?.types ?? [];
  const docs = active?.documents ?? [];
  const required = types.filter((t) => t.isMandatory);
  const report = preview && active ? previewVerification(me.verification, required) : me.verification;
  const entries: Entry[] = types.map((type) => ({
    key: "kyb:" + type.code,
    label: type.name,
    type,
    doc: docs.find((d) => d.documentTypeId === type.id),
  }));
  // Keep older certificates reachable after a change to the country catalog.
  for (const doc of docs) {
    if (!entries.some((e) => e.doc?.id === doc.id)) entries.push({ key: "doc:" + doc.id, label: doc.certType, doc });
  }
  const missing = new Set(report.missing);
  const checklist = [
    ...MANDATORY_FIELDS.map(({ key, label }) => ({ key, label })),
    ...required.map((t) => ({ key: "kyb:" + t.code, label: t.name })),
  ];
  report.missing.forEach((key, i) => {
    const label = report.missingLabels?.[i];
    const item = checklist.find((x) => x.key === key);
    if (!item) checklist.push({ key, label: label || key });
    else if (label) item.label = label;
  });
  // A temporary mismatch (e.g. the admin just changed the catalog) must
  // never turn into a client-side green light to submit a different list.
  const mismatch = active && !preview && checklist.length !== report.mandatoryTotal;
  const problem = error || (mismatch ? "Requirements changed. Refresh to check again." : "");
  return {
    current: active?.source === me,
    wallet,
    countries: countries ?? [],
    entries,
    checklist,
    report,
    missing,
    preview,
    loading: !active && !problem,
    problem,
    retry,
  };
}
export type Profile = ReturnType<typeof useProfile>;
