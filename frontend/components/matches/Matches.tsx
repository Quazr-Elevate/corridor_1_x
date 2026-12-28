import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { api, ApiError, type Me } from "@/lib/api";
import { trade, type RfqSellerView } from "@/lib/trade";
import { useResource } from "@/lib/useResource";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Input } from "@/components/ui/Field";
import { HoldButton } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { LotCover } from "@/components/market/LotPhoto";
import { Deadline, Place, Preview, Sheet } from "./Preview";
import {
  credits,
  end,
  filterMatches,
  findMatch,
  loadMatches,
  quantity,
  sorts,
  tabs,
  type Match,
  type Sort,
  type Tab,
} from "./model";

type Dialog = "search" | "sort" | "preview" | "confirm" | null;
const keys = Object.keys(tabs) as Tab[];

export function Matches({ me }: { me: Me }) {
  const [dark, setDark] = useTraderTheme();
  const toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [dialog, show] = useState<Dialog>(null);
  const [chosen, select] = useState("");
  const [filter, setTab] = useState<Tab>();
  const [sort, order] = useState<Sort>("soon");
  const [due, setDue] = useState(false);
  const [term, search] = useState("");
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const [view, setView] = useState<RfqSellerView>();
  const [review, setReview] = useState<Match>();
  const handledHash = useRef("");
  const [layout, resize] = useState({ limit: 5, mobile: false });
  const list = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const wallet = useResource(api.getWallet);
  const { data, reload, failed, replace } = useResource(loadMatches);
  const balance = wallet.data?.balance;
  const items = data ?? [];
  const tab = filter ?? keys.find((k) => items.some((r) => r.tab === k)) ?? "new";
  const rows = filterMatches(items, tab, term, due, sort, now);
  const index = Math.max(
    0,
    rows.findIndex((r) => r.id === chosen),
  );
  const selected = rows[index];
  const inspected = dialog === "preview" ? rows.find((row) => row.id === chosen) : selected;
  const { limit, mobile } = layout;
  const start = Math.floor(index / limit) * limit;
  const visible = rows.slice(start, start + limit);
  const pages = Math.ceil(rows.length / limit);

  useLayoutEffect(() => {
    const node = list.current!;
    function measure() {
      const mobile = getComputedStyle(node).getPropertyValue("--compact").trim() === "1";
      const h = node.clientHeight;
      const limit = Math.min(10, Math.max(1, Math.floor(h / (h < 240 ? 63 : h < 430 ? 79 : 96))));
      resize((prev) => (prev.limit === limit && prev.mobile === mobile ? prev : { limit, mobile }));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!data) return;
    function focusMatch() {
      const hash = location.hash;
      if (!hash.startsWith("#match-") || !data) return;
      const row = data.find((r) => encodeURIComponent(r.id) === hash.slice(7));
      handledHash.current = hash;
      if (!row) {
        report("This match is no longer available.");
        return;
      }
      select(row.id);
      setTab(row.tab);
      search("");
      setDue(false);
      if (getComputedStyle(list.current!).getPropertyValue("--compact").trim() === "1") show("preview");
    }
    const frame = requestAnimationFrame(() => {
      if (location.hash !== handledHash.current) focusMatch();
    });
    window.addEventListener("hashchange", focusMatch);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", focusMatch);
    };
  }, [data]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  // Refresh the server-owned Missed queue when the nearest open deadline passes.
  const nearest = items.reduce(
    (min, r) => (r.tab === "missed" || end(r) <= now ? min : Math.min(min, end(r))),
    Infinity,
  );
  useEffect(() => {
    if (!Number.isFinite(nearest) || nearest - Date.now() > 2147483000) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
        reload();
      },
      Math.max(0, nearest - Date.now()) + 50,
    );
    return () => clearTimeout(timer);
  }, [nearest, reload]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => report(""), 5500);
    return () => clearTimeout(timer);
  }, [error]);
  function change(k: Tab) {
    setTab(k);
    select("");
    setDue(false);
    search("");
    order("soon");
  }
  function close() {
    show(null);
    setReview(undefined);
  }
  async function open() {
    if (!review || busy) return;
    const r = review;
    setBusy(true);
    try {
      // Check the displayed price again without opening a request on a stale confirmation.
      const fresh = await findMatch(r.id);
      if (!fresh || (fresh.expiresAt && Date.parse(fresh.expiresAt) <= Date.now())) {
        close();
        reload();
        report("This request has closed.");
        return;
      }
      if (!fresh.opened && fresh.openCost !== r.openCost) {
        close();
        reload();
        report("The credit price changed. Review the new price.");
        return;
      }
      const full = await trade.openMatched(r.id);
      setView(full);
      replace(
        (current) =>
          current?.map((item) =>
            item.id === r.id ? { ...item, opened: true, openCost: 0, tab: "ready" as const } : item,
          ) ?? null,
      );
      change("ready");
      select(r.id);
      show(mobile ? "preview" : null);
      setReview(undefined);
    } catch (err) {
      close();
      reload();
      report(
        err instanceof ApiError
          ? err.status === 402
            ? "Insufficient credits. Check your wallet."
            : err.status === 404
              ? "This request is no longer available."
              : "Couldn’t open this request. Try again."
          : "Couldn’t verify the request. Please retry.",
      );
    } finally {
      setBusy(false);
      wallet.reload();
    }
  }
  const preview = inspected && (
    <Preview
      key={inspected.id}
      row={inspected}
      verified={me.verification.status === "verified"}
      now={now}
      balance={balance}
      failed={wallet.failed}
      retry={wallet.reload}
      review={() => {
        setReview(inspected);
        show("confirm");
      }}
      view={view?.id === inspected.id ? view : undefined}
    />
  );
  const openSort = () => show("sort");
  const sortLabel = sorts[sort];
  const failedList = failed && !data;
  const empty = failedList
    ? "Couldn’t load RFQ matches"
    : !data
      ? "Loading RFQ matches…"
      : term || due
        ? "No matching requests"
        : {
            new: "No new matches",
            ready: "No requests ready to quote",
            quoted: "No sent quotations",
            missed: "No missed requests in the last 30 days",
          }[tab];

  return (
    <div className="seller-home rfq" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle }}
        credits={balance ?? null}
        setPanel={(p) => (p === "search" ? show("search") : setPanel(p))}
        alerts={Number(me.verification.status === "rejected")}
      />
      <section className="rfq-body">
        <div className="rfq-heading">
          <h1>RFQ Matches</h1>
          {term && (
            <button className="rfq-chip" onClick={() => search("")}>
              <span>{term}</span>
              <Icon name="close" size={15} />
            </button>
          )}
          <Theme dark={dark} toggle={toggle} />
        </div>
        <div className="rfq-tools">
          <div className="segment rfq-tabs" role="group" aria-label="Match status">
            {keys.map((k) => (
              <button key={k} aria-pressed={tab === k} onClick={() => change(k)}>
                {tab === k && (
                  <motion.i
                    layoutId="rfq-status"
                    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 410, damping: 34 }}
                  />
                )}
                {k === "ready" && mobile ? "Ready" : tabs[k]}
                <b> {data ? items.filter((r) => r.tab === k).length : "–"}</b>
              </button>
            ))}
          </div>
          {tab === "missed" ? (
            <small>Last 30 days</small>
          ) : (
            <>
              <button
                className="rfq-chip rfq-due"
                aria-pressed={due}
                onClick={() => {
                  setDue(!due);
                  select("");
                }}
              >
                <Icon name="clock" size={17} />
                Closing in 24h
              </button>
              <button
                className="rfq-chip sort"
                aria-label={`${sortLabel}, filter and sort matches`}
                aria-pressed={due || sort !== "soon"}
                onClick={openSort}
              >
                <Icon name="filter" size={18} />
                <span>{sortLabel}</span>
              </button>
            </>
          )}
        </div>
        <div className="rfq-work" data-empty={!selected}>
          <section className="paper rfq-list" aria-label="Matched requests">
            <div ref={list} className="rfq-rows">
              {selected ? (
                visible.map((row) => (
                  <button
                    className="rfq-row"
                    key={row.id}
                    aria-pressed={!mobile && selected.id === row.id}
                    onClick={() => {
                      select(row.id);
                      if (mobile) show("preview");
                    }}
                  >
                    <span className="rfq-thumb">
                      {row.category ? (
                        <LotCover category={row.category} sizes="72px" />
                      ) : (
                        <span className="rfq-warehouse" />
                      )}
                    </span>
                    <span className="rfq-label">
                      <b title={row.productName}>{row.productName}</b>
                      <small>
                        {quantity(row)}
                        {row.deliveryCountry && (
                          <>
                            {" "}
                            · <Place code={row.deliveryCountry} />
                          </>
                        )}
                      </small>
                    </span>
                    <Deadline row={row} now={now} />
                    <Icon name="chevron-right" size={16} />
                  </button>
                ))
              ) : (
                <div className="empty" role={failedList ? "alert" : "status"}>
                  <h2>{empty}</h2>
                  {failedList ? (
                    <button className="primary" onClick={reload}>
                      Try again
                    </button>
                  ) : term || due ? (
                    <button className="primary" onClick={() => change(tab)}>
                      Clear filters
                    </button>
                  ) : tab === "new" && data ? (
                    <p>Requests will appear here when the desk matches your listings.</p>
                  ) : null}
                </div>
              )}
            </div>
          </section>
          {!mobile && selected && <aside className="paper">{preview}</aside>}
        </div>
        <footer className="rfq-footer">
          <span aria-live="polite">
            {rows.length ? start + 1 : 0}–{start + visible.length} of {rows.length} matches
          </span>
          <small>
            {tab === "new"
              ? "Preview for free · Pay once to open"
              : tab === "missed"
                ? "Expired without a quotation · Last 30 days"
                : "Reopen at no extra cost"}
          </small>
          <div>
            <button disabled={!start} aria-label="Previous page" onClick={() => select(rows[start - limit].id)}>
              <Icon name="chevron-left" />
            </button>
            {pages ? Math.floor(start / limit) + 1 : 0} / {pages}
            <button
              disabled={start + limit >= rows.length}
              aria-label="Next page"
              onClick={() => select(rows[start + limit].id)}
            >
              <Icon name="chevron-right" />
            </button>
          </div>
        </footer>
      </section>
      {error && (
        <p role="alert" className="stale">
          {error}
        </p>
      )}
      {panel && <SellerPanel {...{ me, panel, setPanel }} wallet={wallet.data} summary={null} alerts={[]} />}
      {dialog === "preview" && (
        <Sheet title="Request preview" close={close}>
          {preview ?? <p className="rfq-content">This request is no longer available.</p>}
        </Sheet>
      )}
      {dialog === "search" && (
        <Sheet title="Search matches" close={close}>
          <form
            className="rfq-content"
            onSubmit={(e) => {
              e.preventDefault();
              search(String(new FormData(e.currentTarget).get("term")).trim());
              select("");
              close();
            }}
          >
            <h2>Search {tabs[tab].toLowerCase()}</h2>
            <Input
              aria-label="Product or destination"
              name="term"
              autoFocus
              placeholder="Product or destination"
              defaultValue={term}
              maxLength={100}
            />
            <button className="primary">Search</button>
          </form>
        </Sheet>
      )}
      {dialog === "sort" && (
        <Sheet title="Filter and sort" close={close}>
          <div className="rfq-content">
            <h2>Filter and sort</h2>
            <button
              className="rfq-option"
              aria-pressed={due}
              onClick={() => {
                setDue(!due);
                select("");
                close();
              }}
            >
              Closing in 24h {due && <Icon name="check" />}
            </button>
            {(Object.keys(sorts) as Sort[]).map((k) => (
              <button
                key={k}
                className="rfq-option"
                aria-pressed={sort === k}
                onClick={() => {
                  order(k);
                  select("");
                  close();
                }}
              >
                {sorts[k]}
                {sort === k && <Icon name="check" />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {dialog === "confirm" && review && (
        <Sheet decision title="Confirm opening" busy={busy} close={close}>
          <div className="rfq-content">
            <h2>Open this RFQ?</h2>
            <p>
              {review.productName} · {quantity(review)}
            </p>
            <div className="rfq-total">
              <b>{credits(balance ?? 0)}</b>
              <Icon name="arrow-right" />
              <b>{credits((balance ?? 0) - review.openCost)}</b>
            </div>
            <p>
              {end(review) <= now
                ? "This request has closed."
                : review.openCost
                  ? "Opening costs " + credits(review.openCost) + ". Reopening is free."
                  : "This request is free to open."}
            </p>
            <HoldButton
              block
              className="rfq-hold"
              loading={busy}
              disabled={end(review) <= now || review.openCost > (balance ?? 0)}
              onCommit={open}
            >
              Hold to open
            </HoldButton>
          </div>
        </Sheet>
      )}
    </div>
  );
}
