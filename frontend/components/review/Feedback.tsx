import { useState } from "react";
import { ApiError } from "@/lib/api";
import { money, trade, type ApproachReport, type OwnRating } from "@/lib/trade";
import { type Resource } from "@/lib/useResource";
import { Icon } from "@/components/ui/Icon";
import { Dialog } from "@/components/quotation/Fields";
import { stamp } from "@/components/production/model";
import { PrivacyMark } from "./Marks";
import { PagedText } from "./PagedText";
import { type Review } from "./model";

type Props<T> = { resource: Resource<T>; visible: boolean; busy: boolean; setBusy: (busy: boolean) => void };
const grades = ["Select a star", "Poor", "Fair", "Good", "Very good", "Excellent"];
const outcomes = { open: "With the desk", confirmed: "Confirmed", rejected: "Not confirmed" };

function Stars({ score, select }: { score: number; select?: (value: number) => void }) {
  return (
    <div
      className="rv-stars"
      role={select ? "radiogroup" : "img"}
      aria-label={select ? "Rate the buyer" : score + " out of 5"}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} data-lit={score >= n}>
          {select && (
            <input
              type="radio"
              name="buyer-score"
              aria-label={n + " out of 5, " + grades[n]}
              value={n}
              checked={score === n}
              onChange={() => select(n)}
            />
          )}
          <svg viewBox="0 0 52 52" aria-hidden="true">
            <defs>
              <linearGradient id={"rv-star" + n} x1="0" y1="0" x2=".85" y2="1">
                <stop stopColor="#ffe6a0" />
                <stop offset=".33" stopColor="#ffcd61" />
                <stop offset=".67" stopColor="#e9a131" />
                <stop offset="1" stopColor="#f8c45c" />
              </linearGradient>
            </defs>
            <path
              strokeLinejoin="round"
              strokeWidth="2"
              stroke="currentColor"
              fill={score >= n ? "url(#rv-star" + n + ")" : "currentColor"}
              d="M26 4Q27 4 28 6L34 18L47 20Q50 21 48 24L38 33L40 46Q40 49 37 48L26 42L14 48Q11 49 12 45L14 33L4 23Q2 20 6 20L18 18L24 6Q25 4 26 4Z"
            />
            <path d="M26 6 26 28 6 22 19 20Z" fill="#fff" opacity=".22" />
          </svg>
        </label>
      ))}
    </div>
  );
}

function Waiting({ failed, reload, label }: { failed: boolean; reload: () => void; label: string }) {
  return (
    <div className="rv-flow rv-blank" role="status">
      <p>{failed ? label + " unavailable" : "Loading " + label.toLowerCase() + "…"}</p>
      {failed && (
        <button className="ts-second" onClick={reload}>
          Retry
        </button>
      )}
    </div>
  );
}

function Receipt({ data }: { data: Review }) {
  const { sheet, code, total, currency } = data;
  return (
    <div className="rv-ticket">
      <div className="ts-line">
        <b>Trade receipt</b>
        <small>{code}</small>
      </div>
      <div className="rv-route">
        <b>{sheet?.portOfLoading || data.product}</b>
        <Icon name="ship" />
        <b>{sheet?.destinationPort || data.buyer || "Buyer"}</b>
      </div>
      <div className="ts-line">
        <div>
          <small>{currency ? "Contract · " + currency : "Trade"}</small>
          <strong>{currency ? money(total, currency) : code}</strong>
        </div>
        <i aria-hidden="true" />
      </div>
    </div>
  );
}

function ErrorMessage({ message, close }: { message: string; close: () => void }) {
  return (
    <Dialog title="Couldn’t save" close={close}>
      <PagedText text={message} label="Error details" />
    </Dialog>
  );
}

export function Rating({
  data,
  resource,
  editable,
  visible,
  busy,
  setBusy,
}: Props<OwnRating> & { data: Review; editable: boolean }) {
  const [draft, edit] = useState<{ score: number; comment: string } | null>(null);
  const [writing, write] = useState(false);
  const [error, fail] = useState("");
  const r = resource.data;
  if (!visible) return null;
  if (!r) return <Waiting {...resource} label="Rating" />;
  const score = draft?.score ?? r.score ?? 0,
    comment = draft?.comment ?? r.comment ?? "";
  const select = (score: number) => edit({ score, comment });
  async function save() {
    if (busy || !editable || !score) return;
    setBusy(true);
    try {
      const result = await trade.rateDeal(data.code, score, comment.trim() || null);
      if (result.dealCode !== data.code) throw new Error();
      resource.replace(() => result);
      edit(null);
      write(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) resource.reload();
      fail(e instanceof ApiError ? e.message : "Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }
  if (!editable || (r.score && !draft)) {
    const ended = !!r.locksAt && !editable;
    return (
      <div className="rv-flow rv-saved">
        <i className="rv-result">
          <Icon name={editable ? "check" : "lock"} />
        </i>
        <div role="status">
          <h2>
            {r.score
              ? editable
                ? "Rating saved"
                : "Rating locked"
              : ended
                ? "Rating period ended"
                : "Rating unavailable"}
          </h2>
          <p>
            {r.locksAt
              ? (editable ? "Edit until " : "Locked on ") + stamp(r.locksAt)
              : data.status === "CANCELLED"
                ? "Cancelled trades cannot be rated."
                : "Ratings open after trade closure."}
          </p>
        </div>
        {r.score && <Stars score={r.score} />}
        {r.comment && <PagedText text={r.comment} label="Saved comment" />}
        {editable && (
          <button
            className="ts-main"
            onClick={() => {
              select(score);
              write(true);
            }}
          >
            Edit my rating
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="rv-flow" data-writing={writing}>
      {!writing && <Receipt data={data} />}
      <div className="rv-heading">
        <h2>{writing ? "Add feedback" : "How was this trade?"}</h2>
        <p>
          {writing
            ? "Optional. Leave out names and contact details."
            : "Your rating of " + (data.buyer || "the buyer") + " stays private."}
        </p>
      </div>
      <div className="rv-score">
        <Stars score={score} select={busy ? undefined : select} />
        <b aria-live="polite">
          {grades[score]}
          {score > 0 && " · " + score + "/5"}
        </b>
      </div>
      {writing && (
        <PagedText
          text={comment}
          label="Your comment"
          max={500}
          change={(s) => edit({ score, comment: s })}
        />
      )}
      {!writing && r.locksAt && <small className="rv-expiry">Edit until {stamp(r.locksAt)}</small>}
      <div className="ts-actions">
        <button className="ts-second" disabled={busy} onClick={() => write(!writing)}>
          {writing ? "Back" : comment ? "Edit comment" : "Add comment"}
        </button>
        <button className="ts-main" disabled={busy || !score} onClick={save}>
          {busy ? "Saving…" : r.score ? "Update rating" : "Save rating"}
        </button>
      </div>
      {error && <ErrorMessage message={error} close={() => fail("")} />}
    </div>
  );
}

export function Reports({
  resource,
  code,
  visible,
  busy,
  setBusy,
}: Props<ApproachReport[]> & { code: string }) {
  const [draft, edit] = useState<string | null>(null);
  const [reviewing, review] = useState(false);
  const [error, fail] = useState("");
  const [selected, select] = useState("");
  if (!visible) return null;
  const reports = resource.data;
  if (!reports) return <Waiting {...resource} label="Reports" />;
  const current = reports.find((r) => r.id === selected) ?? reports[0];
  const pending = reports.some((r) => r.status === "open");
  const description = draft ?? "";
  async function send() {
    if (!reviewing || pending || busy || description.trim().length < 20) return;
    setBusy(true);
    try {
      const result = await trade.reportApproach(code, description.trim());
      if (result.dealCode !== code) throw new Error();
      resource.replace((list) => [result, ...(list ?? []).filter((r) => r.id !== result.id)]);
      select(result.id);
      edit(null);
      review(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) resource.reload();
      fail(
        e instanceof ApiError ? e.message : "Couldn’t confirm delivery. Refresh to check before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  const history = current && (pending || draft === null);
  const index = reports.indexOf(current);
  return (
    <div className="rv-flow rv-reports">
      <div className="rv-private">
        <PrivacyMark />
        <div>
          <b>Private report</b>
          <p>Only your business and the desk can read this.</p>
        </div>
      </div>
      {history ? (
        <>
          <div className="rv-heading" role="status">
            <h2>{outcomes[current.status]}</h2>
            <p>
              Sent {stamp(current.createdAt)}
              {current.credited ? " · +" + current.credited + " credits" : ""}
            </p>
          </div>
          <PagedText key={current.id} text={current.description} label="Your report" />
          <div className="ts-actions">
            {reports.length > 1 && (
              <button className="ts-second" onClick={() => select(reports[(index + 1) % reports.length].id)}>
                Report {index + 1} / {reports.length} <Icon name="chevron-right" />
              </button>
            )}
            {!pending && (
              <button
                className="ts-main"
                onClick={() => {
                  edit("");
                  review(false);
                }}
              >
                New report
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="rv-heading">
            <h2>{reviewing ? "Check your report" : "Report a direct approach"}</h2>
            <p>
              {reviewing ? code + " · Direct approach" : "Did the buyer ask to trade outside Corridor One X?"}
            </p>
          </div>
          <PagedText
            key={String(reviewing)}
            text={reviewing ? description.trim() : description}
            label={reviewing ? "Report summary" : "What happened?"}
            change={reviewing ? undefined : edit}
          />
          <div className="ts-actions">
            {reviewing ? (
              <button disabled={busy} className="ts-second" onClick={() => review(false)}>
                Edit
              </button>
            ) : (
              reports.length > 0 && (
                <button className="ts-second" onClick={() => edit(null)}>
                  Cancel
                </button>
              )
            )}
            <button
              className="ts-main"
              disabled={busy || description.trim().length < 20}
              onClick={reviewing ? send : () => review(true)}
            >
              {busy ? "Sending…" : reviewing ? "Send report" : "Review report"}
            </button>
          </div>
        </>
      )}
      {error && <ErrorMessage message={error} close={() => fail("")} />}
    </div>
  );
}
