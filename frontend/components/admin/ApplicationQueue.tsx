"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { VerifyQueueRow } from "@/lib/adminApi";
import { useTower } from "@/components/shell/TowerShell";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { Input, Select } from "@/components/ui/Field";
import {
  application,
  filterApplications,
  filterFields,
  ordered,
  orders,
  shortcuts,
  type Application,
  type Filters,
} from "./applications";
import "./applications.css";

type Panel = "filters" | "search" | "sort" | "alerts" | "lanes" | "case" | null;
type Decision = { row: VerifyQueueRow; at: number; outcome: "approved" | "rejected" };
interface Props {
  rows: VerifyQueueRow[] | null;
  active: boolean;
  now: number;
  decisions: Decision[];
  error: string | null;
  onRetry: () => void;
  onOpen: (row: VerifyQueueRow) => void;
}

function Emblem({ item }: { item: Application }) {
  return (
    <span aria-hidden className="ct-emblem" data-role={item.role}>
      <Icon size={23} name={item.role === "Buyer" ? "building" : item.role === "Seller" ? "grain" : "relay"} />
    </span>
  );
}
function Country({ item }: { item: Application }) {
  return (
    <span className="ct-country" title={item.country}>
      <i aria-hidden data-country={item.country} />
      {item.country}
    </span>
  );
}
function Target({ item }: { item: Application }) {
  return (
    <span className="ct-target" data-deadline={item.deadline}>
      <Icon name="clock" size={14} />
      {item.target}
    </span>
  );
}
function Status({ item, decision }: { item: Application; decision?: Decision }) {
  const text = decision ? (decision.outcome === "approved" ? "Approved" : "Rejected") : item.kind;
  return (
    <span className="ct-status" data-kind={text}>
      {text}
    </span>
  );
}
function Arrows({
  index,
  total,
  move,
  label,
}: {
  index: number;
  total: number;
  move: (step: number) => void;
  label: string;
}) {
  return (
    <>
      <button className="ct-icon" disabled={index <= 0} aria-label={"Previous " + label} onClick={() => move(-1)}>
        <Icon name="chevron-left" />
      </button>
      <button className="ct-icon" disabled={index + 1 >= total} aria-label={"Next " + label} onClick={() => move(1)}>
        <Icon name="chevron-right" />
      </button>
    </>
  );
}

function CasePreview({
  item,
  decision,
  index,
  total,
  move,
  open,
}: {
  item: Application;
  decision?: Decision;
  index: number;
  total: number;
  move: (step: number) => void;
  open: () => void;
}) {
  const files = item.row.docs.length;
  return (
    <section className="ct-preview" aria-label="Selected application">
      <div className="ct-casebar">
        <span>
          Case preview{" "}
          <small>
            {index + 1} of {total}
          </small>
        </span>
        <Arrows label="case" index={index} total={total} move={move} />
      </div>
      <div className="ct-casebody" key={item.row.userId} aria-live="polite">
        <div className="ct-identity">
          <Emblem item={item} />
          <div>
            <h2 title={item.name}>{item.name}</h2>
            <small>{item.ref}</small>
          </div>
        </div>
        <dl>
          <div>
            <dt>{decision ? "Decision" : "Review type"}</dt>
            <dd>
              <Status item={item} decision={decision} />
            </dd>
          </div>
          <div>
            <dt>Country</dt>
            <dd>
              <Country item={item} />
            </dd>
          </div>
          <div>
            <dt>Trade role</dt>
            <dd>{item.role}</dd>
          </div>
          {!decision && (
            <div>
              <dt>24h target</dt>
              <dd>
                <Target item={item} />
              </dd>
            </div>
          )}
          <div>
            <dt>Documents</dt>
            <dd>
              {item.pending} pending of {files}
            </dd>
          </div>
        </dl>
        <p className="ct-note">
          <Icon name="shield" size={16} />
          {decision
            ? "Decided this session."
            : item.row.missingFields.length
              ? "Required information is missing."
              : item.row.reviewKind === "documents"
                ? "Verified business. Check the document update."
                : "Give a reason to open protected details."}
        </p>
      </div>
      <button className="ct-primary" onClick={open}>
        {decision ? "View decision" : "Open review"} <Icon name="arrow-right" />
      </button>
    </section>
  );
}

const splitQuery = "(min-width: 980px) and (min-height: 536px)";
export function ApplicationQueue({ rows, active, decisions, now, error, onOpen, onRetry }: Props) {
  const { tools, can, setSubmissionCount } = useTower();
  const [panel, setPanel] = useState<Panel>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [draft, setDraft] = useState<Filters>({});
  const [clearSearch, setClearSearch] = useState(false);
  const [order, setOrder] = useState<string>(orders[0]);
  const [picked, setPicked] = useState<VerifyQueueRow | null>(null);
  const [history, setHistory] = useState(false);
  const [pageSize, setPageSize] = useState(5);
  const [split, setSplit] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setPanel(null), []);
  const applications = useMemo(() => (rows ?? []).map((row) => application(row, now)), [rows, now]);
  const archive = useMemo(() => decisions.map((d) => application(d.row, now)), [decisions, now]);
  const list = history ? archive : applications;
  const results = useMemo(
    () => ordered(filterApplications(list, filters, query), order),
    [list, filters, query, order],
  );
  const index = Math.max(
    0,
    results.findIndex((x) => x.row === picked),
  );
  const item = results[index];
  const page = Math.floor(index / pageSize);
  const start = page * pageSize;
  const pages = Math.ceil(results.length / pageSize);
  const visible = results.slice(start, start + pageSize);
  const options = filterFields(list);
  const count = Object.values(filters).filter(Boolean).length + Number(!!query);
  const matching = filterApplications(list, draft, clearSearch ? "" : query).length;
  const decision = (entry: Application) => (history ? decisions.find((d) => d.row === entry.row) : undefined);

  const caseKey = (entry: Application) => entry.row.userId + "-" + (decision(entry)?.at ?? "pending");

  useEffect(() => {
    setSubmissionCount(rows?.filter((r) => r.reviewKind !== "documents").length ?? null);
    return () => setSubmissionCount(null);
  }, [rows, setSubmissionCount]);
  useEffect(() => {
    const media = window.matchMedia(splitQuery);
    function sync() {
      setSplit(media.matches);
      if (media.matches) setPanel((p) => (p === "case" ? null : p));
    }
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const el = area.current;
    if (!active || !el) return;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.contentRect.height;
      if (!height) return;
      const minimum =
        window.innerWidth < 800 ? (window.innerHeight <= 600 ? 60 : 73) : window.innerHeight < 536 ? 48 : 63;
      setPageSize(Math.max(1, Math.min(12, Math.floor(height / minimum))));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);
  const move = useCallback(
    (delta: number) => {
      const target = results[index + delta];
      if (target) setPicked(target.row);
    },
    [index, results],
  );
  useEffect(() => {
    if (!active) return;
    function keyboard(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !panel &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        setPanel("search");
        return;
      }
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (!split && panel !== "case") ||
        (panel && panel !== "case") ||
        (!panel && document.querySelector('[role="dialog"]'))
      )
        return;
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        move(1);
      }
      if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        move(-1);
      }
    }
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [active, panel, split, move]);
  function apply(next: Filters, resetSearch = false) {
    setFilters(next);
    setPicked(null);
    if (resetSearch) setQuery("");
    close();
  }
  function pick(entry: Application) {
    setPicked(entry.row);
    setPanel(window.matchMedia(splitQuery).matches ? null : "case");
  }
  const preview = item && (
    <CasePreview
      item={item}
      index={index}
      total={results.length}
      decision={decision(item)}
      move={move}
      open={() => {
        close();
        onOpen(item.row);
      }}
    />
  );
  const alerts = applications.filter((r) => r.deadline === "Overdue" || r.kind === "Doc update");
  const titles = {
    filters: "Filter applications",
    sort: "Sort by",
    case: "Application summary",
    search: "Search applications",
    lanes: "Review queues",
    alerts: "Review alerts",
  };
  if (!active) return null;
  return (
    <div className="ct-queue">
      {tools &&
        createPortal(
          <>
            <button className="ct-search" aria-keyshortcuts="Meta+k Control+k" onClick={() => setPanel("search")}>
              <Icon name="search" />
              <span aria-hidden="true">Search</span>
              <strong className="sr-only">Search applications</strong>
              <kbd aria-hidden="true">⌘ K</kbd>
            </button>
            <button
              className="ct-bell ct-icon"
              aria-label="Review alerts"
              data-unread={alerts.length > 0}
              onClick={() => setPanel("alerts")}
            >
              <Icon name="bell" />
            </button>
          </>,
          tools,
        )}
      <div className="ct-heading">
        <h1>{history ? "Session decisions" : "Business applications"}</h1>
        <button className="ct-lanes" aria-label="Business reviews, switch review queue" onClick={() => setPanel("lanes")}>
          <Icon name="list" />
          <span>Business reviews</span>
          <Icon name="chevron-down" size={14} />
        </button>
      </div>
      <div className="ct-controls">
        {history ? (
          <button
            className="ct-secondary"
            onClick={() => {
              setHistory(false);
              apply({}, true);
            }}
          >
            <Icon name="arrow-left" />
            Queue
          </button>
        ) : (
          <div role="group" aria-label="Quick filters" className="ct-tabs">
            {shortcuts.map(({ filter, name }) => (
              <button
                key={name}
                aria-pressed={JSON.stringify(filters) === JSON.stringify(filter)}
                onClick={() => apply(filter)}
              >
                {name}
                <em>{filterApplications(list, filter, query).length}</em>
              </button>
            ))}
          </div>
        )}
        <div className="ct-buttons">
          <button className="ct-secondary" aria-label={`Sort applications, ${order}`} onClick={() => setPanel("sort")}>
            <Icon name="sort" />
            <span>{order}</span>
          </button>
          {!history && (
            <button
              className="ct-primary"
              aria-label="Filters"
              onClick={() => {
                setDraft(filters);
                setClearSearch(false);
                setPanel("filters");
              }}
            >
              <Icon name="filter" />
              <span>Filters</span>
              {count > 0 && <em>{count}</em>}
            </button>
          )}
        </div>
      </div>
      {count > 0 && (
        <div className="ct-filters">
          <span title={[query, ...Object.values(filters)].filter(Boolean).join(" · ")}>
            {[query, ...Object.values(filters)].filter(Boolean).join(" · ")}
          </span>
          <button onClick={() => apply({}, true)}>
            Clear <Icon name="close" size={14} />
          </button>
        </div>
      )}
      <div className="ct-content">
        <section className="ct-list" aria-label="Business application queue">
          <div className="ct-cols" aria-hidden>
            <span>Business</span>
            <span>Country</span>
            <span>Trade role</span>
            <span>Status</span>
            <span>Files</span>
            <span>{history ? "Decision" : "24h target"}</span>
            <span />
          </div>
          <div className="ct-rows" ref={area}>
            {error ? (
              <div className="ct-message" role="alert">
                {error}
                <button className="ct-secondary" onClick={onRetry}>
                  Try again
                </button>
              </div>
            ) : !rows ? (
              <div className="ct-message" role="status">
                Loading applications…
              </div>
            ) : !item ? (
              <div className="ct-message" role="status">
                {count ? "No matches" : history ? "No decisions this session" : "Queue is clear"}
                {!count && !history && (
                  <div className="op-tools justify-center">
                    {can("catalog.view") && (
                      <Link className="ct-secondary" href="/admin/kyb-types">Document requirements</Link>
                    )}
                    {can("users.view") && (
                      <Link className="ct-secondary" href="/admin/users?status=verified">Verified accounts</Link>
                    )}
                  </div>
                )}
                <button
                  className="ct-secondary"
                  onClick={() => (count ? apply({}, true) : history ? setHistory(false) : onRetry())}
                >
                  {count ? "Clear filters" : history ? "Back to queue" : "Refresh"}
                </button>
              </div>
            ) : (
              visible.map((r) => (
                <button className="ct-row" key={caseKey(r)} aria-pressed={item === r} onClick={() => pick(r)}>
                  <span className="ct-company">
                    <Emblem item={r} />
                    <span>
                      <b title={r.name}>{r.name}</b>
                      <small>
                        {r.ref}
                        <span>
                          {" "}
                          · {r.country} · {r.role}
                        </span>
                      </small>
                    </span>
                  </span>
                  <Country item={r} />
                  <span>{r.role}</span>
                  <span>
                    <Status item={r} decision={decision(r)} />
                  </span>
                  <span>
                    <Icon name="file" size={15} />
                    {r.row.docs.length}
                  </span>
                  <span>{history ? "Decided" : <Target item={r} />}</span>
                  <Icon name="chevron-right" size={14} />
                </button>
              ))
            )}
          </div>
          <footer>
            <span aria-live="polite">
              {results.length ? start + 1 + "–" + (start + visible.length) + " of " + results.length : "0"}{" "}
              {results.length === 1 ? "business" : "businesses"}
            </span>
            <div>
              <Arrows
                label="page"
                total={pages}
                index={page}
                move={(d) => setPicked(results[start + d * pageSize].row)}
              />
              <b>
                {page + 1} / {pages || 1}
              </b>
            </div>
          </footer>
        </section>
        {split && preview}
      </div>
      <Sheet
        drawer
        className="ct-sheet"
        size={panel === "filters" ? "md" : "sm"}
        open={panel !== null}
        title={panel ? titles[panel] : ""}
        onClose={close}
      >
        {panel === "case" && preview}
        {panel === "filters" && (
          <>
            <div className="ct-fields">
              {options.map(([key, label, values]) => (
                <Select
                  floating
                  key={key}
                  label={label}
                  options={values}
                  placeholder="Any"
                  value={draft[key] ?? ""}
                  onChange={(e) => {
                    const next = { ...draft };
                    if (e.target.value) next[key] = e.target.value;
                    else delete next[key];
                    setDraft(next);
                  }}
                />
              ))}
            </div>
            <div className="ct-apply">
              <button
                className="ct-secondary"
                onClick={() => {
                  setDraft({});
                  setClearSearch(true);
                }}
              >
                Reset all
              </button>
              <button className="ct-primary" onClick={() => apply(draft, clearSearch)}>
                Show {matching} {matching === 1 ? "result" : "results"}
              </button>
            </div>
          </>
        )}
        {panel === "sort" &&
          orders.map((s) => (
            <button
              className="ct-choice"
              key={s}
              onClick={() => {
                setOrder(s);
                setPicked(null);
                close();
              }}
            >
              {s}
              {order === s && <Icon name="check" />}
            </button>
          ))}
        {panel === "search" && (
          <>
            <Input
              type="search"
              aria-label="Search queue"
              placeholder="Business, reference, country…"
              value={query}
              maxLength={80}
              onChange={(e) => {
                setQuery(e.target.value);
                setPicked(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") close();
              }}
            />
            {results.slice(0, 3).map((r) => (
              <button className="ct-choice" key={caseKey(r)} onClick={() => pick(r)}>
                <span>{r.name}</span>
                <Icon name="chevron-right" />
              </button>
            ))}
            <button className="ct-primary ct-show" onClick={close}>
              Show {results.length} {results.length === 1 ? "result" : "results"}
            </button>
          </>
        )}
        {panel === "alerts" &&
          shortcuts.slice(2).map(({ name, filter }) => (
            <button
              key={name}
              className="ct-choice"
              onClick={() => {
                setHistory(false);
                apply(filter, true);
              }}
            >
              {name}
              <span>{filterApplications(applications, filter, "").length}</span>
            </button>
          ))}
        {panel === "lanes" && (
          <>
            <button
              className="ct-choice"
              onClick={() => {
                setHistory(false);
                apply({}, true);
              }}
            >
              Business applications <span>{applications.length}</span>
            </button>
            <button
              className="ct-choice"
              onClick={() => {
                setHistory(true);
                apply({}, true);
              }}
            >
              Decided this session <span>{archive.length}</span>
            </button>
            {can("listings.review") && (
              <Link href="/admin/listings" className="ct-choice">
                Listing reviews
                <Icon name="chevron-right" />
              </Link>
            )}
            <button
              className="ct-choice"
              onClick={() => {
                close();
                onRetry();
              }}
            >
              Refresh queue
              <Icon name="refresh" />
            </button>
          </>
        )}
      </Sheet>
    </div>
  );
}
