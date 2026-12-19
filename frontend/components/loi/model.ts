import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { trade, type DealDocument, type TermSheet } from "@/lib/trade";
import { findMatch } from "@/components/matches/model";

type Context = { code: string; category: string };
export type Feed = Context & { documents: DealDocument[]; terms: TermSheet[]; writable: boolean };
export function referencedTerms(doc: DealDocument, terms: TermSheet[]) {
  // LOI_SELL prints the first twelve characters of the agreed sheet reference.
  const ref =
    /^5\. This letter is based on version (\d+) of the agreed term\s+sheet \(reference ([a-f0-9]{12})\)/m.exec(
      doc.body,
    );
  return (
    ref &&
    terms.find(
      (t) =>
        (t.status === "agreed" || t.status === "superseded") &&
        t.version === Number(ref[1]) &&
        t.contentSha256?.startsWith(ref[2]) &&
        t.currency === doc.currency,
    )
  );
}
async function read(context: Context, kind: DealDocument["kind"]): Promise<Feed> {
  const { code } = context;
  const [chat, docs, terms] = await Promise.all([
    trade.dealChat(code),
    trade.listDocuments(code),
    trade.listTermSheets(code).catch(() => []),
  ]);
  if (chat.side !== "seller" || chat.dealCode !== code) throw new ApiError("Seller access unavailable", 403);
  return {
    ...context,
    documents: docs.filter((d) => d.kind === kind),
    terms,
    // Chat closes at LOI_SIGNED, precisely when purchase contracts can be issued.
    writable: !chat.suspended && (kind === "contract" ? chat.dealStatus === "LOI_SIGNED" : chat.canWrite),
  };
}

export function useSellerDocuments(id: string, kind: DealDocument["kind"]) {
  const noun = kind === "loi" ? "letter" : "contract";
  const [data, setData] = useState<Feed>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ title: string; message: string; ok?: boolean }>();
  const context = useRef<Context | null>(null),
    ticket = useRef(0),
    writing = useRef(false);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    const seq = ++ticket.current;
    try {
      if (!context.current) {
        const match = await findMatch(id);
        if (seq !== ticket.current) return;
        if (!match?.opened) throw new ApiError("Unopened request", 404);
        const rfq = await trade.openMatched(id);
        if (seq !== ticket.current) return;
        if (!rfq.dealCode || rfq.id !== id) throw new ApiError("Unavailable", 404);
        context.current = { code: rfq.dealCode, category: rfq.category };
      }
      const updated = await read(context.current, kind);
      if (seq === ticket.current) {
        setData(updated);
        setError("");
      }
    } catch (e) {
      if (seq !== ticket.current) return;
      setData(undefined);
      setError(
        e instanceof ApiError && [401, 403, 404].includes(e.status)
          ? "This trade is unavailable."
          : `Couldn’t load your ${noun}.`,
      );
    }
  }, [id, kind, noun]);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const initial = setTimeout(refresh, 0),
      timer = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => {
      ticket.current = ticket.current + 1;
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);
  async function sign(doc: DealDocument, role: string, authority: boolean) {
    const signerRole = role.trim();
    if (
      writing.current ||
      !context.current ||
      !data?.writable ||
      doc.status !== "issued" ||
      !authority ||
      signerRole.length < 2 ||
      signerRole.length > 100
    )
      return;
    const seq = ++ticket.current;
    writing.current = true;
    setBusy(true);
    try {
      const fresh = await read(context.current, kind);
      if (seq !== ticket.current) return;
      const latest = fresh.documents[0];
      if (
        !fresh.writable ||
        latest?.id !== doc.id ||
        latest.status !== "issued" ||
        latest.body !== doc.body ||
        latest.contentSha256 !== doc.contentSha256 ||
        latest.expiresAt !== doc.expiresAt ||
        latest.valueMinor !== doc.valueMinor ||
        latest.currency !== doc.currency ||
        !(Date.parse(doc.expiresAt) > Date.now())
      ) {
        setData(fresh);
        setNotice({
          title: "Review required",
          message: `The ${noun} or your access changed. No signature was sent.`,
        });
        return;
      }
      const signed = await trade.signDocument(data.code, doc.id, {
        contentSha256: doc.contentSha256,
        signerRole,
        authorityConfirmed: authority,
      });
      if (seq !== ticket.current) return;
      if (
        signed.kind !== kind ||
        signed.id !== doc.id ||
        signed.contentSha256 !== doc.contentSha256 ||
        signed.status !== "party_signed"
      )
        throw new Error("Unexpected signature response");
      setData({ ...fresh, documents: [signed, ...fresh.documents.slice(1)] });
      setNotice({
        title: "You signed",
        message: "Your signature is recorded. Corridor One X countersigns next.",
        ok: true,
      });
    } catch {
      // A lost POST response can still mean a recorded signature. Never replay the action.
      if (seq !== ticket.current) return;
      setNotice({
        title: "Check signature status",
        message: "We couldn’t confirm the result. Check the latest record before trying again.",
      });
      writing.current = false;
      await refresh();
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return { data, busy, refresh, error, notice, setNotice, sign };
}
