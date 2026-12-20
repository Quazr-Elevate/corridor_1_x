import { useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, money, toMinor, type ClaimEvidenceKind } from "@/lib/trade";
import {
  Facts,
  Icon,
  Wait,
  Notice,
  HoldButton,
  Sheet,
  PagedText,
  Field,
  Pick,
  Pager,
  useAction,
  useRead,
  useCapacity,
} from "./Kit";
import type { Context } from "./Workspace";

export function Delivery({ code, refresh, chat }: Context) {
  const feed = useRead(code, () => trade.acceptance(code));
  const [open, O] = useState(false),
    [reason, R] = useState(""),
    [amount, A] = useState("");
  const { busy, run } = useAction();
  const d = feed.data,
    minor = toMinor(amount);
  if (!d) return <Wait {...feed} />;
  return (
    <>
      <h2>Delivery inspection</h2>
      <Notice icon="clock">
        {d.arrivedAt ? "Check the goods before the claim window closes." : "Awaiting arrival confirmation."}
      </Notice>
      <Facts
        items={[
          ["Status", d.status],
          ["Arrived", d.arrivedAt],
          ["Claims close", d.claimWindowEndsAt],
          ["Open claim", d.claimOpen ? "Yes" : "No"],
        ]}
      />
      <footer>
        {d.canClaim && !d.claimOpen && !chat.suspended ? (
          <button className="minor" onClick={() => O(true)}>
            Raise claim
          </button>
        ) : (
          <a className="minor" href="#claims">
            Claims
          </a>
        )}
        {d.canAccept && !chat.suspended && (
          <HoldButton
            size="sm"
            loading={busy}
            onCommit={() =>
              run(async () => {
                await trade.acceptGoods(code);
                feed.refresh();
                refresh();
              }, "Goods accepted")
            }
          >
            Accept goods
          </HoldButton>
        )}
      </footer>
      {open && (
        <Sheet title="Raise claim" busy={busy} close={() => O(false)}>
          <Field label={"Amount · " + (d.currency ?? "contract currency")} value={amount} change={A} numeric />
          <PagedText
            label="Reason"
            text={reason}
            change={R}
            placeholder="Describe the problem and evidence in at least 10 characters."
          />
          <HoldButton
            size="sm"
            tone="danger"
            loading={busy}
            disabled={!minor || reason.trim().length < 10}
            onCommit={() =>
              run(async () => {
                await trade.raiseClaim(code, reason.trim(), minor!);
                O(false);
                refresh();
                location.hash = "claims";
              }, "Claim raised")
            }
          >
            Raise claim
          </HoldButton>
        </Sheet>
      )}
    </>
  );
}
const types = { photo: "Photo", survey: "Survey report", other: "Other" };
export function Claims({ code, refresh, chat }: Context) {
  const feed = useRead(code, () =>
    trade.claim(code).catch((e) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }),
  );
  const { busy, run } = useAction();
  const [panel, M] = useState(""),
    [note, N] = useState(""),
    [kind, K] = useState<ClaimEvidenceKind>("photo");
  const c = feed.data;
  if (c === undefined) return <Wait {...feed} />;
  if (!c)
    return (
      <div className="bs-empty">
        <Icon name="shield" size={37} />
        <h2>No claim on file</h2>
        <a className="primary" href="#delivery">
          Review delivery
        </a>
      </div>
    );
  const write = !chat.suspended;
  const act = (fn: () => Promise<unknown>) =>
    run(async () => {
      await fn();
      M("");
      feed.refresh();
      refresh();
    }, "Claim updated");
  return (
    <>
      <div className="spread">
        <h2>Claim · {c.status}</h2>
        <button className="minor" onClick={() => M("Evidence")}>
          Evidence · {c.evidence.length}
        </button>
      </div>
      <div className="bs-price">
        <div>
          <small>
            {c.canRespond ? "Settlement offer" : c.status === "settled" ? "Settled" : "Amount claimed"}
          </small>
          <h2>
            {money(
              c.canRespond ? c.offerMinor : c.status === "settled" ? c.settledMinor : c.amountMinor,
              c.currency,
            )}
          </h2>
        </div>
        {c.canWithdraw && write && (
          <button className="minor" onClick={() => M("Withdraw claim")}>
            Withdraw
          </button>
        )}
      </div>
      <Facts
        items={[
          ["Reason", c.reason],
          ["Raised", c.raisedAt],
          ["Claim amount", money(c.amountMinor, c.currency)],
          ["Desk note", c.offerNote],
          ["Offer", money(c.offerMinor, c.currency)],
          ["Settlement", c.settledAt],
          ["Refund", c.refund && money(c.refund.amountMinor, c.refund.currency) + " · " + c.refund.status],
          ["Paid", c.refund?.paidAt],
        ]}
      />
      {c.canRespond && write && (
        <footer>
          <button className="minor" onClick={() => M("Decline offer")}>
            Decline
          </button>
          <HoldButton size="sm" loading={busy} onCommit={() => act(() => trade.acceptClaimOffer(code))}>
            Accept offer
          </HoldButton>
        </footer>
      )}
      {panel && (
        <Sheet title={panel} close={() => M("")} busy={busy}>
          {panel === "Evidence" ? (
            <>
              <Files files={c.evidence} code={code} />
              {c.canAddEvidence && write && (
                <>
                  <Pick
                    label="Evidence type"
                    value={types[kind]}
                    values={Object.values(types)}
                    change={(v) => K((Object.keys(types) as ClaimEvidenceKind[]).find((k) => types[k] === v)!)}
                  />
                  <label className="minor">
                    Upload file
                    <input
                      className="sr-only"
                      type="file"
                      disabled={busy}
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const f = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        if (f) void act(() => trade.addClaimEvidence(code, kind, f));
                      }}
                    />
                  </label>
                </>
              )}
            </>
          ) : panel === "Withdraw claim" ? (
            <>
              <p>Withdraw this claim for {money(c.amountMinor, c.currency)}?</p>
              <HoldButton
                loading={busy}
                size="sm"
                tone="danger"
                onCommit={() => act(() => trade.withdrawClaim(code))}
              >
                Withdraw
              </HoldButton>
            </>
          ) : (
            <>
              <PagedText
                label="Decline reason"
                text={note}
                change={N}
                max={500}
                placeholder="Explain why the amount is insufficient."
              />
              <HoldButton
                loading={busy}
                disabled={note.trim().length < 3}
                size="sm"
                tone="danger"
                onCommit={() => act(() => trade.rejectClaimOffer(code, note.trim()))}
              >
                Decline offer
              </HoldButton>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
function Files({ files, code }: { files: Awaited<ReturnType<typeof trade.claim>>["evidence"]; code: string }) {
  const { size, ref } = useCapacity(46),
    [i, I] = useState(0);
  const count = Math.ceil(files.length / size),
    page = Math.max(0, Math.min(i, count - 1));
  return (
    <>
      <div className="bs-lines" ref={ref}>
        {files.length ? (
          files.slice(page * size, (page + 1) * size).map((f) => (
            <a
              key={f.id}
              className="bs-line"
              href={trade.claimEvidenceUrl(code, f.id)}
              target="_blank"
              rel="noreferrer"
            >
              <span>{types[f.kind]}</span>
              <b>{f.filename}</b>
              <Icon name="external" />
            </a>
          ))
        ) : (
          <p>No evidence uploaded.</p>
        )}
      </div>
      <Pager count={count} page={page} set={I} />
    </>
  );
}
