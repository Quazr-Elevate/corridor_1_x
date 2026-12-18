import { api, type Me } from "@/lib/api";
import { parsePhone, toCountryCodes } from "./countries";

export const sections = [
  { key: "primary", title: "Personal details", icon: "user" },
  { key: "company", title: "Business operations", icon: "building" },
  { key: "business", title: "Trading preferences", icon: "sack" },
  { key: "markets", title: "Target markets", icon: "globe" },
  { key: "introduction", title: "Company introduction", icon: "pen" },
] as const;
export type Section = (typeof sections)[number]["key"];

export function accountValues(me: Me) {
  const b = me.business;
  const { dial, rest } = parsePhone(me.primary.phone);
  return {
    fullName: me.primary.fullName ?? "",
    position: me.primary.position ?? "",
    dial,
    phone: rest,
    entityType: b.entityType ?? null,
    industry: b.industry ?? "",
    operatingCountries: toCountryCodes(b.operatingCountries),
    websiteUrl: b.websiteUrl ?? "",
    googleBusinessUrl: b.googleBusinessUrl ?? "",
    facebookUrl: b.facebookUrl ?? "",
    tradePosition: b.tradePosition ?? "",
    sellerType: b.sellerType ?? "",
    exportStatus: b.exportStatus ?? "",
    targetMarkets: toCountryCodes(b.targetMarkets),
    targetBuyerTypes: b.targetBuyerTypes ?? [],
    companyIntroduction: b.companyIntroduction ?? "",
  };
}
export type Values = ReturnType<typeof accountValues>;
export const legalName = (me: Me) => me.business.legalName || me.businessName || "";

export async function saveSection(me: Me, section: Section, v: Values) {
  if (section === "primary") {
    const phone = v.phone.trim() ? v.dial + " " + v.phone.trim() : "";
    if (v.fullName.trim().length < 2 || /\d/.test(v.fullName))
      throw new Error("Enter your full name without numbers.");
    if (phone && (!/^[\d ()-]{5,}$/.test(v.phone.trim()) || phone.length > 20))
      throw new Error("Check the phone number and calling code.");
    const original = parsePhone(me.primary.phone);
    return api.savePrimaryContact({
      fullName: v.fullName.trim(),
      position: v.position.trim() || undefined,
      phone:
        original.rest === v.phone && original.dial === v.dial ? me.primary.phone || undefined : phone || undefined,
    });
  }
  if (section === "company") {
    if (!legalName(me)) throw new Error("Add your legal name in Business profile first.");
    if (!v.industry || !v.operatingCountries.length)
      throw new Error("Choose an industry and at least one operating country.");
    // The API requires the saved name. Leave all other verification fields untouched.
    return api.saveCompanyInfo({
      legalName: legalName(me),
      industry: v.industry,
      operatingCountries: v.operatingCountries,
      entityType: v.entityType,
      websiteUrl: v.websiteUrl.trim() || undefined,
      googleBusinessUrl: v.googleBusinessUrl.trim(),
      facebookUrl: v.facebookUrl.trim(),
    });
  }
  // These three editors share a replacement endpoint. Include the untouched fields from /me.
  if (!v.tradePosition) throw new Error("Choose how you trade first.");
  return api.saveBusinessProfile({
    tradePosition: v.tradePosition,
    sellerType: v.sellerType || undefined,
    exportStatus: v.exportStatus || undefined,
    targetBuyerTypes: v.targetBuyerTypes,
    targetMarkets: v.targetMarkets,
    companyIntroduction: v.companyIntroduction.trim() || undefined,
  });
}
export const INDUSTRIES = [
  "Agri commodities · rice / grains",
  "Agri commodities · pulses / lentils",
  "Agri commodities · oilseeds / oils",
  "Agri commodities · spices / condiments",
  "Agri commodities · tea / coffee",
  "Fresh produce · fruits / vegetables",
  "Dairy / animal proteins",
  "Processed foods / packaged goods",
  "Ingredients / additives",
  "Other",
];
export const SELLER_TYPES = [
  "Manufacturer / Producer",
  "Farm / Cooperative",
  "Processor / Miller",
  "Trader / Exporter",
  "Distributor / Wholesaler",
];
export const BUYER_TYPES = [
  "Importer",
  "Wholesaler",
  "Retail chain",
  "Food processor",
  "HoReCa",
  "Private label",
  "Government / Institutional",
];
export const EXPORT_STATUSES = [
  "Currently exporting",
  "Ready to export — not started",
  "Preparing to export",
  "Domestic only (for now)",
];
