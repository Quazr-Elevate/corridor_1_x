import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, money, toMinor, type Counter, type Quote, type DealChat } from "@/lib/trade";

export type Entry = Pick<
  Counter,
  "id" | "currency" | "quantity" | "priceMinor" | "note" | "createdAt" | "decisionNote"
> & { kind: "Your quotation" | "Your counter" | "Buyer offer"; label: string; incoming: boolean };
export type Proposal = { price: string; quantity: string; note: string };
export const time = (s: string) =>
  new Date(s).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
export const fullDate = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function price(n: number, c: string) {
  return money(n, c).replace(/\.00$/, "");
}
export const quantity = (v: string | null, unit: string) =>
  v ? Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + unit : "Unspecified";
export function sum(minor: number, quantity: string | null) {
  if (!quantity) return null;
  const amount = toMinor(quantity);
  if (!amount) return null;
  return (BigInt(minor) * BigInt(amount) + 50n) / 100n;
}
export function value(minor: bigint | null, currency: string, signed = false) {
  if (minor === null) return "—";
  const abs = minor < 0n ? -minor : minor;
  const sign = minor < 0n ? "−" : signed && minor > 0n ? "+" : "";
  if (abs <= BigInt(Number.MAX_SAFE_INTEGER)) return sign + price(Number(abs), currency);
  return (
    sign + currency + " " + (abs / 100n).toLocaleString("en-US") + "." + (abs % 100n).toString().padStart(2, "0")
  );
}
const labels = {
  pending_desk: "With the desk",
  relayed: "Awaiting buyer",
  accepted: "Accepted",
  declined: "Declined",
  rejected: "Not relayed",
  superseded: "Replaced",
};
export function entries(q: Quote, rows: Counter[]): Entry[] {
  const original: Entry = {
    ...q,
    note: q.notes,
    createdAt: q.updatedAt,
    kind: "Your quotation",
    label: "Quoted",
    incoming: false,
    decisionNote: null,
  };
  // The API returns latest first. Only the seller's prices are exposed on this route.
  return [
    original,
    ...rows
      .slice()
      .reverse()
      .map((c): Entry => {
        const incoming = !c.mine && c.status === "relayed";
        return {
          ...c,
          kind: c.mine ? "Your counter" : "Buyer offer",
          label: incoming ? "Your move" : labels[c.status],
          incoming,
        };
      }),
  ];
}
export function readable(e: unknown) {
  return e instanceof ApiError
    ? e.message
    : "Couldn’t confirm the change. Check the latest activity before retrying.";
}
export type Feed = { chat: DealChat; rows: Counter[] };
export function useTrade(code: string) {
  const [data, setData] = useState<Feed>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false),
    generation = useRef(0);
  const refresh = useCallback(async () => {
    if (sending.current) return;
    const ticket = ++generation.current;
    try {
      const [chat, rows] = await Promise.all([trade.dealChat(code), trade.listCounters(code)]);
      if (generation.current !== ticket) return;
      if (chat.side !== "seller" || chat.dealCode !== code) {
        setData(undefined);
        setError("This seller negotiation is unavailable.");
        return;
      }
      setData({ chat, rows });
      setError("");
    } catch (e) {
      if (generation.current !== ticket) return;
      const denied = e instanceof ApiError && [401, 403, 404].includes(e.status);
      if (denied) setData(undefined);
      setError(denied ? "This trade is unavailable." : "Couldn’t refresh the negotiation.");
    }
  }, [code]);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(poll, 15000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      generation.current = generation.current + 1;
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh]);
  // Invalidate in-flight polls before writing. Never replay a POST after a network failure.
  async function write(action: () => Promise<(feed: Feed) => Feed>) {
    if (sending.current || error || !data?.chat.canWrite || data.chat.suspended) return false;
    sending.current = true;
    setBusy(true);
    const ticket = ++generation.current;
    try {
      const update = await action();
      if (ticket !== generation.current) return false;
      setData((old) => old && update(old));
      return true;
    } finally {
      sending.current = false;
      if (ticket === generation.current) {
        setBusy(false);
        void refresh();
      }
    }
  }
  return { data, error, busy, refresh, write };
}
