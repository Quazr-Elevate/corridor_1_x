import { ApiError } from "@/lib/api";
import { trade, type Timeline } from "@/lib/trade";
import { contractTerms, openedTrade, today } from "@/components/production/model";

export type Shipment = Awaited<ReturnType<typeof loadShipping>>;
export type ShippingFile = Awaited<ReturnType<typeof trade.shippingDocuments>>[number];

export async function loadShipping(id: string) {
  const { code, rfq } = await openedTrade(id);
  const chat = await trade.dealChat(code);
  if (chat.side !== "seller" || chat.dealCode !== code) throw new ApiError("Trade unavailable", 404);
  const [timeline, files, sheet, production] = await Promise.all([
    trade.timeline(code),
    trade.shippingDocuments(code).catch((error) => {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) throw error;
      return null;
    }),
    contractTerms(code),
    ["CONTRACTED", "ADVANCE_PAID", "IN_PRODUCTION", "INSPECTED"].includes(chat.dealStatus)
      ? trade.production(code).catch(() => null)
      : null,
  ]);
  if (timeline.dealCode !== code) throw new ApiError("Trade unavailable", 404);
  return {
    code,
    timeline,
    files,
    sheet,
    product: sheet?.product || rfq.productName,
    category: rfq.category,
    deadline: production?.dealCode === code ? production.latestShipment : null,
  };
}

export function progress(t: Timeline, deadline: string | null) {
  const last = t.steps.findLastIndex((s) => s.state !== "upcoming");
  const shipped = t.steps.find((s) => s.status === "SHIPPED")?.reachedAt;
  const arrived = t.steps.some((s) => s.status === "ARRIVED" && s.state !== "upcoming");
  const sailing = t.status === "SHIPPED";
  const stopped = t.status === "CANCELLED" || t.status === "DISPUTED";
  const late = sailing && t.eta && t.eta < today();
  const now = Date.now(),
    start = Date.parse(shipped ?? ""),
    end = Date.parse(t.eta ?? "");
  // An estimate can never confirm arrival. Omit the marker outside the known date range.
  const elapsed =
    sailing && now >= start && now < end ? Math.floor(((now - start) / (end - start)) * 100) : null;
  const step = t.steps[last];
  const status =
    t.status === "DISPUTED"
      ? "Claim raised"
      : stopped
        ? "Cancelled"
        : late
          ? "ETA passed"
          : sailing
            ? "In transit"
            : step?.label || "Preparing";
  const label = stopped
    ? "Last milestone"
    : arrived
      ? step.label
      : t.eta
        ? late
          ? "Last ETA"
          : "Est. arrival"
        : sailing
          ? "Departure"
          : "Ship by";
  const date = stopped || arrived ? step?.reachedAt : t.eta || (sailing ? shipped : deadline);
  const note = late ? "The estimated arrival date has passed. Arrival is still unconfirmed." : t.nextStep;
  return { status, label, date, last, sailing, stopped, late, note, elapsed };
}

export const fileKinds: Record<string, [string, string]> = {
  commercial_invoice: ["Commercial invoice", "INV"],
  packing_list: ["Packing list", "PL"],
  bill_of_lading: ["Bill of lading", "B/L"],
  insurance: ["Insurance certificate", "INS"],
};
