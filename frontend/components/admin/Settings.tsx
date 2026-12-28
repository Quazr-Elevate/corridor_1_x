"use client";
import { useEffect, useState, type ReactNode } from "react";
import { adminApi as api, errorMessage, type AdminKybDocType, type AdminPlan, type CountryHold } from "@/lib/adminApi";
import type { CertificateType } from "@/lib/publicApi";
import { fromMinor, money, toMinor } from "@/lib/trade";
import { useTower } from "@/components/shell/TowerShell";
import { Icon } from "@/components/ui/Icon";
import { Input, Select } from "@/components/ui/Field";
import { Checkbox, HoldButton } from "@/components/ui/Controls";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { Work, Views, Records } from "./Work";
import { fmtDateTime } from "./format";

type Edit = {
  title: string;
  fields?: ReactNode;
  save: (form: FormData) => Promise<unknown>;
  label?: string;
  summary?: string;
};
type Open = (edit: Edit) => void;
const label = (key: string) =>
  key
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (x) => x.toUpperCase());
const human = (key: string) =>
  label(key)
    .replace(/\b(rfq|fx|ai|kyb|loi|usd)\b/gi, (word) => word.toUpperCase())
    .replace(/ pct$/, " (%)");
function Editor({ edit, close, saved }: { edit: Edit; close: () => void; saved: () => void }) {
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  const submit = async (form: FormData) => {
    if (busy) return;
    set(true);
    fail("");
    try {
      await edit.save(form);
      saved();
    } catch (e) {
      fail(errorMessage(e, "The change could not be saved."));
      set(false);
    }
  };
  return (
    <Sheet
      drawer
      open
      onClose={() => {
        if (!busy) close();
      }}
      title={edit.title}
      description={edit.summary}
      className="ct-sheet"
      size="sm"
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        {edit.fields}
        {error && <Notice tone="frozen">{error}</Notice>}
        <div className="op-tools">
          <Button type="button" variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          {edit.fields ? (
            <Button type="submit" loading={busy}>
              {edit.label ?? "Save changes"}
            </Button>
          ) : (
            <HoldButton tone="commit" loading={busy} onCommit={() => submit(new FormData())}>
              {edit.label ?? "Confirm"}
            </HoldButton>
          )}
        </div>
      </form>
    </Sheet>
  );
}

/** One request per active tool. Scope the data to its country or category with a React key. */
function Resource<T>({ load, children }: { load: () => Promise<T>; children: (data: T, open: Open) => ReactNode }) {
  const [fetchData] = useState(() => load);
  const [data, put] = useState<T | null>(null),
    [error, fail] = useState(""),
    [version, reload] = useState(0),
    [edit, open] = useState<Edit | null>(null);
  const toast = useToast();
  useEffect(() => {
    let live = true;
    fetchData()
      .then((r) => {
        if (live) put(r);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e, "Could not load records."));
      });
    return () => {
      live = false;
    };
  }, [fetchData, version]);
  const refresh = () => {
    put(null);
    fail("");
    reload((v) => v + 1);
  };
  if (error)
    return (
      <Notice tone="frozen" action={<Button onClick={refresh}>Retry</Button>}>
        {error}
      </Notice>
    );
  if (data === null)
    return (
      <p className="op-empty" role="status">
        Loading…
      </p>
    );
  return (
    <>
      {children(data, open)}
      {edit && (
        <Editor
          edit={edit}
          close={() => open(null)}
          saved={() => {
            open(null);
            toast("Changes saved", "verified");
            refresh();
          }}
        />
      )}
    </>
  );
}
const row = (name: string, description: string, value: string, action?: () => void) => {
  const body = (
    <>
      <span className="op-gap">
        <b>{name}</b>
        <small title={description}>{description}</small>
      </span>
      <span>{value}</span>
      {action && <Icon name="chevron-right" size={15} />}
    </>
  );
  return action ? (
    <button className="op-line" onClick={action}>
      {body}
    </button>
  ) : (
    <div className="op-line">{body}</div>
  );
};
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const number = (key: string, label: string, min: number, max: number, value: number | string, step = 1) => (
  <Input name={key} label={label} type="number" step={step} min={min} max={max} defaultValue={value} required />
);
function planEditor(plan: AdminPlan): Edit {
  return {
    title: plan.name,
    summary: plan.isPlaceholder ? "Saving the price confirms a commercial value. Check it before saving." : undefined,
    fields: (
      <>
        <Input label="Name" name="name" minLength={2} maxLength={80} defaultValue={plan.name} required />
        <div className="grid grid-cols-2 gap-3">
          {number("credits", "Credits", 1, 1000000, plan.credits)}
          {number(
            "price",
            "Price · " + plan.currency,
            0,
            10000000,
            plan.isPlaceholder ? "" : fromMinor(plan.priceMinor),
            0.01,
          )}
        </div>
        {plan.periodDays !== null && number("days", "Period in days", 1, 3660, plan.periodDays)}
        <label className="op-line">
          <input type="checkbox" name="active" defaultChecked={plan.active} />
          Available to traders
        </label>
      </>
    ),
    save: async (f) => {
      const price = toMinor(text(f, "price"));
      if (price === null) throw new Error("Enter a valid price.");
      return api.setPlan(plan.code, {
        name: text(f, "name"),
        credits: Number(f.get("credits")),
        priceMinor: price,
        active: f.has("active"),
        ...(plan.periodDays === null ? {} : { periodDays: Number(f.get("days")) }),
      });
    },
  };
}
export function CreditSettings() {
  return (
    <Work title="Credits & plans">
      <Views
        label="Credit settings"
        views={[
          {
            name: "Action prices",
            body: (
              <Resource load={api.prices}>
                {(data, open) => (
                  <Records
                    items={data}
                    empty="No credit prices configured."
                    match={(r) => human(r.action)}
                    render={(r) =>
                      row(
                        human(r.action),
                        r.isPlaceholder ? "Placeholder · needs confirmation" : "Confirmed price",
                        r.credits + (r.credits === 1 ? " credit" : " credits"),
                        () =>
                          open({
                            title: human(r.action),
                            summary: "This sets the credits charged for future uses of this action.",
                            fields: number("credits", "Credits per action", 0, 10000, r.isPlaceholder ? "" : r.credits),
                            save: (f) => api.setPrice(r.action, Number(f.get("credits"))),
                          }),
                      )
                    }
                  />
                )}
              </Resource>
            ),
          },
          {
            name: "Plans & top-ups",
            body: (
              <Resource load={api.plans}>
                {(data, open) => (
                  <Records
                    items={data}
                    empty="No plans configured."
                    match={(r) => r.name + " " + r.code}
                    filter={{ label: "Availability", get: (r) => (r.active ? "Active" : "Inactive") }}
                    render={(r) =>
                      row(
                        r.name,
                        (r.isPlaceholder ? "Placeholder · " : "") +
                          (r.active ? "Active" : "Inactive") +
                          " · " +
                          r.credits +
                          " credits · " +
                          (r.periodDays ? r.periodDays + " days" : "Top-up"),
                        money(r.priceMinor, r.currency),
                        () => open(planEditor(r)),
                      )
                    }
                  />
                )}
              </Resource>
            ),
          },
        ]}
      />
    </Work>
  );
}
export function TradeControls() {
  const manage = useTower().can("trade.configure");
  const hold = (open: Open) =>
    open({
      title: "Hold a country",
      summary: "New requests involving this country will need review.",
      fields: (
        <>
          <Input label="Two-letter country code" name="code" required pattern="[A-Za-z]{2}" maxLength={2} />
          <Input label="Reason" name="reason" minLength={5} maxLength={200} required />
        </>
      ),
      label: "Place hold",
      save: (f) => api.holdCountry(text(f, "code").toUpperCase(), text(f, "reason")),
    });
  return (
    <Work title="Trade controls" actions={!manage && <span className="op-baseline">Read only</span>}>
      <Views
        label="Trade controls"
        views={[
          {
            name: "Parameters",
            body: (
              <Resource load={api.tradeSettings}>
                {(data, open) => (
                  <Records
                    items={data}
                    empty="No parameters configured."
                    match={(r) => human(r.key)}
                    render={(r) =>
                      row(
                        human(r.key),
                        r.isPlaceholder ? "Placeholder · needs confirmation" : "Configured",
                        String(r.value),
                        manage
                          ? () =>
                              open({
                                title: human(r.key),
                                summary: "Saving confirms this value for the trade desk.",
                                fields: number("value", "Value", 0, 100000, r.isPlaceholder ? "" : r.value, 0.0001),
                                save: (f) => api.setTradeSetting(r.key, text(f, "value")),
                              })
                          : undefined,
                      )
                    }
                  />
                )}
              </Resource>
            ),
          },
          {
            name: "Country holds",
            body: (
              <Resource load={api.heldCountries}>
                {(data, open) => (
                  <Records
                    items={data}
                    empty="No countries are on hold."
                    match={(r: CountryHold) => r.code + " " + r.reason}
                    heading={
                      manage ? (
                        <div className="op-between py-2">
                          <span className="op-baseline">Countries requiring review</span>
                          <Button size="sm" icon="plus" onClick={() => hold(open)}>
                            Add hold
                          </Button>
                        </div>
                      ) : undefined
                    }
                    render={(r) =>
                      row(
                        r.code,
                        r.reason,
                        "On hold",
                        manage
                          ? () =>
                              open({
                                title: r.code,
                                summary: r.reason,
                                label: "Release hold",
                                save: () => api.releaseCountry(r.code),
                              })
                          : undefined,
                      )
                    }
                  />
                )}
              </Resource>
            ),
          },
        ]}
      />
    </Work>
  );
}

export function RetentionHistory() {
  return (
    <Resource load={api.retentionRuns}>
      {(data) => (
        <Records
          items={data}
          empty="No cleanup runs recorded."
          match={(r) => r.id + " " + r.startedAt + " " + r.note}
          render={(r) => (
            <div className="op-line">
              <span className="op-gap">
                <b>
                  {fmtDateTime(r.startedAt)} · {r.finishedAt ? "Finished" : "Running"}
                </b>
                <small>
                  {r.kybDocumentsDeleted} KYB files · {r.certificatesDeleted} certificates · {r.photosCleared} photos ·{" "}
                  {r.brandingCleared} brand assets · {r.orphansDeleted} orphans
                </small>
              </span>
              <span>{r.fileErrors} errors</span>
            </div>
          )}
        />
      )}
    </Resource>
  );
}
type CountryProps = { country: string; types: AdminKybDocType[]; manage: boolean };
function TypeChoice({
  types,
  label,
  name,
  initial = "",
}: {
  types: AdminKybDocType[];
  label: string;
  name: string;
  initial?: string;
}) {
  const [id, pick] = useState(initial);
  return (
    <Select
      floating
      label={label}
      value={id}
      name={name}
      options={[{ label: "None", value: "" }, ...types.map((t) => ({ value: t.id, label: t.name }))]}
      onChange={(e) => pick(e.target.value)}
    />
  );
}
export function CountryChecks({ country, types, manage }: CountryProps) {
  const numbers = types.filter((t) => t.needsValue);
  return (
    <Resource load={() => api.countryRules(country)}>
      {(rules, open) => (
        <Records
          items={rules}
          match={(r) => r.sourceName + " " + r.targetName + " " + r.id}
          empty="No document comparisons for this country."
          heading={
            <div className="op-between py-3">
              <p className="op-baseline">Compare characters from one document number with another.</p>
              {manage && (
                <Button
                  size="sm"
                  disabled={numbers.length < 2}
                  onClick={() =>
                    open({
                      title: "Add comparison",
                      fields: (
                        <>
                          <TypeChoice label="Source" name="source" types={numbers} />
                          <div className="grid grid-cols-2 gap-3">
                            {number("start", "First character", 1, 100, 1)}
                            {number("end", "Last character", 1, 100, 1)}
                          </div>
                          <TypeChoice label="Match against" name="target" types={numbers} />
                        </>
                      ),
                      save: async (f) => {
                        const sourceTypeId = text(f, "source"),
                          targetTypeId = text(f, "target"),
                          sourceStart = Number(f.get("start")),
                          sourceEnd = Number(f.get("end"));
                        if (!sourceTypeId || !targetTypeId || sourceTypeId === targetTypeId || sourceStart > sourceEnd)
                          throw new Error("Choose two different documents and a valid range.");
                        return api.createRule(country, { sourceTypeId, targetTypeId, sourceStart, sourceEnd });
                      },
                    })
                  }
                >
                  Add check
                </Button>
              )}
            </div>
          }
          render={(r) =>
            row(
              r.sourceName + " → " + r.targetName,
              "Characters " + r.sourceStart + "–" + r.sourceEnd,
              r.active ? "Active" : "Paused",
              manage
                ? () =>
                    open({
                      title: r.active ? "Pause check?" : "Enable check?",
                      summary: r.sourceName + " → " + r.targetName,
                      save: () => api.setRuleActive(country, r.id, !r.active),
                    })
                : undefined,
            )
          }
        />
      )}
    </Resource>
  );
}
export function CountryLinks({ country, types, manage }: CountryProps) {
  const name = (id: string | null) => (id ? (types.find((t) => t.id === id)?.name ?? "Unavailable") : "None");
  return (
    <Resource load={() => api.documentLinks(country)}>
      {(links, open) => (
        <section className="op-paper space-y-4">
          <h2 className="t-title3">Document links · {country}</h2>
          {row("Free quota", "Identity for free usage", name(links.quotaDocumentTypeId))}
          {row("Business group", "Shared business identity", name(links.groupDocumentTypeId))}
          {manage && (
            <Button
              onClick={() =>
                open({
                  title: "Edit document links",
                  summary: "Selecting None removes that link.",
                  fields: (
                    <>
                      <TypeChoice
                        name="quota"
                        label="Free quota"
                        types={types}
                        initial={links.quotaDocumentTypeId ?? ""}
                      />
                      <TypeChoice
                        name="group"
                        label="Business group"
                        types={types}
                        initial={links.groupDocumentTypeId ?? ""}
                      />
                    </>
                  ),
                  save: (f) =>
                    api.setDocumentLinks(country, {
                      quotaDocumentTypeId: text(f, "quota") || null,
                      groupDocumentTypeId: text(f, "group") || null,
                    }),
                })
              }
            >
              Edit links
            </Button>
          )}
        </section>
      )}
    </Resource>
  );
}
export function Requirements({
  category,
  certs,
  manage,
}: {
  category: string;
  certs: CertificateType[];
  manage: boolean;
}) {
  return (
    <Resource load={() => api.categoryRequirements(category)}>
      {({ certificateTypeIds: ids }, open) => (
        <section className="op-paper space-y-4">
          <h2 className="t-title3">{category} · required certificates</h2>
          <p className="op-baseline">
            These requirements apply to the next submission or edit. Existing listings stay live.
          </p>
          {ids.length ? (
            ids.map((id) => <p key={id}>{certs.find((c) => c.id === id)?.name ?? "Unavailable certificate"}</p>)
          ) : (
            <p>No additional requirements.</p>
          )}
          {manage && (
            <Button
              onClick={() =>
                open({
                  title: "Required certificates",
                  fields: <Choices initial={ids} certs={certs} />,
                  save: (f) =>
                    api.setCategoryRequirements(category, [
                      ...ids.filter((id) => !certs.some((c) => c.id === id)),
                      ...f.getAll("cert").map(String),
                    ]),
                })
              }
            >
              Edit requirements
            </Button>
          )}
        </section>
      )}
    </Resource>
  );
}
function Choices({ certs, initial }: { certs: CertificateType[]; initial: string[] }) {
  const [ids, set] = useState(initial);
  return (
    <>
      {certs.map((c) => (
        <div key={c.id}>
          <Checkbox
            checked={ids.includes(c.id)}
            label={c.name}
            onChange={(v) => set(v ? [...ids, c.id] : ids.filter((id) => id !== c.id))}
          />
          {ids.includes(c.id) && <input type="hidden" name="cert" value={c.id} />}
        </div>
      ))}
    </>
  );
}
