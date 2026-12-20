import { ApiError } from "@/lib/api";
import { trade } from "@/lib/trade";
import { openedTrade, contractTerms } from "@/components/production/model";

export type Review = Awaited<ReturnType<typeof loadReview>>;

export async function loadReview(id: string) {
  const { code, rfq } = await openedTrade(id);
  const chat = await trade.dealChat(code);
  if (chat.side !== "seller" || chat.dealCode !== code) throw new ApiError("Trade unavailable", 404);
  // A missing schedule before contract issuance must never block a private report.
  const [timeline, sheet, items] = await Promise.all([
    trade.timeline(code).catch(() => null),
    contractTerms(code).catch(() => null),
    trade.listMilestones(code).catch(() => []),
  ]);
  if (timeline && timeline.dealCode !== code) throw new ApiError("Trade unavailable", 404);
  const total = items.reduce((sum, m) => sum + m.amountMinor, 0);
  const currency =
    Number.isSafeInteger(total) &&
    items.every((m) => m.currency === items[0].currency && m.status !== "cleared")
      ? items[0]?.currency
      : undefined;
  return {
    id,
    code,
    timeline,
    status: timeline?.status ?? chat.dealStatus,
    buyer: chat.counterpartyCode,
    product: sheet?.product || rfq.productName,
    category: rfq.category,
    sheet: sheet && sheet.currency === currency ? sheet : null,
    currency: currency ?? "",
    total,
  };
}

export async function ownRating(code: string) {
  const rating = await trade.ownRating(code);
  if (rating.dealCode !== code) throw new ApiError("Rating unavailable", 404);
  return rating;
}

export async function reportsFor(code: string) {
  return (await trade.ownApproachReports()).filter((r) => r.dealCode === code);
}
