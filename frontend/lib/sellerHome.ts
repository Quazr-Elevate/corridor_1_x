import { jsonFetch } from "./api";

export const periods = { "7d": "7 days", "30d": "30 days", "12m": "12 months" };
export type Period = keyof typeof periods;
export const groups = {
  matches: "RFQ matches", quotes: "Quotations", samples: "Sample requests",
  negotiations: "Negotiations", fulfilment: "Fulfilment", health: "Listing health",
  due: "Due in 24h", missed: "Missed RFQs", trades: "Active trades",
  shipments: "Active shipments", sent: "Sent quotations",
};
export type Group = keyof typeof groups;
export interface SellerItem {
  id: string;
  product: string;
  state: string;
  deadline: string | null;
  dealCode: string | null;
  quantity: string | null;
  origin: string | null;
  destination: string | null;
  shippedAt: string | null;
  eta: string | null;
  vessel: string | null;
}
export interface Queue { total: number; items: SellerItem[] }
export interface Sales { currency: string; amountsMinor: number[]; previousMinor: number }
export interface Summary {
  asOf: string;
  period: Period;
  dates: string[];
  sales: Sales[];
  payment: {
    amountMinor: number; currency: string; dueAt: string | null; dueEvent: string;
    dealCode: string; rfqId: string;
  } | null;
  queues: Record<Group, Queue>;
  matched: number;
  quoted: number;
  negotiated: number;
  contracted: number;
  onTime: number;
}

export const sellerApi = {
  summary: (period: Period, signal: AbortSignal) =>
    jsonFetch<Summary>(`/me/seller-home?period=${period}`, { signal, cache: "no-store" }),
  items: (group: Group, period: Period, offset: number, limit: number, signal?: AbortSignal) =>
    jsonFetch<Queue>(`/me/seller-home/items?group=${group}&period=${period}&offset=${offset}&limit=${limit}`,
      { signal, cache: "no-store" }),
};

export function amount(minor: number, currency: string, compact = false) {
  return (minor / 100).toLocaleString("en-US", {
    style: "currency", currency, notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 1 : minor % 100 ? 2 : 0,
    minimumFractionDigits: 0,
  });
}

export function day(iso: string, month = true) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric", month: month ? "short" : undefined, timeZone: "UTC",
  });
}

export function remaining(deadline: string, asOf: string) {
  const minutes = Math.ceil((Date.parse(deadline) - Date.parse(asOf)) / 60000);
  if (minutes <= 0) return "Expired";
  if (minutes >= 1440) return day(deadline);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ");
}

export const matchedPath = "/dashboard/requests/matched";
export const itemPath = (id: string) => `${matchedPath}/${encodeURIComponent(id)}`;
export const samplePath = (id: string) => itemPath(id) + "/trade/samples";
export const contractPath = (id: string) => itemPath(id) + "/trade/contract";
export const paymentPath = (id: string, from: "home" | "tools" | "contract" | "shipping" | "disputes") =>
  itemPath(id) + "/trade/payments?from=" + from;
export const disputePath = (id: string, from: "home" | "tools" | "payments" | "shipping" | "trade" = "trade") =>
  itemPath(id) + "/trade/disputes?from=" + from;
export const shippingPath = (id: string) => itemPath(id) + "/trade/shipping";
export const productionPath = (id: string) => itemPath(id) + "/trade/production";
export const letterPath = (id: string) => itemPath(id) + "/trade/loi";
export const termPath = (id: string) => itemPath(id) + "/trade/terms";
export const listingsPath = "/dashboard/products";
