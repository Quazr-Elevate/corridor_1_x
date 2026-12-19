import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { difference, format, shift, today } from "./model";

type Dates = { ready: string; deadline: string };
type Picker = Dates & { choose: (day: string) => void };

export function Meter({ ready, deadline }: Dates) {
  const distance = ready ? difference(ready, deadline) : 0;
  const days = Math.abs(distance);
  const label = !ready
    ? "Choose a date"
    : distance === 0
      ? "On deadline"
      : days + " day" + (days === 1 ? "" : "s") + (distance > 0 ? " late" : " early");
  const percent = 50 + Math.max(-46, Math.min(46, distance * 4));
  const year = ready.slice(0, 4) !== deadline.slice(0, 4);
  return (
    <div
      className="pr-meter"
      data-tone={!ready ? "" : distance > 0 ? "risk" : distance >= -1 ? "near" : "safe"}
    >
      <div className="ts-line">
        <div>
          <small>Ready on</small>
          <strong>{ready ? format(ready, year) : "—"}</strong>
        </div>
        <b key={label} aria-live="polite">
          {label}
        </b>
        <div>
          <small>Ship by</small>
          <strong>{format(deadline)}</strong>
        </div>
      </div>
      <div className="pr-scale" aria-hidden>
        <i style={{ width: ready ? percent + "%" : "0%" }} />
        <span />
        {ready && <b style={{ left: percent + "%" }} />}
      </div>
    </div>
  );
}

function Day({ day, ready, deadline, choose, compact = false }: Picker & { day: string; compact?: boolean }) {
  const target = day === deadline,
    book = !!ready && day === shift(ready, -7);
  return (
    <button
      aria-label={
        format(day, true) + (target ? ", shipment deadline" : "") + (book ? ", book inspection" : "")
      }
      aria-pressed={day === ready}
      data-late={day > deadline}
      data-target={target}
      data-book={book}
      onClick={() => choose(day)}
    >
      {compact && (
        <small>{new Date(day).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</small>
      )}
      {Number(day.slice(-2))}
    </button>
  );
}

export function Week(props: Picker) {
  const pivot = props.ready || today();
  return (
    <div className="pr-week">
      <button aria-label="One week earlier" onClick={() => props.choose(shift(pivot, -7))}>
        <Icon name="chevron-left" />
      </button>
      {Array.from({ length: 7 }, (_, i) => (
        <Day key={i} day={shift(pivot, i - 3)} {...props} compact />
      ))}
      <button aria-label="One week later" onClick={() => props.choose(shift(pivot, 7))}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

export function Calendar(props: Picker) {
  const [month, setMonth] = useState(() => (props.ready || today()).slice(0, 7) + "-01");
  const d = new Date(month);
  const offset = (d.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return (
    <div className="pr-calendar">
      <div className="ts-line">
        <button
          className="ts-circle"
          aria-label="Previous month"
          onClick={() => setMonth(shift(month, -1).slice(0, 7) + "-01")}
        >
          <Icon name="chevron-left" />
        </button>
        <strong>{d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
        <button className="ts-circle" aria-label="Next month" onClick={() => setMonth(shift(month, count))}>
          <Icon name="chevron-right" />
        </button>
      </div>
      <div className="pr-days">
        {"MTWTFSS".split("").map((d, i) => (
          <small key={i}>{d}</small>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={"empty" + i} />
        ))}
        {Array.from({ length: count }, (_, i) => (
          <Day key={"date" + i} {...props} day={shift(month, i)} />
        ))}
      </div>
      <div className="ts-line">
        <small>
          Ship by <b>{format(props.deadline, true)}</b>
        </small>
        {props.ready && (
          <small>
            Book by <b>{format(shift(props.ready, -7), true)}</b>
          </small>
        )}
      </div>
      <button className="ts-pill" onClick={() => setMonth(props.deadline.slice(0, 7) + "-01")}>
        Show shipment month
      </button>
    </div>
  );
}
