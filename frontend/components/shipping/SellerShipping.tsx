"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { trade, money } from "@/lib/trade";
import { condition } from "@/components/payments/model";
import { KIND, STATUS } from "@/components/trade/DealPayments";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { contractPath, paymentPath, disputePath, itemPath, productionPath } from "@/lib/sellerHome";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Voyage } from "@/components/seller/Workspace";
import { Icon } from "@/components/ui/Icon";
import { Dialog, Pager } from "@/components/quotation/Fields";
import { TextPages } from "@/components/negotiation/Conversation";
import { LotCover } from "@/components/market/LotPhoto";
import { format } from "@/components/production/model";
import { Copy, Reader } from "./Reader";
import { loadShipping, progress, fileKinds, type Shipment } from "./model";

export function SellerShipping({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const [panel, setPanel] = useState<Panel | null>(null);
  const { data: wallet } = useResource(api.getWallet);
  const request = useCallback(async () => {
    try {
      return await loadShipping(id);
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) return "unavailable";
      throw e;
    }
  }, [id]);
  const { data, failed, reload } = useResource(request);
  const shipment = data && typeof data !== "string" ? data : null;
  return (
    <div className="seller-home term-home" data-mode={dark ? "dark" : "light"}>
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="terms shipping">
        <div className="ts-bar">
          <Link href={itemPath(id) + "/trade"} className="ts-circle" aria-label="Back to negotiation">
            <Icon name="arrow-left" />
          </Link>
          <h1>
            Shipment<span> tracking</span>
          </h1>
          {shipment && <small>{shipment.code}</small>}
          <Theme {...{ dark, toggle }} />
          <button className="ts-circle" aria-label="Refresh shipment" onClick={reload}>
            <Icon name="refresh" />
          </button>
        </div>
        {shipment ? (
          <Workspace key={shipment.code} data={shipment} {...{ id, dark, reload }} />
        ) : (
          <section className="paper ts-blank" role="status">
            <h2>
              {failed ? "Couldn’t load tracking." : data ? "This trade is unavailable." : "Loading shipment…"}
            </h2>
            {(failed || data) && (
              <button className="ts-pill" onClick={reload}>
                Try again
              </button>
            )}
          </section>
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}

function Marine({ dark }: { dark: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const paused = useRef(false);
  const src = "/media/seller/voyage-" + (dark ? "dark" : "light");
  const start = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (!el.src) el.src = src + ".mp4";
    void el.play().catch(() => setPlaying(false));
  }, [src]);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (motion.matches || document.hidden || paused.current) video.current?.pause();
      else start();
    };
    update();
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [start]);
  return (
    <div className="sh-sea">
      <video
        key={src}
        ref={video}
        aria-label="Illustrative vessel at sea"
        muted
        playsInline
        loop
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        poster={src + ".webp"}
      />
      <button
        className="ts-pill"
        onClick={() => {
          paused.current = playing;
          if (playing) video.current?.pause();
          else start();
        }}
      >
        {playing ? "Pause" : "Play"}
      </button>
      <small>Vessel illustration</small>
    </div>
  );
}

function History({ data, full = false }: { data: Shipment; full?: boolean }) {
  const { timeline: t, deadline } = data;
  const { last, stopped } = progress(t, deadline);
  const [page, set] = useState(Math.max(0, Math.floor(last / 5)));
  const offset = full ? page * 5 : Math.max(0, Math.min(t.steps.length - 3, last - 1));
  return (
    <>
      <ol className="sh-steps">
        {t.steps.slice(offset, offset + (full ? 5 : 3)).map((s) => (
          <li key={s.status} data-state={s.state} aria-current={s.state === "current" ? "step" : undefined}>
            <span>{s.state === "done" && <Icon name="check" size={15} />}</span>
            <b>{s.label}</b>
            <small>
              {s.reachedAt
                ? format(s.reachedAt, full)
                : stopped
                  ? "—"
                  : s.state === "upcoming"
                    ? "Upcoming"
                    : "—"}
            </small>
          </li>
        ))}
      </ol>
      {full && <Pager {...{ page, set }} count={Math.ceil(t.steps.length / 5)} />}
    </>
  );
}

function Schedule({ code }: { code: string }) {
  const [page, set] = useState<number>();
  const { data, failed, reload } = useResource(useCallback(() => trade.listMilestones(code), [code]));
  if (failed)
    return (
      <button className="ts-second" onClick={reload}>
        Retry payment schedule
      </button>
    );
  if (!data?.length) return <p>{data ? "No payments scheduled." : "Loading payments…"}</p>;
  const active = Math.min(page ?? Math.max(0, data.findIndex((m) => m.status === "open")), data.length - 1);
  const m = data[active];
  return (
    <>
      <div>
        <p>
          {KIND[m.kind]} · {STATUS[m.status].label}
        </p>
        <strong>{money(m.amountMinor, m.currency)}</strong>
        <p>{condition(m)}</p>
      </div>
      <small>Contract amount before any claim adjustment.</small>
      <Pager page={active} set={set} count={data.length} />
    </>
  );
}

type Tab = "Tracking" | "Files" | "History";
const tabs: Tab[] = ["Tracking", "Files", "History"];

function Workspace({
  data,
  id,
  dark,
  reload,
}: {
  data: Shipment;
  id: string;
  dark: boolean;
  reload: () => void;
}) {
  const { timeline: t, code, sheet, product, files, deadline } = data;
  const query = useSearchParams();
  const [tab, selectTab] = useState<Tab>(query.get("tab") === "files" ? "Files" : "Tracking");
  const [dialog, show] = useState<
    "Trade history" | "Shipment details" | "Shipment update" | "Payment schedule"
  >();
  const [selected, select] = useState<string>();
  const [sea, setSea] = useState(false);
  const [filePage, setFilePage] = useState(0);
  const index = files?.findIndex((f) => f.id === selected) ?? -1;
  const file = files?.[index];
  const count = files?.length ?? 0;
  const page = Math.max(0, Math.min(filePage, Math.ceil(count / 3) - 1));
  const info = progress(t, deadline);
  const { date, sailing, late, stopped, note } = info;
  const ports = { origin: sheet?.portOfLoading ?? null, destination: sheet?.destinationPort ?? null };
  const quantity = sheet
    ? sheet.quantity.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") + " " + sheet.unit
    : null;
  const facts = [
    ["Quantity", quantity],
    ["Packaging", sheet?.packaging],
    ["Loading port", ports.origin],
    ["Destination", ports.destination],
  ];
  const switchTab = (next: Tab) => {
    select(undefined);
    selectTab(next);
  };
  const open = (n: number) => {
    select(files?.[n].id);
    setFilePage(Math.floor(n / 3));
  };
  const details = [
    code,
    product,
    ...facts.map(([k, v]) => k + ": " + (v || "Pending")),
    t.vessel,
    t.eta && "Estimated arrival " + format(t.eta, true),
    t.blNumber && "B/L " + t.blNumber,
  ]
    .filter(Boolean)
    .join(" · ");
  const action =
    t.status === "DISPUTED" ? (
      <Link className="ts-main" href={disputePath(id, "shipping")}>View dispute <Icon name="arrow-right" /></Link>
    ) : stopped || late ? (
      <button className="ts-main" onClick={() => show("Shipment update")}>
        {late ? "Check status" : "View details"} <Icon name="arrow-right" />
      </button>
    ) : ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION"].includes(t.status) ? (
      <Link className="ts-main" href={productionPath(id)}>
        View readiness <Icon name="arrow-right" />
      </Link>
    ) : t.status === "INSPECTED" && count ? (
      <button className="ts-main" onClick={() => open(0)}>
        Review files <Icon name="arrow-right" />
      </button>
    ) : ["SHIPPED", "ACCEPTED", "SETTLED", "CLOSED"].includes(t.status) ? (
      <button className="ts-main" onClick={() => show("Payment schedule")}>
        View payments <Icon name="arrow-right" />
      </button>
    ) : (
      <button className="ts-main" onClick={() => show("Shipment update")}>
        Shipment update <Icon name="arrow-right" />
      </button>
    );

  return (
    <>
      <div className="sh-grid" data-tab={file ? "Reader" : tab} data-alert={!!(late || stopped)}>
        <section className="paper sh-lot">
          <button className="sh-photo" onClick={() => show("Shipment details")}>
            <span className="sr-only">Shipment details · </span>
            <span className="sh-image">
              <LotCover category={data.category} priority />
            </span>
            <span>
              <small>{code}</small>
              <strong>{product}</strong>
            </span>
            <Icon name="chevron-right" />
          </button>
          <div className="sh-facts">
            <div>
              <small>Shipment reference</small>
              <h2>{code}</h2>
            </div>
            {facts.map(([k, v]) => (
              <div key={k} className="ts-line">
                <small>{k}</small>
                <b title={v || undefined}>{v || "—"}</b>
              </div>
            ))}
            <Link className="ts-second" href={contractPath(id)}>
              Purchase contract <Icon name="chevron-right" />
            </Link>
          </div>
        </section>
        <nav
          className="sh-tabs"
          aria-label="Shipment views"
          style={{ "--index": tabs.indexOf(file ? "Files" : tab) } as CSSProperties}
        >
          {tabs.map((name) => (
            <button key={name} aria-pressed={name === (file ? "Files" : tab)} onClick={() => switchTab(name)}>
              {name}
              {name === "Files" && files && " · " + count}
            </button>
          ))}
        </nav>
        <section className="paper sh-center">
          {file ? (
            <Reader
              key={file.id + file.createdAt}
              {...{ file, code, index, count }}
              select={open}
              back={() => select(undefined)}
            />
          ) : (
            <div className="sh-tracking">
              <button className="ts-line sh-status" onClick={() => show("Shipment update")}>
                <span>
                  <small>
                    {info.label}
                    {date && " · " + date.slice(0, 4)}
                  </small>
                  <strong>{date ? format(date) : "Pending"}</strong>
                </span>
                <span>
                  <b>{info.status}</b>
                  <small>
                    {t.vessel ||
                      (ports.origin && ports.destination ? ports.origin + " → " + ports.destination : code)}
                  </small>
                </span>
              </button>
              <div className="sh-map">
                {sea && sailing ? <Marine dark={dark} /> : <Voyage item={ports} elapsed={info.elapsed} />}
                {sailing && (
                  <button className="ts-pill sh-view" onClick={() => setSea(!sea)}>
                    <Icon name="ship" />
                    {sea ? "Map" : "Vessel"}
                  </button>
                )}
                {!sea && sailing && <small className="sh-caption">Illustrative route</small>}
              </div>
              <div className="sh-history">
                <div className="ts-line">
                  <h2 className="section-caption">Milestones</h2>
                  <button className="ts-pill" onClick={() => show("Trade history")}>
                    All {t.steps.length}
                    <Icon name="chevron-right" />
                  </button>
                </div>
                <History data={data} />
              </div>
            </div>
          )}
        </section>
        <section className="paper sh-side">
          <div className="ts-line">
            <h2>Documents</h2>
            {count > 3 ? (
              <Pager page={page} count={Math.ceil(count / 3)} set={setFilePage} />
            ) : (
              <small>{files && count}</small>
            )}
          </div>
          {!files ? (
            <div className="empty">
              <p>Couldn’t load files.</p>
              <button className="ts-pill" onClick={reload}>
                Try again
              </button>
            </div>
          ) : !count ? (
            <div className="empty">
              <Icon name="file" size={34} />
              <b>No files issued</b>
              <p>{stopped ? note : "Your seller copies will appear here."}</p>
            </div>
          ) : (
            <div className="sh-files">
              {files.slice(3 * page, 3 * page + 3).map((f, i) => {
                const [title, tag] = fileKinds[f.kind] || ["Document", "DOC"];
                return (
                  <button key={f.id} aria-pressed={file?.id === f.id} onClick={() => open(3 * page + i)}>
                    <i data-type={f.kind}>{tag}</i>
                    <span>
                      <b>{title}</b>
                      <small title={f.number}>{f.number}</small>
                    </span>
                    <Icon name="chevron-right" />
                  </button>
                );
              })}
            </div>
          )}
          {t.blNumber && <Copy key={t.blNumber} value={t.blNumber} label="Copy B/L number" />}
          <div className="sh-cue">
            <button onClick={() => show("Shipment update")}>
              {info.status}
              <Icon name="clock" />
            </button>
            <p>{note}</p>
            {action}
          </div>
        </section>
        {tab === "History" && !file && (
          <section className="paper sh-all">
            <h2>Trade history</h2>
            <History data={data} full />
          </section>
        )}
        <footer>
          {tab === "Tracking" && !file ? (
            action
          ) : (
            <button className="ts-second" onClick={() => switchTab("Tracking")}>
              <Icon name="arrow-left" />
              Back to tracking
            </button>
          )}
        </footer>
      </div>
      {dialog && (
        <Dialog title={dialog} close={() => show(undefined)}>
          {dialog === "Payment schedule" ? (
            <>
              <Schedule code={code} />
              <Link className="ts-second" href={paymentPath(id, "shipping")}>Full payment schedule <Icon name="arrow-right" /></Link>
            </>
          ) : dialog === "Trade history" ? (
            <History data={data} full />
          ) : (
            <>
              <TextPages text={dialog === "Shipment details" ? details : info.status + " · " + note} />
              {dialog === "Shipment details" ? (
                <Link className="ts-second" href={contractPath(id)}>
                  Purchase contract
                </Link>
              ) : (
                <button className="ts-second" onClick={() => show("Shipment details")}>
                  Shipment details
                </button>
              )}
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
