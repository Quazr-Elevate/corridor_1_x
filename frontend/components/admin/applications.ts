import type { VerifyQueueRow } from "@/lib/adminApi";
import { parseDate, refId, SLA_MS, tradeLabel } from "./format";

export type Application = ReturnType<typeof application>;
export type FilterKey = "country" | "role" | "kind" | "deadline" | "fields" | "age";
export type Filters = Partial<Record<FilterKey, string>>;
export const orders = ["Oldest first", "Newest first", "Business A–Z"] as const;
export const shortcuts: { name: string; filter: Filters }[] = [
  { name: "All", filter: {} },
  { name: "Submitted", filter: { kind: "Submitted" } },
  { name: "Overdue", filter: { deadline: "Overdue" } },
  { name: "Doc updates", filter: { kind: "Doc update" } },
];

export function application(row: VerifyQueueRow, now: number) {
  const name = row.businessName?.trim() || row.companyCode || "Unnamed business";
  const country = row.country?.trim() || "Unknown";
  const countryName =
    ({ IN: "India", AE: "UAE", "United Arab Emirates": "UAE" } as Record<string, string>)[country] ?? country;
  const start = (parseDate(row.submittedAt) ?? parseDate(row.createdAt))?.getTime();
  const elapsed = start == null ? null : now - start;
  const left = elapsed == null ? null : SLA_MS - elapsed;
  const minutes = left == null ? 0 : Math.ceil(Math.abs(left) / 60000);
  const time =
    minutes >= 48 * 60
      ? Math.floor(minutes / 1440) + "d " + (Math.floor(minutes / 60) % 24) + "h"
      : (minutes >= 60 ? Math.floor(minutes / 60) + "h " : "") + (minutes % 60) + "m";
  const deadline = left == null ? "Unknown" : left < 0 ? "Overdue" : left <= 7200000 ? "Due in 2h" : "On track";
  const role = row.tradePosition === "both" ? "Both" : (tradeLabel(row.tradePosition) ?? "Unknown");
  const ref = refId("KYB", row.userId);
  return {
    row,
    name,
    ref,
    country: countryName,
    role,
    start,
    deadline,
    target: left == null ? "Unavailable" : time + (left < 0 ? " late" : " left"),
    kind: row.reviewKind === "documents" ? "Doc update" : "Submitted",
    fields: row.missingFields.length ? "Missing items" : "Complete set",
    age: elapsed == null ? "Unknown" : elapsed > 86400000 ? "Over 24h" : elapsed >= 43200000 ? "12–24h" : "Under 12h",
    pending: row.docs.filter((d) => d.status === "pending").length,
    search: [name, ref, row.companyCode, countryName, role].join(" ").toLowerCase(),
  };
}
export function filterApplications(list: Application[], filters: Filters, query: string) {
  const term = query.trim().toLowerCase();
  const keys = Object.keys(filters) as FilterKey[];
  return list.filter(
    (r) => (!term || r.search.includes(term)) && keys.every((k) => !filters[k] || r[k] === filters[k]),
  );
}
export function ordered(list: Application[], order: string) {
  return [...list].sort((a, b) => {
    if (order === orders[2]) return a.name.localeCompare(b.name);
    if (a.start == null || b.start == null) return Number(a.start == null) - Number(b.start == null);
    return (a.start - b.start) * (order === orders[1] ? -1 : 1);
  });
}
export function filterFields(list: Application[]): [FilterKey, string, string[]][] {
  return [
    ["country", "Country", Array.from(new Set(list.map((r) => r.country))).sort()],
    ["role", "Trade role", Array.from(new Set(list.map((r) => r.role))).sort()],
    ["kind", "Review type", ["Submitted", "Doc update"]],
    ["deadline", "Review deadline", ["Overdue", "Due in 2h", "On track"]],
    ["fields", "Required fields", ["Complete set", "Missing items"]],
    ["age", "Time in queue", ["Under 12h", "12–24h", "Over 24h"]],
  ];
}
