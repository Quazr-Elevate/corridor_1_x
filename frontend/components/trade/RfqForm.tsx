"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  trade,
  DEAL_CURRENCIES,
  INCOTERMS,
  PAYMENT_TERMS,
  paymentLabel,
  fromMinor,
  toMinor,
  type Rfq,
  type PaymentTerms,
  type RfqInput,
} from "@/lib/trade";
import { publicApi } from "@/lib/publicApi";
import { useMe } from "@/lib/useMe";
import { useDirtyFlag } from "@/lib/useUnsavedGuard";
import { PASSPORT_PATH } from "@/lib/verification";
import { COUNTRIES } from "@/components/account/countries";
import { useToast } from "@/components/ui/Toast";
import {
  Frame,
  Hero,
  Icon,
  Notice,
  Field,
  Pick,
  Picker,
  Sheet,
  Spend,
  Switcher,
  Pager,
  HoldButton,
  Facts,
  PagedText,
  Wait,
  photo,
  useRead,
  useAction,
  type Pair,
} from "@/components/procurement/Kit";
import { Steps, country, dates, sellerRows, sections } from "@/components/procurement/Request";
import { requests } from "@/components/buyer/model";
const OPERATOR_HINT = { MAX: "at most", MIN: "at least", EQ: "exactly" } as const;
const kilograms: Record<string, number> = { MT: 1000, kg: 1, quintal: 100 };
const UNITS = ["MT", "kg", "quintal"] as const;

interface FormState {
  productName: string;
  variety: string;
  grade: string;
  specs: Record<string, string>;
  quantity: string;
  unit: string;
  packaging: string;
  certificateTypeIds: string[];
  targetMin: string;
  targetMax: string;
  currency: string;
  incoterms: string[];
  paymentTerms: string;
  deliveryCountry: string;
  destinationPort: string;
  deliveryFrom: string;
  deliveryTo: string;
  notes: string;
}

function fromRfq(r: Rfq): FormState {
  return {
    productName: r.productName,
    variety: r.variety ?? "",
    grade: r.grade ?? "",
    specs: Object.fromEntries(r.specs.map((s) => [s.parameterId, s.value])),
    quantity: r.quantity ? String(Number(r.quantity)) : "",
    unit: r.unit,
    packaging: r.packaging ?? "",
    certificateTypeIds: r.certificates.map((c) => c.certificateTypeId),
    targetMin: fromMinor(r.targetPriceMin),
    targetMax: fromMinor(r.targetPriceMax),
    currency: r.currency ?? "INR",
    incoterms: r.incoterms,
    paymentTerms: r.paymentTerms ?? "",
    deliveryCountry: r.deliveryCountry ?? "",
    destinationPort: r.destinationPort ?? "",
    deliveryFrom: r.deliveryFrom ?? "",
    deliveryTo: r.deliveryTo ?? "",
    notes: r.notes ?? "",
  };
}

export function RfqForm({
  rfq,
  onChange,
  onSubmitted,
  quality,
}: {
  quality: boolean;
  rfq: Rfq;
  onChange: (r: Rfq) => void;
  onSubmitted: (r: Rfq) => void;
}) {
  const toast = useToast();
  const { me } = useMe();
  const [form, setForm] = useState<FormState>(() => fromRfq(rfq));
  // The buyer's own calendar day, as the date inputs show it.
  const today = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const [step, S] = useState(quality ? 1 : 0),
    [modal, M] = useState(""),
    [index, I] = useState(0),
    [revision, bump] = useState(0);
  const router = useRouter();
  const { busy, run } = useAction();
  const spec = useRead(rfq.category, () => publicApi.categoryTemplate(rfq.category));
  const listing = useRead(rfq.listingId ?? "", () => publicApi.getProduct(rfq.listingId!));
  const lot = listing.data;
  const minimum = lot?.moq && form.quantity &&
    Math.round(Number(form.quantity) * 100) * kilograms[form.unit] <
      Math.round(Number(lot.moq) * 100) * kilograms[lot.unit]
    ? `Minimum order · ${Number(lot.moq)} ${lot.unit}`
    : "";
  const template = spec.data;
  const dirty = JSON.stringify(form) !== JSON.stringify(fromRfq(rfq));
  useDirtyFlag(dirty);
  const review = useRead(step === 5 && !dirty ? rfq.id + ":" + revision : "", () => trade.sellerPreview(rfq.id));
  const verified = me?.verification.status === "verified";
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const body = (): RfqInput | string => {
    const min = form.targetMin ? toMinor(form.targetMin) : null;
    const max = form.targetMax ? toMinor(form.targetMax) : null;
    if ((form.targetMin && min === null) || (form.targetMax && max === null))
      return "Enter the target price as a number, like 72000 or 72000.50.";
    if (form.quantity && (Number(form.quantity) <= 0 || !/^\d+(\.\d{1,2})?$/.test(form.quantity)))
      return "Enter the quantity as a number.";
    if (form.productName.trim().length < 2) return "Enter a product name.";
    if (max !== null && (min === null || max < min)) return "Check your target price range.";
    if (
      (form.deliveryFrom && form.deliveryFrom < today) ||
      (form.deliveryTo && form.deliveryTo < (form.deliveryFrom || today))
    )
      return "Check the delivery dates.";
    return {
      productName: form.productName,
      variety: form.variety || null,
      grade: form.grade || null,
      specs: Object.entries(form.specs)
        .filter(([, v]) => v.trim())
        .map(([parameterId, value]) => ({
          parameterId,
          value: value.trim(),
          operator: rfq.specs.find((s) => s.parameterId === parameterId)?.operator,
        })),
      quantity: form.quantity || null,
      unit: form.unit,
      packaging: form.packaging || null,
      certificateTypeIds: form.certificateTypeIds,
      targetPriceMin: min,
      targetPriceMax: max,
      currency: min !== null ? form.currency : null,
      incoterms: form.incoterms,
      paymentTerms: (form.paymentTerms || null) as PaymentTerms | null,
      deliveryCountry: form.deliveryCountry || null,
      destinationPort: form.destinationPort || null,
      deliveryFrom: form.deliveryFrom || null,
      deliveryTo: form.deliveryTo || null,
      notes: form.notes || null,
    };
  };

  function save(next?: number) {
    return run(async () => {
      if (dirty) {
        const payload = body();
        if (typeof payload === "string") {
          toast(payload, "frozen");
          return;
        }
        const saved = await trade.updateRfq(rfq.id, payload);
        setForm(fromRfq(saved));
        onChange(saved);
        bump((v) => v + 1);
      }
      if (next === undefined) toast("Draft saved", "verified");
      else {
        S(next);
        I(0);
      }
    });
  }
  function go(n: number) {
    if (busy) return;
    M("");
    if (n === 5) {
      void save(n);
      return;
    }
    S(n);
    I(0);
  }
  const text = (
    k: keyof Omit<FormState, "specs" | "certificateTypeIds" | "incoterms">,
    label: string,
    limit = 100,
    numeric = false,
  ) => <Field {...{ label, limit, numeric }} value={form[k]} change={(v) => set(k, v)} />;
  const parameters = template?.specParameters ?? [],
    certs = template?.certificateTypes ?? [];
  const details: Pair[] = [
    ["Product", form.productName],
    ["Quality", form.grade || form.variety || Object.values(form.specs).filter(Boolean).length + " limits"],
    ["Quantity", form.quantity && form.quantity + " " + form.unit],
    ["Delivery", country(form.deliveryCountry)],
    ["Terms", form.incoterms.join(", ")],
    ["Review", dirty ? "Save changes" : minimum ? "Check quantity" : rfq.missing.length ? rfq.missing.length + " missing" : "Ready"],
  ];
  const next = () => save(step + 1);
  const close = () => M("");
  const actions = (
    <>
      <button className="bs-save" disabled={busy} onClick={() => void save()}>
        <Icon name={dirty ? "file" : "check"} size={16} />
        {busy ? "Working…" : dirty ? "Save draft" : "Saved"}
      </button>
      <button className="round" aria-label="Delete draft" onClick={() => M("Delete draft")} disabled={busy}>
        <Icon name="trash" />
      </button>
    </>
  );
  const missing = minimum || rfq.missing[0];
  const problem = minimum || missing?.includes("quantity")
    ? 2
    : missing?.includes("delivery")
      ? 3
      : missing?.includes("limit")
        ? 1
        : 4;
  const titles = [
    "What do you need?",
    "Set your quality limits",
    "Quantity & packaging",
    "Where and when?",
    "Set your trade terms",
    "Check your request",
  ];
  const content = [
    <div className="bs-fields" key="product">
      {text("productName", "Product", 200)}
      <div className="two">
        {text("variety", "Variety")}
        {text("grade", "Grade")}
      </div>
      <Notice icon="grain">
        {rfq.category} · {rfq.kind === "listing" ? "From a listing" : "Open request"}
      </Notice>
    </div>,
    <div key="quality" className="bs-fields">
      {!template ? (
        <Wait {...spec} />
      ) : parameters.length ? (
        <>
          {parameters.slice(index * 2, index * 2 + 2).map((p) => (
            <Field
              key={p.id}
              limit={200}
              label={
                p.name +
                " · " +
                OPERATOR_HINT[rfq.specs.find((s) => s.parameterId === p.id)?.operator ?? p.defaultOperator] +
                (p.unit ? " " + p.unit : "") +
                (p.isRequired ? " *" : "")
              }
              value={form.specs[p.id] ?? ""}
              numeric={p.valueType === "number"}
              change={(v) => set("specs", { ...form.specs, [p.id]: v })}
            />
          ))}
          <Pager page={index} count={Math.ceil(parameters.length / 2)} set={I} />
          <Notice icon="shield">Starred limits are required for matching.</Notice>
        </>
      ) : (
        <p>No quality limits for this category.</p>
      )}
    </div>,
    <div key="quantity" className="bs-fields">
      <div className="two">
        {text("quantity", "Quantity", 13, true)}
        <Pick label="Unit" values={UNITS} value={form.unit} change={(v) => set("unit", v)} />
      </div>
      {minimum && <span role="status">{minimum}</span>}
      {text("packaging", "Packaging", 50)}
      {!template ? (
        <Wait {...spec} />
      ) : (
        !!certs.length && (
          <button className="minor" onClick={() => M("Certificates")}>
            Certificates · {form.certificateTypeIds.length}
            <Icon name="chevron-down" />
          </button>
        )
      )}
    </div>,
    <div key="delivery" className="bs-fields">
      <Pick
        label="Delivery country"
        value={country(form.deliveryCountry) ?? ""}
        values={COUNTRIES.map((c) => c.name)}
        search
        change={(v) => set("deliveryCountry", COUNTRIES.find((x) => x.name === v)!.code)}
      />
      {text("destinationPort", "Destination port")}
      <div className="two">
        <Field
          type="date"
          min={today}
          label="Deliver from"
          value={form.deliveryFrom}
          change={(v) => set("deliveryFrom", v)}
        />
        <Field
          type="date"
          min={form.deliveryFrom || today}
          label="Deliver by"
          value={form.deliveryTo}
          change={(v) => set("deliveryTo", v)}
        />
      </div>
    </div>,
    <div key="terms" className="bs-fields">
      <div className="bs-field">
        <span>Accepted Incoterms</span>
        <div className="bs-pills">
          {INCOTERMS.map((t) => (
            <button
              key={t}
              aria-pressed={form.incoterms.includes(t)}
              onClick={() =>
                set(
                  "incoterms",
                  form.incoterms.includes(t) ? form.incoterms.filter((i) => i !== t) : [...form.incoterms, t],
                )
              }
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <Pick
        label="Payment method"
        values={PAYMENT_TERMS.map((t) => t.label)}
        value={paymentLabel(form.paymentTerms)}
        change={(v) => set("paymentTerms", PAYMENT_TERMS.find((t) => t.label === v)!.value)}
      />
      <div className="two">
        <button className="minor" onClick={() => M("Private target")}>
          <Icon name="lock" size={16} />
          Target price
        </button>
        <button className="minor" onClick={() => M("Seller notes")}>
          <Icon name="pen" size={16} />
          Seller notes
        </button>
      </div>
    </div>,
    <div key="review" className="bs-review">
      {review.data ? (
        <>
          <Notice icon="eye">What sellers see</Notice>
          <Facts items={sellerRows(review.data)} />
        </>
      ) : (
        <Wait {...review} />
      )}
      {missing ? (
        <button
          className="minor"
          onClick={() => {
            go(problem);
            if (problem === 1) {
              const index = parameters.findIndex((p) => missing.includes('"' + p.name + '"'));
              if (index >= 0) I(Math.floor(index / 2));
            }
          }}
        >
          <span>{minimum || `Missing · ${missing}`}</span>
          <Icon name="pen" />
        </button>
      ) : (
        <button className="minor" onClick={() => go(4)}>
          <Icon name="lock" />
          <span>
            Private target ·{" "}
            {form.targetMin
              ? form.currency +
                " " +
                form.targetMin +
                (form.targetMax ? " – " + form.targetMax : "") +
                " / " +
                form.unit
              : "None"}
          </span>
        </button>
      )}
    </div>,
  ];
  return (
    <Frame title="Create RFQ" tools={actions}>
      <div className="bs-grid">
        <Steps index={step} go={go} />
        <section className="bs-card bs-main">
          <button className="bs-snapshot" onClick={() => M("Request summary")}>
            <i style={{ backgroundImage: "url(" + photo(rfq.category) + ")" }} />
            <b>{form.productName}</b>
            <Icon name="chevron-down" />
          </button>
          <div className={"bs-content " + (step === 5 ? "bs-full" : "")} key={step}>
            <Switcher items={sections} active={step} go={go} />
            <h1>{titles[step]}</h1>
            <fieldset disabled={busy}>{content[step]}</fieldset>
          </div>
          <footer>
            {step > 0 ? (
              <button className="minor" onClick={() => go(step - 1)} disabled={busy}>
                Back
              </button>
            ) : (
              <Link className="minor" href={requests}>
                Close
              </Link>
            )}
            {step < 5 ? (
              <button className="primary" disabled={busy} onClick={next}>
                {step === 4 ? "Review RFQ" : "Continue"}
                <Icon name="arrow-right" />
              </button>
            ) : !verified ? (
              <Link className="primary" href={PASSPORT_PATH}>
                Verify business
              </Link>
            ) : missing ? (
              <button
                className="primary"
                onClick={() => {
                  go(problem);
                  if (problem === 1) {
                    const index = parameters.findIndex((p) => missing.includes('"' + p.name + '"'));
                    if (index >= 0) I(Math.floor(index / 2));
                  }
                }}
              >
                Fix request
              </button>
            ) : (
              review.data && (
                <Spend
                  action="RFQ_POST"
                  label="Submit RFQ"
                  busy={busy}
                  commit={() => run(async () => onSubmitted(await trade.submitRfq(rfq.id)))}
                />
              )
            )}
          </footer>
        </section>
        <aside className={"bs-card bs-summary " + (step === 5 ? "bs-document" : "")}>
          <Hero
            src={photo(rfq.category)}
            title={form.productName}
            eyebrow={rfq.kind === "open" ? "Open request" : "Market listing"}
          />
          <div className="bs-inset">
            <h2 className="section-caption">Request summary</h2>
            <Facts items={details} edit={go} />
            <Notice icon="calendar">{dates(form.deliveryFrom, form.deliveryTo) || "Delivery pending"}</Notice>
          </div>
        </aside>
        {modal === "Certificates" ? (
          <Picker
            title="Required certificates"
            multiple
            values={certs.map((c) => c.name)}
            selected={certs.filter((c) => form.certificateTypeIds.includes(c.id)).map((c) => c.name)}
            pick={(v) => {
              const id = certs.find((c) => c.name === v)!.id;
              const ids = form.certificateTypeIds;
              set("certificateTypeIds", ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
            }}
            close={close}
          />
        ) : (
          modal && (
            <Sheet title={modal} close={close} busy={busy}>
              {modal === "Request summary" ? (
                <Facts items={details} edit={go} />
              ) : modal === "Delete draft" ? (
                <>
                  <p>This removes your draft and all unsaved changes.</p>
                  <HoldButton
                    loading={busy}
                    tone="danger"
                    size="sm"
                    onCommit={() =>
                      run(async () => {
                        await trade.deleteRfq(rfq.id);
                        router.replace(requests);
                      })
                    }
                  >
                    Delete draft
                  </HoldButton>
                </>
              ) : modal === "Seller notes" ? (
                <>
                  <PagedText
                    label="Seller notes"
                    text={form.notes}
                    change={(v) => set("notes", v)}
                    placeholder="Leave out names and contact details."
                  />
                  <button className="primary" onClick={close}>
                    Done
                  </button>
                </>
              ) : (
                <>
                  <Notice icon="lock">Only the trade desk sees this price per {form.unit}.</Notice>
                  <div className="bs-pills">
                    {DEAL_CURRENCIES.map((c) => (
                      <button key={c} aria-pressed={form.currency === c} onClick={() => set("currency", c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="two">
                    {text("targetMin", "From", 14, true)}
                    {text("targetMax", "Up to", 14, true)}
                  </div>
                  <button className="primary" onClick={close}>
                    Done
                  </button>
                </>
              )}
            </Sheet>
          )
        )}
      </div>
    </Frame>
  );
}
