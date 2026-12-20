import { ApiError } from "@/lib/api";
import { trade, type Production } from "@/lib/trade";
import { findMatch } from "@/components/matches/model";
import { indexContract, matchingSheet } from "@/components/contract/clauses";

export type Feed = Awaited<ReturnType<typeof loadProduction>>;

export async function readProduction(code: string) {
  const [chat, production] = await Promise.all([trade.dealChat(code), trade.production(code)]);
  if (chat.side !== "seller" || chat.dealCode !== code || production.dealCode !== code)
    throw new ApiError("Trade unavailable", 404);
  return { production, suspended: chat.suspended };
}

export async function openedTrade(id: string) {
  // Opening a new match costs credits. Only resolve one the seller already opened.
  if (!(await findMatch(id))?.opened) throw new ApiError("Trade unavailable", 404);
  const rfq = await trade.openMatched(id);
  const code = rfq.dealCode;
  if (!code || rfq.id !== id) throw new ApiError("Trade unavailable", 404);
  return { code, rfq };
}

export async function contractTerms(code: string) {
  return (await purchaseContext(code)).sheet;
}

export async function purchaseContext(code: string) {
  const [docs, terms] = await Promise.all([
    trade.listDocuments(code).catch(() => []),
    trade.listTermSheets(code).catch(() => []),
  ]);
  const doc = docs.find((d) => d.kind === "contract" && d.status === "effective");
  const index = doc && indexContract(doc.body, code);
  return { contract: doc, sheet: doc && index && matchingSheet(doc, terms, index.reference), index };
}

export async function loadProduction(id: string) {
  const { code, rfq } = await openedTrade(id);
  const [state, sheet] = await Promise.all([readProduction(code), contractTerms(code)]);
  return { ...state, rfq, code, sheet };
}

export const editable = (p: Production) =>
  ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION"].includes(p.dealStatus);
export const milestones = ["Contract", "Clearance", "Production", "Inspection", "Shipment"];
export function progress(status: string) {
  if (status === "CONTRACTED") return 0;
  if (status === "ADVANCE_PAID") return 1;
  if (status === "IN_PRODUCTION") return 2;
  if (status === "INSPECTED") return 3;
  if (["SHIPPED", "ARRIVED", "DELIVERED", "ACCEPTED", "SETTLED"].includes(status)) return 4;
  return -1;
}

export function stamp(value: string) {
  return (
    new Date(value).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }) + " IST"
  );
}
// Ready dates are calendar days. Keep arithmetic independent of the browser's time zone and DST.
const dayMs = 86400000;
export const shift = (day: string, count: number) =>
  new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10);
export const difference = (day: string, target: string) => (Date.parse(day) - Date.parse(target)) / dayMs;
export const format = (day: string, year = false) =>
  new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
export function initialDate(p: Production) {
  return p.updates[0]?.readyDate || p.risk?.readyDate || "";
}
