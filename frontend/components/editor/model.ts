import type { ProductRead, ProductWrite, SpecOperator, ProductCertificate } from "@/lib/api";
import type { CategoryTemplate } from "@/lib/publicApi";
import { money, toMinor } from "@/lib/trade";

function priceNumber(value: string) {
  const minor = toMinor(value);
  return minor === null ? null : minor / 100;
}
export const PRODUCT_CATEGORIES = [
  "Rice",
  "Sugar",
  "Wheat",
  "Pulses",
  "Spices",
  "Oilseeds",
  "Cotton",
  "Millets",
  "Tea",
  "Coffee",
  "Other",
] as const;
const examples: Record<(typeof PRODUCT_CATEGORIES)[number], string> = {
  Rice: "1121 Steam Basmati",
  Sugar: "Refined white sugar",
  Wheat: "Hard red milling wheat",
  Pulses: "Split red lentils",
  Spices: "Whole black pepper",
  Oilseeds: "White sesame seeds",
  Cotton: "Long staple cotton",
  Millets: "Pearl millet",
  Tea: "Assam black tea",
  Coffee: "Arabica green beans",
  Other: "Product name and variety",
};

export function productExample(category: string) {
  const key = PRODUCT_CATEGORIES.find(c => c === category);
  return examples[key ?? "Other"];
}

export const PRODUCT_UNITS = ["MT", "kg", "quintal"] as const;
export const PRODUCT_PACKAGING = ["Jute", "PP woven", "HDPE", "Bulk", "Other"] as const;
export const INCOTERMS = ["EXW", "FOB", "CIF", "CFR", "DAP", "DDP"] as const;
export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const DOC_TYPES = ["application/pdf", ...PHOTO_TYPES];
export const MAX_DESCRIPTION = 5000;

export interface SpecDraft {
  value: string;
  operator: SpecOperator;
  testMethod: string;
}

export interface FormState {
  name: string;
  category: string;
  variety: string;
  grade: string;
  hsCode: string;
  originCountry: string;
  originState: string;
  packaging: string;
  description: string;
  quantity: string;
  unit: string;
  moq: string;
  capacityPerMonth: string;
  capacityUnit: string;
  leadTimeDays: string;
  priceMin: string;
  priceMax: string;
  currency: string;
  priceValidUntil: string;
  incoterms: string[];
  portOfLoading: string;
  photos: string[];
  specs: Record<string, SpecDraft>;
}

export const EMPTY: FormState = {
  name: "",
  category: "Rice",
  variety: "",
  grade: "",
  hsCode: "",
  originCountry: "IN",
  originState: "",
  packaging: "",
  description: "",
  quantity: "",
  unit: "MT",
  moq: "",
  capacityPerMonth: "",
  capacityUnit: "MT",
  leadTimeDays: "",
  priceMin: "",
  priceMax: "",
  currency: "INR",
  priceValidUntil: "",
  incoterms: [],
  portOfLoading: "",
  photos: [],
  specs: {},
};

type FieldKey = keyof FormState;

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
/** "500.00" → "500"; keeps "72.5". */
const num = (v: unknown) => {
  const s = str(v);
  return s && Number.isFinite(Number(s)) ? String(Number(s)) : s;
};

/** Form values for a listing. Edits waiting for review are laid over the
 * published values, so the seller carries on from what they proposed. */
export function toForm(p: ProductRead): FormState {
  const pending = p.pendingRevision ?? {};
  const pick = <K extends keyof ProductRead>(k: K) => (k in pending ? pending[k as string] : p[k]);
  const specs: Record<string, SpecDraft> = {};
  for (const s of pending.specs ?? p.specs) {
    specs[s.parameterId] = { value: s.value, operator: s.operator, testMethod: s.testMethod ?? "" };
  }
  return {
    name: str(pick("name")),
    category: str(pick("category")),
    variety: str(pick("variety")),
    grade: str(pick("grade")),
    hsCode: str(pick("hsCode")),
    originCountry: str(pick("originCountry")) || "IN",
    originState: str(pick("originState")),
    packaging: str(pick("packaging")),
    description: str(pick("description")),
    quantity: num(p.quantity),
    unit: str(pick("unit")) || "MT",
    moq: num(p.moq),
    capacityPerMonth: num(pick("capacityPerMonth")),
    capacityUnit: str(pick("capacityUnit")) || str(pick("unit")) || "MT",
    leadTimeDays: str(pick("leadTimeDays")),
    priceMin: num(pick("priceMin")),
    priceMax: num(pick("priceMax")),
    currency: str(pick("currency")),
    priceValidUntil: str(p.priceValidUntil),
    incoterms: (pick("incoterms") as string[] | null) ?? [],
    portOfLoading: str(pick("portOfLoading")),
    photos: (pick("photos") as string[] | null) ?? [],
    specs,
  };
}

const numberOrNull = (v: string) => (v.trim() === "" ? null : Number(v));
const textOrNull = (v: string) => v.trim() || null;

export function toPayload(f: FormState): ProductWrite {
  return {
    name: f.name.trim(),
    category: f.category,
    variety: textOrNull(f.variety),
    grade: textOrNull(f.grade),
    hsCode: textOrNull(f.hsCode),
    originCountry: f.originCountry || null,
    originState: textOrNull(f.originState),
    packaging: f.packaging || null,
    description: textOrNull(f.description),
    quantity: numberOrNull(f.quantity),
    unit: f.unit,
    moq: numberOrNull(f.moq),
    capacityPerMonth: numberOrNull(f.capacityPerMonth),
    capacityUnit: f.capacityPerMonth.trim() ? f.capacityUnit : null,
    leadTimeDays: numberOrNull(f.leadTimeDays),
    priceMin: priceNumber(f.priceMin),
    priceMax: priceNumber(f.priceMax),
    currency: f.currency,
    priceValidUntil: f.priceValidUntil || null,
    incoterms: f.incoterms,
    portOfLoading: textOrNull(f.portOfLoading),
    photos: f.photos,
    specs: Object.entries(f.specs)
      .filter(([, s]) => s.value.trim())
      .map(([parameterId, s]) => ({
        parameterId,
        value: s.value.trim(),
        operator: s.operator,
        testMethod: s.testMethod.trim() || null,
      })),
  };
}

/** Digits and one dot, at most two decimals. */
export const decimal = (v: string) => {
  const cleaned = v.replace(/[^\d.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
};
export const digits = (v: string) => v.replace(/\D/g, "");

export const steps = ["Product", "Quality", "Supply & pricing", "Photos & files", "Review"];
export const titles = [
  "Product details",
  "Quality specifications",
  "Supply & pricing",
  "Photos & documents",
  "Review your listing",
  "Review changes",
  "Listing status",
];
export const tabs = [
  ["Basics", "Origin & details"],
  [],
  ["Stock", "Pricing", "Terms"],
  ["Photos", "Documents"],
  [],
  [],
  [],
];
export type Position = { step: number; tab: number; row: number };
export const at = (step: number, tab = 0, row = 0): Position => ({ step, tab, row });
export const fields = {
  name: ["Product name", at(0)],
  category: ["Category", at(0, 0, 1)],
  variety: ["Variety", at(0, 0, 1)],
  grade: ["Grade", at(0, 0, 2)],
  packaging: ["Packaging", at(0, 0, 2)],
  originCountry: ["Origin", at(0, 1)],
  originState: ["State or region", at(0, 1)],
  hsCode: ["HS code", at(0, 1, 1)],
  description: ["Description", at(0, 1, 2)],
  specs: ["Quality", at(1)],
  quantity: ["Stock", at(2)],
  unit: ["Unit", at(2)],
  moq: ["Min. order", at(2, 0, 1)],
  capacityPerMonth: ["Capacity", at(2, 0, 1)],
  capacityUnit: ["Capacity unit", at(2, 0, 2)],
  leadTimeDays: ["Lead time", at(2, 0, 2)],
  priceMin: ["Unit price", at(2, 1, 1)],
  priceMax: ["Max. price", at(2, 1, 1)],
  currency: ["Currency", at(2, 1)],
  priceValidUntil: ["Valid until", at(2, 1, 2)],
  portOfLoading: ["Loading port", at(2, 2)],
  incoterms: ["Incoterms", at(2, 2, 1)],
  photos: ["Photos", at(3)],
} as const satisfies Record<FieldKey, readonly [string, Position]>;
export const today = () => new Date().toISOString().slice(0, 10);
export interface Issue {
  where: Position;
  message: string;
  invalid: boolean;
}
export function requirements(f: FormState, template: CategoryTemplate | null, certs: ProductCertificate[]) {
  const out: Issue[] = [];
  const add = (where: Position, message: string, invalid = false) => out.push({ where, message, invalid });
  const invalid = (key: FieldKey, message: string) => add(fields[key][1], message, true);
  if (f.name.trim().length < 2) invalid("name", "Enter a product name with at least two characters.");
  if (f.hsCode && !/^\d{6,10}$/.test(f.hsCode)) invalid("hsCode", "Enter a 6 to 10 digit HS code.");
  if (+f.leadTimeDays > 730) invalid("leadTimeDays", "Lead time must be 0 to 730 days.");
  for (const k of ["quantity", "moq", "capacityPerMonth", "priceMin", "priceMax"] as const) {
    if (f[k] && !/^\d{1,10}(\.\d{1,2})?$/.test(f[k]))
      invalid(k, fields[k][0] + " needs up to 10 digits and two decimals.");
  }
  if (f.quantity && +f.moq > +f.quantity) invalid("moq", "Minimum order exceeds available stock.");
  if (f.priceMax && !f.priceMin) invalid("priceMin", "Add the minimum price first.");
  if (f.priceMin && toMinor(f.priceMin) === 0) invalid("priceMin", "Price must be greater than zero.");
  if (f.priceMax && ((toMinor(f.priceMax) ?? 0) < (toMinor(f.priceMin) ?? 0) || toMinor(f.priceMax) === 0))
    invalid("priceMax", "Check the maximum price.");
  for (const k of [
    "grade",
    "originCountry",
    "originState",
    "description",
    "moq",
    "capacityPerMonth",
    "leadTimeDays",
    "priceMin",
    "priceMax",
    "priceValidUntil",
  ] as const) {
    if (!f[k].trim()) add(fields[k][1], "Add " + fields[k][0].toLowerCase());
  }
  if (f.priceValidUntil && f.priceValidUntil < today())
    add(fields.priceValidUntil[1], "Choose a current or future date.");
  if (!f.incoterms.length) add(fields.incoterms[1], "Choose at least one Incoterm");
  if (!f.photos.length) add(at(3), "Add a cover photo");
  if (!template) add(at(1), "Load the category requirements");
  template?.specParameters.forEach((p, i) => {
    const v = f.specs[p.id]?.value.trim();
    if (p.isRequired && !v) add(at(1, 0, i), "Add " + p.name);
    if (v && p.valueType === "number" && (!/^\d+(\.\d{1,4})?$/.test(v) || Number(v) >= 1e10))
      add(at(1, 0, i), "Check " + p.name + " (up to four decimals).", true);
  });
  template?.certificateTypes.forEach((t, i) => {
    if (t.isRequired && !certs.some((c) => c.certificateTypeId === t.id))
      add(at(3, 1, i), "Attach " + t.name);
  });
  return out.sort(
    (a, b) => a.where.step - b.where.step || a.where.tab - b.where.tab || a.where.row - b.where.row,
  );
}

export const priceLabel = (f: FormState) => {
  const fmt = (s: string) => money(toMinor(s), f.currency).replace(/\.00$/, "");
  return !f.priceMin
    ? "—"
    : fmt(f.priceMin) + (f.priceMax && f.priceMax !== f.priceMin ? " – " + fmt(f.priceMax) : "");
};
export function reviewPrice(before: FormState, after: FormState) {
  return (
    before.currency !== after.currency ||
    (["priceMin", "priceMax"] as const).some((k) => {
      const base = toMinor(before[k]),
        next = toMinor(after[k]);
      return !!base && next !== null && Math.abs(next - base) * 5 > base;
    })
  );
}
export function patch(before: FormState, after: FormState): ProductWrite {
  const a = toPayload(before),
    z = toPayload(after);
  const diff = Object.fromEntries(
    (Object.keys(z) as FieldKey[])
      .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(z[k]))
      .map((k) => [k, z[k]]),
  );
  if ("priceMin" in diff || "priceMax" in diff || "currency" in diff)
    Object.assign(diff, { priceMin: z.priceMin, priceMax: z.priceMax, currency: z.currency });
  if ("category" in diff) diff.specs = z.specs;
  return diff;
}
export function comparison(p: ProductRead, f: FormState) {
  const before = toForm({ ...p, pendingRevision: null });
  const changes = patch(before, f);
  const rows = [];
  for (const k of Object.keys(changes) as FieldKey[]) {
    if (k === "priceMax" || k === "currency") continue;
    const value = (s: FormState) => {
      if (k === "priceMin") return priceLabel(s);
      if (k === "quantity" || k === "moq") return s[k] ? s[k] + " " + s.unit : "—";
      if (k === "photos") return s.photos.length + " photos";
      if (k === "specs")
        return (
          Object.values(s.specs)
            .map((v) => v.value)
            .join(", ") || "—"
        );
      if (k === "incoterms") return s.incoterms.join(", ") || "—";
      return s[k] || "—";
    };
    rows.push({
      key: k,
      label: fields[k][0],
      where: fields[k][1],
      before: value(before),
      after: value(f),
      review: k === "priceMin" ? reviewPrice(before, f) : !["quantity", "moq", "priceValidUntil"].includes(k),
    });
  }
  return rows;
}
