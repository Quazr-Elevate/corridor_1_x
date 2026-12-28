"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi, errorMessage, USER_STATUS_LABEL, USER_STATUSES, type UsersListOut } from "@/lib/adminApi";
import { type SegmentOption } from "@/components/ui/Controls";
import { Icon } from "@/components/ui/Icon";
import { Notice } from "@/components/ui/Surface";
import { StatusChip } from "@/components/admin/parts";
import { LastReview } from "@/components/admin/ReviewTrail";
import { fmtAgo, fmtDate, refId } from "@/components/admin/format";

import { Work, Floor, Find, useCapacity } from "@/components/admin/Work";
import { Sheet } from "@/components/ui/Sheet";

type StatusFilter = "all" | (typeof USER_STATUSES)[number];

const STATUS_OPTIONS: ReadonlyArray<SegmentOption<StatusFilter>> = [
  { value: "all", label: "All" },
  ...USER_STATUSES.map((s) => ({ value: s, label: USER_STATUS_LABEL[s] })),
];

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** `?status=` / `?q=` — so tower tiles and charts can deep-link a filter. */
function initialParams(): { status: StatusFilter; q: string } {
  if (typeof window === "undefined") return { status: "all", q: "" };
  const sp = new URLSearchParams(window.location.search);
  const s = sp.get("status");
  return {
    status: s && (USER_STATUSES as readonly string[]).includes(s) ? (s as StatusFilter) : "all",
    q: sp.get("q") ?? "",
  };
}

export default function DirectoryPage() {
  const [ref, limit] = useCapacity(70);
  const [menu, show] = useState(false);
  const [initial] = useState(initialParams);
  const [q, setQ] = useState(initial.q);
  const query = useDebounced(q.trim());
  const [status, setStatus] = useState<StatusFilter>(initial.status);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<UsersListOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  // New filter → back to the first page.
  useEffect(() => setOffset(0), [query, status, limit]);

  // Keep the address in step with the filter (shareable, survives reload).
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (status === "all") sp.delete("status");
    else sp.set("status", status);
    if (query) sp.set("q", query);
    else sp.delete("q");
    const qs = sp.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [status, query]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    adminApi
      .users({ q: query || undefined, status: status === "all" ? undefined : status, limit, offset })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setErr(null);
      })
      .catch((e) => !cancelled && setErr(errorMessage(e, "Couldn't load the directory.")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [query, status, offset, nonce, limit]);

  const total = data?.total ?? 0;
  const items = data?.items ?? [];
  const filtered = query !== "" || status !== "all";

  return (
    <Work
      title="Account directory"
      actions={
        <button className="ct-secondary" onClick={() => setNonce((v) => v + 1)}>
          <Icon name="refresh" size={16} />
          Refresh
        </button>
      }
    >
      <section className="op-records op-directory" aria-label="Accounts">
        <div className="op-dir-top">
          <Find label="Company, email or code" value={q} onChange={setQ} />
        </div>
        <div className="op-dir-columns">
          <span>Business</span>
          <span>Status</span>
          <span>Last review</span>
          <span>Joined</span>
          <span />
        </div>
        <div className="op-body" ref={ref}>
          {err ? (
            <Notice tone="frozen">{err}</Notice>
          ) : loading ? (
            <p className="op-empty" role="status">
              Loading accounts…
            </p>
          ) : items.length === 0 ? (
            <p className="op-empty">{filtered ? "No matching accounts" : "No accounts yet"}</p>
          ) : (
            <ul>
              {items.map((u) => (
                <li key={u.userId}>
                  <Link className="op-line" href={"/admin/users/" + u.userId}>
                    <span className="op-dir-id">
                      <i className="op-glyph">
                        <Icon name="building" size={19} />
                      </i>
                      <span className="op-gap">
                        <b>{u.businessName || "No business name"}</b>
                        <small title={u.userId}>
                          {refId("USR", u.userId)}{u.companyCode && " · " + u.companyCode}
                        </small>
                        <small title={u.email}>{u.email}</small>
                      </span>
                    </span>
                    <span>
                      <StatusChip status={u.status} className="h-6 px-2 text-xs" />
                    </span>
                    <span>
                      <LastReview event={u.lastReview} />
                    </span>
                    <span>
                      <span>Joined {fmtDate(u.createdAt)}</span>
                      <small className="op-relative">{fmtAgo(u.createdAt)}</small>
                      <small>{u.emailVerified ? "Email confirmed" : "Email unconfirmed"}</small>
                    </span>
                    <Icon name="chevron-right" size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Floor start={offset} total={total} size={limit} move={setOffset} busy={loading}>
          <button className="op-filter" onClick={() => show(true)}>
            <Icon name="filter" size={16} />
            <span>{status === "all" ? "Status" : USER_STATUS_LABEL[status]}</span>
          </button>
          {filtered && (
            <button
              aria-label="Clear filters"
              className="ct-icon"
              onClick={() => {
                setQ("");
                setStatus("all");
              }}
            >
              <Icon name="close" size={15} />
            </button>
          )}
        </Floor>
      </section>
      <Sheet drawer title="Account status" open={menu} onClose={() => show(false)} className="ct-sheet" size="sm">
        {STATUS_OPTIONS.map((o) => (
          <button
            key={o.value}
            className="ct-choice"
            onClick={() => {
              setStatus(o.value);
              show(false);
            }}
          >
            {o.label}
            {status === o.value && <Icon name="check" />}
          </button>
        ))}
      </Sheet>
    </Work>
  );
}
