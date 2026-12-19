import { useEffect, useRef, useState, useCallback } from "react";
import { ApiError } from "@/lib/api";
import { trade, type Sample, type RfqSellerView } from "@/lib/trade";
import { findMatch } from "@/components/matches/model";
import { sellerApi, type Queue } from "@/lib/sellerHome";

export const pageSize = 4;
export const clean = (s: string) => s.trim().replace(/\s+/g, " ");
// The server's fallback is an operations notice, not a postal address.
export function destination(row: Sample) {
  const address = row.hubAddress?.trim();
  return row.status === "requested" && address && !/address to be confirmed by operations/i.test(address)
    ? address
    : null;
}
export const when = (s: string) =>
  new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const stages = ["requested", "seller_dispatched", "at_hub", "reviewed"] as const;
// Forwarding and onward receipt are the desk's private leg. Only show the hub milestone.
export function position(row: Sample) {
  switch (row.status) {
    case "requested":
      return 0;
    case "seller_dispatched":
      return 1;
    case "reviewed":
      return 3;
    default:
      return 2;
  }
}
export function status(row: Sample) {
  return [
    "To dispatch",
    "In transit",
    "At the hub",
    row.verdict === "failed" ? "Did not pass" : row.verdict === "passed" ? "Passed" : "Reviewed",
  ][position(row)];
}
export type Context = { rfq: RfqSellerView; code: string };
type Feed = Context & { items: Sample[]; writable: boolean; suspended: boolean };
export function useSamples(id: string, onUnopened: () => void) {
  const [data, setData] = useState<Feed>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const context = useRef<Context | null>(null);
  const writing = useRef(false);
  const generation = useRef(0);
  const [queue, setQueue] = useState<Queue>();
  const [offset, setOffset] = useState(0);
  const [queueError, setQueueError] = useState(false);
  const queueRequest = useRef<AbortController | null>(null);
  const loadQueue = useCallback(async (start: number) => {
    queueRequest.current?.abort();
    const request = new AbortController();
    queueRequest.current = request;
    try {
      let result = await sellerApi.items("samples", "30d", start, pageSize, request.signal);
      if (start && start >= result.total) {
        start = Math.max(0, Math.floor((result.total - 1) / pageSize) * pageSize);
        result = await sellerApi.items("samples", "30d", start, pageSize, request.signal);
      }
      if (request.signal.aborted) return;
      setQueue(result);
      setOffset(start);
      setQueueError(false);
    } catch {
      if (!request.signal.aborted) setQueueError(true);
    }
  }, []);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const ticket = ++generation.current;
    try {
      if (!context.current) {
        const match = await findMatch(id);
        if (ticket !== generation.current) return;
        if (!match?.opened) {
          onUnopened();
          return;
        }
        const rfq = await trade.openMatched(id);
        if (ticket !== generation.current) return;
        if (!rfq.dealCode || rfq.id !== id) {
          setError("This request has no active trade.");
          return;
        }
        context.current = { rfq, code: rfq.dealCode };
      }
      const { code, rfq } = context.current;
      const [chat, items] = await Promise.all([trade.dealChat(code), trade.listSamples(code)]);
      if (ticket !== generation.current) return;
      if (chat.side !== "seller" || chat.dealCode !== code) {
        setData(undefined);
        setError("Seller access is unavailable.");
        return;
      }
      setData({ code, rfq, items, writable: chat.canWrite && !chat.suspended, suspended: chat.suspended });
      setError("");
    } catch (e) {
      if (ticket !== generation.current) return;
      const denied = e instanceof ApiError && [401, 403, 404].includes(e.status);
      if (denied) setData(undefined);
      setError(denied ? "This trade is unavailable." : "Couldn’t refresh samples.");
    }
  }, [id, onUnopened]);
  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    return () => {
      clearTimeout(initial);
      generation.current = generation.current + 1;
    };
  }, [refresh]);
  useEffect(() => {
    const initial = setTimeout(() => loadQueue(0), 0);
    return () => clearTimeout(initial);
  }, [loadQueue]);
  useEffect(() => {
    const poll = () => {
      if (!document.hidden && !writing.current) {
        void refresh();
        void loadQueue(offset);
      }
    };
    const timer = setInterval(poll, 15000);
    document.addEventListener("visibilitychange", poll);
    const pending = queueRequest;
    return () => {
      clearInterval(timer);
      pending.current?.abort();
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh, loadQueue, offset]);
  async function dispatch(row: Sample, reference: string) {
    const courier = clean(reference);
    if (
      writing.current ||
      !data?.writable ||
      error ||
      row.status !== "requested" ||
      !destination(row) ||
      courier.length < 4 ||
      courier.length > 100
    )
      return;
    writing.current = true;
    const ticket = ++generation.current;
    setBusy(true);
    try {
      const saved = await trade.dispatchSample(data.code, row.id, courier);
      if (ticket !== generation.current) return;
      if (saved.id !== row.id || saved.status !== "seller_dispatched") throw new Error();
      setData({ ...data, items: data.items.map((item) => (item.id === row.id ? saved : item)) });
      setQueue((old) =>
        old && old.items.some((item) => item.id === id)
          ? { total: old.total - 1, items: old.items.filter((item) => item.id !== id) }
          : old,
      );
      return { success: true, message: "We’ll update you when the hub receives your sample." };
    } catch (e) {
      if (generation.current !== ticket) return;
      // A lost response may already have committed. Reconcile via GET and never replay the write.
      setError("Check the current sample before retrying.");
      return {
        success: false,
        message:
          e instanceof ApiError && e.status === 409
            ? "The sample changed. Check the latest status."
            : e instanceof ApiError && e.status === 422
              ? "Check the courier and tracking number."
              : "Couldn’t confirm dispatch. Check the latest status before trying again.",
      };
    } finally {
      writing.current = false;
      if (generation.current === ticket) {
        setBusy(false);
        void loadQueue(offset);
        void refresh();
      }
    }
  }
  return { data, busy, error, refresh, dispatch, queue, offset, queueError, loadQueue };
}
export type Model = ReturnType<typeof useSamples>;
