"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { adminApi, errorMessage } from "@/lib/adminApi";
import type { CertificateType, SpecParameter } from "@/lib/publicApi";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { useTower } from "@/components/shell/TowerShell";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Checkbox } from "@/components/ui/Controls";
import { Input, Select } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { Requirements } from "@/components/admin/Settings";
import { Work, Views, Records } from "@/components/admin/Work";
import { PRODUCT_CATEGORIES } from "@/components/editor/model";

const OPERATORS = [
  { value: "MAX", label: "Maximum" },
  { value: "MIN", label: "Minimum" },
  { value: "EQ", label: "Exactly" },
];
const codeOf = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "p$1")
    .slice(0, 40);

/**
 * What a listing in each category is asked for: the specification rows and
 * the documents. Rows are retired, never deleted, because listings use them.
 */
export default function ListingTemplatesPage() {
  const toast = useToast();
  const { can } = useTower();
  const canManage = can("catalog.manage");
  const [category, setCategory] = useState<string>("Rice");
  const [specs, setSpecs] = useState<SpecParameter[] | null>(null);
  const [certs, setCerts] = useState<CertificateType[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [adding, add] = useState<"spec" | "document" | null>(null);
  const request = useRef(0);
  const load = useCallback(async (cat: string) => {
    const id = ++request.current;
    setError(null);
    try {
      const [s, c] = await Promise.all([adminApi.specParameters(cat), adminApi.certificateTypes(cat)]);
      if (id !== request.current) return;
      setSpecs(s);
      setCerts(c);
    } catch (e) {
      if (id === request.current) setError(errorMessage(e, "Couldn’t load the template."));
    }
  }, []);

  useEffect(() => {
    setSpecs(null);
    setCerts(null);
    void load(category);
  }, [category, load]);

  const change = async (key: string, call: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await call();
      add(null);
      await load(category);
      toast(done, "verified");
    } catch (e) {
      toast(errorMessage(e, "That change didn’t save."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Work
      title="Listing templates"
      actions={
        <Select
          aria-label="Category"
          disabled={!!busy}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          options={PRODUCT_CATEGORIES}
          className="w-44"
        />
      }
    >
      {error ? (
        <Notice tone="frozen" title="Couldn’t load" action={<Button onClick={() => void load(category)}>Retry</Button>}>
          {error}
        </Notice>
      ) : null}
      <Views
        label="Listing template"
        views={[
          {
            name: "Specifications",
            body: (
              <Records
                key={category}
                items={error ? [] : specs}
                empty={"No specifications for " + category + "."}
                disabled={!!busy}
                match={(r) => r.name + " " + r.code}
                filter={{
                  label: "Status",
                  get: (r) => (!r.active ? "Retired" : r.isRequired ? "Required" : "Optional"),
                }}
                heading={
                  <div className="op-between py-2">
                    <span className="op-baseline">{category}</span>
                    {canManage && (
                      <Button size="sm" icon="plus" disabled={!!busy} onClick={() => add("spec")}>
                        Add specification
                      </Button>
                    )}
                  </div>
                }
                render={(p) => (
                  <Row
                    key={p.id}
                    global={false}
                    title={p.name}
                    sub={`${p.code} · ${p.valueType === "number" ? (p.unit ?? "number") : "text"} · ${p.defaultOperator.toLowerCase()} by default`}
                    required={p.isRequired}
                    active={p.active}
                    manage={canManage}
                    disabled={!!busy}
                    onRequired={(v) =>
                      change(
                        p.id,
                        () => adminApi.updateSpecParameter(p.id, { isRequired: v }),
                        v ? "Now required" : "Now optional",
                      )
                    }
                    onActive={(v) =>
                      change(p.id, () => adminApi.updateSpecParameter(p.id, { active: v }), v ? "Restored" : "Retired")
                    }
                  />
                )}
              />
            ),
          },
          {
            name: "Documents",
            body: (
              <Records
                key={category}
                items={error ? [] : certs}
                empty={"No document types for " + category + "."}
                disabled={!!busy}
                match={(r) => r.name + " " + r.code}
                filter={{
                  label: "Status",
                  get: (r) => (!r.active ? "Retired" : r.isRequired ? "Required" : "Optional"),
                }}
                heading={
                  <div className="op-between py-2">
                    <span className="op-baseline">{category}</span>
                    {canManage && (
                      <Button size="sm" icon="plus" disabled={!!busy} onClick={() => add("document")}>
                        Add document type
                      </Button>
                    )}
                  </div>
                }
                render={(t) => (
                  <Row
                    key={t.id}
                    global={t.category === "*"}
                    title={t.name}
                    sub={`${t.code} · ${t.category === "*" ? "every category" : t.category}`}
                    required={t.isRequired}
                    active={t.active}
                    manage={canManage}
                    disabled={!!busy}
                    onRequired={(v) =>
                      change(
                        t.id,
                        () => adminApi.updateCertificateType(t.id, { isRequired: v }),
                        v ? "Now required" : "Now optional",
                      )
                    }
                    onActive={(v) =>
                      change(
                        t.id,
                        () => adminApi.updateCertificateType(t.id, { active: v }),
                        v ? "Restored" : "Retired",
                      )
                    }
                  />
                )}
              />
            ),
          },
          {
            name: "Requirements",
            available: !!certs,
            body: <Requirements key={category} category={category} certs={certs ?? []} manage={canManage} />,
          },
        ]}
      />
      <Sheet
        drawer
        key="spec"
        open={adding === "spec"}
        onClose={() => {
          if (!busy) add(null);
        }}
        className="ct-sheet"
        title={"Add specification · " + category}
        size="sm"
      >
        {adding === "spec" && (
          <AddSpec
            busy={busy === "new-spec"}
            onAdd={(v) =>
              change(
                "new-spec",
                () =>
                  adminApi.createSpecParameter({
                    category,
                    code: codeOf(v.name),
                    name: v.name,
                    valueType: v.unit === "text" ? "text" : "number",
                    unit: v.unit === "text" ? null : v.unit || null,
                    defaultOperator: v.operator as SpecParameter["defaultOperator"],
                    isRequired: v.required,
                  }),
                "Specification added",
              )
            }
          />
        )}
      </Sheet>
      <Sheet
        drawer
        key="document"
        open={adding === "document"}
        onClose={() => {
          if (!busy) add(null);
        }}
        className="ct-sheet"
        title={"Add document type · " + category}
        size="sm"
      >
        {adding === "document" && (
          <AddDocument
            category={category}
            busy={busy === "new-cert"}
            onAdd={(v) =>
              change(
                "new-cert",
                () =>
                  adminApi.createCertificateType({
                    category: v.everyCategory ? "*" : category,
                    code: codeOf(v.name),
                    name: v.name,
                    isRequired: v.required,
                  }),
                "Document type added",
              )
            }
          />
        )}
      </Sheet>{" "}
    </Work>
  );
}

function Row({
  title,
  sub,
  required,
  active,
  disabled,
  manage,
  global,
  onRequired,
  onActive,
}: {
  title: string;
  sub: string;
  required: boolean;
  active: boolean;
  disabled: boolean;
  manage: boolean;
  global: boolean;
  onRequired: (v: boolean) => void;
  onActive: (v: boolean) => void;
}) {
  const [opened, show] = useState(false);
  return (
    <>
      <button className="op-line" onClick={() => show(true)} disabled={disabled}>
        <span className="op-gap">
          <b>{title}</b>
          <small>{sub}</small>
        </span>
        <Chip tone={!active || !required ? "quiet" : "move"} size="sm" noIcon>
          {!active ? "Retired" : required ? "Required" : "Optional"}
        </Chip>
        <Icon name="chevron-right" size={15} />
      </button>
      <Sheet drawer className="ct-sheet" open={opened} title={title} description={sub} onClose={() => show(false)} size="sm">
        <div className="grid gap-4">
          <p>{!active ? "Retired" : required ? "Required to submit a listing" : "Optional"}</p>
          {global && <p>A required document for every category blocks any new submission without it.</p>}
          {manage && (
            <div className="op-tools">
              {active && (
                <Button
                  onClick={() => {
                    show(false);
                    onRequired(!required);
                  }}
                >
                  {required ? "Make optional" : "Make required"}
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  show(false);
                  onActive(!active);
                }}
              >
                {active ? "Retire" : "Restore"}
              </Button>
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}

function AddSpec({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (v: { name: string; unit: string; operator: string; required: boolean }) => void;
}) {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("%");
  const [operator, setOperator] = useState("MAX");
  const [required, setRequired] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    onAdd({ name: name.trim(), unit: unit.trim(), operator, required });
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Input
        label="New specification"
        placeholder="e.g. Admixture"
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="sm:col-span-2"
      />
      <Input
        label="Unit"
        placeholder="%, mm, ppm — or “text”"
        maxLength={20}
        value={unit}
        onChange={(e) => setUnit(e.target.value)}
        hint="Type “text” for a written value."
      />
      <Select label="Stated as" value={operator} onChange={(e) => setOperator(e.target.value)} options={OPERATORS} />
      <Checkbox
        checked={required}
        onChange={setRequired}
        label="Required to submit a listing"
        className="sm:col-span-2"
      />
      <div className="sm:col-span-2">
        <Button type="submit" variant="secondary" loading={busy} disabled={name.trim().length < 2}>
          Add specification
        </Button>
      </div>
    </form>
  );
}

function AddDocument({
  category,
  busy,
  onAdd,
}: {
  category: string;
  busy: boolean;
  onAdd: (v: { name: string; everyCategory: boolean; required: boolean }) => void;
}) {
  const [name, setName] = useState("");
  const [everyCategory, setEveryCategory] = useState(false);
  const [required, setRequired] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    onAdd({ name: name.trim(), everyCategory, required });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <Input
        label="New document type"
        placeholder="e.g. Phytosanitary certificate"
        maxLength={150}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Checkbox
        checked={everyCategory}
        onChange={setEveryCategory}
        label={`Apply to every category, including ${category}`}
      />
      <Checkbox checked={required} onChange={setRequired} label="Required to submit a listing" />
      {required && everyCategory && <p className="t-sub text-fg-3">This blocks all new listings without the document.</p>}
      <div>
        <Button type="submit" variant="secondary" loading={busy} disabled={name.trim().length < 2}>
          Add document type
        </Button>
      </div>
    </form>
  );
}
