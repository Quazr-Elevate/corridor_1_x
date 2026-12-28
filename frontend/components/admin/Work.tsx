"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { Select } from "@/components/ui/Field";

type View = { name: string; body: ReactNode; icon?: IconName; available?: boolean; preserve?: boolean };
export function Work({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="op-work">
      <div className="op-head">
        <h1>{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** Keep the current destination visible even when the other tools are in the picker. */
export function Views({
  views,
  label,
  initial,
  current,
  onChange,
  keep = false,
}: {
  views: View[];
  label: string;
  initial?: string;
  current?: string;
  onChange?: (name: string) => void;
  keep?: boolean;
}) {
  const list = views.filter((v) => v.available !== false);
  // Keep only visited draft tools mounted. Other tools still reload on entry.
  const [retained, retain] = useState<string[]>([]);
  const [chosen, set] = useState(initial ?? "");
  const [menu, show] = useState(false);
  const active = list.find((v) => v.name === (current ?? chosen)) ?? list[0];
  const pane = useRef<HTMLDivElement>(null);
  const select = (s: string) => {
    if (active?.preserve && !retained.includes(active.name)) {
      retain((names) => [...names, active.name]);
    }
    set(s);
    onChange?.(s);
    show(false);
    if (pane.current) pane.current.scrollTop = 0;
  };
  const mounted = list.filter((v) => keep || v === active || (v.preserve && retained.includes(v.name)));
  if (!active) return <p className="op-empty">No tools available for this role.</p>;
  return (
    <div className="op-views">
      {list.length > 1 && (
        <div className="op-switch" data-more={list.length > 5 || undefined} role="group" aria-label={label}>
          <div className="op-links">
            {list.slice(0, 5).map(({ name }) => (
              <button key={name} aria-pressed={name === active.name} onClick={() => select(name)}>
                {name}
              </button>
            ))}
          </div>
          <button className="op-picker" onClick={() => show(true)} aria-label={label + " · " + active.name}>
            <Icon name={active.icon ?? "list"} size={16} />
            <span>{active.name}</span>
            {list.indexOf(active) < 5 && <b className="op-more-label">More tools</b>}
            <Icon name="chevron-down" size={15} />
          </button>
          <Sheet drawer open={menu} onClose={() => show(false)} title={label} className="ct-sheet" size="md">
            <div className="op-options">
              {list.map(({ name, icon }) => (
                <button key={name} className="ct-choice" onClick={() => select(name)}>
                  {icon && <Icon name={icon} size={18} />}
                  {name}
                  {name === active.name && <Icon name="check" />}
                </button>
              ))}
            </div>
          </Sheet>
        </div>
      )}
      <div className="op-pane" ref={pane}>
        {mounted.map((v) => (
          <div key={v.name} hidden={v !== active} className="op-inside">
            <div className="op-slot">{v.body}</div>
            <p className="op-empty">Nothing to display in {v.name.toLowerCase()}.</p>
          </div>
        ))}
      </div>
    </div>
  );
}
export function useCapacity(height = 62) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, set] = useState(5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const h = entries[0].contentRect.height;
      if (!h) return;
      const row = parseFloat(getComputedStyle(el).getPropertyValue("--op-row-height")) || height;
      set(Math.min(40, Math.max(1, Math.floor(h / row))));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [height]);
  return [ref, size] as const;
}

export function Floor({
  start,
  total,
  size,
  move,
  children,
  busy = false,
}: {
  start: number;
  total: number;
  size: number;
  move: (offset: number) => void;
  children?: ReactNode;
  busy?: boolean;
}) {
  return (
    <footer className="op-floor">
      <div>{children}</div>
      <span aria-live="polite">
        {total ? start + 1 + "–" + Math.min(start + size, total) + " of " + total : "0 results"}
      </span>
      <button
        aria-label="Previous page"
        className="ct-icon"
        disabled={busy || !start}
        onClick={() => move(Math.max(0, start - size))}
      >
        <Icon name="chevron-left" size={16} />
      </button>
      <button
        aria-label="Next page"
        className="ct-icon"
        disabled={busy || start + size >= total}
        onClick={() => move(start + size)}
      >
        <Icon name="chevron-right" size={16} />
      </button>
    </footer>
  );
}
export function Find({
  value,
  onChange,
  label = "Search",
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <label className="op-find">
      <Icon name="search" size={16} />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Records<T>({
  items,
  rowHeight = 68,
  onFirst,
  onSelectionLost,
  filter,
  match,
  render,
  empty,
  selected,
  heading,
  tools,
  disabled,
}: {
  items: T[] | null;
  rowHeight?: number;
  onFirst?: (row: T | undefined) => void;
  onSelectionLost?: (first: T | undefined) => void;
  filter?: { label: string; get: (item: T) => string };
  match: (item: T) => string;
  render: (item: T) => ReactNode;
  empty: string;
  selected?: (item: T) => boolean;
  heading?: ReactNode;
  tools?: ReactNode;
  disabled?: boolean;
}) {
  const [ref, size] = useCapacity(rowHeight);
  const [q, setQ] = useState(""),
    [choice, choose] = useState(""),
    [cursor, jump] = useState(0),
    [menu, show] = useState(false);
  const values = filter ? [...new Set((items ?? []).map(filter.get))].filter(Boolean).sort() : [];
  const filtered = (items ?? []).filter(
    (x) => (!choice || filter?.get(x) === choice) && match(x).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const start = Math.floor(Math.min(cursor, Math.max(0, filtered.length - 1)) / size) * size;
  const rows = filtered.slice(start, start + size);
  const first = rows[0];
  useEffect(() => {
    onFirst?.(first);
  }, [first, onFirst]);

  // Never leave a decision for a different page of records in the reader.
  // Wait until the filter sheet closes before fetching a replacement.
  const lost = !!items && !menu && !disabled && !!selected && !rows.some(selected);
  useEffect(() => {
    if (lost) onSelectionLost?.(first);
  }, [lost, first, onSelectionLost]);
  return (
    <section className="op-records" aria-label="Queue">
      {heading}
      <div className="op-body" ref={ref}>
        {!items ? (
          <p role="status" className="op-empty">
            Loading…
          </p>
        ) : rows.length ? (
          <ul>
            {rows.map((x) => (
              <li key={match(x)} data-active={selected?.(x) || undefined}>
                {render(x)}
              </li>
            ))}
          </ul>
        ) : (
          <div className="op-empty" role="status">
            {q || choice ? "No matches" : empty}
            {(q || choice) && (
              <button
                className="ct-secondary"
                onClick={() => {
                  setQ("");
                  choose("");
                  jump(0);
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
      <Floor size={size} total={filtered.length} start={start} move={jump} busy={disabled}>
        <button className="op-filter" disabled={disabled} onClick={() => show(true)}>
          <Icon name="filter" size={16} />
          <span>{[choice, q].filter(Boolean).join(" · ") || "Filters"}</span>
        </button>
        {(q || choice) && (
          <button
            className="ct-icon"
            aria-label="Clear filters"
            onClick={() => {
              setQ("");
              choose("");
              jump(0);
            }}
          >
            <Icon name="close" size={14} />
          </button>
        )}
        {tools}
      </Floor>
      <Sheet drawer open={menu} onClose={() => show(false)} title="Filter queue" className="ct-sheet" size="sm">
        <div className="grid gap-4">
          <Find
            value={q}
            onChange={(s) => {
              setQ(s);
              jump(0);
            }}
          />
          {filter && (
            <Select
              floating
              label={filter.label}
              placeholder="All"
              value={choice}
              options={[{ label: "All", value: "" }, ...values.map((v) => ({ label: v, value: v }))]}
              onChange={(e) => {
                choose(e.target.value);
                jump(0);
              }}
            />
          )}
          <button className="ct-primary" onClick={() => show(false)}>
            Show {filtered.length} {filtered.length === 1 ? "result" : "results"}
          </button>
        </div>
      </Sheet>
    </section>
  );
}

/** A failed queue request is never evidence of an empty queue. */
export function PanelLoad({ failed, retry }: { failed: boolean; retry: () => void }) {
  return (
    <div className="op-empty" role={failed ? "alert" : "status"}>
      {failed ? (
        <>
          <span>Couldn’t load these records. Check your access and try again.</span>
          <button className="ct-secondary" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        "Loading…"
      )}
    </div>
  );
}
