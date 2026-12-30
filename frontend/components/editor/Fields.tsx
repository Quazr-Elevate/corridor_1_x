import { useState } from "react";
import { Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import type { CategoryTemplate, SpecParameter } from "@/lib/publicApi";
import type { SpecOperator } from "@/lib/api";
import { INDIA_STATES } from "@/lib/indiaStates";
import { LISTING_CURRENCIES, currencySymbol } from "@/components/products/format";
import { Pick, confirmSheet, type Show } from "./Controls";
import {
  type FormState,
  type SpecDraft,
  PRODUCT_CATEGORIES,
  productExample,
  PRODUCT_UNITS,
  PRODUCT_PACKAGING,
  INCOTERMS,
  MAX_DESCRIPTION,
  decimal,
  digits,
  today,
} from "./model";

export type Fields = { form: FormState; change: (delta: Partial<FormState>) => void; show: Show };
function Method({ initial, save }: { initial: string; save: (v: string) => void }) {
  const [method, set] = useState(initial);
  return (
    <>
      <Input
        className="editorField"
        label="Method or standard"
        placeholder="e.g. ISO 712"
        value={method}
        onChange={(e) => set(e.target.value)}
        maxLength={100}
      />
      <button className="cta" onClick={() => save(method)}>
        Save method
      </button>
    </>
  );
}
function Specification({ p, show, change, form }: Fields & { p: SpecParameter }) {
  const spec = form.specs[p.id] ?? { value: "", operator: p.defaultOperator, testMethod: "" };
  const edit = (patch: Partial<SpecDraft>) =>
    change({ specs: { ...form.specs, [p.id]: { ...spec, ...patch } } });
  const numeric = p.valueType === "number";
  return (
    <div className="spec">
      <div>
        <b title={p.name}>{p.name}</b>
        <small>{p.isRequired ? "Required" : "Optional"}</small>
      </div>
      <Pick
        inline
        title={"Operator for " + p.name}
        value={spec.operator}
        show={show}
        options={[
          { value: "MAX", label: "Max" },
          { value: "MIN", label: "Min" },
          { value: "EQ", label: "Exact" },
        ]}
        onPick={(value) => edit({ operator: value as SpecOperator })}
      />
      <label className="well">
        <input
          aria-label={p.name}
          value={spec.value}
          placeholder="Value"
          maxLength={200}
          inputMode={numeric ? "decimal" : "text"}
          onChange={(e) => edit({ value: numeric ? e.target.value.replace(/[^\d.]/g, "") : e.target.value })}
        />
        <small>{p.unit}</small>
      </label>
      <button
        className={"circle " + (spec.testMethod ? "good" : "")}
        aria-label={"Test method for " + p.name}
        onClick={() =>
          show({
            title: p.name,
            body: (
              <Method
                initial={spec.testMethod}
                save={(testMethod) => {
                  edit({ testMethod });
                  show(null);
                }}
              />
            ),
          })
        }
      >
        <Icon name="more" />
      </button>
    </div>
  );
}
export function inputRows(
  props: Fields,
  step: number,
  tab: number,
  template: CategoryTemplate | null,
  countries: { label: string; value: string }[],
  range: boolean,
  setRange: (v: boolean) => void,
) {
  const { change, form: f, show } = props;
  const input = (key: keyof FormState, label: string, placeholder = "", limit = 100) => {
    const amount = ["quantity", "moq", "capacityPerMonth", "priceMin", "priceMax"].includes(key);
    const integer = key === "hsCode" || key === "leadTimeDays";
    const date = key === "priceValidUntil";
    return (
      <Input
        className="editorField"
        name={key}
        label={label}
        placeholder={placeholder}
        autoComplete="off"
        type={date ? "date" : "text"}
        min={date ? today() : undefined}
        inputMode={integer ? "numeric" : amount ? "decimal" : undefined}
        maxLength={amount ? 13 : limit}
        value={String(f[key])}
        onChange={(e) => {
          const v = e.target.value;
          const next = amount ? decimal(v) : integer ? digits(v) : v;
          change(key === "priceMin" && !range ? { priceMin: next, priceMax: next } : { [key]: next });
        }}
      />
    );
  };
  const pick = (k: keyof FormState, title: string, options: readonly string[]) => (
    <Pick
      title={title}
      show={show}
      options={options}
      value={String(f[k])}
      onPick={(v) => change({ [k]: v })}
    />
  );
  if (step === 0 && !tab)
    return [
      input("name", "Product name", productExample(f.category), 200),
      <div className="inputRow" key="category">
        <Pick
          show={show}
          title="Category"
          options={PRODUCT_CATEGORIES}
          value={f.category}
          onPick={(category) => {
            if (category !== f.category)
              confirmSheet(
                show,
                "Switch to " + category + "?",
                "The new category sets the required documents and clears the previous quality specifications.",
                "Switch category",
                () => change({ category, specs: {} }),
              );
          }}
        />
        {input("variety", "Variety", "Optional")}
      </div>,
      <div className="inputRow" key="grade">
        {input("grade", "Grade or quality", "e.g. Premium")}
        {pick("packaging", "Packaging", ["", ...PRODUCT_PACKAGING])}
      </div>,
    ];
  if (step === 0)
    return [
      <div key="origin" className="inputRow">
        <Pick
          title="Origin country"
          show={show}
          options={countries}
          value={f.originCountry}
          onPick={(originCountry) => {
            if (originCountry !== f.originCountry) change({ originCountry, originState: "" });
          }}
        />
        {f.originCountry === "IN"
          ? pick("originState", "State or region", INDIA_STATES)
          : input("originState", "State or region", "Region")}
      </div>,
      input("hsCode", "HS code", "Optional · 6–10 digits", 10),
      <Textarea
        key="description"
        rows={2}
        label="Description"
        className="editorField"
        maxLength={MAX_DESCRIPTION}
        name="description"
        placeholder="Describe the product"
        value={f.description}
        onChange={(e) => change({ description: e.target.value })}
      />,
    ];
  if (step === 1)
    return template?.specParameters.map((p) => <Specification key={p.id} {...props} p={p} />) ?? [];
  if (!tab)
    return [
      <div key="qty" className="inputRow">
        {input("quantity", "Available stock", "Optional")}
        <Pick
          show={show}
          title="Unit"
          options={PRODUCT_UNITS}
          value={f.unit}
          onPick={(unit) =>
            change({
              unit,
              ...(f.capacityUnit === f.unit && !f.capacityPerMonth ? { capacityUnit: unit } : {}),
            })
          }
        />
      </div>,
      <div key="min" className="inputRow">
        {input("moq", "Min. order · " + f.unit, "25")}
        {input("capacityPerMonth", "Capacity / month", "600")}
      </div>,
      <div key="lead" className="inputRow">
        {input("leadTimeDays", "Lead days", "14", 3)}
        {pick("capacityUnit", "Capacity unit", PRODUCT_UNITS)}
      </div>,
    ];
  if (tab === 1) {
    const mark = currencySymbol(f.currency);
    return [
      <div key="pricing" className="inputRow">
        <Pick
          show={show}
          title="Price type"
          options={["Fixed price", "Price range"]}
          value={range ? "Price range" : "Fixed price"}
          onPick={(v) => {
            setRange(v === "Price range");
            if (v === "Fixed price") change({ priceMax: f.priceMin });
          }}
        />
        {pick("currency", "Currency", LISTING_CURRENCIES)}
      </div>,
      <div key="amount" className="inputRow">
        {input("priceMin", (range ? "Min." : "Price") + " · " + mark + "/" + f.unit, "0.00")}
        {range && input("priceMax", "Max. · " + mark + "/" + f.unit, "0.00")}
      </div>,
      input("priceValidUntil", "Valid until"),
    ];
  }
  return [
    input("portOfLoading", "Loading port", "e.g. Mundra"),
    <div key="terms" className="editorField">
      <span>Incoterms · Choose one or more</span>
      <div className="incos">
        {INCOTERMS.map((t) => {
          const on = f.incoterms.includes(t);
          return (
            <button
              key={t}
              aria-pressed={on}
              className={on ? "chosen" : ""}
              onClick={() =>
                change({ incoterms: on ? f.incoterms.filter((x) => x !== t) : [...f.incoterms, t] })
              }
            >
              {on && <Icon name="check" />}
              {t}
            </button>
          );
        })}
      </div>
    </div>,
  ];
}
