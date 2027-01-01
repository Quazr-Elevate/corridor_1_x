import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { api, type Me, type ProductRead as Lot } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Navigation, Theme, Glyph } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { useResource } from "@/lib/useResource";
import { Icon } from "@/components/ui/Icon";
import { Details, ListingRow } from "./Details";
import { Pager } from "./Changes";
import { Find, ProductSheet, type Sheet } from "./Sheets";
import { filters, matching, matches, initial, type Query, type Tab, type View } from "./model";

const desktop: Tab[] = ["all", "published", "draft", "under_review", "attention", "paused"];
const mobile: Tab[] = ["all", "published", "attention"];
const create = (
  <Link className="cta" href="/dashboard/products/new">
    <Icon name="plus" />
    New listing
  </Link>
);

// Derive the page from a selected product so resizing keeps it in view.
function Catalogue({
  items,
  query,
  apply,
  show,
}: {
  items: Lot[];
  query: Query;
  apply: (q: Query) => void;
  show: (s: Sheet) => void;
}) {
  const reduced = useReducedMotion();
  const rows = useRef<HTMLDivElement>(null);
  const [{ limit, compact }, resize] = useState({ limit: 5, compact: false });
  const [id, select] = useState("");
  useLayoutEffect(() => {
    const node = rows.current!;
    function measure() {
      const h = node.clientHeight;
      const compact = getComputedStyle(node).getPropertyValue("--mobile").trim() === "1";
      const height = compact ? (h < 310 ? 66 : 79) : h < 380 ? 50 : 56;
      const limit = Math.max(1, Math.min(compact ? 7 : 14, Math.floor((h + 3) / height)));
      resize((prev) => (prev.limit === limit && prev.compact === compact ? prev : { limit, compact }));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const filtered = matching(items, query);
  const visible = filtered.filter((p) => matches(p, query.tab));
  const index = Math.max(
    0,
    visible.findIndex((p) => p.id === id),
  );
  const page = Math.floor(index / limit),
    start = page * limit;
  const selected = visible[index];
  const tabs = compact ? mobile : desktop;
  const extra = !tabs.includes(query.tab);
  const active = query.category || query.term || query.sort !== "recent" || extra;
  function choose(next: Query) {
    select("");
    apply(next);
  }
  const thumb = (
    <motion.i
      aria-hidden="true"
      layoutId="listing-filter"
      transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 410, damping: 34 }}
    />
  );
  return (
    <>
      <section className="panel catalog" aria-label="Product listings">
        <div id="tabs" role="group" aria-label="Filter listings">
          {tabs.map((key) => (
            <button key={key} aria-pressed={query.tab === key} onClick={() => choose({ ...query, tab: key })}>
              {query.tab === key && thumb}
              {compact && key === "attention" ? "Attention" : filters[key]}
              <span>{filtered.filter((p) => matches(p, key)).length}</span>
            </button>
          ))}
          {compact && (
            <button aria-pressed={extra} onClick={() => show({ view: "filters" })}>
              {extra && thumb}
              {extra
                ? ({ pending: "Edits", rejected: "Rejected" } as Partial<Record<Tab, string>>)[query.tab] ||
                  filters[query.tab]
                : "More"}
              <Icon name="chevron-down" />
            </button>
          )}
        </div>
        <div id="columns">
          <span>Product</span>
          <span>Price</span>
          <span>Available</span>
          <span>Status</span>
        </div>
        <div id="rows" ref={rows} style={{ "--total": limit } as CSSProperties}>
          {visible.slice(start, start + limit).map((lot) => (
            <ListingRow
              key={lot.id}
              lot={lot}
              selected={lot === selected}
              pick={() => {
                select(lot.id);
                if (compact || lot === selected) show({ view: "details", lot });
              }}
            />
          ))}
          {!selected && (
            <div className="noResults">
              <h2>No matching listings</h2>
              <button className="minor" onClick={() => choose(initial)}>
                Clear filters
              </button>
            </div>
          )}
        </div>
        <footer id="foot">
          {active ? (
            <button className="views" onClick={() => choose(initial)}>
              Clear filters
            </button>
          ) : (
            <span>
              {selected ? start + 1 : 0}–{Math.min(start + limit, visible.length)} of {visible.length}
            </span>
          )}
          <Pager
            page={page}
            total={Math.max(1, Math.ceil(visible.length / limit))}
            go={(n) => select(visible[n * limit].id)}
          />
        </footer>
      </section>
      <aside className="panel" id="detail" aria-label="Selected listing">
        {selected ? (
          <Details key={selected.id} lot={selected} open={(view) => show({ view, lot: selected })} />
        ) : (
          <p className="noResults">Select a listing to see its details.</p>
        )}
      </aside>
    </>
  );
}

export function Listings({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [sheet, show] = useState<Sheet | null>(null);
  const [query, filter] = useState(initial);
  const [toast, notify] = useState("");
  const { data: wallet } = useResource(api.getWallet);
  const { data: items, reload, failed, replace } = useResource(api.listProducts);
  const company = me.business.legalName || me.businessName || me.companyCode || "My business";
  const verified = me.verification.status === "verified";
  const empty = items?.length === 0;
  const close = () => show(null);
  const search = () => show({ view: "search" });
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  function changed(next: Lot | void, text: string) {
    if (!sheet || !("lot" in sheet)) return;
    replace(
      (current) => current?.flatMap((item) => (item.id === sheet.lot.id ? (next ? [next] : []) : [item])) ?? null,
    );
    close();
    notify(text);
    reload();
  }
  return (
    <div className="seller-home my-listings" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle }}
        setPanel={(key) => (key === "search" ? search() : setPanel(key))}
        alerts={Number(me.verification.status === "rejected")}
        credits={wallet?.balance ?? null}
      />
      <div className={"listing-body" + (empty ? " vacant" : "")} data-mode={dark ? "dark" : "light"}>
        <div id="heading">
          <h1>My Listings</h1>
          <Link id="company" href="/dashboard/business">
            <span>{company}</span>
            {verified && <Icon name="check" label="Verified" />}
          </Link>
          <div className="tools">
            {!!items?.length && (
              <>
                <button className={"find" + (query.term ? " on" : "")} onClick={search}>
                  <Icon name="search" />
                  <span>{query.term || "Search listings"}</span>
                </button>
                <button
                  aria-label={`${query.category || "Filters"}, filter and sort listings`}
                  className={"minor" + (query.category || query.sort !== "recent" ? " on" : "")}
                  onClick={() => show({ view: "filters" })}
                >
                  <Icon name="filter" />
                  <span>{query.category || "Filters"}</span>
                </button>
                {create}
              </>
            )}
          </div>
          <Theme dark={dark} toggle={toggle} />
        </div>
        {!verified && (
          <Link className="verify" href="/dashboard/business">
            {me.verification.status === "rejected"
              ? "Verification needs changes"
              : me.verification.status === "pending_verification"
                ? "Company in review · Drafts only"
                : "Verify your business to submit listings"}
            <Icon name="chevron-right" />
          </Link>
        )}
        <div id="surface" aria-busy={!items && !failed}>
          {failed ? (
            <div className="noResults">
              <p role="alert">Couldn’t load your listings.</p>
              <button className="minor" onClick={reload}>
                Try again
              </button>
            </div>
          ) : !items ? (
            <p className="noResults" role="status">
              Loading listings…
            </p>
          ) : empty ? (
            <section className="warehousePanel panel">
              <div className="warehouse" />
              <div className="welcome">
                <div className="kicker">
                  <Glyph name="box" />
                  <span>{company}</span>
                </div>
                <h2>List your first product</h2>
                <p>
                  Start with a product name and category. You can finish the draft and submit it for review later.
                </p>
                {create}
              </div>
            </section>
          ) : (
            <Catalogue items={items} query={query} apply={filter} show={show} />
          )}
        </div>
        {sheet &&
          ("lot" in sheet ? (
            <ProductSheet
              lot={sheet.lot}
              view={sheet.view}
              open={(view: View) => show({ view, lot: sheet.lot })}
              close={close}
              changed={changed}
            />
          ) : (
            <Find
              items={items ?? []}
              query={query}
              apply={(q) => {
                filter(q);
                close();
              }}
              close={close}
              search={sheet.view === "search"}
            />
          ))}
        <div id="notice" className={toast ? "show" : ""} role="status">
          {toast}
        </div>
      </div>
      {panel && <SellerPanel {...{ me, panel, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
