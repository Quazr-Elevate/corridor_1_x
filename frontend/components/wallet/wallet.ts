import { api, type LedgerLine, type SpendAction, type Wallet } from "@/lib/api";
import type { IconName } from "@/components/ui/Icon";

export const labels: Record<LedgerLine["entryType"], [string, IconName, string]> = {
  RFQ_POST: ["RFQ posted", "file", "azure"],
  OFFER_UNLOCK: ["Offer unlocked", "unlock", "violet"],
  RFQ_VIEW: ["Matched RFQ", "doc-check", "azure"],
  LISTING_BOOST: ["Listing boost", "chart", "sage"],
  AI_QUERY: ["Assistant query", "sparkle", "honey"],
  SAMPLE_FEE: ["Sample request", "sack", "honey"],
  PLAN_PURCHASE: ["Plan purchase", "stamp", "sage"],
  TOP_UP: ["Credit top-up", "plus", "sage"],
  ADJUSTMENT: ["Adjustment", "scale", "azure"],
  REVERSAL: ["Reversal", "refund", "sage"],
  EXPIRY: ["Plan expiry", "clock", "honey"],
};
export const actions: Record<SpendAction, string> = {
  RFQ_POST: "Post an RFQ",
  OFFER_UNLOCK: "Unlock an offer",
  RFQ_VIEW: "Open a matched RFQ",
  LISTING_BOOST: "Boost a listing",
  AI_QUERY: "Ask the assistant",
  SAMPLE_FEE: "Request a sample",
};
export function count(n: number) {
  return n.toLocaleString("en-IN") + " credit" + (n === 1 ? "" : "s");
}
export function money(minor: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}
export function day(time: string, full = false) {
  return new Date(time).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: full ? "numeric" : undefined,
  });
}
export function dateTime(time: string) {
  return (
    day(time, true) + ", " + new Date(time).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
  );
}
export function difference(line: LedgerLine) {
  if (line.free) return line.entryType === "REVERSAL" ? "Restored" : "Free";
  return (line.amount > 0 ? "+" : "") + line.amount.toLocaleString("en-IN");
}
export function planName(w: Wallet) {
  return w.plan?.name || w.plan?.code || "Free";
}
export function planNote(w: Wallet, masked: boolean) {
  if (!w.plan) return "Top-up credits never expire";
  if (w.plan.state === "grace") return "Plan ended " + day(w.plan.expiresAt);
  const amount = !masked && w.planCredits;
  return amount
    ? count(amount) + (amount === 1 ? " expires " : " expire ") + day(w.plan.expiresAt)
    : "Plan ends " + day(w.plan.expiresAt);
}
export const filters = ["All", "Added", "Spent"] as const;
export type Filter = (typeof filters)[number];
export function filtered(lines: LedgerLine[], filter: Filter) {
  return filter === "All" ? lines : lines.filter((l) => (filter === "Added" ? l.amount > 0 : l.amount < 0));
}
export type Ledger = Awaited<ReturnType<typeof api.getLedger>>;
export const batchSize = 100;
