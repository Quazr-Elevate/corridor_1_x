import Link from "next/link";
import { ApproxPrice } from "@/components/fx/FxContext";
import { assetUrl, type ProductRead as Lot } from "@/lib/api";
import { listingCode, formatQty } from "@/components/products/format";
import { LotCover } from "@/components/market/LotPhoto";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Glyph } from "@/components/seller/Navigation";

import { editable, expired, feedback, message, origin, pending, price, status, type View } from "./model";

export function Photo({ lot }: { lot: Lot }) {
  return (
    <span className="photo">
      <LotCover src={assetUrl(lot.photos[0])} category={lot.category} />
    </span>
  );
}
export function Tag({ lot, hero }: { lot: Lot; hero?: boolean }) {
  const [tone, text] = status(lot, hero);
  return (
    <span className={"tag " + tone}>
      <Icon
        name={tone === "live" ? "check" : tone === "draft" ? "pen" : tone === "rejected" ? "alert" : "clock"}
      />
      {text}
    </span>
  );
}
export function Mini({ lot: p }: { lot: Lot }) {
  return (
    <div className="mini">
      <Photo lot={p} />
      <span>
        <strong>{p.name}</strong>
        <small>
          {listingCode(p.id)} · {origin(p) || p.category}
        </small>
      </span>
      <Tag lot={p} hero />
    </div>
  );
}
export function ListingRow({ lot: p, selected, pick }: { lot: Lot; selected: boolean; pick: () => void }) {
  const note = pending(p)
    ? "Edit in review"
    : expired(p)
      ? "Renew price"
      : feedback(p)
        ? "Review feedback"
        : [p.grade || p.variety || p.category, origin(p)].filter(Boolean).join(" · ");
  const amount = price(p);
  return (
    <button className="row" onClick={pick} aria-pressed={selected}>
      <span className="prod">
        <Photo lot={p} />
        <span className="words">
          <strong>{p.name}</strong>
          <small className={pending(p) ? "blue" : expired(p) || feedback(p) ? "hot" : ""}>{note}</small>
        </span>
      </span>
      <span className="number" title={amount}>
        {amount}
        {p.priceMin && <small> / {p.unit}</small>}
      </span>
      <span className="stock">{formatQty(p.quantity, p.unit) ?? "—"}</span>
      <Tag lot={p} />
      <Icon name="chevron-right" />
    </button>
  );
}
function Fact({ icon, label, value }: { icon: IconName | "box"; label: string; value: string | null }) {
  return (
    <div className="fact">
      {icon === "box" ? <Glyph name="box" /> : <Icon name={icon} />}
      <div>
        <small>{label}</small>
        <b title={value || undefined}>{value || "—"}</b>
      </div>
    </div>
  );
}
export function Details({ lot: p, open, close }: { lot: Lot; open: (v: View) => void; close?: () => void }) {
  const note = message(p);
  const review = p.status === "under_review";
  const paused = p.status === "paused";
  const extra = [
    p.packaging,
    p.incoterms.join(" · "),
    p.leadTimeDays != null ? p.leadTimeDays + " days lead time" : null,
  ].filter(Boolean);
  const figure = price(p);
  const edit = "/dashboard/products/" + p.id;
  return (
    <>
      <div className="hero">
        <Photo lot={p} />
        <div className="top">
          <Tag lot={p} hero />
          <button
            className="bubble"
            aria-label={close ? "Close" : "Expand details"}
            onClick={close ?? (() => open("details"))}
          >
            <Icon name={close ? "close" : "arrow-up-right"} />
          </button>
        </div>
        <div className="caption">
          <span>
            {listingCode(p.id)} · {p.category}
          </span>
          <h2>{p.name}</h2>
          <div>
            <Icon name="pin" />
            {[origin(p), p.grade || p.variety].filter(Boolean).join(" · ") || p.category}
          </div>
        </div>
      </div>
      <div className="summary">
        <div className="cost">
          <div>
            <small>
              Price per {p.unit === "MT" ? "metric ton" : p.unit} · {p.currency}
              <ApproxPrice amount={p.priceMin} currency={p.currency} />
            </small>
            <strong className={figure.length > 13 ? "long" : ""} title={figure}>
              {figure}
            </strong>
          </div>
          <button className="circle" aria-label="Listing actions" onClick={() => open("options")}>
            <Icon name="more" />
          </button>
        </div>
        <div className="facts">
          <Fact icon="box" label="Available" value={formatQty(p.quantity, p.unit)} />
          <Fact icon="sack" label="Minimum order" value={formatQty(p.moq, p.unit)} />
          <Fact
            icon="calendar"
            label="Valid until"
            value={
              p.priceValidUntil
                ? new Date(p.priceValidUntil).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    timeZone: "UTC",
                  })
                : null
            }
          />
          <Fact icon="ship" label="Loading port" value={p.portOfLoading} />
        </div>
        {close && extra.length > 0 && (
          <div className="extra">
            {extra.map((x, i) => (
              <span key={i}>{x}</span>
            ))}
          </div>
        )}
        {note && (
          <button className={"msg " + note[0]} onClick={() => open(pending(p) ? "revision" : "feedback")}>
            <Icon name={feedback(p) ? "alert" : "info"} />
            <span>
              <b>{note[1]}</b>
              <small>{note[2]}</small>
            </span>
            <Icon name="chevron-right" />
          </button>
        )}
        <div className="buttons">
          {pending(p) ? (
            <button className="cta" onClick={() => open("revision")}>
              Compare changes
            </button>
          ) : review ? (
            <button className="cta" onClick={() => open("withdraw")}>
              Withdraw
            </button>
          ) : paused ? (
            <button className="cta" onClick={() => open("resume")}>
              Resume listing
            </button>
          ) : editable(p) ? (
            <button className="cta" onClick={() => open("update")}>
              <Icon name="filter" />
              {expired(p) ? "Renew price" : "Price & stock"}
            </button>
          ) : (
            <Link className="cta" href={edit}>
              <Icon name="pen" />
              {p.status === "draft" ? "Continue draft" : "Fix listing"}
            </Link>
          )}
          {p.status === "published" ? (
            <button className="minor" onClick={() => open("pause")}>
              Pause
            </button>
          ) : paused && !pending(p) ? (
            <button className="minor" onClick={() => open("update")}>
              Price & stock
            </button>
          ) : (
            <button className="minor" onClick={() => open("options")}>
              More
            </button>
          )}
        </div>
      </div>
    </>
  );
}
