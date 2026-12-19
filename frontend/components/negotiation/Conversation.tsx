import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/Field";
import { Pager } from "@/components/quotation/Fields";
import { type DealChat, type ChatMessage } from "@/lib/trade";
import { time } from "./model";

export const author = { you: "You", counterparty: "Buyer", corridor: "Corridor One X", system: "Trade update" };
export const delivery = { delivered: "Delivered", held: "Desk review", rejected: "Not relayed" };

type Props = {
  chat: DealChat;
  draft: string;
  change: (text: string) => void;
  send: () => void;
  open: (m: ChatMessage) => void;
  busy: boolean;
  canWrite: boolean;
  error: string;
};
export function Conversation({ chat, draft, change, send, open, busy, canWrite, error }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState(3);
  // Keep an older page anchored to its last message when new messages arrive.
  const [anchor, setAnchor] = useState<string>();
  useLayoutEffect(() => {
    const el = list.current!;
    const measure = () =>
      setCap(Math.max(1, Math.floor((el.clientHeight + 6) / (el.clientHeight < 225 ? 79 : 94))));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  const { messages } = chat;
  const at = anchor ? messages.findIndex((m) => m.id === anchor) : -1;
  const end = at === -1 ? messages.length : at + 1;
  const start = Math.max(0, end - cap);
  const pages = Math.ceil(end / cap) + Math.ceil((messages.length - end) / cap);
  return (
    <section className="chat panel" aria-label="Conversation">
      <div className="chatbar row">
        <div className="who">
          <i className="initials">
            <Icon name="relay" />
          </i>
          <div>
            <h3 title={chat.counterpartyCode ?? "Buyer"}>{chat.counterpartyCode || "Buyer"}</h3>
            <small>
              <Icon name="lock" />
              Via Corridor One X
            </small>
          </div>
        </div>
        <div className="pager">
          <button
            aria-label="Older messages"
            className="circle"
            disabled={!start}
            onClick={() => setAnchor(messages[start - 1].id)}
          >
            <Icon name="chevron-left" />
          </button>
          <small>
            {Math.ceil(end / cap)} / {pages}
          </small>
          <button
            aria-label="Newer messages"
            className="circle"
            disabled={end === messages.length}
            onClick={() => setAnchor(end + cap >= messages.length ? undefined : messages[end + cap - 1].id)}
          >
            <Icon name="chevron-right" />
          </button>
        </div>
      </div>
      <div ref={list} className="messages" aria-live="polite">
        {!messages.length && <p>No messages yet. Keep contact details private.</p>}
        {messages.slice(start, end).map((m) => (
          <div className={"messageRow " + (m.author === "you" ? "me" : m.author)} key={m.id}>
            <button className="bubble" onClick={() => open(m)}>
              <span>{m.body}</span>
            </button>
            <small>
              {author[m.author]} · {time(m.createdAt)}{" "}
              {m.status !== "delivered" ? (
                delivery[m.status]
              ) : m.author === "you" ? (
                <Icon name="check" label="Delivered" />
              ) : null}
            </small>
          </div>
        ))}
      </div>
      {canWrite ? (
        <form
          className="sendbox"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && draft.trim()) {
              setAnchor(undefined);
              send();
            }
          }}
        >
          <Input
            aria-label="Message"
            autoComplete="off"
            value={draft}
            disabled={busy}
            onChange={(e) => change(e.target.value)}
            maxLength={2000}
            placeholder="Write a message…"
          />
          <button className="send" aria-label="Send message" disabled={!draft.trim() || busy}>
            <Icon name="arrow-right" />
          </button>
        </form>
      ) : (
        <small className="frozen">
          <Icon name="lock" />
          {error ? "Refresh to reply" : chat.suspended ? "Trading suspended" : "Conversation closed"}
        </small>
      )}
    </section>
  );
}

// Page complete text independently of the short bubble, including long, unbroken tokens.
export function TextPages({ text }: { text: string }) {
  const [page, set] = useState(0);
  const chunks = text.replace(/\s+/gu, " ").match(/[\s\S]{1,90}/gu) ?? [""];
  const current = Math.min(page, chunks.length - 1);
  return (
    <>
      <p className="pageText">{chunks[current]}</p>
      <Pager count={chunks.length} page={current} set={set} />
    </>
  );
}
