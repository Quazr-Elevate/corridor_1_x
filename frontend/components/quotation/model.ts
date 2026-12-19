import { ApiError } from "@/lib/api";
import { findMatch } from "@/components/matches/model";
import { publicApi, type SpecParameter } from "@/lib/publicApi";
import {
  trade,
  toMinor,
  fromMinor,
  money,
  DEAL_CURRENCIES,
  type Quote,
  type RfqSellerView,
  type QuoteInput,
  type SpecLimit,
  type PaymentTerms,
} from "@/lib/trade";

export const sections = ["Pricing", "Quality", "Terms", "Review"] as const;
export type Section = (typeof sections)[number];
export type Limit = SpecLimit & { kind?: SpecParameter["valueType"]; method?: string | null };
export type Draft = {
  price: string;
  currency: string;
  quantity: string;
  lead: string;
  trade: string;
  port: string;
  until: string;
  notes: string;
  payment: PaymentTerms[];
  answers: Record<string, string>;
};
export type RequestData = { rfq: RfqSellerView; quote: Quote | null };
export type SheetName =
  | "Request"
  | "Incoterm"
  | "Payment methods"
  | "Quotation details"
  | "Submitted"
  | "Quality limits"
  | "Cancel revision"
  | "Check quotation";

export async function getSaved(id: string) {
  try {
    return await trade.getQuote(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function loadRequest(id: string): Promise<RequestData | null> {
  // A deep link may only reopen a paid match. First openings go through the inbox.
  const row = await findMatch(id);
  if (!row?.opened) return null;
  const [rfq, quote] = await Promise.all([trade.openMatched(id), getSaved(id)]);
  return { rfq, quote };
}

export async function requiredLimits(rfq: RfqSellerView): Promise<Limit[]> {
  if (!rfq.specs.length) return [];
  const template = await publicApi.categoryTemplate(rfq.category);
  const params = new Map(template.specParameters.map((p) => [p.id, p]));
  return rfq.specs.flatMap((s) => {
    const p = params.get(s.parameterId);
    if (!p) throw new Error("Category requirements changed.");
    return p.isRequired ? [{ ...s, kind: p.valueType, method: p.testMethod }] : [];
  });
}

export function initial(r: RfqSellerView, q: Quote | null, currency: string): Draft {
  return {
    price: fromMinor(q?.priceMinor),
    currency: q?.currency ?? DEAL_CURRENCIES.find((c) => c === currency) ?? "USD",
    quantity: q?.quantity ?? r.quantity ?? "",
    lead: q ? String(q.leadTimeDays) : "",
    trade: q?.incoterm ?? (r.incoterms.length === 1 ? r.incoterms[0] : ""),
    port: q?.portOfLoading ?? "",
    until: q?.validUntil ?? "",
    notes: q?.notes ?? "",
    payment: q?.paymentTerms ?? [],
    answers: Object.fromEntries((q?.specs ?? []).map((s) => [s.parameterId, s.value ?? ""])),
  };
}

export function limitLabel(s: SpecLimit) {
  return [s.operator === "MAX" ? "≤" : s.operator === "MIN" ? "≥" : "=", s.value, s.unit].filter(Boolean).join(" ");
}

// The service determines compliance. Show a provisional result as the seller types.
export function meets(s: SpecLimit, answer = ""): boolean | null {
  const v = answer.trim();
  if (!v) return null;
  const n = Number(v),
    target = Number(s.value);
  if (Number.isFinite(n) && Number.isFinite(target))
    return s.operator === "MAX" ? n <= target : s.operator === "MIN" ? n >= target : n === target;
  return (
    s.operator === "EQ" &&
    v.toLowerCase().replace(/\s+/g, " ") === s.value.trim().toLowerCase().replace(/\s+/g, " ")
  );
}
export const minDate = () => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
export const formatDate = (v: string) =>
  v
    ? new Date(v.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Platform default";
export const units = (v: string | null, unit: string) =>
  v && Number.isFinite(Number(v))
    ? Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + unit
    : "—";
export const decimal = (s: string) => /^\d{1,10}(\.\d{1,2})?$/.test(s) && Number(s) > 0;
export const priceOf = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) ? toMinor(s) : null);

export function total(d: Draft) {
  const price = priceOf(d.price);
  if (!price || price > 1e13 || !decimal(d.quantity)) return "—";
  // Quantity is decimal to two places. Round once to the nearest minor unit.
  const minor = (BigInt(price) * BigInt(toMinor(d.quantity)!) + 50n) / 100n;
  if (minor <= BigInt(Number.MAX_SAFE_INTEGER)) return money(Number(minor), d.currency);
  return (
    d.currency + " " + (minor / 100n).toLocaleString("en-US") + "." + (minor % 100n).toString().padStart(2, "0")
  );
}

export function validations(d: Draft, r: RfqSellerView, limits: Limit[]) {
  const price = priceOf(d.price),
    bad = limits.find(
      (s) =>
        !d.answers[s.parameterId]?.trim() ||
        (s.kind === "number" && !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(d.answers[s.parameterId].trim())),
    );
  const pricing =
    !price || price > 1e13
      ? "Enter a positive unit price with up to two decimal places."
      : !decimal(d.quantity)
        ? "Enter a positive quantity with up to two decimal places."
        : r.quantity && Number(d.quantity) > Number(r.quantity)
          ? "Offer at most " + units(r.quantity, r.unit) + "."
          : !r.incoterms.includes(d.trade)
            ? "Choose a delivery term the buyer accepts."
            : !/^\d+$/.test(d.lead) || Number(d.lead) > 730
              ? "Enter a lead time of 0–730 whole days."
              : "";
  const terms =
    !d.payment.length || d.payment.length > 5
      ? "Select one to five payment methods."
      : d.until && d.until < minDate()
        ? "Choose a validity date at least two days from today."
        : [d.port, d.notes].some((v) => /@|https?:\/\/|\d[\d ().+-]{7,}\d/.test(v))
          ? "Remove contact details from the port or notes."
          : "";
  return {
    Pricing: pricing,
    Quality: bad ? "Enter " + (bad.kind === "number" ? "a number" : "a value") + " for " + bad.name + "." : "",
    Terms: terms,
  };
}

export function payload(d: Draft, r: RfqSellerView, limits: Limit[]): QuoteInput {
  return {
    priceMinor: priceOf(d.price)!,
    currency: d.currency,
    quantity: d.quantity,
    unit: r.unit,
    leadTimeDays: Number(d.lead),
    incoterm: d.trade,
    portOfLoading: d.port.trim() || null,
    validUntil: d.until || null,
    paymentTerms: d.payment,
    notes: d.notes.trim() || null,
    specs: limits.map((s) => ({ parameterId: s.parameterId, value: d.answers[s.parameterId].trim() })),
  };
}
