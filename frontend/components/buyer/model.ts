import { ApiError, jsonFetch } from "@/lib/api";
import { money, toMinor, type Counter, type DealDocument, type Sample, type Milestone, type Offer, type Rfq, type Timeline } from "@/lib/trade";
import { remaining } from "@/lib/sellerHome";

export const requests = "/dashboard/requests";
export const newRequest = requests + "/new";
export const requestPath = (row: Purchase) => requests + "/" + encodeURIComponent(row.rfq.id);
export const quantity = (q: string | null, unit: string | null) =>
  q && unit ? Number(q).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + unit : "Quantity pending";

type Contract = Pick<DealDocument, "valueMinor" | "currency" | "effectiveAt">;
export interface Purchase {
  rfq: Rfq;
  offers?: Offer[];
  timeline?: Timeline;
  contract?: Contract;
  payment?: Milestone;
  action?: "Counteroffer" | "Review sample" | "Sample in transit";
  counter?: Pick<Counter, "priceMinor" | "currency">;
  failed?: boolean;
  pending?: boolean;
}

export function orderTotal(o: Offer) {
  const units = o.quantity && toMinor(o.quantity);
  if (!o.unlocked || !units || o.priceMinor == null || !o.currency) return "—";
  const minor = (BigInt(o.priceMinor) * BigInt(units) + 50n) / 100n;
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? money(Number(minor), o.currency)
    : o.currency + " " + (minor / 100n).toLocaleString("en-US") + "." + String(minor % 100n).padStart(2, "0");
}

const byDate = (v: string | null | undefined) => v ? Date.parse(v) : Infinity;
export const active = (r: Purchase) => !!r.timeline && !["CLOSED", "CANCELLED", "SETTLED"].includes(r.timeline.status);
export const dueOrder = (a: Purchase, b: Purchase) => byDate(a.payment?.dueAt) - byDate(b.payment?.dueAt);
export const open = (r: Purchase) => !r.timeline && ["awaiting", "quoted"].includes(r.rfq.tracking);
// Published offers are valid through the entire date in UTC.
export const offerExpiry = (date: string) => date.length === 10 ? date + "T23:59:59.999Z" : date;
export const closeTime = (r: Purchase) => r.offers?.[0] ? offerExpiry(r.offers[0].validUntil) : (open(r) ? r.rfq.expiresAt : null);
export function deadline(r: Purchase, now: string) {
  const at = closeTime(r);
  if (at) return remaining(at, now);
  if (r.payment?.dueAt) return byDate(r.payment.dueAt) <= Date.parse(now) ? "Overdue" : remaining(r.payment.dueAt, now);
  return "";
}
export function label(r: Purchase) {
  if (r.pending) return "Checking trade…";
  if (r.failed && !r.timeline) return "Check request";
  if (r.action) return r.action;
  if (r.offers?.length) return r.offers.length === 1 ? "Review offer" : "Compare offers";
  if (r.timeline) {
    const stage = r.timeline.status;
    if (stage === "NEGOTIATING") return "Negotiation";
    if (stage === "LOI_SIGNED") return "Review contract";
    if (stage === "DISPUTED") return "Claim in progress";
    if (stage === "DELIVERED") return "Check delivery";
    if (r.payment?.dueAt) return "Payment due";
    return r.timeline.steps.find(s => s.state === "current")?.label ?? "View trade";
  }
  return { draft: "Continue draft", awaiting: "Finding sellers", expired: "Request expired",
    quoted: "No live offers", unmatched: "No match", cancelled: "Cancelled", rejected: "Review feedback" }[r.rfq.tracking];
}
export function prioritize(r: Purchase) {
  if (r.offers?.length) return 0;
  if (r.action || r.timeline?.status === "DELIVERED" || r.payment?.dueAt) return 1;
  if (active(r)) return 2;
  return r.rfq.tracking === "draft" ? 3 : 4;
}
export function decisions(rows: Purchase[], now: string) {
  return rows.filter(r => !r.timeline || active(r)).map(r => r.offers ? {
    ...r, offers: r.offers.filter(o => o.status === "published" && byDate(offerExpiry(o.validUntil)) > Date.parse(now)),
  } : r).sort((a, b) => prioritize(a) - prioritize(b) ||
    byDate(closeTime(a) ?? a.payment?.dueAt) - byDate(closeTime(b) ?? b.payment?.dueAt));
}

// Six UTC buckets. Only effective buyer contracts count, never an RFQ budget,
// quoted price, payment instalment or seller payout.
const dayMs = 86400000;
export function spending(rows: Purchase[], now: string, months: boolean, currency: string) {
  const today = new Date(now.slice(0, 10) + "T00:00:00Z");
  const dates = Array.from({ length: 6 }, (_, i) => months
    ? Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + i - 5, 1)
    : today.getTime() + (5 * i - 29) * dayMs);
  return dates.map((start, i) => {
    const end = dates[i + 1] ?? today.getTime() + dayMs;
    const total = rows.reduce((sum, { contract: c }) =>
      c && c.currency === currency && byDate(c.effectiveAt) >= start && byDate(c.effectiveAt) < end
        ? sum + c.valueMinor : sum, 0);
    return { total, date: new Date(end - 1).toLocaleDateString("en-GB", {
      day: months ? undefined : "numeric", month: "short", timeZone: "UTC",
    }) };
  });
}

async function enrich(r: Purchase, signal: AbortSignal) {
  const { rfq } = r;
  const path = "/deals/" + encodeURIComponent(rfq.dealCode!);
  const get = <T,>(url: string) => jsonFetch<T>(url, { signal, cache: "no-store" });
  try {
    // QUOTED covers both pre-selection offers and every later deal stage.
    // The timeline is only readable after selection. A 404 here is expected.
    try {
      r.timeline = await get<Timeline>(path + "/timeline");
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
      const { items } = await get<{ items: Offer[] }>("/rfqs/" + encodeURIComponent(rfq.id) + "/offers");
      r.offers = items.sort((a, b) => byDate(a.validUntil) - byDate(b.validUntil));
      return;
    }
    if (r.timeline.status === "NEGOTIATING") {
      const counters = await get<{ items: Counter[] }>(path + "/counters");
      const pending = counters.items.find(c => !c.mine && c.status === "relayed");
      if (pending) {
        r.action = "Counteroffer";
        r.counter = { priceMinor: pending.priceMinor, currency: pending.currency };
      } else {
        const samples = await get<{ items: Sample[] }>(path + "/samples");
        if (samples.items.some(s => s.status === "buyer_received")) r.action = "Review sample";
        else if (samples.items.some(s => s.status === "forwarded")) r.action = "Sample in transit";
      }
      return;
    }
    const contracted = r.timeline.steps.find(s => s.status === "CONTRACTED");
    if (!contracted?.reachedAt || r.timeline.status === "CANCELLED") return;
    const since = new Date();
    const start = Date.UTC(since.getUTCFullYear(), since.getUTCMonth() - 5, 1);
    if (Date.parse(contracted.reachedAt) >= start) {
      const { items } = await get<{ items: DealDocument[] }>(path + "/documents");
      const contract = items.find(d => d.kind === "contract" && d.status === "effective" && d.effectiveAt);
      if (contract) {
        const { valueMinor, currency, effectiveAt } = contract;
        r.contract = { valueMinor, currency, effectiveAt };
      }
    }
    if (active(r)) {
      const { items } = await get<{ items: Milestone[] }>(path + "/milestones");
      r.payment = items.filter(m => m.status === "open").sort((a, b) =>
        byDate(a.dueAt) - byDate(b.dueAt) || a.sequence - b.sequence)[0];
    }
  } catch (e) {
    if (signal.aborted) throw e;
    r.failed = true;
  } finally {
    r.pending = false;
  }
}

// Page through owned requests. Bound the number of concurrent deal reads and
// publish the first usable records without waiting for a long trading history.
export async function purchases(signal: AbortSignal, publish: (rows: Purchase[], done: boolean) => void) {
  const rows: Purchase[] = [];
  let offset = 0;
  do {
    const page = await jsonFetch<{ total: number; items: Rfq[] }>("/rfqs?limit=200&offset=" + offset,
      { signal, cache: "no-store" });
    for (const rfq of page.items) rows.push({ rfq, pending: rfq.tracking === "quoted" && !!rfq.dealCode });
    offset += page.items.length;
    if (offset >= page.total || !page.items.length) break;
  } while (!signal.aborted);
  const pending = rows.flatMap((row, i) => row.pending ? [i] : []);
  if (pending.length) publish([...rows], false);
  let next = 0;
  let completed = 0;
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (next < pending.length && !signal.aborted) {
      const index = pending[next++];
      const copy = { ...rows[index] };
      await enrich(copy, signal);
      rows[index] = copy;
      completed++;
      if (completed <= 4 || completed % 10 === 0) publish([...rows], false);
    }
  }));
  if (!signal.aborted) publish([...rows], true);
}
