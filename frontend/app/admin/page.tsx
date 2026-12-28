"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  adminApi,
  errorMessage,
  type DashboardStats,
  type PendingDocRow,
  type SecurityAlert,
  type StuckUser,
  type TimelinePoint,
  type VerifyQueueRow,
} from "@/lib/adminApi";
import { useTower } from "@/components/shell/TowerShell";
import { Work, Views } from "@/components/admin/Work";
import { RetentionHistory } from "@/components/admin/Settings";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Icon, type IconName } from "@/components/ui/Icon";
import { EmptyState, Notice } from "@/components/ui/Surface";
import { SignupChart } from "@/components/admin/SignupChart";
import { AttentionRow, type StationBar } from "@/components/admin/tower";
import { dueState, fmtAgo, refId } from "@/components/admin/format";
import { CompliancePanel } from "@/components/admin/Compliance";

/** Queue rows are fetched only to know what is past its 24h target. */
interface Queues {
  kyb: VerifyQueueRow[] | null;
  docs: PendingDocRow[] | null;
}

export default function TowerHomePage() {
  const { can, refreshStats } = useTower();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [timeline, setTimeline] = useState<TimelinePoint[] | null>(null);
  const [stuck, setStuck] = useState<StuckUser[] | null>(null);
  const [queues, setQueues] = useState<Queues>({ kyb: null, docs: null });
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);

  const load = useCallback(async () => {
    setRefreshing(true);
    // Queue detail only sharpens the counts — never block the tower on it.
    const extras = !can("kyb.review")
      ? null
      : Promise.allSettled([adminApi.verifyQueue(), adminApi.pendingDocs()]).then(([k, d]) =>
          setQueues({
            kyb: k.status === "fulfilled" ? k.value : null,
            docs: d.status === "fulfilled" ? d.value : null,
          }),
        );
    try {
      const [s, t, k] = await Promise.allSettled([
        adminApi.stats(),
        adminApi.timeline(30),
        can("users.view") ? adminApi.stuck(10) : Promise.resolve([]),
      ]);
      // A chart outage must not hide the queues or present missing counts as zero.
      setTimeline(t.status === "fulfilled" ? t.value : null);
      setStuck(k.status === "fulfilled" ? k.value : null);
      if (s.status === "fulfilled") {
        setStats(s.value);
        setErr(null);
      } else {
        setStats(null);
        setErr(errorMessage(s.reason, "Totals unavailable. Refresh to retry."));
      }
    } catch (e) {
      setErr(errorMessage(e, "Couldn't load the tower."));
    } finally {
      await extras;
      setRefreshing(false);
    }
  }, [can]);

  useEffect(() => {
    void load();
  }, [load]);

  // B7 — `now` must tick: the overdue partition is derived from
  // `Date.now()`, so freezing it at mount leaves the operator looking at
  // "on target" rows that are actually past their 24h deadline. 30s is
  // enough to catch the deadline crossing within the operator's natural
  // scanning rhythm without churning renders.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const overdueKyb = useMemo(
    () => (queues.kyb ?? []).filter((r) => dueState(r.submittedAt ?? r.createdAt, now).over),
    [queues.kyb, now],
  );
  const overdueDocs = useMemo(
    () => (queues.docs ?? []).filter((r) => dueState(r.doc.uploadedAt, now).over),
    [queues.docs, now],
  );
  const queuesKnown = queues.kyb !== null && queues.docs !== null;

  const [totalsOpen, showTotals] = useState(false);
  const overdue = queuesKnown ? overdueKyb.length + overdueDocs.length : null;
  const workload = stats ? stats.pendingVerificationBusinesses + stats.pendingDocs : null;
  const updates = queues.kyb?.filter((r) => r.reviewKind === "documents").length ?? 0;
  const queueSummary = queues.kyb
    ? `${queues.kyb.length - updates} submissions · ${updates} updates`
    : "Submissions & document updates";
  const totals = [
    ["Accounts", stats?.totalUsers],
    ["Listings", stats?.totalListings],
    ["RFQs", stats?.totalDeskRequests],
    ["Drafts over 24h", stats?.stuckSignups],
    ["Pending submissions", stats?.pendingVerificationBusinesses],
    ["Pending documents", stats?.pendingDocs],
  ] as const;
  const today = new Date();
  const dateLabel = today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const stations: StationBar[] = stats
    ? [
        { key: "draft", label: "Draft", count: stats.draftBusinesses, href: "/admin/users?status=draft" },
        {
          key: "pending_verification",
          label: "In review",
          count: stats.pendingVerificationBusinesses,
          href: "/admin/users?status=pending_verification",
        },
        { key: "verified", label: "Verified", count: stats.verifiedBusinesses, href: "/admin/users?status=verified" },
        {
          key: "rejected",
          label: "Rejected",
          count: stats.rejectedBusinesses,
          href: "/admin/users?status=rejected",
          muted: true,
        },
      ]
    : [];

  const [days, range] = useState(7);
  const trend = timeline?.slice(-days) ?? [];
  const all: [boolean, string, IconName, string, string, number | undefined][] = [
    [
      can("kyb.review"),
      "/admin/verify",
      "passport",
      "Business applications",
      queueSummary,
      queues.kyb?.length ?? stats?.pendingVerificationBusinesses,
    ],
    [
      can("listings.review"),
      "/admin/listings",
      "sack",
      "Listing reviews",
      "New products & changes",
      stats?.listingsToReview,
    ],
    [
      can("rfqs.triage"),
      "/admin/rfqs",
      "match",
      "RFQ matching",
      "Requests waiting for the desk",
      stats?.deskRequestsWaiting,
    ],
    [
      can("releases.view"),
      "/admin/finance",
      "vault",
      can("finance.view") ? "Finance" : "Release approvals",
      can("finance.view") ? "Releases, payouts & reconciliation" : "Escrow & documents",
      undefined,
    ],
    [can("execution.view"), "/admin/execution", "ship", "Trade execution", "Track a deal by code", undefined],
    [can("users.view"), "/admin/users", "users", "Account directory", "User accounts", stats?.totalUsers],
  ];
  const links = all.filter(([allowed]) => allowed);
  const home = (
    <div className="op-dashboard">
      <section className="op-paper op-queues">
        <div className="op-between">
          <h2>Work queues</h2>
          <button className="op-link op-totals-trigger" onClick={() => showTotals(true)}>
            {overdue ? <span>{overdue} overdue</span> : null}
            Totals <Icon name="chevron-right" size={14} />
          </button>
        </div>
        {links.slice(0, 4).map(([, href, icon, name, sub, count]) => (
          <Link className="op-line" key={href} href={href}>
            <i className="op-glyph">
              <Icon name={icon} />
            </i>
            <span className="op-gap">
              <b>{name}</b>
              <small className={href === "/admin/verify" ? "op-review-breakdown" : undefined}>{sub}</small>
            </span>
            {count != null && <strong>{count}</strong>}
            <Icon name="chevron-right" size={16} />
          </Link>
        ))}
      </section>
      <section className="op-paper op-trend">
        <div className="op-between">
          <h2>New accounts</h2>
          <button className="op-link" onClick={() => range(days === 7 ? 30 : 7)}>
            {days} days <Icon name="relay" size={14} />
          </button>
        </div>
        {timeline ? (
          <>
            <div className="op-sum">
              <strong>{trend.reduce((n, d) => n + d.count, 0)}</strong>
              <small>{stats?.recentSignups24H ?? "—"} in the last 24 hours</small>
            </div>
            <SignupChart key={days} data={trend} className="op-chart" />
          </>
        ) : (
          <p className="op-baseline" role="status">
            {refreshing ? "Loading registrations…" : "Registrations unavailable. Refresh to retry."}
          </p>
        )}
      </section>
      <section className="op-paper op-stages">
        <div className="op-between">
          <h2>Business status</h2>
          <span className="op-baseline">{stats?.totalBusinesses ?? "—"} businesses</span>
        </div>
        <div className="op-stripe">
          {stations.map((s) => (
            <i key={s.key} style={{ flex: s.count }} />
          ))}
        </div>
        <div className="op-status">
          {stations.map((s) => {
            const body = (
              <>
                <span>{s.label}</span>
                <b>{s.count}</b>
              </>
            );
            return can("users.view") ? (
              <Link key={s.key} href={s.href!}>
                {body}
              </Link>
            ) : (
              <div key={s.key}>{body}</div>
            );
          })}
        </div>
      </section>
    </div>
  );
  return (
    <Work
      title="Operations"
      actions={
        <button
          className="ct-secondary"
          disabled={refreshing}
          onClick={() => void Promise.all([load(), refreshStats()])}
        >
          <Icon name="refresh" size={16} />
          {refreshing ? "Updating" : "Refresh"}
        </button>
      }
    >
      <Sheet
        drawer
        title="Operations totals"
        description={dateLabel}
        open={totalsOpen}
        onClose={() => showTotals(false)}
        className="ct-sheet"
        size="sm"
      >
        <dl className="op-totals">
          {totals.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value?.toLocaleString() ?? "—"}</dd></div>
          ))}
        </dl>
        <div className="op-summary">
          <strong>{workload ?? "—"} reviews pending</strong>
          <p>Submissions and documents counted separately</p>
          {can("kyb.review") && (
            overdue === null ? <p>Overdue counts unavailable</p> :
            <p>{overdue} overdue · {overdueKyb.length} applications · {overdueDocs.length} documents</p>
          )}
        </div>
      </Sheet>
      {err && <Notice tone="frozen">{err}</Notice>}
      <Views
        label="Operations views"
        views={[
          { name: "Overview", icon: "chart", body: home },
          {
            name: "Attention",
            icon: "clock",
            available: can("kyb.review"),
            body: (
              <div className="op-paper">
                <h2 className="t-title2">Needs attention</h2>
                <p className="op-baseline">
                  {stats?.stuckSignups ?? "—"} stalled signups · {overdue ?? "—"} overdue reviews
                  {queuesKnown && ` (${overdueKyb.length} applications, ${overdueDocs.length} documents)`}
                </p>
                {!queuesKnown || stuck === null ? (
                  <p role="status" className="op-baseline">
                    {refreshing ? "Loading reviews…" : "Some records are unavailable. Refresh to retry."}
                  </p>
                ) : (
                  <AttentionList stuck={stuck} overdueKyb={overdueKyb} overdueDocs={overdueDocs} now={now} />
                )}
              </div>
            ),
          },
          { name: "Calendar", icon: "calendar", body: <CompliancePanel /> },
          { name: "Security", icon: "shield", available: can("security.view"), body: <SecurityAlerts /> },
          { name: "Retention", icon: "file", available: can("security.view"), body: <RetentionHistory /> },
        ]}
      />
    </Work>
  );
}
function AttentionList({
  stuck,
  overdueKyb,
  overdueDocs,
  now,
}: {
  stuck: StuckUser[];
  overdueKyb: VerifyQueueRow[];
  overdueDocs: PendingDocRow[];
  now: number;
}) {
  if (!stuck.length && !overdueKyb.length && !overdueDocs.length) {
    return (
      <EmptyState icon="check" title="Nothing needs attention" className="py-10">
        No reviews past their target and no business has been sitting in draft for a day.
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {overdueKyb.map((r) => (
        <AttentionRow
          key={`kyb-${r.userId}`}
          href="/admin/verify"
          icon="passport"
          tone="move"
          title={`${refId("KYB", r.userId)} is past its review deadline`}
          sub={`${r.businessName || r.fullName || r.email} · submitted ${fmtAgo(r.submittedAt ?? r.createdAt, now)}`}
        />
      ))}
      {overdueDocs.map((r) => (
        <AttentionRow
          key={`doc-${r.doc.id}`}
          href="/admin/verify"
          icon="doc-check"
          tone="move"
          title={`${refId("DOC", r.doc.id)} · ${r.doc.certType} is waiting past 24h`}
          sub={`${r.userBusinessName || r.userFullName || r.userEmail} · uploaded ${fmtAgo(r.doc.uploadedAt, now)}`}
        />
      ))}
      {stuck.map((s) => (
        <AttentionRow
          key={s.userId}
          href={`/admin/users/${s.userId}`}
          icon="passport"
          tone={s.hoursWaiting >= 72 ? "frozen" : "quiet"}
          title={`${s.email} hasn't sent for verification`}
          sub={s.businessName || "No business name yet"}
          meta={
            <Chip tone={s.hoursWaiting >= 72 ? "frozen" : "move"} icon="clock" size="sm" className="tabular">
              {s.hoursWaiting >= 48 ? `${Math.floor(s.hoursWaiting / 24)}d` : `${s.hoursWaiting}h`}
            </Chip>
          }
        />
      ))}
    </ul>
  );
}

/**
 * Unusual activity in the last hour (CX-046): failed sign-ins, refusals,
 * reveals, downloads over their thresholds. Shown only to admins with
 * security.view; the list call is refused for everyone else, so nothing renders.
 */
function SecurityAlerts() {
  const [items, setItems] = useState<SecurityAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setItems(await adminApi.securityAlerts());
    } catch {
      setError("Security alerts could not be loaded.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!items?.length)
    return <div className="op-empty">{error ?? (items ? "No open security alerts." : "Loading alerts…")}</div>;
  return (
    <section aria-label="Security alerts" className="mt-8">
      <Notice tone="frozen" title={`Security alerts · ${items.length}`}>
        <ul className="mt-2 space-y-2">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3">
              <span className="t-body">
                {a.message} <span className="t-sub text-fg-3">· {fmtAgo(a.createdAt)}</span>
              </span>
              <Button
                size="sm"
                variant="quiet"
                onClick={async () => {
                  try {
                    await adminApi.acknowledgeSecurityAlert(a.id);
                    setError(null);
                    await load();
                  } catch (e) {
                    setError(errorMessage(e, "Couldn't acknowledge it."));
                  }
                }}
              >
                Looked into it
              </Button>
            </li>
          ))}
        </ul>
        {error ? <p className="t-sub mt-2 text-danger">{error}</p> : null}
      </Notice>
    </section>
  );
}
