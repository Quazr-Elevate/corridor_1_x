import { trade, type MatchedRfqRow } from "@/lib/trade";
import { sellerApi, day } from "@/lib/sellerHome";
import { countryName } from "@/components/account/countries";

export const tabs = { new: "New", ready: "Ready to quote", quoted: "Quoted", missed: "Missed" };
export type Tab = keyof typeof tabs;
export const sorts = {
  soon: "Closing soonest",
  recent: "Newest first",
  quantity: "Largest quantity",
  product: "Product name",
  destination: "Destination",
};
export type Sort = keyof typeof sorts;
export type Match = MatchedRfqRow & { tab: Tab };

async function collect<T extends { id: string }>(
  load: (offset: number) => Promise<{ items: T[]; total: number }>,
  stopAt?: string,
) {
  const rows = new Map<string, T>();
  let offset = 0;
  while (true) {
    const { items, total } = await load(offset);
    for (const item of items) rows.set(item.id, item);
    offset += items.length;
    if (!items.length || offset >= total || (stopAt && rows.has(stopAt))) return rows;
  }
}

export async function findMatch(id: string) {
  return (await collect(trade.listMatched, id)).get(id);
}

export async function loadMatches(): Promise<Match[]> {
  const queue = (name: "sent" | "missed") => collect((offset) => sellerApi.items(name, "30d", offset, 100));
  const [active, sent, missed] = await Promise.all([collect(trade.listMatched), queue("sent"), queue("missed")]);
  const rows: Match[] = [];
  for (const row of active.values()) {
    if (!missed.has(row.id)) rows.push({ ...row, tab: sent.has(row.id) ? "quoted" : row.opened ? "ready" : "new" });
  }
  // Missed items are summary records. They cannot be opened, even if the expiry job hasn't run.
  for (const item of missed.values()) {
    rows.push({
      id: item.id,
      productName: item.product,
      category: "",
      quantity: item.quantity,
      unit: "",
      deliveryCountry: item.destination,
      deliveryTo: null,
      expiresAt: item.deadline,
      matchedAt: null,
      opened: false,
      openCost: 0,
      tab: "missed",
    });
  }
  return rows;
}

export const credits = (n: number) => n.toLocaleString() + " credit" + (n === 1 ? "" : "s");
export const destination = (code: string | null) =>
  code === "AE" ? "UAE" : code ? countryName(code) : "Not specified";
export const quantity = (r: Match) =>
  !r.quantity
    ? "Not specified"
    : r.unit
      ? Number(r.quantity).toLocaleString("en-US", { maximumFractionDigits: 8 }) + " " + r.unit
      : r.quantity;
export const end = (r: Match) => (r.expiresAt ? Date.parse(r.expiresAt) : Infinity);

export function deadline(row: Match, now: number) {
  const minutes = Math.ceil((end(row) - now) / 60000);
  if (row.tab === "missed" || minutes <= 0)
    return { text: row.expiresAt ? "Closed " + day(row.expiresAt) : "Closed", value: 0, kind: "closed" };
  if (!Number.isFinite(minutes)) return { text: "No deadline", value: 0, kind: "none" };
  const days = Math.floor(minutes / 1440),
    hours = Math.floor(minutes / 60) % 24,
    rest = minutes % 60;
  const text = [days && days + "d", hours && hours + "h", !days && rest && rest + "m"].filter(Boolean).join(" ");
  return { text, value: Math.min(100, minutes / 14.4), kind: minutes <= 720 ? "urgent" : "normal" };
}

export function filterMatches(items: Match[], tab: Tab, term: string, due: boolean, sort: Sort, now: number) {
  const search = term.trim().toLowerCase();
  const result = items.filter(
    (r) =>
      r.tab === tab &&
      (!due || (end(r) > now && end(r) - now <= 86400000)) &&
      [r.productName, r.category, r.deliveryCountry, destination(r.deliveryCountry)].some((x) =>
        x?.toLowerCase().includes(search),
      ),
  );
  return result.sort((a, b) => {
    if (sort === "product") return a.productName.localeCompare(b.productName);
    if (sort === "destination") return destination(a.deliveryCountry).localeCompare(destination(b.deliveryCountry));
    if (sort === "quantity") return parseFloat(b.quantity || "0") - parseFloat(a.quantity || "0");
    if (sort === "recent") return (b.matchedAt || "").localeCompare(a.matchedAt || "");
    return tab === "missed" ? end(b) - end(a) : end(a) - end(b);
  });
}
