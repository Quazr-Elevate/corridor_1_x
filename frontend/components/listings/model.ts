import { api, type ProductRead as Lot } from "@/lib/api";
import { money, toMinor } from "@/lib/trade";
import { listingCode } from "@/components/products/format";

export const filters = {
  all: "All",
  published: "Live",
  draft: "Drafts",
  under_review: "In review",
  attention: "Needs attention",
  paused: "Paused",
  rejected: "Needs changes",
  pending: "Edits in review",
};
export type Tab = keyof typeof filters;
export type Query = { tab: Tab; term: string; category: string; sort: "recent" | "price" | "expiry" | "name" };
export const initial: Query = { tab: "all", term: "", category: "", sort: "recent" };
export const actions = {
  pause: [
    "Pause listing",
    "Buyers won’t see this listing until you resume it.",
    api.pauseProduct,
    "Listing paused",
  ],
  resume: [
    "Resume listing",
    "Return this listing to your approved catalogue.",
    api.resumeProduct,
    "Listing resumed",
  ],
  withdraw: [
    "Withdraw listing",
    "Return this listing to drafts and stop the review.",
    api.withdrawProduct,
    "Returned to drafts",
  ],
  discard: [
    "Discard edits",
    "Remove all proposed changes and keep the approved version.",
    api.discardProductRevision,
    "Edits discarded",
  ],
  delete: [
    "Delete listing",
    "This removes your listing permanently. You can’t undo this.",
    api.deleteProduct,
    "Listing deleted",
  ],
} as const;
export type Action = keyof typeof actions;
export type View = "details" | "options" | "revision" | "update" | "feedback" | Action;
export const today = () => new Date().toISOString().slice(0, 10);
export const expired = (p: Lot) => p.status === "published" && !!p.priceValidUntil && p.priceValidUntil < today();
export const pending = (p: Lot) => p.hasPendingRevision || !!p.pendingRevision;
export const feedback = (p: Lot) => p.rejectionReason || p.revisionRejectionReason;
export const editable = (p: Lot) => p.status === "published" || p.status === "paused";
export function matches(p: Lot, tab: Tab) {
  if (tab === "attention")
    return expired(p) || !!feedback(p) || ["rejected", "paused", "draft"].includes(p.status);
  if (tab === "pending") return pending(p);
  return tab === "all" || tab === p.status;
}
export function matching(items: Lot[], q: Query) {
  const text = q.term.trim().toLowerCase();
  const list = items.filter(
    (p) =>
      (!q.category || p.category === q.category) &&
      [p.name, p.category, p.grade, p.variety, p.originState, p.originCountry, listingCode(p.id)]
        .join(" ")
        .toLowerCase()
        .includes(text),
  );
  if (q.sort === "price") {
    // Use the server's USD mirror when the catalogue mixes currencies.
    const mixed = new Set(list.map((p) => p.currency)).size > 1;
    const comparable = (p: Lot) =>
      mixed
        ? p.priceUsd === null || p.priceUsd === undefined
          ? Infinity
          : Number(p.priceUsd)
        : (toMinor(p.priceMin || "") ?? Infinity);
    list.sort((a, b) => comparable(a) - comparable(b));
  }
  if (q.sort === "expiry") list.sort((a, b) => (a.priceValidUntil || "z").localeCompare(b.priceValidUntil || "z"));
  if (q.sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}
export function price(p: Lot) {
  const format = (v: string | null) => money(toMinor(v || ""), p.currency).replace(/\.00$/, "");
  return (
    format(p.priceMin) +
    (p.priceMax && toMinor(p.priceMax) !== toMinor(p.priceMin || "") ? " – " + format(p.priceMax) : "")
  );
}
export const origin = (p: Lot) => [p.originState, p.originCountry].filter(Boolean).join(", ");
export function status(p: Lot, hero = false) {
  if (!hero && expired(p)) return ["expired", "Price expired"];
  if (!hero && pending(p)) return ["pending", "Edit in review"];
  if (!hero && p.revisionRejectionReason) return ["rejected", "Edit rejected"];
  return {
    published: ["live", "Live"],
    draft: ["draft", "Draft"],
    paused: ["paused", "Paused"],
    rejected: ["rejected", "Needs changes"],
    under_review: ["review", "In review"],
  }[p.status];
}
export function message(p: Lot) {
  if (pending(p))
    return [
      "blue",
      "Changes in review",
      p.status === "paused" ? "The listing stays paused." : "The approved version stays in place.",
    ];
  if (feedback(p)) return ["hot", "Reviewer feedback", feedback(p)];
  if (expired(p)) return ["amber", "Price validity ended", "Set a new date for your price."];
  if (p.status === "paused") return ["", "Hidden from buyers", "Resume when you have stock to sell."];
  if (p.status === "under_review") return ["blue", "With the reviewer", "Withdraw to edit this listing."];
  if (p.status === "draft")
    return ["", "Finish your listing", p.missing.join(", ") || "Open your draft to submit for review."];
  return null;
}
