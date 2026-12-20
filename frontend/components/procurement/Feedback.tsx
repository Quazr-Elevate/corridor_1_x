import { useState } from "react";
import { trade, type OwnRating } from "@/lib/trade";
import { Icon, Notice, PagedText, HoldButton, Wait, Pager, useRead, useAction } from "./Kit";
import type { Context } from "./Workspace";
export function Feedback({ code }: Context) {
  const rating = useRead(code, () => trade.ownRating(code));
  if (!rating.data) return <Wait {...rating} />;
  return <Rating key={rating.data.updatedAt} data={rating.data} code={code} refresh={rating.refresh} />;
}
function Rating({ data, code, refresh }: { data: OwnRating; code: string; refresh: () => void }) {
  const [score, S] = useState(data.score ?? 0),
    [text, T] = useState(data.comment ?? "");
  const { busy, run } = useAction();
  return (
    <>
      <h2>Rate this trade</h2>
      <Notice icon="lock">
        {data.canRate
          ? "Private feedback · Editable until " + data.locksAt
          : !data.locksAt
            ? "Ratings open after the trade closes."
            : "Rating locked · " + data.locksAt}
      </Notice>
      <div className="bs-stars">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            disabled={!data.canRate || busy}
            aria-label={i + " of 5"}
            aria-pressed={score === i}
            data-lit={score >= i}
            onClick={() => S(i)}
          >
            ★
          </button>
        ))}
      </div>
      <PagedText label="Comment" max={500} text={text} change={data.canRate ? T : undefined} />
      {data.canRate && (
        <button
          className="primary"
          disabled={!score || busy}
          onClick={() =>
            run(async () => {
              await trade.rateDeal(code, score, text.trim() || null);
              refresh();
            }, "Rating saved")
          }
        >
          Save rating
        </button>
      )}
    </>
  );
}
export function Reporting({ code }: Context) {
  const feed = useRead(code, async () => (await trade.ownApproachReports()).filter((r) => r.dealCode === code));
  const [text, T] = useState(""),
    [i, I] = useState(0),
    [newReport, N] = useState(false);
  const { busy, run } = useAction();
  if (!feed.data) return <Wait {...feed} />;
  const list = feed.data,
    r = list[i],
    compose = newReport || !r;
  return (
    <>
      <div className="spread">
        <h2>Private report</h2>
        <Icon name="shield" size={24} />
      </div>
      {compose ? (
        <>
          <Notice icon="lock">
            Only Corridor One X sees this. Describe the direct approach in at least 20 characters.
          </Notice>
          <PagedText label="What happened" text={text} change={T} placeholder="Who contacted you, when and how?" />
          <footer>
            {r && (
              <button className="minor" onClick={() => N(false)}>
                Cancel
              </button>
            )}
            <HoldButton
              size="sm"
              loading={busy}
              disabled={text.trim().length < 20}
              onCommit={() =>
                run(async () => {
                  await trade.reportApproach(code, text.trim());
                  N(false);
                  T("");
                  I(0);
                  feed.refresh();
                }, "Sent for review")
              }
            >
              Send report
            </HoldButton>
          </footer>
        </>
      ) : (
        <>
          <Notice>
            {r.status} · {new Date(r.createdAt).toLocaleDateString()}
            {r.credited ? " · " + r.credited + " credits added" : ""}
          </Notice>
          <PagedText text={r.description} key={r.id} label="Report" />
          <footer>
            <Pager page={i} count={list.length} set={I} />
            {!list.some((x) => x.status === "open") && (
              <button className="primary" onClick={() => N(true)}>
                New report
              </button>
            )}
          </footer>
        </>
      )}
    </>
  );
}
