"use client";

import { useTower } from "@/components/shell/TowerShell";
import { useCallback, useEffect, useState } from "react";
import {
  adminApi,
  errorMessage,
  type AdminPermission,
  type DealEscrow,
  type DeskBankAccount,
  type EscrowRelease,
  type FinanceAlert,
  type MerchantingClock,
  type DeskMilestone,
  type StatementLine,
  type StatementMap,
} from "@/lib/adminApi";
import { money } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { EmptyState } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { Work, Views, PanelLoad } from "@/components/admin/Work";
import { RejectSheet } from "@/components/admin/RejectSheet";
import { BankPackSection } from "@/components/admin/BankPack";
import { DocumentReleases } from "@/components/admin/DocumentReleases";
import { Payouts } from "@/components/admin/Payouts";
import { Refunds } from "@/components/admin/Refunds";
import { DealBooks, FinanceToday } from "@/components/admin/FinanceConsole";

/**
 * Finance (M5 · S10, CX-020, CX-112, CX-113, CX-114, A-083, A-084). Money
 * moves at the AD bank; here finance verifies the accounts it may move
 * between, imports the bank's CSV statement, clears what the rules couldn't
 * match, asks for escrow releases and watches the merchanting clocks.
 * Logistics sees only the releases it approves. Businesses appear as
 * company codes.
 */
export default function FinancePage() {
  const { me, can } = useTower();
  const perms = me?.permissions ?? [];
  const [version, setVersion] = useState(0);
  const [tool, selectTool] = useState("");
  const finance = can("finance.view");
  return (
    <Work title={finance ? "Finance" : "Releases"}>
      <Views
        label="Finance tools"
        current={tool}
        onChange={selectTool}
        views={[
          {
            name: "Overview",
            icon: "chart",
            available: finance,
            body: (
              <FinanceToday
                onQueue={selectTool}
                statements={can("statements.work")}
                canRequest={can("payouts.request")}
                canSettle={can("deals.settle")}
                onChanged={() => setVersion((v) => v + 1)}
              />
            ),
          },
          { name: "Escrow", icon: "vault", body: <Releases perms={perms} /> },
          { name: "Documents", icon: "doc-check", body: <DocumentReleases perms={perms} /> },
          { name: "Payouts", icon: "relay", available: finance, body: <Payouts key={version} perms={perms} /> },
          { name: "Refunds", icon: "arrow-left", available: finance, body: <Refunds perms={perms} /> },
          {
            name: "Alerts",
            icon: "bell",
            available: finance,
            body: <Alerts canAcknowledge={can("alerts.acknowledge")} />,
          },
          { name: "Deadlines", icon: "clock", available: finance, body: <Clocks /> },
          { name: "Bank pack", icon: "file", available: finance, body: <BankPackSection /> },
          { name: "Deal books", icon: "list", available: finance, body: <DealBooks /> },
          { name: "Accounts", icon: "building", available: finance, body: <AccountsToVerify /> },
          { name: "Import statement", preserve: true, icon: "plus", available: can("statements.work"), body: <ImportStatement /> },
          { name: "Unmatched lines", icon: "match", available: can("statements.work"), body: <UnmatchedPayments /> },
        ]}
      />
    </Work>
  );
}

const ALERT_TONE: Record<FinanceAlert["kind"], string> = {
  deadline_near: "text-fg-2",
  deadline_missed: "text-danger",
  second_default: "text-danger",
};

function Alerts({ canAcknowledge }: { canAcknowledge: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<FinanceAlert[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.financeAlerts());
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
    <section aria-labelledby="al-h" className="relief rounded-[26px] p-5">
      <h2 id="al-h" className="t-title3 text-fg">
        Alerts · {items.length}
      </h2>
      <ul className="mt-4 space-y-3">
        {items.map((a) => (
          <li key={a.id} className="well flex flex-wrap items-center justify-between gap-3 rounded-[18px] p-4">
            <div>
              <p className={`t-body ${ALERT_TONE[a.kind]}`}>{a.message}</p>
              <p className="t-sub mt-1 text-fg-3">{formatDay(a.createdAt)}</p>
            </div>
            {canAcknowledge ? (
              <Button
                size="sm"
                variant="quiet"
                onClick={async () => {
                  try {
                    await adminApi.acknowledgeAlert(a.id);
                    await load();
                  } catch (e) {
                    toast(errorMessage(e, "Couldn’t acknowledge it."), "frozen");
                  }
                }}
              >
                Acknowledge
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

const STAGE_LABEL = { 1: "Stage 1 · at shipment", 2: "Stage 2 · retention, at acceptance" } as const;

function Releases({ perms }: { perms: AdminPermission[] }) {
  const toast = useToast();
  const [items, setItems] = useState<EscrowRelease[] | null>(null);
  const [code, setCode] = useState("");
  const [escrow, setEscrow] = useState<DealEscrow | null>(null);
  const [deciding, setDeciding] = useState<{
    release: EscrowRelease;
    side: "finance" | "logistics";
    decision: "approve" | "reject";
  } | null>(null);
  const canRequest = perms.includes("releases.request");
  const sides = (["finance", "logistics"] as const).filter((s) => perms.includes(`releases.approve_${s}`));

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.waitingReleases());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const findEscrow = async () => {
    try {
      setEscrow(await adminApi.dealEscrow(code.trim()));
    } catch (e) {
      setEscrow(null);
      toast(errorMessage(e, "No escrow on that deal."), "frozen");
    }
  };

  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  return (
    <section aria-labelledby="rel-h" className="relief rounded-[26px] p-5">
      <h2 id="rel-h" className="t-title3 text-fg">
        Escrow releases to approve · {items.length}
      </h2>
      <p className="t-sub mt-1 text-fg-3">
        Each release needs a finance manager and logistics, two different people, neither the one who asked.
      </p>
      {!items.length ? <p className="t-sub mt-2 text-fg-3">None waiting.</p> : null}
      <ul className="mt-4 space-y-3">
        {items.map((r) => {
          const given = new Set(r.approvals.map((a) => a.side));
          return (
            <li key={r.id} className="well rounded-[18px] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="t-body text-fg">
                  <span className="t-code">{r.dealCode}</span> · {STAGE_LABEL[r.stage]} ·{" "}
                  <span className="t-code">{money(r.amountMinor, r.currency)}</span>
                </p>
                <span className="t-sub text-fg-3">
                  {r.dealStatus.toLowerCase()} · asked {formatDay(r.requestedAt)}
                </span>
              </div>
              <p className="t-sub mt-1 text-fg-3">
                Finance {given.has("finance") ? "approved" : "waiting"} · Logistics{" "}
                {given.has("logistics") ? "approved" : "waiting"}
              </p>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                {sides
                  .filter((s) => !given.has(s))
                  .map((side) => (
                    <span key={side} className="flex gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setDeciding({ release: r, side, decision: "reject" })}
                      >
                        Refuse…
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDeciding({ release: r, side, decision: "approve" })}
                      >
                        Approve as {side}…
                      </Button>
                    </span>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
      {canRequest ? (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="Deal code"
              value={code}
              placeholder="DL-12345678"
              onChange={(e) => setCode(e.target.value)}
              inputClassName="t-code"
            />
            <Button size="sm" variant="secondary" onClick={findEscrow}>
              Show escrow
            </Button>
          </div>
          {escrow ? (
            <div className="well rounded-[18px] p-4">
              <p className="t-body text-fg">
                Deposit <span className="t-code">{money(escrow.depositMinor, escrow.currency)}</span> ·{" "}
                {escrow.depositStatus === "cleared" ? "received" : "not received yet"}
              </p>
              {([1, 2] as const).map((stage) => {
                const live = escrow.releases.find((x) => x.stage === stage && x.status !== "rejected");
                return (
                  <div key={stage} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="t-sub text-fg-2">
                      {STAGE_LABEL[stage]} ·{" "}
                      <span className="t-code">{money(escrow.stageAmounts[stage - 1], escrow.currency)}</span>
                      {live ? ` · ${live.status}` : ""}
                    </span>
                    {!live ? (
                      <Button
                        size="sm"
                        onClick={async () => {
                          try {
                            await adminApi.requestRelease(escrow.dealCode, stage);
                            toast("Release asked for; it now needs two approvals", "verified");
                            await Promise.all([load(), findEscrow()]);
                          } catch (e) {
                            toast(errorMessage(e, "Couldn’t ask for it."), "frozen");
                          }
                        }}
                      >
                        Ask for release
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      <RejectSheet
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.decision === "approve" ? `Approve as ${deciding.side}` : "Refuse this release"}
        description={
          deciding?.decision === "approve"
            ? deciding.side === "logistics"
              ? "Say what you checked: the bill of lading for stage 1, the buyer's acceptance for stage 2."
              : "Say what you checked against the books. The ledger moves when both sides have approved."
            : "Finance reads this and may ask again once it's put right."
        }
        submitLabel={deciding?.decision === "approve" ? "Approve" : "Refuse"}
        onSubmit={async (note) => {
          if (!deciding) return;
          try {
            const r = await adminApi.decideRelease(deciding.release.id, deciding.side, deciding.decision, note);
            toast(
              r.status === "released"
                ? "Released; the ledger is updated"
                : r.status === "rejected"
                  ? "Refused"
                  : "Approved; waiting for the other side",
            );
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t record that."), "frozen");
          }
        }}
      />
    </section>
  );
}

const CLOCK_LABEL = { completion: "Completion", outlay: "Outlay recovery" } as const;

function Clocks() {
  const [data, setData] = useState<{ defaultsLast12Months: number; clocks: MerchantingClock[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    void adminApi
      .merchantingClocks()
      .then(setData)
      .catch(() => setFailed(true));
  };
  useEffect(load, []);
  if (!data) return <PanelLoad failed={failed} retry={load} />;
  return (
    <section aria-labelledby="clk-h" className="relief rounded-[26px] p-5">
      <h2 id="clk-h" className="t-title3 text-fg">
        Merchanting deadlines · {data.clocks.length}
      </h2>
      <p className={`t-sub mt-1 ${data.defaultsLast12Months >= 2 ? "text-danger" : "text-fg-3"}`}>
        {data.defaultsLast12Months} default{data.defaultsLast12Months === 1 ? "" : "s"} in the last twelve months. A
        third risks caution-listing.
      </p>
      {!data.clocks.length ? <p className="t-sub mt-2 text-fg-3">No deadlines running.</p> : null}
      <ul className="mt-4 space-y-2">
        {data.clocks.map((c) => (
          <li
            key={`${c.dealCode}-${c.kind}`}
            className="well flex flex-wrap items-baseline justify-between gap-2 rounded-[18px] p-4"
          >
            <span className="t-body text-fg">
              <span className="t-code">{c.dealCode}</span> · {CLOCK_LABEL[c.kind]}
            </span>
            <span className={`t-sub ${c.defaultedAt ? "text-danger" : c.warnedAt ? "text-fg" : "text-fg-3"}`}>
              {c.defaultedAt ? "missed" : "due"} {formatDay(c.deadlineAt)} · from {formatDay(c.startedAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountsToVerify() {
  const { can } = useTower();
  const toast = useToast();
  const [items, setItems] = useState<DeskBankAccount[] | null>(null);
  const [acting, setActing] = useState<{ account: DeskBankAccount; action: "verify" | "reject" | "reveal" } | null>(
    null,
  );
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.pendingBankAccounts());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  return (
    <section aria-labelledby="acc-h" className="relief rounded-[26px] p-5">
      <h2 id="acc-h" className="t-title3 text-fg">
        Bank accounts to verify · {items?.length ?? 0}
      </h2>
      {items && !items.length ? <p className="t-sub mt-2 text-fg-3">None waiting.</p> : null}
      <ul className="mt-4 space-y-3">
        {items?.map((a) => (
          <li key={a.id} className="well rounded-[18px] p-4">
            <p className="t-body text-fg">
              <span className="t-code">{a.companyCode ?? "No code"}</span> · {a.bankName} ·{" "}
              <span className="t-code">{revealed[a.id] ?? a.accountMasked}</span> · {a.currency}
            </p>
            <p className="t-sub t-code mt-1 text-fg-3">
              {a.routingCode} · {a.country} · added {formatDay(a.createdAt)}
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {can("bank_accounts.reveal") && (
                <Button size="sm" variant="quiet" onClick={() => setActing({ account: a, action: "reveal" })}>
                  Show number…
                </Button>
              )}
              {can("bank_accounts.verify") && (
                <>
                  <Button size="sm" variant="danger" onClick={() => setActing({ account: a, action: "reject" })}>
                    Reject…
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setActing({ account: a, action: "verify" })}>
                    Verify…
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      <RejectSheet
        open={acting !== null}
        onClose={() => setActing(null)}
        title={
          acting?.action === "verify"
            ? "Verify this account"
            : acting?.action === "reject"
              ? "Reject this account"
              : "Show the full number"
        }
        description={
          acting?.action === "verify"
            ? "Say how it was checked: a penny drop reference, a bank letter. Payouts to it wait out the cooling-off period."
            : acting?.action === "reject"
              ? "The business reads this reason."
              : "Why you need the full number. This is recorded. Finance managers only."
        }
        quickReasons={acting?.action === "verify" ? ["Penny drop matched the holder name."] : []}
        submitLabel={acting?.action === "verify" ? "Verify" : acting?.action === "reject" ? "Reject" : "Show"}
        onSubmit={async (note) => {
          if (!acting) return;
          const { account, action } = acting;
          try {
            if (action === "reveal") {
              const r = await adminApi.revealBankAccount(account.id, note);
              setRevealed((x) => ({ ...x, [account.id]: `${r.accountNumber} · ${r.holderName}` }));
              return;
            }
            await (action === "verify"
              ? adminApi.verifyBankAccount(account.id, note)
              : adminApi.rejectBankAccount(account.id, note));
            toast(action === "verify" ? "Account verified" : "Account rejected");
            await load();
          } catch (e) {
            toast(errorMessage(e, "Couldn’t do that."), "frozen");
          }
        }}
      />
    </section>
  );
}

const MAP_FIELDS = [
  ["date", "Date column"],
  ["amount", "Credit amount column"],
  ["reference", "Narration / reference column"],
  ["payer_account", "Remitter account column"],
  ["currency", "Currency column (optional)"],
] as const;

function ImportStatement() {
  const toast = useToast();
  const [maps, setMaps] = useState<StatementMap[] | null>(null);
  const [mapId, setMapId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [newMap, setNewMap] = useState<null | {
    name: string;
    dateFormat: string;
    defaultCurrency: string;
    columns: Record<string, string>;
  }>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const m = await adminApi.statementMaps();
      setMaps(m);
      setMapId((id) => id || m[0]?.id || "");
    } catch {
      setLoadFailed(true);
      setMaps(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || maps === null) return <PanelLoad failed={loadFailed} retry={load} />;
  return (
    <section aria-labelledby="imp-h" className="relief rounded-[26px] p-5">
      <h2 id="imp-h" className="t-title3 text-fg">
        Import a bank statement
      </h2>
      <p className="t-sub mt-1 text-fg-3">
        The bank’s CSV export. Credits from a buyer’s verified account that name the deal code and equal a payment due
        are matched. Find the rest under Unmatched lines. The same file is never imported twice.
      </p>
      {maps.length ? (
        <div className="mt-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Select
            label="Bank format"
            value={mapId}
            options={maps.map((m) => ({ value: m.id, label: m.name }))}
            onChange={(e) => setMapId(e.target.value)}
          />
          <Input
            label="CSV file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <Button
            loading={busy}
            disabled={!file || !mapId}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              try {
                const r = await adminApi.importStatement(mapId, file);
                toast(
                  `${r.linesNew} new credit(s), ${r.linesMatched} matched, ${r.debitsSkipped} debit(s) skipped`,
                  "verified",
                );
              } catch (e) {
                toast(errorMessage(e, "Couldn’t import it."), "frozen");
              } finally {
                setBusy(false);
              }
            }}
          >
            Import
          </Button>
        </div>
      ) : (
        <p className="t-sub mt-3 text-fg-3">Describe your bank’s CSV first.</p>
      )}
      {newMap ? (
        <div className="well mt-4 grid gap-3 rounded-[18px] p-4 sm:grid-cols-2">
          <Input label="Name" value={newMap.name} onChange={(e) => setNewMap({ ...newMap, name: e.target.value })} />
          <Input
            label="Date format"
            value={newMap.dateFormat}
            hint="e.g. %d/%m/%Y"
            onChange={(e) => setNewMap({ ...newMap, dateFormat: e.target.value })}
            inputClassName="t-code"
          />
          {MAP_FIELDS.map(([key, label]) => (
            <Input
              key={key}
              label={label}
              value={newMap.columns[key] ?? ""}
              hint="The header exactly as in the file."
              onChange={(e) => setNewMap({ ...newMap, columns: { ...newMap.columns, [key]: e.target.value } })}
            />
          ))}
          <Select
            label="Default currency"
            value={newMap.defaultCurrency}
            options={["INR", "AED", "USD"]}
            onChange={(e) => setNewMap({ ...newMap, defaultCurrency: e.target.value })}
          />
          <div className="flex items-end justify-end gap-2 sm:col-span-2">
            <Button variant="quiet" onClick={() => setNewMap(null)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                try {
                  const columns = Object.fromEntries(Object.entries(newMap.columns).filter(([, v]) => v.trim()));
                  await adminApi.createStatementMap({ ...newMap, columns });
                  toast("Bank format saved");
                  setNewMap(null);
                  await load();
                } catch (e) {
                  toast(errorMessage(e, "Couldn’t save it."), "frozen");
                }
              }}
            >
              Save format
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            variant="quiet"
            onClick={() => setNewMap({ name: "", dateFormat: "%d/%m/%Y", defaultCurrency: "INR", columns: {} })}
          >
            Add a bank format
          </Button>
        </div>
      )}
    </section>
  );
}

function UnmatchedPayments() {
  const toast = useToast();
  const [items, setItems] = useState<StatementLine[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [milestones, setMilestones] = useState<DeskMilestone[] | null>(null);
  const [aside, setAside] = useState<StatementLine | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setItems(await adminApi.unmatchedLines());
    } catch {
      setLoadFailed(true);
      setItems(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadFailed || items === null) return <PanelLoad failed={loadFailed} retry={load} />;
  return (
    <section aria-labelledby="un-h" className="relief rounded-[26px] p-5">
      <h2 id="un-h" className="t-title3 text-fg">
        Payments to match · {items.length}
      </h2>
      {!items.length ? (
        <EmptyState icon="check" title="Nothing waiting">
          Every credit is matched or set aside.
        </EmptyState>
      ) : null}
      <ul className="mt-4 space-y-3">
        {items.map((line) => (
          <li key={line.id} className="well rounded-[18px] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="t-body text-fg">
                <span className="t-code">{money(line.amountMinor, line.currency)}</span> ·{" "}
                {line.reference || "no narration"}
              </p>
              <span className="t-sub text-fg-3">
                {formatDay(line.bookedOn)} · from ••••{line.payerAccountLast4 ?? "????"}
              </span>
            </div>
            {open === line.id ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    label="Deal code"
                    value={code}
                    placeholder="DL-12345678"
                    onChange={(e) => setCode(e.target.value)}
                    inputClassName="t-code"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      try {
                        setMilestones(
                          (await adminApi.dealMilestones(code.trim())).filter(
                            (m) => m.leg === "buyer" && m.status === "open",
                          ),
                        );
                      } catch (e) {
                        toast(errorMessage(e, "No deal with that code."), "frozen");
                      }
                    }}
                  >
                    Find payments due
                  </Button>
                </div>
                {milestones?.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="t-sub text-fg-2">
                      {m.kind.replace("_", " ")} · <span className="t-code">{money(m.amountMinor, m.currency)}</span>
                    </span>
                    <Button
                      size="sm"
                      onClick={async () => {
                        try {
                          await adminApi.matchLine(line.id, m.id, `Matched by hand to ${code.trim()} ${m.kind}.`);
                          toast("Matched; the payment is cleared", "verified");
                          setOpen(null);
                          await load();
                        } catch (e) {
                          toast(errorMessage(e, "Couldn’t match it."), "frozen");
                        }
                      }}
                    >
                      Match to this
                    </Button>
                  </div>
                ))}
                {milestones && !milestones.length ? (
                  <p className="t-sub text-fg-3">No open payments due on that deal.</p>
                ) : null}
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="quiet" onClick={() => setAside(line)}>
                  Set aside…
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setOpen(line.id);
                    setCode("");
                    setMilestones(null);
                  }}
                >
                  Match by hand
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <RejectSheet
        open={aside !== null}
        onClose={() => setAside(null)}
        title="Set this credit aside"
        description="For a credit that isn't a trade receipt: a refund, interest, a return. Say what it is."
        quickReasons={["Interest credited by the bank.", "Not a buyer account; returned to the sender."]}
        submitLabel="Set aside"
        onSubmit={async (note) => {
          if (!aside) return;
          await adminApi.setAsideLine(aside.id, note);
          toast("Set aside");
          await load();
        }}
      />
    </section>
  );
}
