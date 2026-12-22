"use client";

import { PanelLoad } from "@/components/admin/Work";

import { useCallback, useEffect, useState } from "react";
import {
  adminApi, errorMessage, type AdminPermission, type ApproachReport, type Obligation, type OwnerRole, type PairWatch,
} from "@/lib/adminApi";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { RejectSheet } from "@/components/admin/RejectSheet";

function usePerms(): AdminPermission[] {
  const [perms, setPerms] = useState<AdminPermission[]>([]);
  useEffect(() => {
    adminApi.me().then((me) => setPerms(me.permissions)).catch(() => setPerms([]));
  }, []);
  return perms;
}

/**
 * Pairs who traded here and have gone quiet past the reorder cycle
 * (CX-127). The desk follows up and records what it did; nothing happens
 * to either company on its own.
 */
export function PairWatchPanel() {
  const toast = useToast();
  const [items, setItems] = useState<PairWatch[] | null>(null);
  const [acting, setActing] = useState<{ watch: PairWatch; outcome: "contacted" | "dismissed" } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.pairWatch());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  if (!items?.length) return null;
  return (
    <section aria-labelledby="watch-h" className="relief rounded-[26px] p-5">
      <h2 id="watch-h" className="t-title3 text-fg">Pairs gone quiet · {items.length}</h2>
      <p className="t-sub mt-1 text-fg-3">They traded here and haven’t since, past the reorder cycle. Check in with them.</p>
      <ul className="mt-4 space-y-3">
        {items.map((w) => (
          <li key={w.id} className="well flex flex-wrap items-center justify-between gap-2 rounded-[18px] p-4">
            <p className="t-body text-fg">
              <span className="t-code">{w.buyerCode}</span> buying from <span className="t-code">{w.sellerCode}</span> ·{" "}
              {w.dealsClosed} deal{w.dealsClosed === 1 ? "" : "s"} · quiet {w.quietDays} days
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="quiet" onClick={() => setActing({ watch: w, outcome: "dismissed" })}>Nothing to do…</Button>
              <Button size="sm" variant="secondary" onClick={() => setActing({ watch: w, outcome: "contacted" })}>Contacted…</Button>
            </div>
          </li>
        ))}
      </ul>
      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.outcome === "contacted" ? "Record the follow-up" : "Close without follow-up"}
        description={acting?.outcome === "contacted" ? "Who you spoke to and what they said." : "Why there is nothing to do."}
        submitLabel="Record"
        onSubmit={async (note) => {
          if (!acting) return;
          try {
            await adminApi.resolvePairWatch(acting.watch.id, acting.outcome, note);
            toast("Recorded", "verified");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record it."), "frozen");
          }
        }}
      />
    </section>
  );
}

/**
 * Reports that the other side of a deal asked to trade directly (CX-127).
 * A desk manager confirms one (the reporter gets credits; the other company
 * must use escrow or LC on its side) or rejects it.
 */
export function ApproachReportsPanel() {
  const toast = useToast();
  const perms = usePerms();
  const [items, setItems] = useState<ApproachReport[] | null>(null);
  const [acting, setActing] = useState<{ report: ApproachReport; action: "confirm" | "reject" | "lift" } | null>(null);
  const canDecide = perms.includes("circumvention.decide");
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.approachReports("open"));
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  if (!items?.length) return null;
  return (
    <section aria-labelledby="reports-h" className="relief rounded-[26px] p-5">
      <h2 id="reports-h" className="t-title3 text-fg">Direct approaches reported · {items.length}</h2>
      <p className="t-sub mt-1 text-fg-3">A confirmed report credits the reporter and puts the other company on escrow or LC terms.</p>
      <ul className="mt-4 space-y-3">
        {items.map((r) => (
          <li key={r.id} className="well rounded-[18px] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="t-body text-fg">
                <span className="t-code">{r.reporterCode}</span> reports <span className="t-code">{r.reportedCode}</span> on{" "}
                <span className="t-code">{r.dealCode}</span>
              </p>
              <span className="t-sub text-fg-3">{formatDay(r.createdAt)}</span>
            </div>
            <p className="t-body mt-2 whitespace-pre-line text-fg-2">{r.description}</p>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {r.reportedFlagged ? <Chip tone="frozen">Already flagged</Chip> : null}
              {canDecide ? (
                <>
                  {r.reportedFlagged && r.reportedCode ? (
                    <Button size="sm" variant="quiet" onClick={() => setActing({ report: r, action: "lift" })}>Lift flag…</Button>
                  ) : null}
                  <Button size="sm" variant="danger" onClick={() => setActing({ report: r, action: "reject" })}>Reject…</Button>
                  <Button size="sm" onClick={() => setActing({ report: r, action: "confirm" })}>Confirm…</Button>
                </>
              ) : <span className="t-sub text-fg-3">A desk manager decides.</span>}
            </div>
          </li>
        ))}
      </ul>
      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.action === "confirm" ? "Confirm the report" : acting?.action === "lift" ? "Lift the flag" : "Reject the report"}
        description={acting?.action === "confirm" ? "What shows the approach happened. The reporter is credited and the other company flagged."
          : acting?.action === "lift" ? "Why the company can trade on any terms again." : "Why it doesn’t hold up."}
        submitLabel={acting?.action === "confirm" ? "Confirm" : acting?.action === "lift" ? "Lift" : "Reject"}
        onSubmit={async (note) => {
          if (!acting) return;
          const { report, action } = acting;
          try {
            if (action === "confirm") await adminApi.confirmApproachReport(report.id, note);
            else if (action === "reject") await adminApi.rejectApproachReport(report.id, note);
            else await adminApi.liftCircumventionFlag(report.reportedCode ?? "", note);
            toast(action === "confirm" ? "Confirmed; reporter credited" : action === "lift" ? "Flag lifted" : "Rejected", "verified");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record it."), "frozen");
          }
        }}
      />
    </section>
  );
}

const KIND_LABEL: Record<Obligation["kind"], string> = {
  merchanting_clock: "Merchanting deadline", document_expiry: "Document expiry", sanctions_rescreen: "Sanctions re-screen",
  licence_renewal: "Licence renewal", bank_report: "Bank report", other: "Other",
};
const ROLES: { value: OwnerRole; label: string }[] = [
  { value: "finance", label: "Finance" }, { value: "finance_manager", label: "Finance manager" },
  { value: "reviewer", label: "Reviewer" }, { value: "desk_manager", label: "Desk manager" },
  { value: "trade_desk", label: "Trade desk" }, { value: "logistics", label: "Logistics" }, { value: "super_admin", label: "Super admin" },
];

/**
 * The compliance calendar on the Tower home (CX-128): what is overdue or
 * due within 7 days, with its owner. Calendar managers mark items done,
 * cancel hand-entered ones, and add licence renewals and bank reports.
 */
export function CompliancePanel() {
  const toast = useToast();
  const perms = usePerms();
  const [scope, setScope] = useState<"due" | "open">("due");
  const [items, setItems] = useState<Obligation[] | null>(null);
  const [acting, setActing] = useState<{ item: Obligation; action: "done" | "cancel" } | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ kind: "licence_renewal" as "licence_renewal" | "bank_report" | "other", subject: "",
    dueOn: "", ownerRole: "finance" as OwnerRole, recurrence: "yearly" as Obligation["recurrence"] });
  const canManage = perms.includes("calendar.manage");
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.obligations(scope));
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, [scope]);
  useEffect(() => {
    void load();
  }, [load]);
  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;

  const overdue = items.filter((o) => o.overdue).length;
  return (
    <section aria-labelledby="calendar-h" className="relief mt-8 rounded-[26px] p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="calendar-h" className="t-title3 text-fg">
          Compliance calendar · {scope === "due" ? `${items.length} due within 7 days` : `${items.length} open`}
          {overdue ? <span className="text-danger"> · {overdue} overdue</span> : null}
        </h2>
        <div className="flex gap-2">
          <Button size="sm" variant="quiet" onClick={() => setScope(scope === "due" ? "open" : "due")}>
            {scope === "due" ? "Show everything open" : "Show what’s due"}
          </Button>
          {canManage ? <Button size="sm" variant="secondary" onClick={() => setAdding(!adding)}>Add…</Button> : null}
        </div>
      </div>
      {adding ? (
        <form className="mt-4 grid gap-2 sm:grid-cols-2" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await adminApi.addObligation({ ...form, subject: form.subject.trim() });
            toast("Added to the calendar", "verified");
            setAdding(false);
            setForm({ ...form, subject: "", dueOn: "" });
            await load();
          } catch (err) {
            toast(errorMessage(err, "Couldn’t add it."), "frozen");
          }
        }}>
          <Select label="Kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })}
            options={[{ value: "licence_renewal", label: "Licence renewal" }, { value: "bank_report", label: "Bank report" }, { value: "other", label: "Other" }]} />
          <Input label="What" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="APEDA RCMC renewal" />
          <Input label="Due on" type="date" value={form.dueOn} onChange={(e) => setForm({ ...form, dueOn: e.target.value })} />
          <Select label="Owner" value={form.ownerRole} options={ROLES} onChange={(e) => setForm({ ...form, ownerRole: e.target.value as OwnerRole })} />
          <Select label="Repeats" value={form.recurrence}
            options={[{ value: "none", label: "Once" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "yearly", label: "Yearly" }]}
            onChange={(e) => setForm({ ...form, recurrence: e.target.value as Obligation["recurrence"] })} />
          <div className="flex items-end justify-end">
            <Button size="sm" type="submit" disabled={form.subject.trim().length < 5 || !form.dueOn}>Add to calendar</Button>
          </div>
        </form>
      ) : null}
      {items.length ? (
        <ul className="mt-4 space-y-2">
          {items.map((o) => (
            <li key={o.id} className="well flex flex-wrap items-center justify-between gap-2 rounded-[18px] p-3">
              <span className="t-body text-fg">
                <span className={o.overdue ? "text-danger" : "text-fg-2"}>{formatDay(o.dueOn)}</span> · {o.subject}
                <span className="t-sub text-fg-3"> · {KIND_LABEL[o.kind]} · {ROLES.find((r) => r.value === o.ownerRole)?.label}
                  {o.recurrence !== "none" ? ` · ${o.recurrence}` : ""}</span>
              </span>
              {canManage ? (
                <span className="flex gap-2">
                  {!o.generated ? <Button size="sm" variant="quiet" onClick={() => setActing({ item: o, action: "cancel" })}>Cancel…</Button> : null}
                  <Button size="sm" variant="secondary" onClick={() => setActing({ item: o, action: "done" })}>Done…</Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="t-sub mt-3 text-fg-3">Nothing due in the next 7 days.</p>}
      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={acting?.action === "done" ? "Mark it done" : "Cancel it"}
        description={acting?.action === "done" ? "How it was done: a reference, a filing number. A repeating one gets its next date." : "Why it no longer applies."}
        submitLabel={acting?.action === "done" ? "Mark done" : "Cancel it"}
        onSubmit={async (note) => {
          if (!acting) return;
          try {
            if (acting.action === "done") await adminApi.completeObligation(acting.item.id, note);
            else await adminApi.cancelObligation(acting.item.id, note);
            toast("Recorded", "verified");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record it."), "frozen");
          }
        }}
      />
    </section>
  );
}
