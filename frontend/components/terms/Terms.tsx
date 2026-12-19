"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { api, type Me } from "@/lib/api";
import { money, type TermSheet } from "@/lib/trade";
import { formatDay } from "@/lib/verification";
import { itemPath } from "@/lib/sellerHome";
import { useResource } from "@/lib/useResource";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon, type IconName } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { Textarea } from "@/components/ui/Field";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { LotCover } from "@/components/market/LotPhoto";
import { fields, groups, status, useTerms, type Feed } from "./model";

export function Terms({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const model = useTerms(id);
  const { data, busy, refresh, error, notice, setNotice } = model;
  const latest = data?.items[0];
  const [old, select] = useState<number>();
  const t = data?.items.find((row) => row.version === old) ?? latest;
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms">
        <div className="ts-bar">
          <Link href={itemPath(id) + "/trade"} className="ts-circle" aria-label="Back to negotiation">
            <Icon name="arrow-left" />
          </Link>
          <h1>Term sheet</h1>
          {data && <small>{data.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button
            className="ts-circle"
            disabled={busy}
            onClick={() => void refresh()}
            aria-label="Refresh terms"
          >
            <Icon name="refresh" />
          </button>
        </div>
        {t && latest && data ? (
          <Workspace
            key={[
              t.version,
              t.status,
              t.contentSha256,
              t.youAccepted,
              t.otherAccepted,
              data.writable,
              latest.version,
            ].join("-")}
            {...{ t, data, select, busy }}
            decide={model.decide}
          />
        ) : (
          <section className="paper ts-blank" role="status">
            <Icon name="stamp" size={36} />
            <h2>{error || (data ? "Awaiting term sheet" : "Loading terms…")}</h2>
            {error ? (
              <button className="ts-main" onClick={() => void refresh()}>
                Try again
              </button>
            ) : (
              data && <p>Corridor One X hasn’t issued terms for this trade yet.</p>
            )}
          </section>
        )}
        {notice && !busy && (
          <Dialog title="Term sheet" close={() => setNotice(null)}>
            {notice.ok && (
              <i className="ts-success">
                <Icon name="check" size={36} />
              </i>
            )}
            <p role="status">{notice.message}</p>
            <button className="ts-main" onClick={() => setNotice(null)}>
              Done
            </button>
          </Dialog>
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

const icons: Record<string, IconName> = {
  Changes: "refresh",
  Commercial: "vault",
  Product: "grain",
  Shipping: "ship",
};
type ReadValue = (label: string, value: string) => void;
type Modal = "Version history" | "Acceptance" | "Decline" | "Accept" | { label: string; value: string };
function Workspace({
  data,
  t,
  select,
  busy,
  decide,
}: {
  data: Feed;
  t: TermSheet;
  select: (n: number) => void;
  busy: boolean;
  decide: ReturnType<typeof useTerms>["decide"];
}) {
  const latest = data.items[0],
    archived = t !== latest;
  const agreed = data.items.find((row) => row.status === "agreed");
  const baseline =
    data.items.find((row) => row.status === "agreed" && row.version < t.version) ??
    data.items.find((row) => row.version < t.version);
  const terms = fields(t),
    before = baseline ? fields(baseline) : [];
  // A different fingerprint alone does not imply any seller-visible term changed.
  const changes = terms.flatMap(({ label, value }, i) =>
    baseline && label !== "Reference" && value !== before[i].value
      ? [{ label, value, old: before[i].value }]
      : [],
  );
  const tabs = baseline ? ["Changes", ...groups] : [...groups];
  const [section, setSection] = useState(0),
    [page, setPage] = useState(0);
  const [modal, show] = useState<Modal | null>(null),
    [reason, setReason] = useState(""),
    [problem, setProblem] = useState("");
  const close = () => {
    if (!busy) {
      show(null);
      setProblem("");
    }
  };
  const read: ReadValue = (label, value) => show({ label, value });
  const group = section - (baseline ? 1 : 0);
  const can = !archived && data.writable && t.status === "issued" && !t.youAccepted;
  const label = !data.writable && t.status === "issued" && !t.youAccepted ? "Read only" : status(t);
  const effect =
    t.status === "issued"
      ? (t.youAccepted
          ? "Your acceptance is recorded."
          : !data.writable
            ? "This trade is read only."
            : t.otherAccepted
              ? "Your acceptance finalises this version."
              : "Both parties must accept this version.") +
        (agreed ? ` Agreement replaces v${agreed.version} and voids documents issued against it.` : "")
      : t.status === "agreed"
        ? "Agreed " + formatDay(t.agreedAt) + ". Letters of intent are separate."
        : agreed
          ? `Version ${agreed.version} remains in effect.`
          : "This version is closed.";
  const history = (
    <button className="ts-pill" onClick={() => show("Version history")}>
      <Icon name="clock" />
      History
    </button>
  );
  const progress = (
    <div className="ts-progress">
      {[t.otherAccepted, t.youAccepted].map((ok, i) => (
        <div className="ts-step" key={i} data-ok={ok}>
          <i>
            <Icon name={ok ? "check" : "clock"} />
          </i>
          <div>
            <small>{i ? "You" : "Buyer"}</small>
            <b>{ok ? `Accepted v${t.version}` : t.status !== "issued" ? "Closed" : i ? label : "Pending"}</b>
          </div>
        </div>
      ))}
    </div>
  );
  const note = (
    <div className="ts-note">
      <Icon name="lock" />
      <p>{effect}</p>
    </div>
  );
  async function submit(note?: string) {
    const message = await decide(t, note);
    if (message) {
      setProblem(message);
      return;
    }
    show(null);
    setReason("");
  }
  return (
    <div className="ts-grid">
      <section className="paper ts-left">
        <div className="ts-summary">
          <div className="ts-photo">
            <LotCover category={data.category} sizes="(max-width:900px) 58px, 25vw" />
          </div>
          <div className="ts-goods">
            <small>
              Version {t.version} · {formatDay(t.issuedAt)}
            </small>
            <button onClick={() => read("Product", t.product)}>
              <span>{t.product}</span>
            </button>
            <button
              onClick={() =>
                read(
                  "Commercial summary",
                  terms
                    .slice(0, 4)
                    .map((f) => f.value)
                    .join(" · "),
                )
              }
            >
              <span>
                {money(t.priceMinor, t.currency)} / {t.unit} · {terms[1].value}
              </span>
            </button>
          </div>
          {history}
        </div>
        <div
          className="ts-tabs"
          style={{ "--index": section, "--count": tabs.length } as CSSProperties}
          aria-label="Review sections"
        >
          {tabs.map((tab, i) => (
            <button
              key={tab}
              aria-pressed={section === i}
              onClick={() => {
                setSection(i);
                setPage(0);
              }}
            >
              <Icon name={icons[tab]} />
              {tab}
              {i === 0 && baseline ? <b>{changes.length}</b> : <Icon name="chevron-right" />}
            </button>
          ))}
        </div>
        {history}
      </section>
      <section className="paper ts-review">
        <div className="ts-line">
          <div>
            <small>
              {group < 0
                ? `Version ${baseline?.version} → ${t.version}`
                : `Version ${t.version} · ${formatDay(t.issuedAt)}`}
            </small>
            <h2>{group < 0 ? "What changed" : tabs[section] + " terms"}</h2>
          </div>
          {group < 0 ? (
            <b className="ts-tag">
              {changes.length} {changes.length === 1 ? "change" : "changes"}
            </b>
          ) : (
            <Icon name={icons[tabs[section]]} size={26} />
          )}
        </div>
        {group < 0 && baseline ? (
          <div key={page} className="ts-changes">
            {!changes.length && (
              <p>No visible terms changed from v{baseline.version}. Review this version separately.</p>
            )}
            {changes.slice(page * 2, page * 2 + 2).map((c) => (
              <div key={c.label} className="ts-change">
                <h3>
                  <i>
                    <Icon name={c.label === "Delivery" ? "calendar" : "stamp"} />
                  </i>
                  {c.label}
                </h3>
                <div className="ts-pair">
                  {[baseline, t].map((row, i) => (
                    <button
                      key={row.version}
                      onClick={() =>
                        read(c.label + " · v" + row.version, (i ? c.value : c.old) ?? "Not specified")
                      }
                    >
                      <small>
                        v{row.version} · {row.status === "issued" ? "Proposed" : status(row)}
                      </small>
                      <strong>{(i ? c.value : c.old) ?? "Not specified"}</strong>
                    </button>
                  ))}
                  <i>
                    <Icon name="arrow-right" />
                  </i>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div key={tabs[section]} className="ts-fields">
            {terms.slice(group * 4, group * 4 + 4).map(({ label, value }) => (
              <button key={label} onClick={() => read(label, value ?? "Not specified")}>
                <small>{label}</small>
                <b>{label === "Reference" ? value?.slice(0, 12) : (value ?? "Not specified")}</b>
                <Icon name="chevron-right" />
              </button>
            ))}
          </div>
        )}
        <div className="ts-footer">
          <button className="ts-ref" onClick={() => read("Version reference", t.contentSha256)}>
            v{t.version} · {t.contentSha256.slice(0, 12)}
          </button>
          {group < 0 && changes.length > 2 ? (
            <Pager count={Math.ceil(changes.length / 2)} page={page} set={setPage} />
          ) : (
            <button className="ts-pill" onClick={() => setSection((section + 1) % tabs.length)}>
              {tabs[(section + 1) % tabs.length]}
              <Icon name="arrow-right" />
            </button>
          )}
        </div>
      </section>
      <section className="paper ts-decision">
        <div className="ts-line">
          <h3>Acceptance</h3>
          <b className="ts-tag" data-ready={can}>
            v{t.version} · {label}
          </b>
          {(can || archived) && (
            <button className="ts-details" onClick={() => show("Acceptance")}>
              {t.status === "issued" ? (t.otherAccepted ? "Buyer accepted" : "Buyer pending") : "Details"}
              <Icon name="chevron-right" />
            </button>
          )}
        </div>
        {progress}
        {note}
        <div className="ts-actions">
          {can ? (
            <>
              <button className="ts-main" onClick={() => show("Accept")}>
                Review v{t.version}
                <Icon name="arrow-right" />
              </button>
              <button className="ts-second" onClick={() => show("Decline")}>
                Decline
              </button>
            </>
          ) : (
            <>
              {archived ? (
                <button className="ts-main" onClick={() => select(latest.version)}>
                  Latest · v{latest.version}
                </button>
              ) : (
                <button className="ts-second" onClick={() => show("Acceptance")}>
                  Details
                </button>
              )}
              {t.declineNote ? (
                <button className="ts-second" onClick={() => read("Your reason", t.declineNote!)}>
                  Reason
                </button>
              ) : (
                history
              )}
            </>
          )}
        </div>
      </section>
      {modal && (
        <Dialog
          key={typeof modal === "string" ? modal : modal.label}
          title={
            typeof modal === "object"
              ? modal.label
              : modal === "Accept" || modal === "Decline"
                ? `${modal} v${t.version}?`
                : modal
          }
          close={close}
        >
          {typeof modal === "object" && <FullValue text={modal.value} />}
          {modal === "Version history" && (
            <History
              {...{ data, t }}
              pick={(n) => {
                select(n);
                close();
              }}
            />
          )}
          {modal === "Acceptance" && (
            <>
              {progress}
              {note}
            </>
          )}
          {modal === "Accept" && can && (
            <>
              <div className="ts-confirm">
                <b>
                  {money(t.priceMinor, t.currency)} {t.currency} / {t.unit}
                </b>
                <span>
                  {terms[1].value} · {t.incoterm}
                </span>
                <small>
                  {data.code} · {t.contentSha256.slice(0, 12)}
                </small>
              </div>
              {note}
              {problem && <p role="alert">{problem}</p>}
              <HoldButton
                className="ts-hold"
                block
                loading={busy}
                onCommit={() => submit()}
                holdMs={1000}
                icon="lock"
              >
                Accept v{t.version}
              </HoldButton>
            </>
          )}
          {modal === "Decline" && can && (
            <>
              <p>Tell Corridor One X what should change. Omit names and contact details.</p>
              <Textarea
                label="Reason for declining"
                placeholder="Describe the change…"
                counter
                rows={3}
                value={reason}
                disabled={busy}
                maxLength={500}
                onChange={(e) => {
                  setProblem("");
                  setReason(e.target.value);
                }}
              />
              <small role="status">{problem || "Enter at least 10 characters."}</small>
              <button
                className="ts-second ts-reject"
                disabled={busy || Array.from(reason.trim()).length < 10}
                onClick={() => void submit(reason.trim())}
              >
                {busy ? "Sending…" : "Send reason & decline"}
              </button>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}

function History({ data, t, pick }: { data: Feed; t: TermSheet; pick: (n: number) => void }) {
  const [page, set] = useState(Math.floor(data.items.indexOf(t) / 3));
  return (
    <>
      <div className="ts-timeline" key={page}>
        {data.items.slice(page * 3, page * 3 + 3).map((row) => (
          <button key={row.version} aria-pressed={t === row} onClick={() => pick(row.version)}>
            <i />
            <span>
              <b>Version {row.version}</b>
              <small>{formatDay(row.issuedAt)}</small>
            </span>
            <small>{status(row)}</small>
            <Icon name="chevron-right" />
          </button>
        ))}
      </div>
      <Pager count={Math.ceil(data.items.length / 3)} page={page} set={set} />
    </>
  );
}

function FullValue({ text }: { text: string }) {
  const [page, set] = useState(0);
  const pages = text.replace(/\s+/gu, " ").match(/[\s\S]{1,80}/gu) ?? [""];
  return (
    <>
      <p className="ts-text" key={page}>
        {pages[page]}
      </p>
      <Pager count={pages.length} page={page} set={set} />
    </>
  );
}
