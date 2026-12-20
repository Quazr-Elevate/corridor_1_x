import { api, ApiError, type BankAccount } from "@/lib/api";
import { trade, type Milestone } from "@/lib/trade";
import { purchaseContext, openedTrade } from "@/components/production/model";
import { disputePath, contractPath, shippingPath } from "@/lib/sellerHome";
import { formatDay } from "@/lib/verification";

export type Schedule = Awaited<ReturnType<typeof loadSchedule>>;
export const settings = "/dashboard/settings#bank-accounts";

export function loadSchedule(id: string) {
  return loadPaymentTrade(id, true);
}

export async function loadPaymentTrade(id: string, includeBank = false) {
  const { code, rfq } = await openedTrade(id);
  const chat = await trade.dealChat(code);
  if (chat.side !== "seller" || chat.dealCode !== code) throw new ApiError("Trade unavailable", 404);

  const [items, timeline, { sheet: terms, contract, index }, accounts] = await Promise.all([
    trade.listMilestones(code),
    trade.timeline(code),
    purchaseContext(code),
    includeBank ? api.listBankAccounts().catch(() => null) : null,
  ]);
  if (timeline.dealCode !== code) throw new ApiError("Trade unavailable", 404);
  const currency = items[0]?.currency;
  // Contract amounts only. The seller feed does not expose deductions or transfer references.
  const total = items.reduce((sum, m) => sum + m.amountMinor, 0);
  if (!Number.isSafeInteger(total) || items.some(m => m.currency !== currency || m.status === "cleared"))
    throw new Error("Invalid seller schedule");
  const sheet = terms?.currency === currency ? terms : null;
  return {
    code, id, items, timeline, total, currency, sheet,
    category: rfq.category, product: sheet?.product || rfq.productName,
    contract, index,
    bank: accounts ? currentAccount(accounts, currency) : null,
  };
}

// A pending replacement can coexist with a verified account. Neither identifies a historical transfer.
function currentAccount(accounts: BankAccount[], currency: string) {
  const matches = accounts.filter(a => a.currency === currency);
  return matches.find(a => a.status === "verified") ?? matches.find(a => a.status === "pending")
    ?? matches.find(a => a.status === "rejected");
}

export function condition(m: Milestone) {
  const event = {contract_effective: "contract activation", shipment: "shipment",
    documents: "shipping documents", acceptance: "buyer acceptance"}[m.dueEvent];
  if (m.dueAt) return "Due " + formatDay(m.dueAt);
  return m.dueDays ? m.dueDays + (m.dueDays === 1 ? " day" : " days") + " after " + event : "On " + event;
}

export function guidance({ id, timeline, bank }: Schedule, m: Milestone) {
  const contract = { href: contractPath(id), label: "View contract" };
  const shipment = { href: shippingPath(id), label: "View shipment" };
  if (m.status === "paid")
    return { tone: "paid", title: "Payment recorded", note: "Corridor One X recorded this payment. Check your bank statement for receipt.", label: "View record" };
  if (m.status === "void")
    return { ...contract, tone: "void", title: timeline.status === "CANCELLED" ? "Trade cancelled" : "Payment voided", note: "This instalment is no longer due." };
  if (timeline.status === "CANCELLED")
    return { ...contract, tone: "void", title: "Trade cancelled", note: "This schedule shows the original terms of the cancelled trade." };
  if (timeline.status === "DISPUTED")
    return { href: disputePath(id, "payments"), label: "View dispute", tone: "hold", title: "Payment on hold", note: "Open payments are paused during the dispute review." };
  if (bank === undefined || bank?.status === "rejected")
    return { href: settings, label: bank ? "Review account" : "Add account", tone: "attention",
      title: bank ? "Bank details need review" : "Bank account needed",
      note: bank ? "Check the rejection reason in Settings and update your bank details." : "Add a " + m.currency + " bank account for this trade." };
  if (m.kind === "retention")
    return { ...contract, tone: "retention", title: "Retention terms", note: "The retained amount becomes eligible for release after buyer acceptance." };
  if (m.dueEvent === "documents")
    return { ...shipment, label: "View documents", href: shippingPath(id) + "?tab=files",
      tone: "open", title: "Shipping documents", note: "Review the documents issued for this trade. Your contract sets the payment terms." };
  if (m.dueEvent === "shipment")
    return { ...shipment, tone: "open", title: "Shipment terms", note: "Check the shipment milestone for the start of your payment period." };
  return { ...contract, tone: "open", title: "Contract terms", note: "Check the payment conditions in your purchase contract." };
}
