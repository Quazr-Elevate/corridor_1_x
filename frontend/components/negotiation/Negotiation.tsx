"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, type Me } from "@/lib/api";
import { useTraderTheme } from "@/lib/useTraderTheme";
import { useResource } from "@/lib/useResource";
import { useDirtyFlag, useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { disputePath, shippingPath, productionPath, contractPath, itemPath, matchedPath, letterPath, samplePath, termPath } from "@/lib/sellerHome";
import { trade, fromMinor, money, type ChatMessage, type Quote, type RfqSellerView } from "@/lib/trade";
import { Navigation, Theme } from "@/components/seller/Navigation";
import { SellerPanel, type Panel } from "@/components/seller/SellerPanel";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { HoldButton } from "@/components/ui/Controls";
import { Dialog } from "@/components/quotation/Fields";
import { loadRequest, decimal, priceOf } from "@/components/quotation/model";
import { Market, History, Product, Pairs } from "./Commercial";
import { Conversation, TextPages, author, delivery } from "./Conversation";
import { useTrade, entries, fullDate, quantity, readable, sum, value, type Proposal, type Entry } from "./model";

type Loaded = { r: RfqSellerView; q: Quote; code: string };
export function Negotiation({ me, id }: { me: Me; id: string }) {
  const [dark, setDark] = useTraderTheme(),
    toggle = () => setDark(!dark);
  const { data: wallet } = useResource(api.getWallet);
  const [panel, setPanel] = useState<Panel | null>(null);
  const router = useRouter();
  const { isDirty, confirmIfDirty } = useUnsavedGuard();
  const [loaded, setLoaded] = useState<Loaded>(),
    [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  const [mobile, setMobile] = useState(false);
  useLayoutEffect(() => {
    const screen = matchMedia("(max-width:900px), (max-height:535px)");
    function resize() {
      setMobile(screen.matches);
    }
    resize();
    screen.addEventListener("change", resize);
    return () => screen.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    let live = true;
    loadRequest(id)
      .then((data) => {
        if (!live) return;
        if (!data) {
          router.replace(matchedPath + "#match-" + encodeURIComponent(id));
          return;
        }
        if (!data.rfq.dealCode || !data.quote) {
          setError("This trade has no available quotation.");
          return;
        }
        setLoaded({ r: data.rfq, q: data.quote, code: data.rfq.dealCode });
      })
      .catch(() => {
        if (live) setError("Couldn’t open the trade.");
      });
    return () => {
      live = false;
    };
  }, [id, attempt, router]);
  return (
    <div
      className="seller-home negotiation"
      data-mode={dark ? "dark" : "light"}
      onClickCapture={(e) => {
        const link = (e.target as Element).closest("a");
        if (link && link.target !== "_blank" && !e.metaKey && !e.ctrlKey && isDirty) {
          e.preventDefault();
          confirmIfDirty(() => router.push(link.href));
        }
      }}
    >
      <Navigation
        {...{ me, dark, toggle, setPanel }}
        credits={wallet?.balance ?? null}
        alerts={Number(me.verification.status === "rejected")}
      />
      <div className="ng" data-mode={dark ? "dark" : "light"}>
        {loaded ? (
          <Workspace {...loaded} {...{ mobile, dark, toggle }} />
        ) : (
          <Loading
            {...{ id, error }}
            refresh={() => {
              setError("");
              retry(attempt + 1);
            }}
          />
        )}
      </div>
      {panel && <SellerPanel {...{ panel, me, setPanel, wallet }} summary={null} alerts={[]} />}
    </div>
  );
}
function Loading({ id, error, refresh }: { id: string; error: string; refresh: () => void }) {
  return (
    <section className="loading panel" role="status">
      {error || "Opening negotiation…"}
      {error && (
        <button className="commit" onClick={refresh}>
          Try again
        </button>
      )}
      <Link href={itemPath(id)}>View quotation</Link>
    </section>
  );
}
type Sheet =
  | { kind: "Messages" | "Counter-offer" | "Review counter-offer" | "Trade tools" }
  | { kind: "Message"; message: ChatMessage }
  | { kind: "Offer details" | "Accept offer?" | "Decline offer?"; entry: Entry }
  | {
      kind: "Offer accepted" | "Offer declined" | "Counter-offer sent" | "Check trade" | "Message failed";
      text: string;
    };

function Workspace({
  r,
  q,
  code,
  mobile,
  dark,
  toggle,
}: Loaded & { mobile: boolean; dark: boolean; toggle: () => void }) {
  const { data, error, busy, write, refresh } = useTrade(code);
  const [history, setHistory] = useState(false);
  const [sheet, show] = useState<Sheet | null>(null);
  const [draft, type] = useState("");
  const [proposal, update] = useState<Proposal | null>(null);
  const [changed, mark] = useState(false);
  const [reviewed, setReviewed] = useState<string>();
  useDirtyFlag(!!draft.trim() || changed || busy);
  if (!data) return <Loading id={r.id} {...{ error, refresh }} />;
  const { chat, rows } = data;
  const canWrite = chat.canWrite && !chat.suspended && !error;
  const items = entries(q, rows);
  // An open buyer proposal can coexist with our own pending counter.
  const current = items.find((a) => a.incoming) ?? items[items.length - 1];
  const own = rows.find((c) => c.mine && ["pending_desk", "relayed"].includes(c.status));
  const label = error ? "Offline" : chat.suspended ? "Suspended" : !canWrite ? "Read only" : current.label;
  const href = itemPath(r.id),
    tools = href + "/trade/tools";
  function open(s: Sheet | null) {
    if (!busy) {
      if (s?.kind === "Review counter-offer") setReviewed(rows[0]?.id);
      show(s);
    }
  }
  const close = () => open(null);
  function inspect(entry: Entry) {
    open({ kind: "Offer details", entry });
  }
  function messages() {
    open({ kind: "Messages" });
  }
  async function send() {
    const body = draft.trim();
    if (!body || busy || !canWrite) return;
    try {
      const ok = await write(async () => {
        const message = await trade.sendDealMessage(code, body);
        return (old) => ({ ...old, chat: { ...old.chat, messages: [...old.chat.messages, message] } });
      });
      if (ok) type("");
    } catch (e) {
      show({ kind: "Message failed", text: readable(e) });
    }
  }
  const conversation = (
    <Conversation
      {...{ chat, draft, busy, canWrite, send, error }}
      change={type}
      open={(message) => open({ kind: "Message", message })}
    />
  );
  function edit() {
    if (!changed || !proposal)
      update({
        price: fromMinor(own?.priceMinor ?? current.priceMinor),
        quantity: own ? (own.quantity ?? "") : (current.quantity ?? ""),
        note: own?.note ?? "",
      });
    open({ kind: "Counter-offer" });
  }
  const minor = proposal ? priceOf(proposal.price) : null;
  const valid = !!proposal && !!minor && minor <= 1e13 && (!proposal.quantity || decimal(proposal.quantity));
  function change(patch: Partial<Proposal>) {
    if (proposal) {
      mark(true);
      update({ ...proposal, ...patch });
    }
  }
  async function propose() {
    if (!valid || !proposal || !minor || !canWrite || busy || reviewed !== rows[0]?.id) return;
    try {
      const body = { priceMinor: minor, quantity: proposal.quantity || null, note: proposal.note.trim() || null };
      const ok = await write(async () => {
        const saved = await trade.proposeCounter(code, body);
        return (old) => ({
          ...old,
          rows: [saved, ...old.rows.map((c) => (c.id === own?.id ? { ...c, status: "superseded" as const } : c))],
        });
      });
      if (ok) {
        update(null);
        mark(false);
        show({ kind: "Counter-offer sent", text: "Corridor One X will review your proposal before sharing it." });
      }
    } catch (e) {
      show({ kind: "Check trade", text: readable(e) });
    }
  }
  async function answer(entry: Entry, accept: boolean) {
    if (busy || !canWrite || current.id !== entry.id || !current.incoming) return;
    try {
      const ok = await write(async () => {
        const saved = await trade.answerCounter(code, entry.id, accept);
        return (old) => ({ ...old, rows: old.rows.map((c) => (c.id === saved.id ? saved : c)) });
      });
      if (ok)
        show(
          accept
            ? {
                kind: "Offer accepted",
                text: "Your decision has been recorded. Open the term sheet from the trade menu.",
              }
            : { kind: "Offer declined", text: "Your decision has been recorded." },
        );
    } catch (e) {
      show({ kind: "Check trade", text: readable(e) });
    }
  }
  const inProduction = ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION"].includes(chat.dealStatus);
  const shipping = ["INSPECTED", "SHIPPED", "ARRIVED", "DELIVERED", "ACCEPTED", "SETTLED", "CLOSED", "DISPUTED"].includes(chat.dealStatus);
  const actions = (
    <div className="actions">
      {canWrite && current.incoming ? (
        <>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => open({ kind: "Decline offer?", entry: current })}
          >
            Decline
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => open({ kind: "Accept offer?", entry: current })}
          >
            Accept
          </button>
        </>
      ) : (
        <button className="secondary" onClick={() => inspect(current)}>
          Details
        </button>
      )}
      {error ? (
        <button className="commit" onClick={refresh}>
          Retry
        </button>
      ) : canWrite ? (
        <button className="commit" disabled={busy} onClick={edit}>
          <Icon name="relay" />
          {changed ? "Resume" : own ? "Revise" : "Counter"}
        </button>
      ) : (
        <Link className="commit" href={chat.dealStatus === "CLOSED" ? tools : chat.dealStatus === "DISPUTED" ? disputePath(r.id) : shipping ? shippingPath(r.id) : inProduction ? productionPath(r.id) : tools}>
          {chat.dealStatus === "CLOSED" ? "Review trade" : chat.dealStatus === "DISPUTED" ? "Dispute" : shipping ? "Shipping" : inProduction ? "Production" : "Trade tools"}
        </Link>
      )}
    </div>
  );
  const shared = { q, items, current, label, inspect };
  const response = sheet && (sheet.kind === "Accept offer?" || sheet.kind === "Decline offer?") ? sheet : null;
  const stale = response && (!current.incoming || response.entry.id !== current.id);
  const blocked = !canWrite || !!stale || (sheet?.kind === "Review counter-offer" && reviewed !== rows[0]?.id);
  const editTitle = sheet?.kind === "Counter-offer";
  return (
    <>
      <div className="pagehead">
        <div className="pname">
          <Link className="circle" href={href} aria-label="View quotation">
            <Icon name="arrow-left" />
          </Link>
          <h1>Negotiation</h1>
          <small>{code}</small>
        </div>
        <div className="ng-options">
          <nav className="choices" aria-label="Negotiation view" data-history={history}>
            <button aria-pressed={!history} onClick={() => setHistory(false)}>
              Offer
            </button>
            <button aria-pressed={history} onClick={() => setHistory(true)}>
              History
            </button>
          </nav>
          <Theme {...{ dark, toggle }} />
          <button className="circle" aria-label="Trade menu" onClick={() => open({ kind: "Trade tools" })}>
            <Icon name="more" />
          </button>
        </div>
      </div>
      <div className="desk" data-history={history}>
        {(!history || mobile) && <Product {...{ r, q, mobile, label }} chat={messages} />}
        {history ? (
          <History r={r} {...shared} mobile={mobile} chat={messages}>
            {actions}
          </History>
        ) : (
          <>
            <Market {...shared}>{actions}</Market>
            {!mobile && sheet?.kind !== "Messages" && conversation}
          </>
        )}
      </div>
      {sheet && (
        <Dialog title={sheet.kind} key={sheet.kind} close={close}>
          {sheet.kind === "Messages" && conversation}
          {sheet.kind === "Trade tools" && (
            <>
              <small>
                {code} · {chat.dealStatus.replaceAll("_", " ")}
              </small>
              <div className="actions">
                <Link className="secondary" href={href}>View quotation</Link>
                <Link className="secondary" href={samplePath(r.id)}>Samples</Link>
              </div>
              <Link className="commit" href={tools}>
                Open trade tools <Icon name="arrow-right" />
              </Link>
              <div className="actions">
                <Link className="secondary" href={termPath(r.id)}>Review term sheet</Link>
                <Link className="secondary" href={letterPath(r.id)}>Letter of intent</Link>
              </div>
              <div className="actions">
                <Link className="secondary" href={contractPath(r.id)}>Purchase contract</Link>
                <button
                  className="secondary"
                  onClick={() => {
                    refresh();
                    close();
                  }}
                >
                  <Icon name="refresh" />
                  Refresh
                </button>
              </div>
            </>
          )}
          {sheet.kind === "Message" && (
            <>
              <small>
                {author[sheet.message.author]} · {delivery[sheet.message.status]} ·{" "}
                {fullDate(sheet.message.createdAt)}
              </small>
              <TextPages text={[sheet.message.body, sheet.message.note].filter(Boolean).join(" — ")} />
              <button className="commit" onClick={mobile || history ? messages : close}>
                Back to messages
              </button>
            </>
          )}
          {sheet.kind === "Offer details" && (
            <>
              <small>
                {sheet.entry.kind} · {sheet.entry.label} · {fullDate(sheet.entry.createdAt)}
              </small>
              <Terms entry={sheet.entry} unit={q.unit} />
              <TextPages
                text={
                  [sheet.entry.decisionNote, sheet.entry.note].filter(Boolean).join(" — ") || "No additional notes."
                }
              />
            </>
          )}
          {proposal && editTitle && (
            <>
              <small>
                {own
                  ? "Sending a new proposal replaces your open counter."
                  : "Use your price per " + q.unit + ". Keep contact details private."}
              </small>
              <div className="formrow">
                <Input
                  label={q.currency + " per " + q.unit}
                  inputMode="decimal"
                  value={proposal.price}
                  maxLength={15}
                  onChange={(e) => change({ price: e.target.value })}
                />
                <Input
                  label={"Quantity · " + q.unit}
                  inputMode="decimal"
                  placeholder="Optional"
                  value={proposal.quantity}
                  maxLength={13}
                  onChange={(e) => change({ quantity: e.target.value })}
                />
              </div>
              <Input
                label="Note"
                placeholder="Optional terms or delivery details"
                maxLength={500}
                value={proposal.note}
                onChange={(e) => change({ note: e.target.value })}
              />
              <div className="row">
                <small>{valid ? "Offer value" : "Enter positive values, up to two decimals."}</small>
                <b>{valid && minor ? value(sum(minor, proposal.quantity), q.currency) : "—"}</b>
              </div>
              <div className="actions">
                <button
                  className="secondary"
                  onClick={() => {
                    mark(false);
                    update(null);
                    close();
                  }}
                >
                  Discard
                </button>
                <button
                  className="commit"
                  disabled={!valid || blocked}
                  onClick={() => open({ kind: "Review counter-offer" })}
                >
                  Review <Icon name="arrow-right" />
                </button>
              </div>
            </>
          )}
          {proposal && sheet.kind === "Review counter-offer" && minor !== null && (
            <>
              <Terms
                entry={{ priceMinor: minor, quantity: proposal.quantity || null, currency: q.currency }}
                unit={q.unit}
              />
              <TextPages text={proposal.note.trim() || "No additional notes."} />
              <small>{own ? "This replaces your open counter. " : ""}Corridor One X reviews each offer.</small>
              <div className="actions">
                <button className="secondary" onClick={edit} disabled={busy}>
                  Edit
                </button>
                <HoldButton className="commit" disabled={blocked || !valid} loading={busy} onCommit={propose}>
                  Send offer
                </HoldButton>
              </div>
            </>
          )}
          {response && (
            <>
              <Terms entry={response.entry} unit={q.unit} />
              <TextPages text={response.entry.note || "No additional notes."} />
              <div className="actions">
                <button className="secondary" onClick={close} disabled={busy}>
                  Cancel
                </button>
                {response.kind === "Accept offer?" ? (
                  <HoldButton
                    className="commit"
                    disabled={blocked}
                    loading={busy}
                    onCommit={() => answer(response.entry, true)}
                  >
                    Accept
                  </HoldButton>
                ) : (
                  <button
                    className="reject"
                    disabled={blocked || busy}
                    onClick={() => answer(response.entry, false)}
                  >
                    Confirm decline
                  </button>
                )}
              </div>
            </>
          )}
          {"text" in sheet && (
            <>
              {sheet.kind !== "Check trade" && sheet.kind !== "Message failed" && (
                <div className="seal">
                  <Icon name="check" />
                </div>
              )}
              <TextPages text={sheet.text} />
              <button
                className="commit"
                onClick={sheet.kind === "Message failed" && (mobile || history) ? messages : close}
              >
                Done
              </button>
            </>
          )}
          {(response || editTitle || sheet.kind === "Review counter-offer") && blocked && (
            <p role="alert">{error || "Trade changed. Check the latest offer."}</p>
          )}
        </Dialog>
      )}
    </>
  );
}

function Terms({ entry, unit }: { entry: Pick<Entry, "priceMinor" | "quantity" | "currency">; unit: string }) {
  return (
    <Pairs
      lines={[
        ["Price per " + unit, money(entry.priceMinor, entry.currency)],
        ["Quantity", quantity(entry.quantity, unit)],
        ["Total", value(sum(entry.priceMinor, entry.quantity), entry.currency)],
      ]}
    />
  );
}
