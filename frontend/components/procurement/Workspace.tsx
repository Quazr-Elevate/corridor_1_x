"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api";
import { trade, type Rfq, type DealChat } from "@/lib/trade";
import { requests, quantity } from "@/components/buyer/model";
import { RfqForm } from "@/components/trade/RfqForm";
import { Facts, Frame, Hero, Icon, TradeRevision, Wait, photo, useRead, Switcher, Pager, useCapacity } from "./Kit";
import { requestRows } from "./Request";
import { Offers } from "./Offers";
import { Messages, Counters, Samples } from "./Negotiation";
import { Agreements } from "./Agreements";
import { Journey, Shipping, Payments } from "./Fulfilment";
import { Delivery, Claims } from "./Delivery";
import { Feedback, Reporting } from "./Feedback";

const sections = [
  "Offers",
  "Request",
  "Messages",
  "Counters",
  "Samples",
  "Term sheet",
  "Letter of intent",
  "Sales contract",
  "Journey",
  "Shipping files",
  "Payments",
  "Delivery",
  "Claims",
  "Rating",
  "Private report",
];
const anchors = [
  "offers",
  "request",
  "messages",
  "counters",
  "samples",
  "terms",
  "loi",
  "contract",
  "journey",
  "shipping",
  "payments",
  "delivery",
  "claims",
  "rating",
  "report",
];
function recommended(chat?: DealChat) {
  switch (chat?.dealStatus) {
    case "NEGOTIATING":
      return 2;
    case "LOI_SIGNED":
      return 7;
    case "CONTRACTED":
      return 10;
    case "DELIVERED":
    case "ARRIVED":
      return 11;
    case "DISPUTED":
      return 12;
    case "CLOSED":
      return 13;
    default:
      return chat ? 8 : 0;
  }
}
export interface Context {
  code: string;
  chat: DealChat;
  write: boolean;
  currency: string | null;
  refresh: () => void;
}
export function Workspace({ id, quality }: { id: string; quality: boolean }) {
  const record = useRead(id, () => trade.getRfq(encodeURIComponent(id)));
  const [local, change] = useState<Rfq>(),
    [sent, success] = useState(false);
  const r = local ?? record.data;
  if (!r)
    return (
      <Frame title="Request">
        <section className="bs-card">
          <Wait {...record} />
        </section>
      </Frame>
    );
  if (r.status === "draft")
    return (
      <RfqForm
        rfq={r}
        quality={quality}
        onChange={change}
        onSubmitted={(x) => {
          change(x);
          success(true);
        }}
      />
    );
  if (sent)
    return (
      <Frame title="Confirmation">
        <section className="bs-card bs-empty">
          <svg className="bs-tick" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="39" />
            <path d="M22 40 35 53 58 27" pathLength="1" />
          </svg>
          <h1>Request submitted</h1>
          <p>{r.dealCode} · Awaiting trade desk review</p>
          <button className="primary" onClick={() => success(false)}>
            Track request <Icon name="arrow-right" />
          </button>
          <Link href={requests}>All requests</Link>
        </section>
      </Frame>
    );
  return (
    <TradeRevision.Provider value={record.version}>
      <Deal
        rfq={r}
        pending={record.pending}
        reload={() => {
          change(undefined);
          record.refresh();
        }}
      />
    </TradeRevision.Provider>
  );
}
function Deal({ rfq: r, pending, reload }: { rfq: Rfq; pending: boolean; reload: () => void }) {
  const [hash, H] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const read = () => H(location.hash.slice(1));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const status = useRead(JSON.stringify([r.id, r.dealCode]), async () => {
    const [offers, chat] = await Promise.all([
      trade.listOffers(r.id),
      r.dealCode
        ? trade.dealChat(r.dealCode).catch((e) => {
            if (e instanceof ApiError && e.status === 404) return undefined;
            throw e;
          })
        : undefined,
    ]);
    if (chat && (chat.side !== "buyer" || chat.dealCode !== r.dealCode)) throw new Error("Buyer access required");
    return { offers: offers.items, chat };
  });
  if (!status.data)
    return (
      <Frame title="Request">
        <section className="bs-card">
          <Wait {...status} />
        </section>
      </Frame>
    );
  const refreshing = pending || status.pending;
  const { offers, chat } = status.data,
    items = chat ? sections : sections.slice(0, 2);
  const selected = hash.startsWith("offer-") ? 0 : anchors.indexOf(hash);
  const active = selected >= 0 && selected < items.length ? selected : recommended(chat);
  const go = (i: number) => {
    window.location.hash = anchors[i];
    H(anchors[i]);
  };
  const ctx = chat
    ? {
        code: chat.dealCode,
        chat,
        write: chat.canWrite && !chat.suspended,
        currency: offers.find((x) => x.unlocked && x.status === "published")?.currency ?? null,
        refresh: status.refresh,
      }
    : undefined;
  return (
    <Frame
      title={r.dealCode ?? "Request"}
      tools={
        <button aria-label="Refresh trade" className="round" disabled={refreshing} aria-busy={refreshing} onClick={reload}>
          <Icon name="refresh" />
        </button>
      }
    >
      <h1 className="sr-only">RFQ workspace · {r.productName}</h1>
      <div className="bs-grid bs-deal">
        <aside className="bs-card bs-summary">
          <Hero
            src={photo(r.category)}
            eyebrow={chat?.dealStatus.replaceAll("_", " ") ?? r.tracking}
            title={r.productName}
            sub={quantity(r.quantity, r.unit)}
          />
          <Menu items={items} active={active} go={go} />
        </aside>
        <section className="bs-card bs-main">
          <div className="spread bs-changer">
            <Switcher {...{ items, active, go }} />
            <div>
              <button
                className="round"
                disabled={!active}
                aria-label="Previous section"
                onClick={() => go(active - 1)}
              >
                <Icon name="chevron-left" />
              </button>
              <button
                className="round"
                disabled={active + 1 === items.length}
                aria-label="Next section"
                onClick={() => go(active + 1)}
              >
                <Icon name="chevron-right" />
              </button>
            </div>
          </div>
          <div className="bs-pane" key={active} inert={refreshing} aria-busy={refreshing}>
            {active === 0 ? (
              <Offers
                rfq={r}
                refreshing={refreshing}
                chosen={!!chat}
                offers={offers}
                refresh={() => {
                  if (!chat && hash.startsWith("offer-"))
                    history.replaceState(history.state, "", location.pathname);
                  H("");
                  status.refresh();
                }}
              />
            ) : active === 1 ? (
              <>
                <h2>Your request</h2>
                <Facts items={requestRows(r)} />
              </>
            ) : (
              ctx && <Section ctx={ctx} index={active} />
            )}
          </div>
        </section>
      </div>
    </Frame>
  );
}
function Menu({ items, active, go }: { items: string[]; active: number; go: (n: number) => void }) {
  const { ref, size } = useCapacity(44, 8);
  const [offset, set] = useState<number>();
  const count = Math.ceil(items.length / size);
  const page = Math.min(count - 1, offset ?? Math.floor(active / size));
  return (
    <div className="bs-inset">
      <div className="bs-lines" ref={ref}>
        {items.slice(page * size, (page + 1) * size).map((s, i) => (
          <button
            className="bs-line"
            key={s}
            aria-current={active === page * size + i}
            onClick={() => {
              set(undefined);
              go(page * size + i);
            }}
          >
            <b>{s}</b>
            <Icon name="chevron-right" />
          </button>
        ))}
      </div>
      <Pager count={count} page={page} set={set} />
    </div>
  );
}
function Section({ ctx, index }: { ctx: Context; index: number }) {
  switch (index) {
    case 2:
      return <Messages {...ctx} />;
    case 3:
      return <Counters {...ctx} />;
    case 4:
      return <Samples {...ctx} />;
    case 5:
    case 6:
    case 7:
      return <Agreements ctx={ctx} kind={index === 5 ? "terms" : index === 6 ? "loi" : "contract"} />;
    case 8:
      return <Journey {...ctx} />;
    case 9:
      return <Shipping {...ctx} />;
    case 10:
      return <Payments {...ctx} />;
    case 11:
      return <Delivery {...ctx} />;
    case 12:
      return <Claims {...ctx} />;
    case 13:
      return <Feedback {...ctx} />;
    case 14:
      return <Reporting {...ctx} />;
  }
}
