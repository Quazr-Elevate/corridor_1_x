import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, money, paymentLabel, type TermSheet } from "@/lib/trade";

import { findMatch } from "@/components/matches/model";

export const groups = ["Commercial", "Product", "Shipping"] as const;
// Delivery dates are calendar dates. UTC keeps them stable across seller time zones.
const calendar = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
function windowLabel(t: TermSheet) {
  const { deliveryFrom: start, deliveryTo: end } = t;
  if (start && end) {
    if (start.slice(0, 7) === end.slice(0, 7) && start !== end)
      return Number(start.slice(-2)) + "–" + calendar.format(new Date(end));
    return start === end
      ? calendar.format(new Date(start))
      : calendar.format(new Date(start)) + " – " + calendar.format(new Date(end));
  }
  return start
    ? "From " + calendar.format(new Date(start))
    : end
      ? "By " + calendar.format(new Date(end))
      : null;
}
export function fields(t: TermSheet) {
  const quantity = t.quantity.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return [
    { label: "Your price", value: money(t.priceMinor, t.currency) + " " + t.currency + " / " + t.unit },
    { label: "Quantity", value: quantity + " " + t.unit },
    { label: "Payment", value: paymentLabel(t.paymentTerms) },
    { label: "Incoterm", value: t.incoterm },
    { label: "Product", value: t.product },
    { label: "Quality", value: t.quality },
    { label: "Packaging", value: t.packaging },
    { label: "Notes", value: t.notes },
    { label: "Loading port", value: t.portOfLoading },
    { label: "Destination", value: t.destinationPort },
    { label: "Delivery", value: windowLabel(t) },
    { label: "Reference", value: t.contentSha256 },
  ];
}
export function status(t: TermSheet) {
  switch (t.status) {
    case "issued":
      return t.youAccepted ? "Waiting for buyer" : "Your review";
    case "agreed":
      return "Agreed";
    case "withdrawn":
      return "Withdrawn";
    case "superseded":
      return "Replaced";
    case "declined":
      return "Declined";
  }
}
export type Context = { code: string; category: string };
export type Feed = Context & { items: TermSheet[]; writable: boolean };
async function read(context: Context): Promise<Feed> {
  const { code } = context;
  const [chat, items] = await Promise.all([trade.dealChat(code), trade.listTermSheets(code)]);
  if (chat.side !== "seller" || chat.dealCode !== code) throw new ApiError("Seller access unavailable", 403);
  return { ...context, items, writable: chat.canWrite && !chat.suspended };
}
export function useTerms(id: string) {
  const [data, setData] = useState<Feed>();
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const context = useRef<Context | null>(null),
    ticket = useRef(0),
    writing = useRef(false);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const seq = ++ticket.current;
    try {
      if (!context.current) {
        // Only reopen paid matches. Opening a new match belongs in the RFQ inbox.
        const match = await findMatch(id);
        if (seq !== ticket.current) return;
        if (!match?.opened) throw new ApiError("Unopened request", 404);
        const rfq = await trade.openMatched(id);
        if (seq !== ticket.current) return;
        if (!rfq.dealCode || rfq.id !== id) throw new ApiError("Unavailable", 404);
        context.current = { code: rfq.dealCode, category: rfq.category };
      }
      const result = await read(context.current);
      if (seq !== ticket.current) return;
      setData(result);
      setError("");
    } catch (e) {
      if (seq !== ticket.current) return;
      setData(undefined);
      setError(
        e instanceof ApiError && [401, 403, 404].includes(e.status)
          ? "This trade is unavailable."
          : "Couldn’t load the term sheet.",
      );
    }
  }, [id]);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => {
      ticket.current = ticket.current + 1;
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);
  async function decide(t: TermSheet, reason?: string) {
    if (writing.current || !data?.writable || t !== data.items[0] || t.status !== "issued" || t.youAccepted)
      return;
    writing.current = true;
    ticket.current = ticket.current + 1;
    setBusy(true);
    setNotice(null);
    const { code } = data;
    const attempt = ticket.current;
    try {
      // A buyer acceptance can change the effect of the same version. Recheck before either write.
      const fresh = await read({ code, category: data.category });
      if (ticket.current !== attempt) return;
      const current = fresh.items[0];
      if (
        !fresh.writable ||
        !current ||
        current.version !== t.version ||
        current.status !== "issued" ||
        current.youAccepted ||
        current.contentSha256 !== t.contentSha256 ||
        current.otherAccepted !== t.otherAccepted
      ) {
        setData(fresh);
        setNotice({ ok: false, message: "The trade changed. Review the latest terms and approval status." });
        return;
      }
      const result =
        reason === undefined
          ? await trade.acceptTermSheet(code, t.version, t.contentSha256)
          : await trade.declineTermSheet(code, t.version, reason);
      setNotice({
        ok: true,
        message:
          result.status === "agreed"
            ? `Version ${t.version} agreed`
            : result.status === "declined"
              ? `Version ${t.version} declined`
              : `You accepted version ${t.version}`,
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) return e.message;
      setNotice({
        ok: false,
        message:
          e instanceof ApiError && e.status === 409
            ? "The version changed. Review the latest terms."
            : "Couldn’t confirm the decision. Check the latest status before trying again.",
      });
    } finally {
      writing.current = false;
      await refresh();
      setBusy(false);
    }
  }
  return { data, notice, setNotice, error, busy, refresh, decide };
}
