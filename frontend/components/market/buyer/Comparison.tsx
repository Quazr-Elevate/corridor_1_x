import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { publicApi, type PublicProductList } from "@/lib/publicApi";
import { listed, minimum, origin, price, terms, type Lot } from "./model";
import { Ask, LotPhoto, Pager, Sheet } from "./Controls";

const rows: [string, (lot: Lot) => string][] = [
  ["Indicative price", price], ["Origin", origin], ["Listed quantity", listed], ["Minimum order", minimum],
  ["Packaging", l => l.packaging || "—"], ["Trade terms", terms], ["Grade", l => l.grade || l.variety || "—"],
];

export function PickLot({ first, pick, close }: { first: Lot; pick: (lot: Lot) => void; close: () => void }) {
  const [q, search] = useState("");
  const [offset, go] = useState(0);
  const [result, set] = useState<PublicProductList | null>();
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      publicApi.listProducts({ q, offset, limit: 3 }, controller).then(data => {
        if (!controller.signal.aborted) set(data);
      }).catch(() => { if (!controller.signal.aborted) set(null); });
    }, q ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q, offset, retry]);
  return <Sheet title="Compare with" close={close}>
    <input className="picker" aria-label="Find second lot" placeholder="Search all products" value={q} maxLength={200}
      onChange={e => { set(undefined); search(e.target.value); go(0); }} />
    {result === null ? <button onClick={() => refresh(n => n + 1)}>Retry search</button> : !result ? <p>Searching…</p> :
      <>
        {result.items.map(l => <button className="option" key={l.id} disabled={l.id === first.id} onClick={() => pick(l)}>
          <span>{l.name} · {l.seller.companyCode}</span><small>{listed(l)}</small></button>)}
        {!result.items.some(l => l.id !== first.id) && <p>No other matching lots on this page.</p>}
        <Pager total={result.total} offset={offset} size={3} go={n => { set(undefined); go(n); }} />
      </>}
  </Sheet>;
}

export function Comparison({ first, second, back, leave, start, change }: {
  first: Lot; second: Lot; back: () => void; leave: () => void; change: () => void; start: (lot: Lot) => void;
}) {
  const [focus, set] = useState<number | null>(null);
  const pair = [first, second];
  return <section className="paper cmp">
    <div className="between">
      <button className="round" aria-label="Back to product" onClick={back}><Icon name="arrow-left" /></button>
      <h2>Compare lots</h2>
      <button className="round" aria-label="Back to market" onClick={leave}><Icon name="close" /></button>
    </div>
    <div className="pair">{pair.map((x, i) =>
      <button key={x.id} onClick={i ? change : back} aria-label={i ? "Change second lot" : "Inspect first lot"}>
        <div className="comparePhoto"><LotPhoto lot={x} /></div>
        <span className="pair-name"><b>{x.name}</b>{!!i && <Icon name="chevron-down" size={16} />}</span>
        <small>{x.seller.companyCode}</small>
      </button>)}</div>
    <div className="matrix">{rows.map(([label, value], i) =>
      <button key={label} className={value(first) === value(second) ? "same" : ""} onClick={() => set(i)}>
        <small>{label}</small>{pair.map(l => <b key={l.id}>{value(l)}</b>)}
      </button>)}</div>
    <div className="actions">{pair.map(l => <Ask key={l.id} lot={l} start={start} />)}</div>
    {focus !== null && <Sheet title={rows[focus][0]} close={() => set(null)}>{pair.map(l =>
      <div key={l.id}><small>{l.name} · {l.seller.companyCode}</small><p>{rows[focus][1](l)}</p></div>)}</Sheet>}
  </section>;
}
