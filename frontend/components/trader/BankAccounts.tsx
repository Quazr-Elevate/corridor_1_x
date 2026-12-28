"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, type BankAccount } from "@/lib/api";
import { PASSPORT_PATH, formatDay } from "@/lib/verification";
import { DISPLAY_CURRENCIES } from "@/components/fx/FxContext";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import {
  Arrow,
  Caution,
  Head,
  Info,
  Labels,
  Load,
  Pager,
  Selector,
  Sheet,
  Tag,
  Tile,
  errorText,
  useNotice,
  type Resource,
} from "@/components/settings/Controls";

type Currency = BankAccount["currency"];
type Draft = Parameters<typeof api.addBankAccount>[0];
const statuses = {
  verified: ["Verified", "mint"],
  pending: ["Pending", "amber"],
  rejected: ["Rejected", "red"],
  retired: ["Replaced", "slate"],
};
export function BankStatus({ status }: { status: BankAccount["status"] }) {
  const [label, tone] = statuses[status];
  return (
    <Tag tone={tone} name={status === "verified" ? "shield" : status === "rejected" ? "alert" : "clock"}>
      {label}
    </Tag>
  );
}

// The API returns newest first. Rejections remain in the ledger even after resubmission.
export function currentAccounts(all: BankAccount[]) {
  return DISPLAY_CURRENCIES.flatMap((currency) => {
    const rows = all.filter((a) => a.currency === currency);
    const active =
      rows.find((a) => a.status === "verified" || a.status === "pending") ??
      rows.find((a) => a.status === "rejected");
    return active ? [active] : [];
  });
}
function validate(draft: Draft, bankOnly: boolean) {
  if (draft.bankName.trim().length < 2) return "Enter the bank name.";
  const code = draft.routingCode.trim().toUpperCase();
  if (draft.country === "IN" && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) return "Enter a valid 11-character IFSC.";
  if (draft.country === "AE" && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(code))
    return "Enter an 8 or 11-character SWIFT / BIC.";
  if (bankOnly) return "";
  if (!/^[A-Za-z0-9]{6,34}$/.test(draft.accountNumber.replace(/[\s-]/g, "")))
    return "Use 6 to 34 letters or digits for the account number.";
  if (draft.holderName.trim().length < 2) return "Enter the account holder’s name.";
  return "";
}
type BankProps = { accounts: Resource<BankAccount[]>; verified: boolean };
type Edit = { currency: Currency; old?: BankAccount };
function Editor({
  old,
  currency,
  verified,
  close,
  saved,
}: { verified: boolean; close: () => void; saved: () => void } & Edit) {
  const [country, setCountry] = useState<BankAccount["country"]>(
    old?.country ?? (currency === "AED" ? "AE" : "IN"),
  );
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, change] = useState({ bankName: "", accountNumber: "", holderName: "", routingCode: "" });
  const india = country === "IN";
  const routing = india ? "IFSC" : "SWIFT / BIC";
  const replacing = old && old.status !== "rejected";
  const label = replacing ? "Replace" : "Add";
  const heading = label + " " + currency + " account";
  const toast = useNotice();
  const set = (field: keyof typeof draft, value: string) => {
    setError("");
    change({ ...draft, [field]: value });
  };
  const data = {
    ...draft,
    country,
    currency,
    bankName: draft.bankName.trim(),
    holderName: draft.holderName.trim(),
    routingCode: draft.routingCode.trim().toUpperCase(),
    accountNumber: draft.accountNumber.replace(/[\s-]/g, "").toUpperCase(),
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !verified) return;
    const error = validate(data, step === 0);
    if (error) {
      setError(error);
      return;
    }
    setError("");
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      // A different tab may have changed the account while this form was open.
      const latest = currentAccounts(await api.listBankAccounts()).find((a) => a.currency === currency);
      if (latest?.id !== old?.id || latest?.status !== old?.status) {
        toast("Bank details changed. Review the latest account first.", "frozen");
        saved();
        return;
      }
      await api.addBankAccount(data);
      saved();
      toast(currency + " account submitted for verification.", "verified");
    } catch (e) {
      setBusy(false);
      setError(errorText(e, "Couldn’t save this account. Check your bank accounts before retrying."));
    }
  }
  if (!verified)
    return (
      <Sheet
        title="Verification required"
        close={close}
        footer={
          <Link className="pill cta" href={PASSPORT_PATH}>
            View business profile
          </Link>
        }
      >
        <Caution>Verify your business before adding or replacing a bank account.</Caution>
      </Sheet>
    );
  return (
    <Sheet
      drawer={step !== 2}
      title={step === 2 ? "Review account" : heading}
      {...{ close, error, busy }}
      footer={
        <>
          <button
            type="button"
            className="pill secondary"
            disabled={busy}
            onClick={() => {
              if (!step) close();
              else {
                setError("");
                setStep(step - 1);
              }
            }}
          >
            {step ? "Back" : "Cancel"}
          </button>
          <button
            type="submit"
            form="bankForm"
            disabled={busy}
            className={"pill " + (step === 2 && replacing ? "cautionBtn" : "cta")}
          >
            {busy ? "Saving…" : step === 2 ? label + " account" : step === 1 ? "Review account" : "Continue"}
          </button>
        </>
      }
    >
      <form id="bankForm" className="settingForm" method="post" noValidate autoComplete="off" onSubmit={submit}>
        {step === 0 ? (
          <>
            <Selector
              label="Bank country"
              items={["IN", "AE"] as const}
              selected={country}
              choose={(next) => {
                setCountry(next);
                set("routingCode", "");
              }}
            />
            <Input
              label="Bank name"
              maxLength={100}
              value={draft.bankName}
              onChange={(e) => set("bankName", e.target.value)}
            />
            <Input
              label={routing}
              placeholder={india ? "HDFC0001234" : "EBILAEAD"}
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              value={draft.routingCode}
              onChange={(e) => set("routingCode", e.target.value)}
            />
          </>
        ) : step === 1 ? (
          <div key="details" className="settingForm">
            <Input
              label={india ? "Account number" : "Account number or IBAN"}
              maxLength={40}
              spellCheck={false}
              autoComplete="off"
              value={draft.accountNumber}
              onChange={(e) => set("accountNumber", e.target.value)}
            />
            <Input
              label="Account holder"
              placeholder="As shown by the bank"
              maxLength={150}
              value={draft.holderName}
              onChange={(e) => set("holderName", e.target.value)}
            />
          </div>
        ) : (
          <>
            <Info title={currency + " · " + (india ? "India" : "UAE")}>{data.bankName}</Info>
            <Info title="Account">•••• {data.accountNumber.slice(-4)}</Info>
            <Info title={routing}>{data.routingCode}</Info>
            <Info title="Account holder">{data.holderName}</Info>
            <Caution>
              {replacing ? "This immediately retires " + old.accountMasked + ". " : ""}The new account needs
              verification before use.
            </Caution>
          </>
        )}
      </form>
    </Sheet>
  );
}

function Rejection({ reason }: { reason: string }) {
  const [part, show] = useState(0);
  const chunks = reason.match(/.{1,90}(?:\s|$)|.{1,90}/gu) ?? [reason];
  return (
    <div className="reason">
      <Caution tone="red">{chunks[part]}</Caution>
      <Pager index={part} count={chunks.length} title="reason" onChange={show} />
    </div>
  );
}
function AccountDetails({ account: a }: { account: BankAccount }) {
  return (
    <>
      <div className="accountLine">
        <strong>
          {a.currency} · {a.accountMasked}
        </strong>
        <BankStatus status={a.status} />
      </div>
      <Info title="Bank">{a.bankName}</Info>
      <Info title={a.country === "IN" ? "India · IFSC" : "UAE · SWIFT / BIC"}>{a.routingCode}</Info>
      <Info title="Added">{formatDay(a.createdAt)}</Info>
      {a.status === "pending" && <Caution>Verification is in progress.</Caution>}
      {a.status === "rejected" && (
        <Rejection reason={a.rejectedReason || "Check the bank details and submit a corrected account."} />
      )}
    </>
  );
}
export function BankAccounts({ accounts, verified }: BankProps) {
  const [selected, setSelected] = useState<BankAccount | null>(null);
  const [history, setHistory] = useState<number | null>(null);
  const [edit, start] = useState<Edit | null>(null);
  const rows = accounts.data;
  if (!rows) return <Load {...accounts} label="bank accounts" />;
  const active = currentAccounts(rows);
  const page = Math.min(history ?? 0, rows.length - 1);
  const current = selected ?? (history !== null ? rows[page] : null);
  function close() {
    setSelected(null);
    setHistory(null);
    start(null);
  }
  return (
    <div className="bankGrid">
      <div className="bankHeader">
        <Head
          title={
            <>
              <span className="desktopTitle">Bank accounts</span>
              <span className="mobileTitle">Linked accounts</span>
            </>
          }
          sub="One account per currency"
        >
          <button className="pill secondary" disabled={!rows.length} onClick={() => setHistory(0)}>
            <Icon name="clock" />
            History
          </button>
        </Head>
      </div>
      {DISPLAY_CURRENCIES.map((currency) => {
        const a = active.find((a) => a.currency === currency);
        return a ? (
          <button className={"accountNote " + currency} key={currency} onClick={() => setSelected(a)}>
            <span className="waves" />
            <span className="facade object" />
            <span className="accountData">
              <span className="bankTitle">
                <span className="code">{currency}</span>
                <BankStatus status={a.status} />
              </span>
              <Labels title={a.bankName} sub={a.accountMasked} />
            </span>
            <Arrow />
          </button>
        ) : (
          <button key={currency} className={"newBank " + currency} onClick={() => start({ currency })}>
            <Tile name={verified ? "plus" : "lock"} />
            <Labels
              title={"Add " + currency + " account"}
              sub={verified ? "For payments in " + currency : "Verify your business first"}
            />
            <Icon name="chevron-right" />
          </button>
        );
      })}
      {current && (
        <Sheet
          title={selected ? "Account details" : "Account history"}
          close={close}
          footer={
            selected ? (
              <>
                <button
                  className="pill secondary"
                  onClick={() => {
                    start({ currency: current.currency, old: current });
                    setSelected(null);
                  }}
                >
                  {current.status === "rejected" ? "Correct details" : "Replace account"}
                </button>
                <button className="pill cta" onClick={close}>
                  Done
                </button>
              </>
            ) : (
              <>
                <Pager title="account" count={rows.length} index={page} onChange={setHistory} />
                <button className="pill cta" onClick={close}>
                  Done
                </button>
              </>
            )
          }
        >
          <AccountDetails key={current.id} account={current} />
        </Sheet>
      )}
      {edit && (
        <Editor
          {...edit}
          verified={verified}
          close={close}
          saved={() => {
            close();
            accounts.reload();
          }}
        />
      )}
    </div>
  );
}
