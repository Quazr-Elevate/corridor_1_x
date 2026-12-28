import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Glyph } from "@/components/seller/Navigation";
import { LotCover } from "@/components/market/LotPhoto";
import { Pager } from "@/components/quotation/Fields";
import { samplePath } from "@/lib/sellerHome";
import { type Sample } from "@/lib/trade";
import { pageSize, position, stages, status, when, type Context, type Model } from "./model";

export function RequestQueue({ model, id, close }: { model: Model; id: string; close?: () => void }) {
  const { queue, offset, loadQueue, queueError } = model;
  return (
    <section className="panel requestQueue" aria-label="Pending requests">
      <div className="row">
        <h2 className="section-caption">To dispatch</h2>
        {queue && !queueError && <span className="count">{queue.total}</span>}
      </div>
      {queueError ? (
        <button className="secondary" onClick={() => loadQueue(offset)}>
          Retry requests
        </button>
      ) : !queue ? (
        <p>Loading requests…</p>
      ) : !queue.items.length ? (
        <p>No pending requests.</p>
      ) : (
        <div className="queueRows">
          {queue.items.map((it) => {
            const content = (
              <>
                <i>
                  <Glyph name="box" />
                </i>
                <span>
                  <b title={it.product}>{it.product}</b>
                  <small>{it.dealCode}</small>
                </span>
                <Icon name="chevron-right" />
              </>
            );
            return it.id === id ? (
              <button key={it.id} className="request pick" aria-current="page" disabled={!close} onClick={close}>
                {content}
              </button>
            ) : (
              <Link prefetch={false} href={samplePath(it.id)} key={it.id} className="request">
                {content}
              </Link>
            );
          })}
        </div>
      )}
      <div className="qfoot">
        {queue && queue.total > pageSize ? (
          <Pager
            count={Math.ceil(queue.total / pageSize)}
            page={offset / pageSize}
            set={(n) => loadQueue(n * pageSize)}
          />
        ) : (
          <small>Pending dispatches only</small>
        )}
      </div>
    </section>
  );
}
export function Tag({ row }: { row: Sample }) {
  return (
    <span
      className={
        "flag " +
        (row.verdict === "passed" ? "accepted" : row.verdict === "failed" ? "bad" : position(row) ? "paused" : "")
      }
    >
      <i />
      {status(row)}
    </span>
  );
}
function Track({ row, vertical = false }: { row: Sample; vertical?: boolean }) {
  const stage = position(row);
  const labels = vertical
    ? ["Requested", "Sent to hub", "At the hub", "Buyer review"]
    : ["Requested", "Sent", "At hub", "Review"];
  const icons = [
    <Glyph key="box" name="box" />,
    <Icon key="truck" name="truck" />,
    <Icon key="hub" name="building" />,
    <Icon key="stamp" name="stamp" />,
  ];
  return (
    <ol
      className={vertical ? "track vertical" : "track"}
      aria-label="Sample journey"
      style={{ "--progress": stage / 3 } as React.CSSProperties}
    >
      {stages.map((event, i) => {
        const at = row.hops.find((h) => h.status === event)?.at ?? (i === 0 ? row.createdAt : null);
        return (
          <li
            key={event}
            className={"stop " + (stage >= i ? "done " : "") + (stage === i ? "now" : "")}
            aria-current={stage === i ? "step" : undefined}
          >
            <i>{stage > i || stage === 3 ? <Icon name="check" /> : icons[i]}</i>
            <b>{labels[i]}</b>
            {vertical && <small>{at ? <time dateTime={at}>{when(at)}</time> : i > stage ? "Pending" : "—"}</small>}
          </li>
        );
      })}
    </ol>
  );
}
export function Journey({
  context,
  row,
  history,
  product,
}: {
  context: Context;
  row: Sample;
  history: () => void;
  product: () => void;
}) {
  const { rfq, code } = context;
  return (
    <section className="panel parcelJourney">
      <div className="studio">
        <div className="artwork">
          {["day", "night"].map((mode) => (
            <Image
              key={mode}
              width={960}
              height={698}
              loading="eager"
              unoptimized
              className={"parcel " + mode}
              src={`/media/samples/${mode}-ui.webp`}
              alt=""
            />
          ))}
        </div>
        <div className="row topPhoto">
          <div>
            <span className="kicker">{code}</span>
            <h2 title={rfq.productName}>{rfq.productName}</h2>
            <p>{[rfq.variety, rfq.grade].filter(Boolean).join(" · ") || rfq.category}</p>
          </div>
          <button className="magnify" aria-label="Product details" onClick={product}>
            <LotCover category={rfq.category} sizes="100px" />
            <Icon name="eye" />
          </button>
        </div>
      </div>
      <div className="route">
        <div className="row">
          <h3>Sample journey</h3>
          <button className="mini" onClick={history}>
            <Icon name="clock" />
            History
          </button>
        </div>
        <Track row={row} />
      </div>
    </section>
  );
}
export function Receipt({ items, code, read }: { items: Sample[]; code: string; read: (row: Sample) => void }) {
  const [id, select] = useState(items[0].id);
  const index = Math.max(
      0,
      items.findIndex((it) => it.id === id),
    ),
    row = items[index];
  return (
    <div className="receipt" key={row.id}>
      <div className="receiptTop">
        <span className="kicker">
          <Glyph name="receipt" /> {code}
        </span>
        <Tag row={row} />
      </div>
      <Track row={row} vertical />
      <div className="stub">
        <small>
          Sample {items.length - index} of {items.length}
        </small>
        <button className="mini" onClick={() => read(row)}>
          Details <Icon name="chevron-right" />
        </button>
      </div>
      {items.length > 1 && (
        <div className="actions">
          <button
            className="secondary"
            disabled={index + 1 === items.length}
            onClick={() => select(items[index + 1].id)}
          >
            Older
          </button>
          <button className="secondary" disabled={!index} onClick={() => select(items[index - 1].id)}>
            Newer
          </button>
        </div>
      )}
    </div>
  );
}
