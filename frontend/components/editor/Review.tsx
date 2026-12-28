import { useState } from "react";
import { Pager } from "@/components/listings/Changes";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { ProductRead } from "@/lib/api";
import { listingCode } from "@/components/products/format";
import { Cover, type Show } from "./Controls";
import { at, comparison, priceLabel, steps, type FormState, type Issue, type Position } from "./model";
export const symbols: IconName[] = ["sack", "scale", "ship", "image", "doc-check"];
const hints = [
  "Identity and origin",
  "Category standards",
  "Volume and terms",
  "Media and certificates",
  "Check before sending",
];
export function Rail({
  go,
  issues,
  step,
  compact,
  locked,
  show,
}: {
  go: (pos: Position) => void;
  issues: Issue[];
  step: number;
  compact: boolean;
  locked: boolean;
  show: Show;
}) {
  const current = Math.min(step, 4);
  const done = steps.slice(0, 4).map((_, i) => !issues.some((x) => x.where.step === i));
  return (
    <nav id="rail" aria-label="Listing steps" className="panel">
      <div className="railHead">
        <h2 className="section-caption">Listing steps</h2>
        <small>{current + 1} / 5</small>
      </div>
      <div className="steps">
        {steps.map((label, i) => (
          <button
            key={label}
            className={"step " + (current === i ? "current" : done[i] ? "done" : "")}
            aria-label={label}
            aria-current={i === current ? "step" : undefined}
            disabled={locked}
            onClick={() => go(at(i))}
          >
            <i>
              <Icon name={done[i] && current !== i ? "check" : symbols[i]} />
            </i>
            <span>
              <strong>{compact ? ["Product", "Quality", "Supply", "Files", "Review"][i] : label}</strong>
              <small>{hints[i]}</small>
            </span>
            {current === i && <Icon name="chevron-right" />}
          </button>
        ))}
      </div>
      <div className="railFoot">
        <div>
          <b>Readiness</b>
          <span>{done.filter(Boolean).length} of 4</span>
        </div>
        <div className="meter">
          {done.map((ok, i) => (
            <i key={i} className={ok ? "on" : ""} />
          ))}
        </div>
        <small>{issues.length ? issues.length + " required items left" : "Ready for final review"}</small>
      </div>
      <button
        className="guide"
        onClick={() =>
          show({
            title: "How review works",
            body: (
              <>
                <p>
                  Save a draft with a product name and category. Complete each section and verify your
                  business before submitting.
                </p>
                <p>
                  A reviewer checks the listing before it reaches buyers. You can withdraw a submission to
                  edit it.
                </p>
              </>
            ),
          })
        }
      >
        <Icon name="info" />
        How review works
      </button>
    </nav>
  );
}

export function reviewRows(f: FormState, count: number, issues: Issue[], go: (pos: Position) => void) {
  const labels = [
    [f.name, f.category],
    [Object.values(f.specs).filter((x) => x.value).length + " values", f.category],
    [priceLabel(f) + " / " + f.unit, f.incoterms.join(", ")],
    [f.photos.length + " photos", count + " document" + (count === 1 ? "" : "s")],
  ];
  return steps.slice(0, 4).map((s, i) => {
    const gap = issues.find((x) => x.where.step === i);
    return (
      <button key={s} className={"summaryRow " + (gap ? "bad" : "")} onClick={() => go(gap?.where ?? at(i))}>
        <Icon name={symbols[i]} />
        <span>
          <b>{s}</b>
          <small>{gap?.message || labels[i].filter(Boolean).join(" · ")}</small>
        </span>
        <Icon name={gap ? "alert" : "check"} />
        <Icon name="chevron-right" />
      </button>
    );
  });
}

export function differenceRows(product: ProductRead, f: FormState, go: (pos: Position) => void) {
  return comparison(product, f).map((c) => (
    <button
      className="diff"
      key={c.key}
      onClick={() => go(c.where)}
      aria-label={c.label + " from " + c.before + " to " + c.after}
    >
      <div>
        <b>{c.label}</b>
        <small className={c.review ? "warn" : "ok"}>{c.review ? "Review" : "Immediate"}</small>
      </div>
      <span title={c.before}>{c.before}</span>
      <strong title={c.after}>{c.after}</strong>
      <Icon name="pen" />
    </button>
  ));
}

export function statusRows(
  f: FormState,
  p: ProductRead | null,
  locked: boolean,
  reason: string | null,
  show: Show,
) {
  const title = locked ? "Your listing is in review" : reason ? "Reviewer feedback" : "Verify your business";
  const body = locked
    ? "Withdraw this listing to make changes. We’ll notify you when the review is complete."
    : reason || "Save your work as a draft. Complete business verification before submitting it.";
  return [
    <div key="status" className={"response r" + (locked ? 2 : reason ? 0 : 1)}>
      <Icon name={locked ? "clock" : reason ? "alert" : "shield"} />
      <div>
        <b>{title}</b>
        <p>{body}</p>
        {reason && (
          <button className="readFeedback" onClick={() => show({ title, body: <Feedback text={reason} /> })}>
            Read feedback
          </button>
        )}
      </div>
    </div>,
    <div key="item" className="statusItem">
      <div className="miniCover">
        <Cover form={f} />
      </div>
      <span>
        <b>{f.name || "New listing"}</b>
        <small>
          {p ? listingCode(p.id) + " · " : ""}
          {f.category}
        </small>
      </span>
      <Icon name="sack" />
    </div>,
  ];
}
function Feedback({ text }: { text: string }) {
  const [page, set] = useState(0);
  const chunks = text.match(/[\s\S]{1,140}/gu) || [];
  return (
    <>
      <p>{chunks[page]}</p>
      {chunks.length > 1 && <Pager page={page} total={chunks.length} go={set} />}
    </>
  );
}
