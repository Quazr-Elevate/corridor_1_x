import { PASSPORT_PATH } from "@/lib/verification";
import Link from "next/link";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { LotCover } from "@/components/market/LotPhoto";
import { day, itemPath } from "@/lib/sellerHome";
import { WALLET_PATH } from "@/components/ui/CreditButton";
import type { RfqSellerView } from "@/lib/trade";
import { credits, deadline, destination, end, quantity, type Match } from "./model";

export function Sheet({
  children,
  title,
  close,
  busy = false,
  decision = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  busy?: boolean;
  decision?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="rfq-sheet"
      data-placement={decision ? "decision" : "drawer"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close();
      }}
    >
      <div className="sheet-inner">
        <button className="dismiss" disabled={busy} onClick={close} aria-label="Close">
          <Icon name="close" />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function Deadline({ row, now }: { row: Match; now: number }) {
  const { text, value, kind } = deadline(row, now);
  const full = row.expiresAt ? new Date(row.expiresAt).toLocaleString() : undefined;
  return (
    <span className="rfq-time" data-kind={kind} title={full}>
      <span>
        {value > 0 && <Icon name="clock" size={14} />}
        <span className="sr-only">{value > 0 ? "Closes in " : ""}</span>
        {text}
      </span>
      {value > 0 && (
        <i aria-hidden="true">
          <i style={{ width: value + "%" }} />
        </i>
      )}
    </span>
  );
}

export function Place({ code }: { code: string | null }) {
  return (
    <span className="rfq-place">
      {(code === "IN" || code === "AE") && <i aria-hidden="true" data-country={code} />}
      <span>{destination(code)}</span>
    </span>
  );
}

export function Preview({
  row: r,
  verified,
  now,
  balance,
  failed,
  retry,
  review,
  view,
}: {
  row: Match;
  verified: boolean;
  now: number;
  balance?: number;
  failed: boolean;
  retry: () => void;
  review: () => void;
  view?: RfqSellerView;
}) {
  const closed = r.tab === "missed" || end(r) <= now;
  const locked = !closed && !r.opened;
  const short = balance !== undefined && r.openCost > balance;
  const title = closed
    ? r.tab === "quoted"
      ? "Quotation sent"
      : "Deadline passed"
    : locked
      ? "Full request locked"
      : r.tab === "quoted"
        ? "Quotation sent"
        : "Ready to quote";
  const note = closed
    ? "This request is closed to new quotations."
    : locked
      ? "Open to see specifications, packaging and delivery terms."
      : [view?.grade, view?.packaging, view?.destinationPort].filter(Boolean).join(" · ") ||
        "View the full request and quotation at no extra cost.";
  const arrow = <Icon name="arrow-right" />;
  return (
    <article className="rfq-preview" aria-label="Request preview">
      <div className="rfq-hero">
        {r.category ? (
          <LotCover category={r.category} sizes="(max-width:900px) 100vw, 56vw" />
        ) : (
          <span className="rfq-warehouse" />
        )}
        <Deadline row={r} now={now} />
        <div>
          <small>{r.category || "Missed request"}</small>
          <h2 title={r.productName}>{r.productName}</h2>
        </div>
      </div>
      <div className="rfq-facts">
        <div>
          <small>Quantity</small>
          <b title={quantity(r)}>{quantity(r)}</b>
        </div>
        {r.tab === "missed" ? (
          <div>
            <small>Closed</small>
            <b>{r.expiresAt ? day(r.expiresAt) : "—"}</b>
          </div>
        ) : (
          <>
            <div>
              <small>Destination</small>
              <b title={destination(r.deliveryCountry)}>
                <Place code={r.deliveryCountry} />
              </b>
            </div>
            <div>
              <small>Deliver by</small>
              <b>{r.deliveryTo ? day(r.deliveryTo) : "—"}</b>
            </div>
          </>
        )}
      </div>
      <div className="rfq-note">
        <Icon name={closed ? "clock" : locked ? "lock" : "unlock"} />
        <div>
          <b>{title}</b>
          <p title={note}>{note}</p>
        </div>
      </div>
      <div className="rfq-actions">
        {locked && !verified ? (
          <Link className="primary" href={PASSPORT_PATH}>
            Verify business {arrow}
          </Link>
        ) : locked ? (
          <>
            <div>
              <small>{short ? "Opening cost" : "After opening"}</small>
              <b>
                {short
                  ? credits(r.openCost)
                  : balance === undefined
                    ? "Balance unavailable"
                    : credits(balance - r.openCost) + " left"}
              </b>
            </div>
            {short ? (
              <Link className="primary" href={WALLET_PATH + "?match=" + encodeURIComponent(r.id)}>
                View wallet {arrow}
              </Link>
            ) : failed && r.openCost > 0 ? (
              <button className="primary" onClick={retry}>
                Retry wallet
              </button>
            ) : (
              <button className="primary" disabled={balance === undefined && r.openCost > 0} onClick={review}>
                {r.openCost ? "Open for " + credits(r.openCost) : "Open for free"}
                {arrow}
              </button>
            )}
          </>
        ) : r.opened ? (
          <Link prefetch={false} className="primary" href={itemPath(r.id)}>
            {r.tab === "quoted" ? "View quote" : closed || !verified ? "View request" : "Prepare quote"}
            {arrow}
          </Link>
        ) : (
          <small>Missed requests · Last 30 days</small>
        )}
      </div>
    </article>
  );
}
