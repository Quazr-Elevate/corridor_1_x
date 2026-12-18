import { useState, type ReactNode } from "react";
import { type ProductRead as Lot, type ProductWrite } from "@/lib/api";
import { money, toMinor } from "@/lib/trade";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Mini, Photo } from "./Details";
import { today } from "./model";

export function Pager({ page, total, go }: { page: number; total: number; go: (n: number) => void }) {
  return (
    <div className="pager">
      <button
        type="button"
        aria-label="Previous page"
        disabled={!page}
        className="circle"
        onClick={() => go(page - 1)}
      >
        <Icon name="chevron-left" />
      </button>
      <span aria-live="polite">
        {page + 1} / {total}
      </span>
      <button
        type="button"
        aria-label="Next page"
        className="circle"
        disabled={page >= total - 1}
        onClick={() => go(page + 1)}
      >
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

function amount(s: string) {
  return /^\d{1,10}(\.\d{1,2})?$/.test(s) ? toMinor(s) : null;
}
function swing(old: string | null, next: number | null) {
  const base = toMinor(old || "");
  return base && next != null && Math.abs(next - base) * 5 > base;
}

export function QuickEdit({
  lot: p,
  busy,
  error,
  save,
  close,
}: {
  lot: Lot;
  busy: boolean;
  error: string;
  save: (patch: ProductWrite) => void;
  close: () => void;
}) {
  const range = !!p.priceMax && toMinor(p.priceMax) !== toMinor(p.priceMin || "");
  const [min, setMin] = useState(p.priceMin || "");
  const [max, setMax] = useState(p.priceMax || "");
  const [qty, setQty] = useState(p.quantity ?? "");
  const [moq, setMoq] = useState(p.moq || "");
  const [date, setDate] = useState(p.priceValidUntil || "");
  const low = amount(min),
    high = range ? amount(max) : low,
    stock = amount(qty),
    order = amount(moq);
  const problem =
    !low || !high
      ? "Enter a positive price with up to two decimals."
      : low > high
        ? "Maximum price is below the minimum."
        : date < today()
          ? "Choose today or a later date."
          : order === null || (qty !== "" && stock === null)
            ? "Use up to two decimals for quantities."
            : stock !== null && order > stock
              ? "Minimum order exceeds available stock."
              : "";
  const reviewed = swing(p.priceMin, low) || swing(p.priceMax, high);
  // The catalogue API accepts major-unit decimals. Only submit changed fields.
  const patch: ProductWrite = {};
  if (low !== toMinor(p.priceMin || "") || high !== toMinor(p.priceMax || "")) {
    patch.priceMin = Number(min);
    patch.priceMax = Number(range ? max : min);
  }
  if (date !== p.priceValidUntil) patch.priceValidUntil = date;
  if (stock !== toMinor(p.quantity || "")) patch.quantity = qty ? Number(qty) : null;
  if (order !== toMinor(p.moq || "")) patch.moq = Number(moq);
  const hint = problem || error;
  const field = (label: string, name: string, value: string, change: (s: string) => void) => (
    <Input
      label={label}
      name={name}
      inputMode="decimal"
      autoComplete="off"
      maxLength={13}
      value={value}
      onChange={(e) => change(e.target.value)}
    />
  );
  return (
    <>
      <Mini lot={p} />
      <form
        id="quick"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem && !busy && Object.keys(patch).length) save(patch);
        }}
      >
        <div className="two">
          {field((range ? "Minimum" : "Price") + " · " + p.currency + " / " + p.unit, "priceMin", min, setMin)}
          {range && field("Maximum · " + p.currency, "priceMax", max, setMax)}
          <Input
            label="Valid until"
            type="date"
            min={today()}
            name="priceValidUntil"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {field("Available · " + p.unit, "quantity", qty, setQty)}
          {field("Minimum order · " + p.unit, "moq", moq, setMoq)}
        </div>
        <div role={hint ? "alert" : "status"} className={"hint " + (hint ? "hot" : reviewed ? "amber" : "green")}>
          <Icon name={hint ? "alert" : reviewed ? "clock" : "check"} />
          {hint ||
            (reviewed
              ? "Over 20%. Price goes to review. Stock updates now."
              : "Within 20%. Changes apply immediately.")}
        </div>
        <div className="buttons">
          <button type="submit" className="cta" disabled={busy || !!problem || !Object.keys(patch).length}>
            {busy ? "Saving…" : reviewed ? "Send for review" : "Save changes"}
          </button>
          <button className="minor" type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </>
  );
}

function display(key: string, value: unknown, currency: string): string {
  if (value == null || value === "") return "—";
  if (key === "priceMin" || key === "priceMax") return money(toMinor(String(value)), currency);
  if (Array.isArray(value)) {
    if (key === "specs")
      return (
        value
          .map((s) => [s.name, s.operator, s.value, s.unit, s.testMethod].filter(Boolean).join(" "))
          .join(" · ") || "—"
      );
    return value.join(", ") || "—";
  }
  return String(value).replace(/\s+/g, " ");
}
export function Pages({ text }: { text: string }) {
  const [page, setPage] = useState(0);
  const parts = text.replace(/\s+/g, " ").match(/[\s\S]{1,120}/gu) || ["—"];
  return (
    <>
      <p className="fullText">{parts[page]}</p>
      {parts.length > 1 && <Pager page={page} total={parts.length} go={setPage} />}
    </>
  );
}
export function Revision({ lot: p, discard, close }: { lot: Lot; discard: () => void; close: () => void }) {
  const proposed = p.pendingRevision || {};
  const [page, setPage] = useState(0);
  const changes = Object.entries(proposed).flatMap<[string, ReactNode, ReactNode]>(([key, value]) => {
    if (key === "photos" && Array.isArray(value)) {
      const image = (url: unknown) => (typeof url === "string" ? <Photo lot={{ ...p, photos: [url] }} /> : "—");
      return Array.from(
        { length: Math.max(value.length, p.photos.length) },
        (_, i): [string, ReactNode, ReactNode] => ["Photo " + (i + 1), image(p.photos[i]), image(value[i])],
      );
    }
    const label = key.replace(/([A-Z])/g, " $1").replace(/^./, (x) => x.toUpperCase());
    const old = display(key, p[key as keyof Lot], p.currency);
    const next = display(key, value, String(proposed.currency || p.currency));
    const a = old.match(/[\s\S]{1,24}/gu) || [],
      b = next.match(/[\s\S]{1,24}/gu) || [];
    return Array.from({ length: Math.max(a.length, b.length) }, (_, i): [string, ReactNode, ReactNode] => [
      label + (i ? " (cont.)" : ""),
      a[i],
      b[i],
    ]);
  });
  const total = Math.ceil(changes.length / 2);
  return (
    <>
      <Mini lot={p} />
      <div className="compare">
        <div>
          <span />
          <b>Approved</b>
          <b>Proposed</b>
        </div>
        {changes.slice(page * 2, page * 2 + 2).map(([label, a, b], i) => (
          <div key={i}>
            <span>{label}</span>
            <strong>{a}</strong>
            <strong>{b}</strong>
          </div>
        ))}
      </div>
      {total > 1 ? (
        <Pager page={page} total={total} go={setPage} />
      ) : (
        <div className="hint blue">
          <Icon name="clock" />
          The approved version stays in place during review.
        </div>
      )}
      <div className="buttons">
        <button className="cta" onClick={close}>
          Done
        </button>
        <button className="minor" onClick={discard}>
          Discard edits
        </button>
      </div>
    </>
  );
}
