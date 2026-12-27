import { useEffect, useState } from "react";
import { DISPLAY_CURRENCIES, isDisplayCurrency, useFx } from "@/components/fx/FxContext";
import { convertAmount, formatApproxMoney } from "@/components/products/format";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { toMinor } from "@/lib/trade";
import { useMe } from "@/lib/useMe";
import { type CatalogFacets, type CatalogFilters, publicApi } from "@/lib/publicApi";
import { searchParamsFromFilters } from "@/lib/productFilters";
import { Choices, Sheet } from "./Controls";

const names = { category: "Category", originState: "Origin", priceCurrency: "Price currency" };
type List = keyof typeof names;

export function Filters({ filters, facets, category, apply, close }: {
  filters: CatalogFilters; facets: CatalogFacets | null; category: boolean;
  apply: (f: CatalogFilters) => void; close: () => void;
}) {
  const { me } = useMe();
  const priced = me?.verification.status === "verified";
  const { displayCurrency, rates } = useFx();
  const [list, choose] = useState<List | null>(category ? "category" : null);
  const [draft, set] = useState(filters);
  const [count, setCount] = useState<{ key: string; total: number }>();
  const currency = isDisplayCurrency(draft.priceCurrency) ? draft.priceCurrency : displayCurrency;
  function priceHint(value: string | null | undefined) {
    if (!priced || !value) return null;
    const converted = convertAmount(Number(value), facets?.priceCurrency || "USD", currency, rates);
    return converted === null ? null : formatApproxMoney(converted, currency);
  }
  const min = priceHint(facets?.priceMin);
  const max = priceHint(facets?.priceMax);
  const data = { ...draft, offset: undefined, priceCurrency: priced && (draft.minPrice || draft.maxPrice) ? currency : undefined };
  const key = searchParamsFromFilters(data);
  const low = toMinor(draft.minPrice || "0");
  const high = toMinor(draft.maxPrice || "0");
  const error = low === null || high === null ? "Use up to two decimal places."
    : draft.maxPrice && low > high ? "Maximum price is below minimum."
    : draft.orderQuantity && !/^\d{1,10}(\.\d{1,2})?$/.test(draft.orderQuantity) ? "Check your quantity." : "";
  useEffect(() => {
    if (error || list) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = Object.fromEntries(new URLSearchParams(key));
      publicApi.listProducts({ ...params, limit: 1 }, controller).then(r => {
        if (!controller.signal.aborted) setCount({ key, total: r.total });
      }).catch(() => {}); // A failed count must not block applying filters.
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, error, list]);

  if (list) {
    const values = list === "category" ? facets?.categories : facets?.originStates;
    const options = list === "priceCurrency" ? DISPLAY_CURRENCIES.map(id => ({ id, label: id })) :
      [{ id: "", label: list === "category" ? "All categories" : "All origins" },
        ...(values ?? []).map(({ value, count }) => ({ id: value, label: value + " · " + count }))];
    return <Sheet title={names[list]} close={() => category ? close() : choose(null)}>
      <Choices options={options} value={list === "priceCurrency" ? currency : draft[list] ?? ""} select={value => {
        const next = { ...data, [list]: value };
        if (category) apply(next);
        else { set(next); choose(null); }
      }} />
    </Sheet>;
  }
  return <Sheet title="Filters" close={close}>
    {facets && <p>{facets.categories.length} {facets.categories.length === 1 ? "commodity" : "commodities"} · {facets.originStates.length} {facets.originStates.length === 1 ? "origin state" : "origin states"}</p>}
    <div className="fields">
      {(["category", "originState"] as const).map(k =>
        <button className="option" key={k} onClick={() => choose(k)}>{draft[k] || names[k]}<Icon name="chevron-down" /></button>)}
      <Input label="Variety" maxLength={100} value={draft.variety ?? ""} onChange={e => set({ ...draft, variety: e.target.value })} />
      <Input label="Order quantity" inputMode="decimal" value={draft.orderQuantity ?? ""} onChange={e => set({ ...draft, orderQuantity: e.target.value })} />
      {priced && <>
        <button className="option currency" onClick={() => choose("priceCurrency")}>Price range · {currency}<Icon name="chevron-down" /></button>
        {min && max && <p className="currency">Market range · {min}–{max}</p>}
        {(["minPrice", "maxPrice"] as const).map(k => <Input key={k} label={k === "minPrice" ? "Minimum" : "Maximum"}
          inputMode="decimal" value={draft[k] ?? ""} onChange={e => set({ ...draft, [k]: e.target.value })} />)}
      </>}
    </div>
    <p>{error || "Quantity checks each minimum in the lot’s own unit. Check listed stock separately."}</p>
    <div className="actions"><button onClick={() => set({ q: filters.q })}>Reset</button>
      <button className="primary" disabled={!!error} onClick={() => apply(data)}>
        {key === count?.key ? "Show " + count.total + (count.total === 1 ? " lot" : " lots") : "Apply filters"}<Icon name="arrow-right" />
      </button>
    </div>
  </Sheet>;
}
