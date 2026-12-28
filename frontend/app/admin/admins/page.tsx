"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ADMIN_ROLE_LABEL,
  adminApi,
  errorMessage,
  type AdminAccount,
  type AdminRole,
  type AdminWithPassword,
} from "@/lib/adminApi";

import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { Notice } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { Work, Records } from "@/components/admin/Work";
import { fmtAgo } from "@/components/admin/format";
import { useTower } from "@/components/shell/TowerShell";

const ROLE_OPTIONS = [
  { value: "reviewer", label: "Reviewer — reviews businesses and documents" },
  { value: "trade_desk", label: "Trade desk — requests, quotes, negotiation" },
  { value: "desk_manager", label: "Desk manager — trade desk, plus margin approvals and countersigning" },
  { value: "finance", label: "Finance — the trade ledger and bank statements" },
  { value: "finance_manager", label: "Finance manager — finance, plus corrections and approvals" },
  { value: "logistics", label: "Logistics — inspection, shipment and document releases" },
  { value: "super_admin", label: "Super admin — everything, incl. countries and admins" },
];

/**
 * Admins (super admin only) — named accounts with a role. New accounts and
 * password resets get a temporary password shown once here; the person sets
 * their own at first sign-in. Lockouts after repeated wrong passwords are
 * cleared here too.
 */
export default function AdminsPage() {
  const [person, pick] = useState<string | null>(null);
  const [next, setNext] = useState<AdminRole>("reviewer");
  const [task, ask] = useState("");
  const { me, can } = useTower();
  const toast = useToast();
  const [rows, setRows] = useState<AdminAccount[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<AdminWithPassword | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await adminApi.admins());
      setErr(null);
    } catch (e) {
      setErr(errorMessage(e, "Couldn't load admins."));
    }
  }, []);

  useEffect(() => {
    if (can("admins.manage")) void load();
  }, [can, load]);

  if (!can("admins.manage")) {
    return (
      <div className="pt-4">
        <Notice tone="frozen" title="Super admins only">
          Your role doesn’t include managing admin accounts.
        </Notice>
      </div>
    );
  }

  async function act(id: string, run: () => Promise<unknown>, done: string) {
    setBusyId(id);
    try {
      await run();
      toast(done, "verified");
      await load();
    } catch (e) {
      toast(errorMessage(e, "That didn't work."), "frozen");
    } finally {
      setBusyId(null);
    }
  }

  const a = rows?.find((r) => r.id === person);
  const apply = async () => {
    if (!a || a.id === me?.id || !task || busyId) return;
    const name = a.fullName;
    const fn = async () => {
      switch (task) {
        case "Unlock":
          return adminApi.unlockAdmin(a.id);
        case "Sign out":
          return adminApi.signOutAdmin(a.id);
        case "Reset password": {
          const info = await adminApi.resetAdminPassword(a.id);
          pick(null);
          setIssued(info);
          return;
        }
        case "Change role":
          return adminApi.updateAdmin(a.id, { role: next });
        case "Enable":
        case "Disable":
          return adminApi.updateAdmin(a.id, { status: task === "Enable" ? "active" : "disabled" });
      }
    };
    await act(a.id, fn, name + " · " + task + " completed");
    ask("");
  };
  return (
    <Work
      title="Staff access"
      actions={
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          Add admin
        </Button>
      }
    >
      {err ? (
        <Notice
          tone="frozen"
          action={
            <Button size="sm" onClick={() => void load()}>
              Retry
            </Button>
          }
        >
          {err}
        </Notice>
      ) : (
        <Records
          items={rows}
          rowHeight={86}
          empty="No staff accounts."
          match={(r) => [r.fullName, r.email, r.status, r.role, r.id].join(" ")}
          filter={{ label: "Role", get: (r) => ADMIN_ROLE_LABEL[r.role] }}
          render={(r) => (
            <button
              className="op-line op-staff"
              onClick={() => {
                pick(r.id);
                ask("");
                setNext(r.role);
              }}
            >
              <i className="op-glyph">
                <Icon name="user" />
              </i>
              <span className="op-gap">
                <b>
                  {r.fullName}
                  {r.id === me?.id ? " · You" : ""}
                </b>
                <small>{r.email}</small>
              </span>
              <span className="op-staff-role">
                <b>{ADMIN_ROLE_LABEL[r.role]}</b>
                <StaffFlags account={r} />
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
          )}
        />
      )}
      <Sheet
        drawer
        open={!!a}
        onClose={() => {
          if (!busyId) pick(null);
        }}
        title={a?.fullName}
        className="ct-sheet"
        size="sm"
      >
        {a && (
          <div className="grid gap-3">
            <p className="break-words">
              {a.email} · {ADMIN_ROLE_LABEL[a.role]}
            </p>
            <p className="op-baseline">
              {a.lastLoginAt ? "Last sign-in " + fmtAgo(a.lastLoginAt) : "Never signed in"} · Added by {a.createdBy}
            </p>
            <StaffFlags account={a} />
            {a.id === me?.id ? (
              <p>This is your account.</p>
            ) : task ? (
              <>
                <p>
                  {task === "Change role"
                    ? "Change " +
                      a.fullName +
                      " from " +
                      ADMIN_ROLE_LABEL[a.role] +
                      " to " +
                      ADMIN_ROLE_LABEL[next] +
                      "?"
                    : task + " for " + a.fullName + "?"}
                </p>
                <div className="op-tools">
                  <Button variant="secondary" disabled={!!busyId} onClick={() => ask("")}>
                    Cancel
                  </Button>
                  <Button loading={!!busyId} onClick={apply}>
                    Confirm
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Select
                  label="Role"
                  floating
                  options={ROLE_OPTIONS.map((o) => ({ value: o.value, label: ADMIN_ROLE_LABEL[o.value as AdminRole] }))}
                  value={next}
                  onChange={(e) => setNext(e.target.value as AdminRole)}
                />
                <Button disabled={next === a.role} onClick={() => ask("Change role")}>
                  Change role
                </Button>
                <div className="op-tools">
                  {[
                    ...(a.lockState !== "none" ? ["Unlock"] : []),
                    "Reset password",
                    "Sign out",
                    a.status === "active" ? "Disable" : "Enable",
                  ].map((t) => (
                    <Button key={t} variant="secondary" size="sm" onClick={() => ask(t)}>
                      {t}
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </Sheet>
      <AddAdminSheet
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={async (r) => {
          setAdding(false);
          setIssued(r);
          await load();
        }}
      />
      <TemporaryPasswordSheet issued={issued} onClose={() => setIssued(null)} />
    </Work>
  );
}

function StaffFlags({ account }: { account: AdminAccount }) {
  const flags = [
    account.status === "disabled" && "Disabled",
    account.lockState === "support" && "Unlock required",
    account.lockState === "temporary" && "Temporary lock",
    account.mustChangePassword && "Temporary password",
  ].filter(Boolean);
  return (
    <span className="op-flags">
      {flags.length ? flags.map((flag) => <span key={String(flag)}>{flag}</span>) : <small>Active</small>}
    </span>
  );
}

function AddAdminSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (r: AdminWithPassword) => void;
}) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<AdminRole>("reviewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail("");
      setFullName("");
      setRole("reviewer");
      setError(null);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await adminApi.createAdmin({ email: email.trim().toLowerCase(), fullName: fullName.trim(), role }));
    } catch (err) {
      setError(errorMessage(err, "Couldn't add the admin."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      drawer
      className="ct-sheet"
      open={open}
      onClose={onClose}
      title="Add admin"
      description="They’ll get a temporary password from you, and choose their own at first sign-in."
      footer={
        <Button type="submit" form="add-admin" loading={busy} block>
          Create account
        </Button>
      }
    >
      <form id="add-admin" onSubmit={submit} className="space-y-5">
        <Input label="Work email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label="Full name"
          required
          minLength={2}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Select
          label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value as AdminRole)}
          options={ROLE_OPTIONS}
        />
        {error ? <Notice tone="frozen">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}

function TemporaryPasswordSheet({ issued, onClose }: { issued: AdminWithPassword | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [issued]);
  return (
    <Sheet
      className="ct-sheet"
      open={!!issued}
      onClose={onClose}
      title="Temporary password"
      description="Shown only once. Share it privately — a call or chat, not an email to the same inbox."
      footer={
        <Button onClick={onClose} block>
          Done
        </Button>
      }
    >
      {issued ? (
        <div className="space-y-4">
          <p className="t-sub text-fg-2">
            {issued.admin.fullName} · {issued.admin.email}
          </p>
          <div className="well flex items-center justify-between gap-3 rounded-[18px] px-4 py-3">
            <code className="t-code select-all break-all text-fg">{issued.temporaryPassword}</code>
            <Button
              size="sm"
              variant="secondary"
              icon={copied ? "check" : "copy"}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(issued.temporaryPassword);
                  setCopied(true);
                } catch {
                  /* clipboard blocked — the text is selectable */
                }
              }}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="t-sub flex items-start gap-2 text-fg-3">
            <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
            It works once: they must set a new password (12+ characters) before they can do anything else.
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}
