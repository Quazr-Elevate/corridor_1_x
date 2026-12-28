"use client";

import { createContext, useContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMe } from "@/lib/useMe";
import { ApiError, api } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { homePath } from "@/components/trader/lens";
import { Logo } from "@/components/ui/Logo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { useToast } from "@/components/ui/Toast";
import { Sheet } from "@/components/market/buyer/Controls";
import { Pager } from "@/components/quotation/Fields";
import { PagedText } from "@/components/review/PagedText";
import { Theme } from "@/components/seller/Navigation";
import { MEDIA, commodityPhoto } from "@/lib/media";
import { requests } from "@/components/buyer/model";
import "./suite.css";

export { Sheet, Pager, PagedText, Icon, HoldButton };
export const photo = (category: string) => (commodityPhoto(category) ?? MEDIA.warehouse).webp[640];
export function errorText(e: unknown) {
  return e instanceof ApiError
    ? e.message
    : "Connection interrupted. Check the latest status before trying again.";
}

// A manual trade refresh also invalidates reads in the visible section.
// Keep components mounted so the buyer's unsent edits survive.
export const TradeRevision = createContext(0);

// Key the read by the resource being shown. A late result can't replace another request.
export function useRead<T>(key: string, read: () => Promise<T>, poll = 0) {
  const revision = useContext(TradeRevision);
  const [value, set] = useState<{ key: string; revision: number; version: number; data?: T; error?: string }>();
  const [version, bump] = useState(0);
  const fn = useRef(read);
  useLayoutEffect(() => {
    fn.current = read;
  });
  const refresh = useCallback(() => bump((n) => n + 1), []);
  useEffect(() => {
    let live = true,
      timer: number | undefined;
    if (!key) return;
    async function run() {
      try {
        const data = await fn.current();
        if (live) set({ key, revision, version, data });
      } catch (e) {
        if (live) set({ key, revision, version, error: errorText(e) });
      }
      if (live && poll) timer = window.setTimeout(tick, poll);
    }
    function tick() {
      if (!document.hidden) void run();
      else timer = window.setTimeout(tick, poll);
    }
    void run();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, version, revision, poll]);
  return {
    version,
    pending: value?.key !== key || value.revision !== revision || value.version !== version,
    data: value?.key === key ? value.data : undefined,
    error: value?.key === key ? value.error : undefined,
    refresh,
  };
}

export function useAction() {
  const lock = useRef(false),
    [busy, setBusy] = useState(false),
    toast = useToast();
  async function run(action: () => Promise<void>, success?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      if (success) toast(success, "verified");
    } catch (e) {
      toast(errorText(e), "frozen");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}
export function Wait({ error, refresh }: { error?: string; refresh: () => void }) {
  return (
    <div className="bs-empty" role="status">
      {error ? (
        <>
          <p>{error}</p>
          <button className="minor" onClick={refresh}>
            Try again
          </button>
        </>
      ) : (
        <span className="bs-load">Loading…</span>
      )}
    </div>
  );
}
export function Frame({
  title,
  children,
  tools,
  home = false,
}: {
  title: string;
  children: ReactNode;
  tools?: ReactNode;
  home?: boolean;
}) {
  const { me } = useMe(),
    [dark, setDark] = useTraderTheme();
  const link = homePath(me, "buying");
  return (
    <div className="buyer-suite" data-mode={dark ? "dark" : "light"}>
      <header className="bs-header">
        <Logo variant="bare" className="wordmark" href={link} />
        <Link href={home ? link : requests} className="crumb">
          <Icon name="chevron-left" size={16} />
          {home ? "Home" : "Requests"}
        </Link>
        <strong>{title}</strong>
        <div className="tools">
          {tools}
          <Theme dark={dark} toggle={() => setDark(!dark)} />
        </div>
      </header>
      {children}
    </div>
  );
}

export function Hero({
  src,
  eyebrow,
  title,
  sub,
  motion,
}: {
  motion?: ReactNode;
  src: string;
  eyebrow: string;
  title: string;
  sub?: string;
}) {
  return (
    <div
      className="bs-hero"
      style={{ backgroundImage: 'linear-gradient(0deg,#100e07c9,transparent 75%),url("' + src + '")' }}
    >
      {motion}
      <span>{eyebrow}</span>
      <strong>{title}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}
export function useCapacity(rowHeight = 54, max = 7) {
  const [size, resize] = useState(1);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const fit = () => resize(Math.max(1, Math.min(max, Math.floor(node.clientHeight / rowHeight))));
      const obs = new ResizeObserver(fit);
      obs.observe(node);
      fit();
      return () => obs.disconnect();
    },
    [rowHeight, max],
  );
  return { ref, size };
}

function displayValue(value: string | undefined | null) {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))) {
    return new Date(value).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
  }
  return value;
}
export type Pair = [string, string | null | undefined];
export function Facts({ items, edit }: { items: Pair[]; edit?: (i: number) => void }) {
  const [at, set] = useState(0),
    [read, show] = useState<Pair>();
  const { ref, size } = useCapacity(44, 8);
  const pages = Math.ceil(items.length / size),
    page = Math.max(0, Math.min(pages - 1, at));
  return (
    <div className="bs-facts">
      <div className="bs-lines" ref={ref}>
        {items.slice(page * size, (page + 1) * size).map(([k, v], i) => (
          <button className="bs-line" key={k + i} onClick={() => (edit ? edit(i + page * size) : show([k, v]))}>
            <span>{k}</span>
            <b>{displayValue(v)}</b>
            <Icon name={edit ? "pen" : "chevron-right"} size={15} />
          </button>
        ))}
      </div>
      <Pager page={page} count={pages} set={set} />
      {read && (
        <Sheet title={read[0]} close={() => show(undefined)}>
          <PagedText text={read[1] || "—"} label={read[0]} />
        </Sheet>
      )}
    </div>
  );
}
export function Picker({
  title,
  values,
  selected,
  pick,
  close,
  multiple = false,
  search = false,
}: {
  title: string;
  values: readonly string[];
  selected?: readonly string[];
  pick: (v: string) => void;
  close: () => void;
  multiple?: boolean;
  search?: boolean;
}) {
  const [q, Q] = useState(""),
    [n, N] = useState(0);
  const { ref, size } = useCapacity(45, 9);
  const list = values.filter((v) => v.toLowerCase().includes(q.toLowerCase()));
  const count = Math.ceil(list.length / size),
    page = Math.max(0, Math.min(n, count - 1));
  return (
    <Sheet title={title} close={close}>
      {search && (
        <input
          aria-label="Search options"
          placeholder="Search"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            N(0);
          }}
        />
      )}
      <div className="bs-lines" ref={ref}>
        {list.slice(page * size, page * size + size).map((v) => (
          <button
            className="bs-line"
            key={v}
            aria-pressed={selected?.includes(v) ?? false}
            onClick={() => {
              pick(v);
              if (!multiple) close();
            }}
          >
            <b>{v}</b>
            {selected?.includes(v) && <Icon name="check" />}
          </button>
        ))}
        {!list.length && <p>No results</p>}
      </div>
      <Pager page={page} count={count} set={N} />
      {multiple && (
        <button className="primary" onClick={close}>
          Done
        </button>
      )}
    </Sheet>
  );
}
export function Field({
  label,
  value,
  change,
  limit = 100,
  numeric = false,
  type = "text",
  min,
  placeholder,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  limit?: number;
  numeric?: boolean;
  type?: string;
  min?: string;
  placeholder?: string;
}) {
  return (
    <label title={label}>
      <span>{label}</span>
      <input
        placeholder={placeholder}
        aria-label={label}
        type={type}
        min={min}
        maxLength={limit}
        inputMode={numeric ? "decimal" : undefined}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function Pick({
  label,
  value,
  values,
  change,
  search,
}: {
  label: string;
  value: string;
  values: readonly string[];
  change: (v: string) => void;
  search?: boolean;
}) {
  const [open, O] = useState(false);
  return (
    <div className="bs-field">
      <span>{label}</span>
      <button className="bs-choice" aria-label={label + ", " + (value || "Choose")} aria-expanded={open} onClick={() => O(true)}>
        <span>{value || "Choose"}</span>
        <Icon name="chevron-down" size={15} />
      </button>
      {open && (
        <Picker
          title={label}
          values={values}
          selected={[value]}
          pick={change}
          close={() => O(false)}
          search={search}
        />
      )}
    </div>
  );
}
export function Switcher({
  items,
  active,
  go,
}: {
  items: readonly string[];
  active: number;
  go: (n: number) => void;
}) {
  const [open, O] = useState(false);
  return (
    <>
      <button className="bs-kicker" onClick={() => O(true)} aria-expanded={open} aria-haspopup="dialog">
        <b>
          {String(active + 1).padStart(2, "0")} / {items.length}
        </b>
        {items[active]}<span className="sr-only">, change section</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <Picker
          title="Sections"
          values={items}
          selected={[items[active]]}
          pick={(v) => go(items.indexOf(v))}
          close={() => O(false)}
        />
      )}
    </>
  );
}
export function Bar({ names, index, set }: { names: string[]; index: number; set: (n: number) => void }) {
  return (
    <div className="bs-tabs">
      {names.map((n, i) => (
        <button key={n} aria-pressed={index === i} onClick={() => set(i)}>
          {n}
        </button>
      ))}
    </div>
  );
}
export function Notice({ icon = "info", children }: { icon?: IconName; children: ReactNode }) {
  return (
    <div className="bs-note">
      <Icon name={icon} size={17} />
      <span>{children}</span>
    </div>
  );
}
export function Spend({
  action,
  label,
  commit,
  busy,
}: {
  action: "RFQ_POST" | "OFFER_UNLOCK" | "SAMPLE_FEE";
  label: string;
  commit: () => Promise<void>;
  busy: boolean;
}) {
  const wallet = useRead(action, api.getWallet);
  const toast = useToast();
  const w = wallet.data;
  const free = action === "RFQ_POST" && (w?.freeRfqs?.remaining ?? 0) > 0;
  const cost = free ? 0 : w?.prices.find((x) => x.action === action)?.credits;
  if (!w || cost == null)
    return (
      <button className="minor" onClick={wallet.refresh}>
        {wallet.error || w ? "Retry pricing" : "Checking credits…"}
      </button>
    );
  const text = free
    ? "Free · " + ((w.freeRfqs?.remaining ?? 1) - 1) + " left after this"
    : cost + " credits · " + w.balance + " available";
  return (
    <div className="bs-spend">
      <small>{text}</small>
      {w.balance < cost ? (
        <Link className="minor" href="/dashboard/wallet">
          Top up wallet
        </Link>
      ) : (
        <HoldButton
          size="sm"
          loading={busy}
          onCommit={async () => {
            const fresh = await api.getWallet().catch(() => null);
            const stillFree = action === "RFQ_POST" && (fresh?.freeRfqs?.remaining ?? 0) > 0;
            const now = stillFree ? 0 : fresh?.prices.find((x) => x.action === action)?.credits;
            if (!fresh || cost !== now || fresh.balance < cost || free !== stillFree) {
              toast(
                fresh
                  ? "Credits changed. Review the new balance and price."
                  : "Couldn’t confirm the price. Try again.",
                "frozen",
              );
              wallet.refresh();
              return;
            }
            await commit();
          }}
        >
          {label}
        </HoldButton>
      )}
    </div>
  );
}
