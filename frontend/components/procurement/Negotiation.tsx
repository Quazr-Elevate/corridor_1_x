import { useState } from "react";
import { trade, toMinor, money } from "@/lib/trade";
import {
  Field,
  Facts,
  Icon,
  Sheet,
  HoldButton,
  Notice,
  Spend,
  Pager,
  PagedText,
  useRead,
  useAction,
  useCapacity,
  Wait,
  type Pair,
} from "./Kit";
import type { Context } from "./Workspace";

export function Messages({ code, chat }: Context) {
  const feed = useRead(code, () => trade.dealChat(code), 15000);
  const [draft, D] = useState(""),
    [read, R] = useState(""),
    [offset, O] = useState(0);
  const { run, busy } = useAction();
  const { ref, size } = useCapacity(78);
  const data = feed.data ?? chat,
    list = data.messages;
  const count = Math.ceil(list.length / size),
    page = Math.max(count - 1 - offset, 0);
  const start = Math.max(0, list.length - (count - page) * size);
  const end = list.length - (count - page - 1) * size;
  const open = data.side === "buyer" && data.dealCode === code && data.canWrite && !data.suspended;
  return (
    <>
      <div className="spread">
        <h3>{data.counterpartyCode ?? "Supplier"}</h3>
        <Pager page={page} count={count} set={(n) => O(count - 1 - n)} />
      </div>
      <div className="bs-lines" aria-live="polite" ref={ref}>
        {list.slice(start, end).map((m) => (
          <button
            className="bs-bubble"
            key={m.id}
            data-mine={m.author === "you"}
            onClick={() => R([m.body, m.note].filter(Boolean).join("\n\n"))}
          >
            <small>
              {
                { you: "You", counterparty: "Seller", corridor: "Corridor One X", system: "Trade update" }[
                  m.author
                ]
              }{" "}
              · {new Date(m.createdAt).toLocaleString()} · {m.status}
            </small>
            <b>{m.body}</b>
          </button>
        ))}
        {!list.length && (
          <Notice icon="lock">Messages pass through the trade desk. Keep contact details private.</Notice>
        )}
      </div>
      {feed.error ? (
        <button className="minor" onClick={feed.refresh}>
          Connection interrupted · Retry
        </button>
      ) : open ? (
        <footer>
          <input
            aria-label="Message"
            maxLength={2000}
            placeholder="Write a message"
            disabled={busy}
            value={draft}
            onChange={(e) => D(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || !draft.trim()}
            onClick={() =>
              run(async () => {
                await trade.sendDealMessage(code, draft.trim());
                D("");
                O(0);
                feed.refresh();
              })
            }
          >
            Send <Icon name="arrow-right" />
          </button>
        </footer>
      ) : (
        <Notice icon="lock">Read only</Notice>
      )}
      {read && (
        <Sheet title="Message" close={() => R("")}>
          <PagedText label="Message" text={read} />
        </Sheet>
      )}
    </>
  );
}
export function Counters({ code, write, currency }: Context) {
  const feed = useRead(code, () => trade.listCounters(code));
  const [page, P] = useState(0),
    [open, M] = useState(false),
    [price, A] = useState(""),
    [qty, Q] = useState(""),
    [note, N] = useState("");
  const { run, busy } = useAction();
  if (!feed.data) return <Wait {...feed} />;
  const items = [...feed.data].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const c = items[page],
    minor = toMinor(price);
  const answer = (yes: boolean) =>
    run(async () => {
      await trade.answerCounter(code, c.id, yes);
      feed.refresh();
    }, "Response recorded");
  return (
    <>
      <div className="spread">
        <h2>Counteroffers</h2>
        <Pager page={page} count={items.length} set={P} />
      </div>
      {c ? (
        <>
          <div className="bs-price">
            <div>
              <small>
                {c.mine ? "You proposed" : "Seller proposed"} · {c.status.replaceAll("_", " ")}
              </small>
              <h2>{money(c.priceMinor, c.currency)} / unit</h2>
            </div>
          </div>
          <Facts
            key={c.id}
            items={[
              ["Quantity", c.quantity],
              ["Submitted", new Date(c.createdAt).toLocaleString()],
              ["Note", c.note],
              ["Desk response", c.decisionNote],
            ]}
          />
        </>
      ) : (
        <div className="bs-empty">No counteroffers yet</div>
      )}
      {write && (
        <footer className="bs-counter">
          {c && !c.mine && c.status === "relayed" ? (
            <>
              <HoldButton tone="danger" size="sm" loading={busy} onCommit={() => answer(false)}>
                Decline
              </HoldButton>
              <HoldButton size="sm" loading={busy} onCommit={() => answer(true)}>
                Accept
              </HoldButton>
            </>
          ) : null}
          <button disabled={busy} className="minor" onClick={() => M(true)}>
            Propose
          </button>
        </footer>
      )}
      {open && (
        <Sheet title="New counteroffer" busy={busy} close={() => M(false)}>
          <div className="two">
            <Field numeric label={"Unit price " + (currency ?? c?.currency ?? "")} value={price} change={A} />
            <Field numeric label="Quantity (optional)" value={qty} change={Q} />
          </div>
          <Field label="Note (optional)" value={note} change={N} limit={500} />
          <HoldButton
            size="sm"
            disabled={!minor || (!!qty && (!/^\d+(\.\d{1,2})?$/.test(qty) || Number(qty) <= 0))}
            loading={busy}
            onCommit={() =>
              run(async () => {
                await trade.proposeCounter(code, {
                  priceMinor: minor!,
                  quantity: qty || null,
                  note: note.trim() || null,
                });
                P(0);
                N("");
                A("");
                Q("");
                M(false);
                feed.refresh();
              }, "Sent for desk review")
            }
          >
            Send proposal
          </HoldButton>
        </Sheet>
      )}
    </>
  );
}
export function Samples({ code, write }: Context) {
  const feed = useRead(code, () => trade.listSamples(code));
  const [page, P] = useState(0),
    [note, N] = useState(""),
    [review, M] = useState(false);
  const { run, busy } = useAction();
  if (!feed.data) return <Wait {...feed} />;
  const items = [...feed.data].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const sample = items[page],
    open = items.find((s) => s.status !== "reviewed");
  const verdict = (v: "passed" | "failed") =>
    run(async () => {
      await trade.reviewSample(code, sample.id, v, note.trim() || null);
      M(false);
      N("");
      feed.refresh();
    }, "Review saved");
  return (
    <>
      <div className="spread">
        <h2>Samples</h2>
        <Pager page={page} count={items.length} set={P} />
      </div>
      {sample ? (
        <>
          <div className="bs-price">
            <Icon name="sack" size={26} />
            <h3>{sample.verdict ?? sample.status.replaceAll("_", " ")}</h3>
          </div>
          <Facts
            key={sample.id}
            items={[
              ["Courier", sample.forwardCourierRef],
              ["Review", sample.reviewNote],
              ...sample.hops.map((h): Pair => [h.status.replaceAll("_", " "), new Date(h.at).toLocaleString()]),
            ]}
          />
        </>
      ) : (
        <div className="bs-empty">
          <Icon name="sack" size={42} />
          <p>The trade desk receives, seals and forwards the sample.</p>
        </div>
      )}
      {write &&
        (!open ? (
          <Spend
            action="SAMPLE_FEE"
            label="Request sample"
            busy={busy}
            commit={() =>
              run(async () => {
                await trade.requestSample(code);
                P(0);
                feed.refresh();
              }, "Sample requested")
            }
          />
        ) : sample?.status === "buyer_received" ? (
          <button className="primary" onClick={() => M(true)}>
            Review sample
          </button>
        ) : null)}
      {review && (
        <Sheet title="Sample review" close={() => M(false)} busy={busy}>
          <PagedText
            text={note}
            change={N}
            max={500}
            placeholder="Inspection notes (optional)"
            label="Review note"
          />
          <footer>
            <HoldButton size="sm" tone="danger" onCommit={() => verdict("failed")} loading={busy}>
              Fail
            </HoldButton>
            <HoldButton size="sm" onCommit={() => verdict("passed")} loading={busy}>
              Pass
            </HoldButton>
          </footer>
        </Sheet>
      )}
    </>
  );
}
