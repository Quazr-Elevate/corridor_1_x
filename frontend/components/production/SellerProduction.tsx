"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { trade, type Production } from "@/lib/trade";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { contractPath, itemPath, shippingPath } from "@/lib/sellerHome";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { Textarea } from "@/components/ui/Field";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { LotCover } from "@/components/market/LotPhoto";
import { Calendar, Meter, Week } from "./Dates";
import {
  editable,
  format,
  initialDate,
  loadProduction,
  milestones,
  progress,
  readProduction,
  shift,
  stamp,
  type Feed,
} from "./model";

function revision(data: Feed) {
  const { production: p } = data;
  return JSON.stringify([
    data.code,
    data.suspended,
    p.dealStatus,
    p.latestShipment,
    p.updates.length,
    p.updates[0]?.createdAt,
    p.risk?.readyDate,
    p.risk?.noticeDueAt,
    p.risk?.flaggedAt,
    p.risk?.noticeFiledAt,
    p.risk?.noticeMissedAt,
  ]);
}

export function SellerProduction({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const request = useCallback(async () => {
    try {
      return { data: await loadProduction(id) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 409)
        return { message: "Awaiting an active purchase contract" };
      if (e instanceof ApiError && [401, 403, 404].includes(e.status))
        return { message: "This trade is unavailable." };
      throw e;
    }
  }, [id]);
  const resource = useResource(request);
  const data = resource.data?.data;
  const [busy, lock] = useState(false);
  const [result, announce] = useState("");
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => announce(""), 2600);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms readiness">
        <div className="ts-bar">
          <Link href={itemPath(id) + "/trade"} className="ts-circle" aria-label="Back to negotiation">
            <Icon name="arrow-left" />
          </Link>
          <h1 aria-live="polite" data-success={!!result}>
            <span>{result || "Shipment readiness"}</span>
            <span>{result || "Production"}</span>
          </h1>
          {data && <small>{data.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button
            className="ts-circle"
            aria-label="Refresh production"
            disabled={busy}
            onClick={resource.reload}
          >
            <Icon name="refresh" />
          </button>
        </div>
        {data ? (
          <Workspace
            key={revision(data)}
            {...{ data, id, busy, lock, announce }}
            save={(updated) => resource.replace(() => ({ data: updated }))}
            reload={resource.reload}
          />
        ) : (
          <section className="paper ts-blank" role="status">
            <h2>
              {resource.data?.message ||
                (resource.failed ? "Couldn’t load production." : "Loading production…")}
            </h2>
            {(resource.failed || resource.data?.message) && (
              <>
                <button className="ts-pill" onClick={resource.reload}>
                  Try again
                </button>
                <Link href={contractPath(id)} className="ts-second">
                  Purchase contract
                </Link>
              </>
            )}
          </section>
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

type View = "summary" | "edit" | "review" | "notice" | "confirm";
type Tab = "Update" | "History" | "Journey";
type Details = { title: string; text: string };
type Show = (details: Details) => void;
type Props = {
  data: Feed;
  id: string;
  busy: boolean;
  lock: (b: boolean) => void;
  announce: (message: string) => void;
  save: (d: Feed) => void;
  reload: () => void;
};

function Workspace({ data, id, busy, lock, announce, save, reload }: Props) {
  const { production: p, code, rfq, sheet, suspended } = data;
  const { risk, latestShipment: deadline, dealStatus: status } = p;
  const writable = editable(p) && !suspended;
  const start: View = writable && !risk && status !== "CONTRACTED" ? "edit" : "summary";
  const [view, setView] = useState<View>(start);
  const [tab, select] = useState<Tab>("Update");
  const [note, setNote] = useState(""),
    [reason, setReason] = useState("");
  const [ready, setReady] = useState(initialDate(p));
  const [details, show] = useState<Details>(),
    [calendar, openCalendar] = useState(false);
  const writing = useRef(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!risk || risk.noticeFiledAt || risk.noticeMissedAt) return;
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [risk]);
  const step = progress(status);
  const product = sheet?.product || rfq.productName;
  const filed = risk?.noticeFiledAt;
  const late = ready > deadline;
  const overdue = risk && (risk.noticeMissedAt || Date.parse(risk.noticeDueAt) <= now);
  const picker = {
    ready,
    deadline,
    choose: (day: string) => {
      setReady(day);
      openCalendar(false);
    },
  };
  const back = (to: View) => (
    <button
      className="ts-circle"
      onClick={() => {
        if (to === "summary" && view === "edit") setReady(initialDate(p));
        setView(to);
      }}
      aria-label="Back"
    >
      <Icon name="arrow-left" />
    </button>
  );
  const detail = (title: string, text: string) => (
    <button className="pr-detail" onClick={() => show({ title, text })}>
      <div>
        <small>{title}</small>
        <p>{text}</p>
      </div>
      <Icon name="chevron-right" />
    </button>
  );
  async function submit() {
    const notice = view === "confirm";
    if (busy || writing.current || suspended) return;
    if (
      notice
        ? !risk || filed || reason.trim().length < 10
        : !writable || !ready || note.trim().length < 3 || view !== "review"
    )
      return;
    writing.current = true;
    lock(true);
    try {
      // Recheck the specific risk being acknowledged, including changes in another tab.
      const current = { ...data, ...(await readProduction(code)) };
      if (revision(current) !== revision(data)) {
        save(current);
        announce("Trade changed");
        return;
      }
      const production = notice
        ? await trade.forceMajeureNotice(code, reason.trim())
        : await trade.postProductionUpdate(code, { readyDate: ready, note: note.trim() });
      if (production.dealCode !== code) {
        reload();
        return;
      }
      save({ ...data, production });
      announce(notice ? "Notice filed" : production.updates[0]?.held ? "Held for review" : "Update sent");
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404, 409].includes(e.status)) reload();
      show({
        title: notice ? "Check notice" : "Check update",
        text:
          e instanceof ApiError
            ? e.message
            : "Could not confirm receipt. Refresh production before trying again.",
      });
    } finally {
      writing.current = false;
      lock(false);
    }
  }
  let content: ReactNode, actions: ReactNode;
  if (view === "edit") {
    content = (
      <>
        <div className="ts-line">
          <h2>{p.updates.length ? "Update readiness" : "First ready date"}</h2>
          <button className="ts-pill" onClick={() => openCalendar(true)} aria-label="Choose ready date">
            <Icon name="calendar" />
            {ready ? format(ready) : "Set date"}
          </button>
        </div>
        <Meter {...picker} />
        <Week {...picker} />
        <Textarea
          className="pr-note"
          label="Production note"
          maxLength={1000}
          placeholder="What has changed?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {risk && (
          <small className="pr-warning">
            {filed ? "Notice filed" : "Notice due " + stamp(risk.noticeDueAt)}
          </small>
        )}
      </>
    );
    actions = (
      <>
        {start === "summary" && back("summary")}
        <button
          className="ts-main"
          disabled={!ready || note.trim().length < 3}
          onClick={() => setView("review")}
        >
          Review update <Icon name="arrow-right" />
        </button>
      </>
    );
  } else if (view === "review") {
    content = (
      <>
        <h2>Review update</h2>
        <Meter {...picker} />
        <Facts
          rows={[
            ["Previous", initialDate(p) ? format(initialDate(p), true) : "First update"],
            ["Proposed", format(ready, true)],
          ]}
        />
        {detail("Production note", note.trim())}
        <p className="pr-tip" data-risk={late}>
          {late
            ? risk
              ? filed
                ? "The filed notice stays on record."
                : "Notice deadline unchanged · " + stamp(risk.noticeDueAt)
              : "Sending this will flag the shipment at risk."
            : risk
              ? "Sending this will clear the open risk."
              : "This date meets the shipment deadline."}
        </p>
      </>
    );
    actions = (
      <>
        {back("edit")}
        <button className="ts-main" onClick={submit}>
          {busy ? "Sending…" : "Send update"} <Icon name="check" />
        </button>
      </>
    );
  } else if (risk && (view === "notice" || view === "confirm")) {
    const review = view === "confirm";
    content = (
      <>
        <h2>{review ? "Review notice" : "Force majeure notice"}</h2>
        <Facts
          rows={[
            ["Ready on", format(risk.readyDate, true)],
            ["Notice due", stamp(risk.noticeDueAt)],
          ]}
        />
        {review ? (
          <div className="pr-copy">
            <TextPages text={reason.trim()} />
          </div>
        ) : (
          <Textarea
            className="pr-note"
            label="What caused the delay?"
            placeholder="Describe the event, when it happened and its impact."
            value={reason}
            maxLength={1000}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <small>
          {overdue
            ? "Late filing will not remove a recorded missed deadline."
            : review
              ? "Filing sends this notice to Corridor One X."
              : "Include at least 10 characters."}
        </small>
      </>
    );
    actions = (
      <>
        {back(review ? "notice" : "summary")}
        {review ? (
          <HoldButton className="ts-hold" block holdMs={1000} loading={busy} onCommit={submit}>
            Hold to file · 1s
          </HoldButton>
        ) : (
          <button className="ts-main" disabled={reason.trim().length < 10} onClick={() => setView("confirm")}>
            Review notice <Icon name="arrow-right" />
          </button>
        )}
      </>
    );
  } else if (risk) {
    content = (
      <>
        <h2>{filed ? "Notice received" : overdue ? "Notice overdue" : "Shipment at risk"}</h2>
        <Meter ready={risk.readyDate} deadline={deadline} />
        <Facts
          rows={[["Notice due", stamp(risk.noticeDueAt)], ...(filed ? [["Filed", stamp(filed)]] : [])]}
        />
        <p>
          {risk.noticeMissedAt
            ? "The missed deadline remains on record."
            : filed
              ? "The shipment remains at risk."
              : "File a notice if an event outside your control caused the delay."}
        </p>
        {filed && risk.noticeReason && (
          <button
            className="ts-pill"
            onClick={() => show({ title: "Filed notice", text: risk.noticeReason! })}
          >
            View notice
          </button>
        )}
      </>
    );
    actions = (
      <>
        {writable && (
          <button className={filed ? "ts-main" : "ts-second"} onClick={() => setView("edit")}>
            Revise date
          </button>
        )}
        {!filed && !suspended && (
          <button className="ts-main" onClick={() => setView("notice")}>
            {overdue ? "File late notice" : "Prepare notice"}
          </button>
        )}
      </>
    );
  } else {
    const title = suspended
      ? "Updates paused"
      : step === 0
        ? "Awaiting clearance"
        : step === 3
          ? "Inspection passed"
          : status.replaceAll("_", " ");
    content = (
      <>
        <h2>{title}</h2>
        <div className="pr-port">
          <strong>{step === 3 ? "Ready for loading" : code}</strong>
        </div>
        <p>
          {suspended
            ? "Production is read-only for this account."
            : step === 0
              ? "You can share a planned date now. Wait for clearance before starting production."
              : step === 3
                ? "Prepare the inspected goods for loading. Logistics confirms shipment."
                : "Production updates are closed for this trade."}
        </p>
        {initialDate(p) && <Facts rows={[["Last estimate", format(initialDate(p), true)]]} />}
      </>
    );
    actions = writable ? (
      <button className="ts-main" onClick={() => setView("edit")}>
        Plan ready date
      </button>
    ) : (
      <Link className="ts-main" href={shippingPath(id)}>
        Track shipment
      </Link>
    );
  }
  return (
    <>
      <div className="pr-grid" data-tab={tab} inert={busy}>
        <section className="paper pr-lot">
          <Link className="pr-photo" href={contractPath(id)}>
            <span className="sr-only">View purchase contract · </span>
            <span className="pr-image">
              <LotCover category={rfq.category} priority />
            </span>
            <div>
              <small>{code}</small>
              <h2>{product}</h2>
            </div>
            <div>
              <small>Ship by</small>
              <strong>{format(deadline, true)}</strong>
            </div>
            <Icon name="chevron-right" />
          </Link>
          <div className="pr-lot-info">
            <div>
              <small>Shipment deadline</small>
              <h2>{format(deadline, true)}</h2>
            </div>
            <Facts
              rows={
                sheet
                  ? [
                      [
                        "Quantity",
                        sheet.quantity.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") + " " + sheet.unit,
                      ],
                      ["Packaging", sheet.packaging],
                      ["Loading port", sheet.portOfLoading],
                    ]
                  : [
                      ["Trade", code],
                      ["Status", status.replaceAll("_", " ")],
                    ]
              }
            />
            <Link href={contractPath(id)} className="ts-second">
              Purchase contract <Icon name="chevron-right" />
            </Link>
          </div>
        </section>
        <nav className="pr-tabs" aria-label="Production views">
          {(["Update", "History", "Journey"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
              {t}
            </button>
          ))}
        </nav>
        <section className="paper pr-work" aria-busy={busy}>
          <div className={"pr-content pr-" + view} key={view}>
            {content}
          </div>
          <div className="pr-actions">{actions}</div>
        </section>
        <aside className="paper pr-side">
          <Journey {...{ step, show, status }} />
          <History {...{ p, show }} />
          <div className="pr-tip">
            {!editable(p) ? (
              <p>
                {step === 3
                  ? "Inspection passed. Logistics confirms shipment."
                  : "Production updates are closed."}
              </p>
            ) : ready ? (
              <>
                <b>Inspection planning</b>
                <p>
                  Logistics must book by {format(shift(ready, -7), true)} for a {format(ready)} ready date.
                </p>
              </>
            ) : (
              <p>Logistics books the first inspection at least seven days before readiness.</p>
            )}
          </div>
        </aside>
      </div>
      {calendar && (
        <Dialog title="Ready date" close={() => openCalendar(false)}>
          <Calendar {...picker} />
        </Dialog>
      )}
      {details && (
        <Dialog title={details.title} close={() => show(undefined)}>
          <TextPages text={details.text} />
        </Dialog>
      )}
    </>
  );
}

function Facts({ rows }: { rows: (string | null | undefined)[][] }) {
  return (
    <div className="pr-facts">
      {rows.map(([label, value]) => (
        <div key={label} className="ts-line">
          <small>{label}</small>
          <b title={value || undefined}>{value || "—"}</b>
        </div>
      ))}
    </div>
  );
}
function History({ p, show }: { p: Production; show: Show }) {
  const [page, set] = useState(0);
  const updates = p.updates.slice(page * 3, page * 3 + 3);
  return (
    <div className="pr-history">
      <div className="ts-line">
        <h3>Updates</h3>
        <Pager count={Math.ceil(p.updates.length / 3)} {...{ page, set }} />
      </div>
      {updates.length ? (
        updates.map((u) => (
          <button
            key={u.createdAt}
            onClick={() =>
              show({
                title: u.held ? "Held for review" : "Production note",
                text: stamp(u.createdAt) + " · Ready " + format(u.readyDate, true) + " · " + u.note,
              })
            }
          >
            <div>
              <small>{stamp(u.createdAt)}</small>
              <b>
                Ready {format(u.readyDate)} {u.held && <em>In review</em>}
              </b>
              <p>{u.note}</p>
            </div>
            <Icon name="chevron-right" />
          </button>
        ))
      ) : (
        <p>No updates yet.</p>
      )}
    </div>
  );
}
function Journey({ step, status, show }: { step: number; status: string; show: Show }) {
  const info = [
    "Your purchase contract is in effect.",
    step >= 1 ? "Clearance to start production received." : "Wait for clearance before starting production.",
    step > 2 ? "Production is complete." : "Logistics confirms production. Keep your ready date current.",
    step >= 3 ? "The goods passed inspection." : "Logistics arranges the independent inspection.",
    "Logistics confirms loading and shipment.",
  ];
  return (
    <div className="pr-journey">
      <div className="ts-line">
        <h3>Journey</h3>
        <small>{step === 1 ? "Cleared" : status.replaceAll("_", " ").toLowerCase()}</small>
      </div>
      <div className="pr-freight" role="img" aria-label="Freight container" />
      <div className="pr-rail">
        {milestones.map((m, i) => (
          <button
            key={m}
            aria-current={step === i ? "step" : undefined}
            data-done={step >= i}
            onClick={() => show({ title: m, text: info[i] })}
          >
            <i>{i < step ? <Icon name="check" /> : i + 1}</i>{" "}
            {m}
          </button>
        ))}
      </div>
    </div>
  );
}
