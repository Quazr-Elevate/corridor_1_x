"use client";

import { MotionConfig } from "framer-motion";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useMe } from "@/lib/useMe";
import { Icon } from "@/components/ui/Icon";
import type { CatalogFilters } from "@/lib/publicApi";
import { activeFilterCount, filtersFromSearchParams, searchParamsFromFilters } from "@/lib/productFilters";
import { newRequest } from "@/components/buyer/model";
import { listingCode } from "@/components/products/format";
import { MarketHeader } from "./MarketHeader";
import { Comparison, PickLot } from "./Comparison";
import { Filters } from "./Filters";
import { Inspection } from "./Inspection";
import { Request } from "./Request";
import { LotPhoto, Pager } from "./Controls";
import { listed, lotUrl, minimum, price, warning, type Initial, type Lot } from "./model";
import { useCatalogue, useDetail } from "./useCatalogue";
import "@/components/seller/seller.css";
import "./market.css";

function Search({ value, apply }: { value: string; apply: (q: string) => void }) {
  const [input, set] = useState(value);
  const [previous, sync] = useState(value);
  if (previous !== value) {
    sync(value);
    set(value);
  }
  useEffect(() => {
    if (value === input.trim()) return;
    const timer = setTimeout(() => apply(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [value, input, apply]);
  return <>
    <Icon name="search" size={20} />
    <input type="search" placeholder="Search products" aria-label="Search products" maxLength={200}
      value={input} onChange={e => set(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter") apply(input.trim()); }} />
  </>;
}

type View = "list" | "detail" | "compare";
type Modal = "category" | "filters" | "pick" | Lot | null;

export function BuyerMarket({ initial }: { initial: Initial }) {
  const { me, loading } = useMe();
  const viewer = loading ? "" : me ? me.businessId + "/" + me.verification.status : "guest";
  const [dark, setDark] = useTraderTheme();
  const router = useRouter();
  const params = useSearchParams();
  const filters = filtersFromSearchParams(new URLSearchParams(params.toString()));
  if (!loading && me?.verification.status !== "verified") {
    delete filters.minPrice;
    delete filters.maxPrice;
    delete filters.priceCurrency;
  }
  const [screen, show] = useState<View>(initial.id || params.has("lot") ? "detail" : "list");
  const [modal, open] = useState<Modal>(null);
  const [comparison, setComparison] = useState<{ viewer: string; first: string; lot: Lot }>();
  const [selected, select] = useState(initial.id ?? params.get("lot"));
  const [size, setSize] = useState(4);
  const list = useRef<HTMLDivElement>(null);
  const { data, facets, reload, attempt } = useCatalogue(initial, filters, viewer);
  const rows = data?.items ?? [];
  const visible = rows.slice(0, size);
  const current = visible.find(x => x.id === selected) ?? visible[0];
  const id = selected ?? current?.id;
  const other = comparison && comparison.viewer === viewer && comparison.first === id
    ? comparison.lot : undefined;
  function setOther(lot: Lot) {
    if (id && lot.id !== id) setComparison({ viewer, first: id, lot });
  }
  const detail = useDetail(initial, id, viewer, attempt);
  const lot = detail ?? (current?.id === id ? current : undefined);
  const offset = filters.offset ?? 0;
  const count = activeFilterCount({ ...filters, q: undefined });
  const comparing = screen === "compare" && !!other;
  const showList = screen === "list";
  const pageKey = searchParamsFromFilters(filters);
  const error = data === null;
  const empty = !!data && !rows.length;

  const priced = me?.verification.status === "verified";
  const buttons = [
    ["category", filters.category], ["variety", filters.variety], ["originState", filters.originState],
    ["orderQuantity", filters.orderQuantity && "Qty " + filters.orderQuantity],
    ["minPrice", priced && filters.minPrice && "From " + filters.minPrice + " " + (filters.priceCurrency ?? "USD")],
    ["maxPrice", priced && filters.maxPrice && "To " + filters.maxPrice + " " + (filters.priceCurrency ?? "USD")],
  ] as const;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height;
      if (height) setSize(Math.max(2, Math.min(innerWidth <= 900 ? 4 : 6,
        Math.floor(height / (innerHeight < 560 ? 72 : innerWidth <= 900 ? 96 : 101)))));
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    function restore() {
      const id = new URLSearchParams(location.search).get("lot");
      select(id ?? initial.id ?? null);
      show(id || initial.id ? "detail" : "list");
      open(null);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [initial.id]);

  function navigate(f: CatalogFilters, replace = false) {
    const path = "/products" + searchParamsFromFilters(f);
    if (initial.id) { router.push(path); return; }
    if (replace) history.replaceState(null, "", path);
    else history.pushState(null, "", path);
    select(null);
    setComparison(undefined);
    show("list");
    open(null);
  }
  function inspect(x: Lot) {
    const url = new URLSearchParams(pageKey);
    url.set("lot", x.id);
    if (comparing) {
      if (x.id === id) show("detail");
      else setOther(x);
      return;
    }
    if (initial.id) { router.push("/products?" + url); return; }
    const update = () => {
      if (showList) history.pushState(null, "", "/products?" + url);
      else history.replaceState(null, "", "/products?" + url);
      select(x.id);
      show("detail");
    };
    if (document.startViewTransition && matchMedia("(max-width:900px) and (prefers-reduced-motion:no-preference)").matches) {
      document.startViewTransition(() => flushSync(update));
    } else update();
  }
  function search() {
    if (initial.id) return router.push("/products");
    navigate(filters, true);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".finder input")?.focus());
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); search(); }
      if (e.key === "Escape") {
        if (comparing) show("detail");
        else if (!showList) navigate(filters, true);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  function compare() {
    if (other) { show("compare"); return; }
    const alternative = rows.find(x => x.id !== id && x.category === lot?.category);
    if (!alternative) return open("pick");
    setOther(alternative);
    show("compare");
  }
  const back = () => navigate(filters, true);
  function closeComparison() {
    // Closing the matrix is not a new search. Keep the lot, filters and chosen pair.
    if (initial.id) { show("detail"); return; }
    history.replaceState(null, "", "/products" + pageKey);
    select(id ?? null);
    show("list");
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>("[aria-current]")?.focus());
  }
  const create = () => router.push(me ? newRequest : "/login?next=" + encodeURIComponent(newRequest));
  const changePage = (n: number) => navigate({ ...filters, offset: n });
  const header = <MarketHeader key={viewer} returnTo={!showList && lot ? lotUrl(lot) : "/products"} dark={dark} toggle={() => setDark(!dark)} search={search} />;
  return <MotionConfig reducedMotion="user">
    <div className="seller-home market" data-mode={dark ? "dark" : "light"}
      data-screen={screen} data-guest={!me} data-comparing={comparing}>
      {header}
      {!showList && lot && <h1 className="sr-only inspection-title">{lot.name}</h1>}
      <div className="finder">
        <h1>Market</h1>
        <div className="find paper">
          <button className="category" onClick={() => open("category")}>{filters.category || "All categories"}<Icon name="chevron-down" size={16} /></button>
          <Search value={filters.q ?? ""} apply={q => navigate({ ...filters, q, offset: undefined }, true)} />
        </div>
        <button className="tool filters" aria-label="Filters" aria-expanded={modal === "filters"} onClick={() => open("filters")}><Icon name="filter" />
          <span>Filters</span>{count > 0 && <b>{count}</b>}</button>
        <button className="primary new" aria-label="New RFQ" onClick={create} disabled={loading}><Icon name="plus" /><span>New RFQ</span></button>
      </div>
      <div className="stage">
        <section className="paper catalog" aria-busy={data === undefined}>
          <div className="between">
            <h2>Available lots <em aria-live="polite">{data?.total ?? "—"}</em></h2>
            <Pager offset={offset} size={size} go={changePage} total={data?.total ?? 0} />
          </div>
          {count > 0 && <div className="chips">{buttons.map(([k, v]) => v &&
            <button key={k} onClick={() => navigate({ ...filters, offset: undefined, [k]: undefined })}>{v}<Icon name="close" size={13} /></button>)}</div>}
          <div className="lots" ref={list} style={{ "--cap": size } as React.CSSProperties}>
            {visible.map((x, index) => <a key={x.id} className="lot" href={lotUrl(x)}
              aria-current={x.id === id ? "true" : undefined} data-second={comparing && x.id === other?.id}
              style={{ "--photo": "product" + index } as React.CSSProperties}
              onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); inspect(x); } }}>
              <LotPhoto lot={x} />
              <div><b>{x.name}</b><span>{[x.originState || x.originCountry, x.grade || x.variety].filter(Boolean).join(" · ")}</span>
                <small>Min {minimum(x)} · {listed(x)} listed</small></div>
              <div><span className="price">{price(x)}</span><small className="lot-code">{listingCode(x.id)}</small>{warning(x, filters.orderQuantity) && <small className="warning">Check qty</small>}</div>
            </a>)}
            {!visible.length && <div className="empty" role="status">
              {error ? <><h2>Market unavailable</h2><button className="primary" onClick={reload}>Retry</button></>
                : empty ? <><h2>{offset ? "End of results" : "No matching lots"}</h2>
                  <div className="actions"><button onClick={() => navigate({})}>Clear all</button>
                    <button className="primary" onClick={create}>New RFQ</button></div></> : "Loading lots…"}
            </div>}
          </div>
        </section>
        {!lot ? <section className="paper empty nothing" role="status">
          {id && detail === null ? <><h2>Lot unavailable</h2><button onClick={reload}>Retry</button><button onClick={back}>Back to market</button></>
            : empty || error ? <><h2>Looking for a specific product?</h2><button className="primary" onClick={create}>New RFQ</button></>
              : "Loading details…"}
        </section> : comparing && other ? <Comparison first={lot} second={other} back={() => show("detail")} leave={closeComparison} change={() => open("pick")} start={open} />
          : <Inspection key={lot.id} lot={lot} detail={detail} compare={compare} back={back} quantity={filters.orderQuantity}
            retry={reload} start={open} direct={!!initial.id} index={visible.findIndex(x => x.id === lot.id)} />}
      </div>
      {(modal === "filters" || modal === "category") && <Filters {...{ filters, facets }} category={modal === "category"}
        close={() => open(null)} apply={f => navigate(f)} />}
      {modal === "pick" && lot && <PickLot first={lot} close={() => open(null)} pick={x => { setOther(x); show("compare"); open(null); }} />}
      {modal && typeof modal === "object" && me && <Request lot={modal} quantity={filters.orderQuantity} close={() => open(null)} />}
    </div>
  </MotionConfig>;
}
