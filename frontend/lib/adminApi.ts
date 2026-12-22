import type { ItemList, ProductRead } from "./api";
import { versioned } from "./apiBase";
import type { CertificateType, SpecParameter } from "./publicApi";
import type { Production } from "./trade";

export const API_BASE = versioned(process.env.NEXT_PUBLIC_API_BASE_URL || "/api");

export type AdminRole = "super_admin" | "reviewer" | "trade_desk" | "desk_manager" | "finance" | "finance_manager" | "logistics";

export type AdminPermission =
  | "dashboard.view"
  | "users.view"
  | "users.edit"
  | "kyb.review"
  | "kyb.sensitive_view"
  | "catalog.view"
  | "catalog.manage"
  | "listings.review"
  | "listings.override"
  | "accounts.security"
  | "admins.manage"
  | "rfqs.triage"
  | "suspensions.lift"
  | "margin.approve"
  | "trade.configure"
  | "credits.manage"
  | "identity.unmask"
  | "samples.handle"
  | "documents.sign"
  | "templates.approve"
  | "finance.view"
  | "ledger.correct"
  | "statements.work"
  | "bank_accounts.verify"
  | "bank_accounts.reveal"
  | "releases.view"
  | "releases.request"
  | "releases.approve_finance"
  | "releases.approve_logistics"
  | "alerts.acknowledge"
  | "payouts.request"
  | "payouts.approve"
  | "deals.settle"
  | "execution.view"
  | "execution.manage"
  | "claims.manage"
  | "claims.approve_shortfall"
  | "circumvention.decide"
  | "calendar.manage"
  | "security.view"
  | "security.acknowledge";

export interface AdminMe {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  permissions: AdminPermission[];
  mustChangePassword: boolean;
}

export const ADMIN_ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: "Super admin",
  reviewer: "Reviewer",
  trade_desk: "Trade desk",
  desk_manager: "Desk manager",
  finance: "Finance",
  finance_manager: "Finance manager",
  logistics: "Logistics",
};

export type LockState = "none" | "temporary" | "support";

export interface AdminAccount {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  status: "active" | "disabled";
  mustChangePassword: boolean;
  lockState: LockState;
  lastLoginAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface AdminWithPassword {
  admin: AdminAccount;
  /** Shown once; never stored in plain form. */
  temporaryPassword: string;
}

export interface AccountSecurity {
  lockState: LockState;
  lockedUntil: string | null;
  failedLoginCount: number;
  activeSession: { createdAt: string; lastSeenAt: string; ipPrefix: string | null; userAgent: string | null } | null;
  lastLoginAt: string | null;
}

export interface DashboardStats {
  totalUsers: number;
  totalBusinesses: number;
  draftBusinesses: number;
  pendingVerificationBusinesses: number;
  verifiedBusinesses: number;
  rejectedBusinesses: number;
  totalProducts: number;
  recentSignups24H: number;
  /** Businesses still in draft 24h+ after signup. */
  stuckSignups: number;
  pendingDocs: number;
  /** Live listings, as the Listings lane's "All" view counts them. */
  totalListings: number;
  listingsToReview: number;
  /** Requests sent to the desk (not drafts), and those waiting on it. */
  totalDeskRequests: number;
  deskRequestsWaiting: number;
}

export interface TimelinePoint {
  date: string;
  count: number;
}

export interface StuckUser {
  userId: string;
  businessId: string;
  email: string;
  businessName: string | null;
  createdAt: string;
  hoursWaiting: number;
}

export type DocStatus = "pending" | "approved" | "rejected";

/** A KYB entry under review: a document type (or Other) + a number and/or a file. */
export interface VerifyDoc {
  id: string;
  documentTypeId: string | null;
  documentTypeCode: string | null;
  isOther: boolean;
  certType: string;
  hasValue: boolean;
  /** "••••F1Z5" — the full number only via `adminApi.revealDocValue` (audited). */
  valueMasked: string | null;
  hasFile: boolean;
  filename: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  status: DocStatus;
  rejectionReason: string | null;
  uploadedAt: string;
  reviewedAt: string | null;
  /** When the document lapses, if a reviewer set it (CX-128). */
  expiresOn?: string | null;
  /** Backend-relative path (e.g. /admin/docs/{id}/file) for `adminApi.docFile`, or null without a file. */
  url: string | null;
}

export type KybInputKind = "value" | "file" | "value_or_file" | "value_and_file";

export interface AdminKybDocType {
  id: string;
  country: string;
  code: string;
  name: string;
  inputKind: KybInputKind;
  needsValue: boolean;
  needsFile: boolean;
  valuePattern: string | null;
  valuePlaceholder: string | null;
  helpText: string | null;
  isMandatory: boolean;
  isUnique: boolean;
  sortOrder: number;
  active: boolean;
}

/** A country in the admin list (open or paused) with counts. */
/** A chat line as the desk sees it (A-074): its origin and the filter's flags. */
export interface DeskChatMessage {
  id: string;
  origin: "own" | "relay" | "desk" | "system";
  senderCode: string | null;
  body: string;
  status: "delivered" | "held" | "rejected";
  flags: string[];
  note: string | null;
  createdAt: string;
}

export interface DeskDealChat {
  dealCode: string;
  dealStatus: string;
  threads: { side: "buyer" | "seller"; companyCode: string | null; suspended: boolean; messages: DeskChatMessage[] }[];
}

/** An LOI or contract as the desk sees it: both sides, with signatures (A-081). */
export interface DeskDocument {
  id: string;
  dealCode: string;
  kind: "loi" | "contract";
  side: "buyer" | "seller";
  status: "issued" | "party_signed" | "signed" | "effective" | "void";
  body: string;
  contentSha256: string;
  valueMinor: number;
  currency: string;
  termSheetVersion: number;
  template: string;
  expiresAt: string;
  voidReason: string | null;
  issuedAt: string;
  effectiveAt: string | null;
  signatures: { signerType: "party" | "corridor"; signerRole: string; signedAt: string }[];
}

/** One contract's own terms (A-081); percentages and dates as strings. */
export interface ContractTerms {
  tolerancePct: string;
  shipmentFrom: string;
  shipmentTo: string;
  inspectionAgency: string;
  inspectionPoint: string;
  latePenaltyPct: string;
  qualityPenaltyPct: string;
  claimWindowDays: number;
  governingLaw: string;
  seat: string;
  forceMajeure: string;
  /** Payment parameters the contract's payment terms need (CX-110). */
  advancePct?: number | null;
  tenorDays?: number | null;
  creditLimitMinor?: number | null;
  creditInsuranceRef?: string | null;
}

export interface ContractTemplate {
  id: string;
  code: string;
  version: number;
  status: "draft" | "approved" | "retired";
  body: string;
  approvalNote: string | null;
  approvedAt: string | null;
}

export type SignBody = { contentSha256: string; signerRole: string; authorityConfirmed: boolean };

/** A bank account as finance sees it: by company code, masked (CX-020). */
export interface DeskBankAccount {
  id: string;
  companyCode: string | null;
  currency: string;
  country: string;
  bankName: string;
  routingCode: string;
  accountMasked: string;
  status: string;
  rejectedReason: string | null;
  createdAt: string;
  verifiedAt: string | null;
  coolingOffUntil: string | null;
}

export interface StatementMap {
  id: string;
  name: string;
  columns: Record<string, string>;
  dateFormat: string;
  defaultCurrency: string;
}

export interface StatementLine {
  id: string;
  bookedOn: string;
  amountMinor: number;
  currency: string;
  reference: string;
  payerAccountLast4: string | null;
  status: "unmatched" | "matched" | "ignored";
  note: string | null;
}

export interface DeskMilestone {
  id: string;
  leg: "buyer" | "seller";
  sequence: number;
  kind: string;
  amountMinor: number;
  currency: string;
  dueEvent: string;
  dueDays: number;
  gate: string;
  status: string;
}

/** An escrow release: stage 1 at shipment, stage 2 (the retention share) at acceptance (CX-113). */
export interface EscrowRelease {
  id: string;
  dealCode: string;
  dealStatus: string;
  stage: 1 | 2;
  amountMinor: number;
  currency: string;
  status: "requested" | "released" | "rejected";
  requestedBy: string | null;
  requestedAt: string;
  releasedAt: string | null;
  rejectedReason: string | null;
  approvals: { side: "finance" | "logistics"; adminId: string; note: string; createdAt: string }[];
}

export interface DealEscrow {
  dealCode: string;
  depositMinor: number;
  currency: string;
  depositStatus: string;
  stageAmounts: [number, number];
  releases: EscrowRelease[];
}

export interface MerchantingClock {
  dealCode: string;
  kind: "completion" | "outlay";
  startedAt: string;
  deadlineAt: string;
  completedAt: string | null;
  warnedAt: string | null;
  defaultedAt: string | null;
}

/** One pre-shipment inspection attempt (CX-116); pass or fail is the server's call. */
export interface Inspection {
  id: string;
  attempt: 1 | 2;
  agency: string;
  inspectionPoint: string;
  scheduledFor: string;
  readyDate: string;
  status: "booked" | "passed" | "failed" | "confirmed";
  reinspectionFeeMinor: number | null;
  reinspectionFeeCurrency: string | null;
  certificateFilename: string | null;
  results: { parameterId: string; name: string; value: string; limit: string; operator: string; meets: boolean }[] | null;
  containerNos: string[] | null;
  sealNos: string[] | null;
  retainedSealNo: string | null;
  bookedAt: string;
  resultedAt: string | null;
  confirmedAt: string | null;
}

export interface DealInspections {
  dealCode: string;
  dealStatus: string;
  limits: { parameterId: string; name: string; value: string; operator: string }[];
  inspections: Inspection[];
  canCancel: boolean;
}

/** A shipping document of one leg (CX-117), with the validator's checks for uploads. */
export interface ShippingDocument {
  id: string;
  kind: "commercial_invoice" | "packing_list" | "bill_of_lading" | "insurance";
  leg: "buyer" | "seller";
  source: "generated" | "uploaded";
  number: string;
  filename: string | null;
  contentSha256: string;
  fields: Record<string, unknown> | null;
  checks: { rule: string; passed: boolean; message: string }[] | null;
  passed: boolean;
  createdAt: string;
}

export interface DealShipment {
  dealCode: string;
  dealStatus: string;
  bookedInNameOf: string | null;
  carrier: string | null;
  bookingRef: string | null;
  vessel: string | null;
  voyage: string | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  etd: string | null;
  eta: string | null;
  shippedAt: string | null;
  documents: ShippingDocument[];
}

export interface ShipmentBooking {
  carrier: string;
  bookingRef: string;
  vessel: string;
  voyage: string;
  portOfLoading: string;
  portOfDischarge: string;
  etd: string;
  eta: string;
}

/** Releasing the buyer's title documents (CX-120): two approvers, on cleared funds only. */
export interface DocumentRelease {
  id: string;
  dealCode: string;
  dealStatus: string;
  status: "requested" | "sent" | "rejected";
  requestedBy: string | null;
  requestedAt: string;
  sentAt: string | null;
  rejectedReason: string | null;
  approvals: { side: "finance" | "logistics"; adminId: string; note: string; createdAt: string }[];
}

/** A seller payout (CX-121): maker asks, two others approve, finance records the bank reference. */
export interface SellerPayout {
  id: string;
  dealCode: string;
  milestoneKind: string;
  amountMinor: number;
  currency: string;
  accountMasked: string;
  status: "requested" | "approved" | "paid" | "rejected";
  requestedBy: string;
  requestedAt: string;
  approvedAt: string | null;
  paidAt: string | null;
  bankReference: string | null;
  rejectedReason: string | null;
  approvals: { adminId: string; note: string; createdAt: string }[];
}

export interface Payable {
  milestoneId: string;
  sequence: number;
  kind: string;
  amountMinor: number;
  currency: string;
  dueEvent: string;
  status: string;
  blockers: string[];
  payout: SellerPayout | null;
}

/** Arrival to settlement as the desk sees it (CX-122). */
export interface DeskAcceptance {
  dealCode: string;
  status: string;
  arrivedAt: string | null;
  deliveredAt: string | null;
  claimWindowEndsAt: string | null;
  claims: { id: string; reason: string; status: ClaimStatus; raisedAt: string; settledAt: string | null; settlementNote: string | null }[];
  settlementProblems: string[];
}

export type ClaimStatus = "raised" | "review" | "survey" | "offer" | "escalated" | "settled" | "withdrawn";

/** Paying a settled claim back to the buyer: finance asks, two others approve (A-088). */
export interface ClaimRefund {
  id: string;
  claimId: string;
  dealCode: string;
  amountMinor: number;
  currency: string;
  accountMasked: string;
  status: "requested" | "approved" | "paid" | "rejected";
  requestedBy: string;
  requestedAt: string;
  approvedAt: string | null;
  paidAt: string | null;
  bankReference: string | null;
  rejectedReason: string | null;
  approvals: { adminId: string; note: string; createdAt: string }[];
}

/** A buyer's claim as the desk works it (CX-124): the ladder, child claims, evidence and refund. */
export interface DeskClaim {
  id: string;
  dealCode: string;
  status: ClaimStatus;
  reason: string;
  amountMinor: number | null;
  currency: string | null;
  offerMinor: number | null;
  offerNote: string | null;
  settledMinor: number | null;
  settlementNote: string | null;
  raisedAt: string;
  settledAt: string | null;
  recoverableMinor: number;
  shortfallLimitMinor: number | null;
  shortfallReason: string | null;
  children: {
    id: string; against: "seller" | "insurer"; recoverableMinor: number; appliedMinor: number; currency: string;
    status: "open" | "applied" | "recovered" | "rejected"; note: string; bankReference: string | null; createdAt: string;
  }[];
  evidence: { id: string; kind: "photo" | "survey" | "other"; filename: string; byBuyer: boolean; createdAt: string }[];
  refund: ClaimRefund | null;
  nextSteps: ("review" | "survey" | "offer" | "escalated" | "settled")[];
}

/** Something crossed an unusual-activity threshold in an hour (CX-046). */
export interface SecurityAlert {
  id: string;
  checkName: "failed_logins" | "failed_logins_account" | "refusals" | "reveals" | "downloads";
  subject: string;
  count: number;
  threshold: number;
  message: string;
  windowStart: string;
  createdAt: string;
}

export interface FinanceAlert {
  id: string;
  kind: "deadline_near" | "deadline_missed" | "second_default";
  dealCode: string | null;
  message: string;
  createdAt: string;
}

/** A term sheet version as the desk sees it: both prices and the margin (CX-103). */
export interface DeskTermSheet {
  id: string;
  dealCode: string;
  version: number;
  status: "draft" | "issued" | "agreed" | "declined" | "withdrawn" | "superseded";
  product: string;
  quality: string | null;
  packaging: string | null;
  quantity: string;
  unit: string;
  incoterm: string;
  portOfLoading: string | null;
  destinationPort: string | null;
  deliveryFrom: string | null;
  deliveryTo: string | null;
  buyerPriceMinor: number;
  buyerCurrency: string;
  buyerPaymentTerms: string;
  sellerPriceMinor: number;
  sellerCurrency: string;
  sellerPaymentTerms: string;
  marginPct: string;
  minMarginPct: string;
  maxMarginPct: string | null;
  notes: string | null;
  contentSha256: string | null;
  buyerAcceptedAt: string | null;
  sellerAcceptedAt: string | null;
  declinedSide: "buyer" | "seller" | null;
  declineNote: string | null;
  withdrawNote: string | null;
  issuedAt: string | null;
  agreedAt: string | null;
  supersededAt: string | null;
  createdAt: string;
}

export type TermSheetEdit = Partial<{
  product: string;
  quality: string | null;
  packaging: string | null;
  quantity: string;
  incoterm: string;
  portOfLoading: string | null;
  destinationPort: string | null;
  deliveryFrom: string | null;
  deliveryTo: string | null;
  buyerPriceMinor: number;
  buyerPaymentTerms: string;
  sellerPriceMinor: number;
  sellerPaymentTerms: string;
  notes: string | null;
}>;

/** A sample as the desk sees it: both legs and the seals (CX-102). */
export interface DeskSample {
  id: string;
  dealCode: string;
  status: "requested" | "seller_dispatched" | "at_hub" | "split_sealed" | "forwarded" | "buyer_received" | "reviewed";
  sellerCourierRef: string | null;
  retainedSealNo: string | null;
  forwardSealNo: string | null;
  forwardCourierRef: string | null;
  verdict: "passed" | "failed" | null;
  reviewNote: string | null;
  hops: { status: string; at: string }[];
  createdAt: string;
  dealStatus: string;
  /** What became of the hub's retained half once the deal ended (CX-126). */
  retainedDisposition: "return" | "destroy" | null;
  retainedDisposedAt: string | null;
  retainedNote: string | null;
}

/** A buyer and seller who traded here and have gone quiet (CX-127). */
export interface PairWatch {
  id: string;
  buyerCode: string | null;
  sellerCode: string | null;
  dealsClosed: number;
  lastClosedAt: string;
  quietDays: number;
  flaggedAt: string;
}

/** A trader's report that the other side of a deal approached it directly (CX-127). */
export interface ApproachReport {
  id: string;
  dealCode: string;
  reporterCode: string | null;
  reportedCode: string | null;
  reportedFlagged: boolean;
  description: string;
  status: "open" | "confirmed" | "rejected";
  decisionNote: string | null;
  credited: number | null;
  createdAt: string;
  decidedAt: string | null;
}

export type ObligationKind = "merchanting_clock" | "document_expiry" | "sanctions_rescreen" | "licence_renewal" | "bank_report" | "other";
export type OwnerRole = "super_admin" | "reviewer" | "trade_desk" | "desk_manager" | "finance" | "finance_manager" | "logistics";

/** One entry in the compliance calendar (CX-128). */
export interface Obligation {
  id: string;
  kind: ObligationKind;
  subject: string;
  dueOn: string;
  ownerRole: OwnerRole;
  recurrence: "none" | "monthly" | "quarterly" | "yearly";
  status: "open" | "done" | "cancelled";
  overdue: boolean;
  generated: boolean;
  doneAt: string | null;
  note: string | null;
}

/** A counter-offer as the desk sees it: both prices and the margin (CX-101). */
export interface DeskCounter {
  id: string;
  dealCode: string;
  side: "buyer" | "seller";
  priceMinor: number;
  currency: string;
  impliedMinor: number;
  impliedCurrency: string;
  marginPct: string;
  sheetMarginPct: string | null;
  minMarginPct: string | null;
  maxMarginPct: string | null;
  quantity: string | null;
  note: string | null;
  status: string;
  decisionNote: string | null;
  createdAt: string;
}

export interface HeldMessage {
  id: string;
  dealCode: string;
  side: "buyer" | "seller";
  senderCode: string | null;
  body: string;
  flags: string[];
  createdAt: string;
}

export interface AdminCountry {
  code: string;
  name: string;
  flag: string | null;
  dialCode: string | null;
  defaultCurrency: string;
  active: boolean;
  documents: number;
  requiredDocuments: number;
  businesses: number;
}

export interface AdminCountryFields {
  name?: string | null;
  flag?: string | null;
  dialCode?: string | null;
  defaultCurrency?: "INR" | "AED" | "USD" | null;
}

export interface AdminKybDocTypeIn {
  country: string;
  code: string;
  name: string;
  inputKind: KybInputKind;
  valuePattern?: string | null;
  valuePlaceholder?: string | null;
  helpText?: string | null;
  isMandatory?: boolean;
  isUnique?: boolean;
  sortOrder?: number;
  active?: boolean;
}

export interface PendingDocRow {
  doc: VerifyDoc;
  userId: string;
  businessId: string;
  userEmail: string;
  userBusinessName: string | null;
  userFullName: string | null;
  userCountry: string | null;
}

export interface VerifyQueueRow {
  userId: string;
  businessId: string;
  email: string;
  fullName: string | null;
  businessName: string | null;
  /** Masked company code; null until the business is verified. */
  companyCode: string | null;
  country: string | null;
  industry: string | null;
  tradePosition: string | null;
  operatingCountries: string[] | null;
  submittedAt: string | null;
  createdAt: string;
  missingFields: string[];
  docs: VerifyDoc[];
  /** "submitted" — sent for KYB; "documents" — a verified business added documents. */
  reviewKind: "submitted" | "documents";
  status: string;
}

export interface UserDetail {
  userId: string;
  businessId: string;
  role: "owner" | "admin" | "member";
  email: string;
  emailVerifiedAt: string | null;
  /** The business legal name — not patchable on its own. */
  businessName: string | null;
  /** Masked company code; null until the business is verified. */
  companyCode: string | null;
  /** Other businesses with the same legal name, as codes (A-046). */
  sameNameAs: string[];
  /** Other businesses sharing the country's group document (India: PAN), as codes (A-052). */
  relatedTo: string[];
  /** Required documents this admin hasn't opened yet; approval waits for them (A-054). */
  unopenedDocIds: string[];
  /** The business verification status. */
  status: string;
  createdAt: string;
  updatedAt: string;
  profile: Record<string, unknown> | null;
  businessProfile: Record<string, unknown> | null;
  productCount: number;
  docs: VerifyDoc[];
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  verificationRejectedReason: string | null;
  verificationRejectedItems: string[];
  missingMandatoryFields: string[];
  security?: AccountSecurity | null;
  /** Every KYB decision on the business and its documents, newest first. */
  reviewHistory: ReviewEvent[];
}

/** One KYB decision — who, when, and why (from the audit trail). */
export interface ReviewEvent {
  at: string;
  kind: "business_approved" | "business_rejected" | "document_approved" | "document_rejected";
  /** Null for decisions made before named admin accounts existed. */
  reviewerName: string | null;
  reviewerEmail: string;
  reason: string | null;
  /** Flagged on a business rejection, as labels. */
  items: string[];
  /** The document a document decision was about. */
  document: string | null;
  /** Required documents approved together with the business. */
  documentsApproved: number | null;
}

/* ── Patch keys — mirror the backend's editable whitelists exactly. ── */

export const PROFILE_PATCH_KEYS = [
  "fullName",
  "phone",
  "position",
] as const;
export type ProfilePatchKey = (typeof PROFILE_PATCH_KEYS)[number];

/** Business keys whose value is a list of strings; everything else is a string. */
export const BUSINESS_LIST_KEYS = ["operatingCountries", "targetMarkets", "targetBuyerTypes"] as const;
export type BusinessListKey = (typeof BUSINESS_LIST_KEYS)[number];

export const BUSINESS_PATCH_KEYS = [
  "legalName",
  "entityType",
  "industry",
  "operatingCountries",
  "websiteUrl",
  "addressLine",
  "state",
  "country",
  "googleBusinessUrl",
  "facebookUrl",
  "tradePosition",
  "sellerType",
  "exportStatus",
  "targetMarkets",
  "targetBuyerTypes",
  "companyIntroduction",
] as const;
export type BusinessPatchKey = (typeof BUSINESS_PATCH_KEYS)[number];
export type BusinessStringKey = Exclude<BusinessPatchKey, BusinessListKey>;

export type ProfilePatch = Partial<Record<ProfilePatchKey, string>>;
export type BusinessPatch = Partial<Record<Exclude<BusinessStringKey, "entityType">, string>> & {
  entityType?: string | null;
} &
  Partial<Record<BusinessListKey, string[]>>;

export interface UserPatch {
  profile?: ProfilePatch;
  businessProfile?: BusinessPatch;
}

export function isBusinessListKey(k: string): k is BusinessListKey {
  return (BUSINESS_LIST_KEYS as readonly string[]).includes(k);
}

/* ── Users ── */

export const USER_STATUSES = [
  "draft",
  "pending_verification",
  "verified",
  "rejected",
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const USER_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_verification: "In review",
  verified: "Verified",
  rejected: "Rejected",
};

export interface UserRow {
  userId: string;
  businessId: string;
  email: string;
  businessName: string | null;
  /** Masked company code; null until the business is verified. */
  companyCode: string | null;
  fullName: string | null;
  /** The business verification status. */
  status: string;
  emailVerified: boolean;
  createdAt: string;
  /** The latest approve / reject of the business, if any. */
  lastReview: ReviewEvent | null;
}

export interface UsersListOut {
  total: number;
  items: UserRow[];
}

/* ── Errors ── */

export interface AdminError extends Error {
  status?: number;
}

/** Human message from a thrown admin API error (or anything else). */
export function errorMessage(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function errorStatus(e: unknown): number | undefined {
  return (e as AdminError | null)?.status;
}

/** Absolute URL of a document file route. Fetch it with `adminApi.docFile` (a reason is required). */
export function docFileUrl(url: string | null): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

function detailToMessage(detail: unknown, status: number): string {
  if (typeof detail === "string" && detail) return detail;
  // FastAPI validation errors: [{ loc, msg, type }, …]
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((d) => {
        const item = d as { msg?: string; loc?: unknown[] };
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
        return field && typeof field === "string" ? `${field}: ${item.msg ?? "invalid"}` : item.msg ?? "Invalid value";
      })
      .join(" · ");
  }
  return `Request failed (${status})`;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  // A file upload sets its own multipart boundary.
  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(detailToMessage((body as { detail?: unknown })?.detail, res.status)) as AdminError;
    err.status = res.status;
    throw err;
  }
  return body as T;
}

// ── Listings (review queue) ──────────────────────────────────────────

export interface ListingSeller {
  businessId: string;
companyCode: string | null;
    legalName: string | null;
  state: string | null;
  country: string | null;
  verified: boolean;
}

export interface AdminListingRow {
  id: string;
  name: string;
  category: string;
  status: ProductRead["status"];
  /** "new" — a submitted listing; "revision" — edits to a published one. */
  /** "documents": a document added to a live listing, not decided yet. */
  reviewKind: "new" | "revision" | "documents" | null;
  waitingSince: string | null;
  photo: string | null;
  seller: ListingSeller;
}

export interface RevisionChange {
  field: string;
  current: unknown;
  proposed: unknown;
}

export interface AdminListingDetail {
  listing: ProductRead;
  /** "documents": a document added to a live listing, not decided yet. */
  reviewKind: "new" | "revision" | "documents" | null;
  seller: ListingSeller;
  changes: RevisionChange[];
  /** Listing text the leak filter wants a person to read. */
  leakFlags: { field: string; reasons: string[] }[];
}

export interface ListingStatusChanged {
  id: string;
  status: ProductRead["status"];
  hasPendingRevision: boolean;
}

export type SpecParameterIn = Pick<SpecParameter, "category" | "code" | "name"> &
  Partial<Pick<SpecParameter, "valueType" | "unit" | "defaultOperator" | "testMethod" | "isRequired" | "sortOrder">>;
export type SpecParameterPatch = Partial<
  Pick<SpecParameter, "name" | "unit" | "defaultOperator" | "testMethod" | "isRequired" | "sortOrder" | "active">
>;
export type CertificateTypeIn = Pick<CertificateType, "category" | "code" | "name"> &
  Partial<Pick<CertificateType, "helpText" | "isRequired" | "sortOrder">>;
export type CertificateTypePatch = Partial<Pick<CertificateType, "name" | "helpText" | "isRequired" | "sortOrder" | "active">>;

// ── Trade desk (RFQs, quotes, cost sheets) ───────────────────────────

export interface DeskRfqRow {
  id: string;
  dealCode: string | null;
  buyerCode: string | null;
  category: string;
  productName: string;
  quantity: string | null;
  unit: string;
  deliveryCountry: string | null;
  status: string;
  submittedAt: string | null;
  expiresAt: string | null;
  proposed: number;
  confirmed: number;
}

export interface DeskMatch {
  id: string;
  sellerCode: string | null;
  sellerState: string | null;
  listingId: string | null;
  listingName: string | null;
  status: "proposed" | "confirmed" | "removed";
  source: "rule" | "desk";
  reasons: { rule: string; ok: boolean; detail: string }[];
  /** 0–100 from the ranking (CX-177); null for a seller the desk added. */
  score: number | null;
  scoreParts: Record<"specs" | "price" | "response", { points: number; of: number; detail: string }> | null;
  viewedAt: string | null;
}

export interface DeskRfqDetail {
  rfq: import("@/lib/trade").RfqSellerView;
  kind: string;
  status: string;
  targetPriceMin: number | null;
  targetPriceMax: number | null;
  currency: string | null;
  deskReason: string | null;
  submittedAt: string | null;
  matches: DeskMatch[];
  leakFlags: { field: string; reasons: string[] }[];
}

export interface CostSheet {
  id: string;
  quoteId: string;
  status: "draft" | "pending_approval" | "ready" | "published";
  purchaseCurrency: string;
  purchasePriceMinor: number;
  inlandFreightMinor: number;
  oceanFreightMinor: number;
  freightQuotedOn: string | null;
  insuranceMinor: number;
  inspectionMinor: number;
  documentationMinor: number;
  financeMinor: number;
  otherMinor: number;
  totalCostMinor: number;
  dealCurrency: string;
  fxRate: string;
  fxAsOf: string | null;
  fxBufferPct: string;
  marginPct: string;
  minMarginPct: string;
  maxMarginPct: string | null;
  sellPriceMinor: number;
  needsApproval: boolean;
  /** What a desk manager has to accept: under the floor, over the ceiling, an old rate. */
  approvalReasons: string[];
  approved: boolean;
  /** Lines entered in another currency (CX-185); the …Minor fields are converted. */
  lineEntries: { line: string; amountMinor: number; currency: string; rate: string; asOf: string | null }[];
}

export type CostSheetInput = Pick<
  CostSheet,
  "inlandFreightMinor" | "oceanFreightMinor" | "freightQuotedOn" | "insuranceMinor" | "inspectionMinor" | "documentationMinor" | "financeMinor" | "otherMinor"
> & { marginPct: string } & Partial<Record<`${string}Currency`, string | null>>;

export interface DeskQuote {
  id: string;
  sellerCode: string | null;
  sellerState: string | null;
  priceMinor: number;
  currency: string;
  quantity: string;
  unit: string;
  incoterm: string;
  portOfLoading: string | null;
  leadTimeDays: number;
  paymentTerms: string[];
  validUntil: string;
  specs: { parameterId: string; name: string; meets: boolean; value: string | null }[];
  notes: string | null;
  costSheet: CostSheet | null;
  offerId: string | null;
  /** The seller quoted less than the buyer asked for. */
  partQuote: boolean;
}

export interface DeskStatus {
  id: string;
  status: string;
  dealStatus: string | null;
}

export interface AdminPrice {
  action: string;
  credits: number;
  isPlaceholder: boolean;
}
export interface AdminPlan {
  code: string;
  name: string;
  kind: "plan" | "top_up";
  credits: number;
  priceMinor: number;
  currency: string;
  periodDays: number | null;
  isPlaceholder: boolean;
  active: boolean;
}
export interface TradeSetting {
  key: string;
  value: string | number;
  isPlaceholder: boolean;
}
export interface CountryHold {
  code: string;
  reason: string;
}
export interface DocumentRule {
  id: string;
  sourceTypeId: string;
  targetTypeId: string;
  sourceName: string;
  targetName: string;
  sourceStart: number;
  sourceEnd: number;
  active: boolean;
}
export interface DocumentLinks {
  quotaDocumentTypeId: string | null;
  groupDocumentTypeId: string | null;
}
export interface RetentionRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  kybRetentionYears: number;
  kybDocumentsDeleted: number;
  certificatesDeleted: number;
  brandingCleared: number;
  photosCleared: number;
  orphansDeleted: number;
  fileErrors: number;
  note: string | null;
}

const staffList = <T>(path: string) => req<ItemList<T>>("/admin/" + path).then((r) => r.items);
const staffWrite = (path: string, body: object, method = "PUT") =>
  req<unknown>("/admin/" + path, { method, body: JSON.stringify(body) });
const countryPath = (country: string) => "kyb/countries/" + encodeURIComponent(country);
const certificatesPath = (category: string) =>
  "listing-templates/category-requirements/" + encodeURIComponent(category);
export const adminApi = {
  prices: () => staffList<AdminPrice>("credits/prices"),
  plans: () => staffList<AdminPlan>("credits/plans"),
  setPrice: (action: string, credits: number) =>
    staffWrite("credits/prices/" + encodeURIComponent(action), { credits }),
  setPlan: (
    code: string,
    body: Partial<Pick<AdminPlan, "name" | "active" | "credits" | "priceMinor" | "periodDays">>,
  ) => staffWrite("credits/plans/" + encodeURIComponent(code), body),
  tradeSettings: () => staffList<TradeSetting>("trade-settings"),
  setTradeSetting: (key: string, value: string) => staffWrite("trade-settings/" + encodeURIComponent(key), { value }),
  heldCountries: () => staffList<CountryHold>("held-countries"),
  holdCountry: (code: string, reason: string) => staffWrite("held-countries/" + encodeURIComponent(code), { reason }),
  releaseCountry: (code: string) =>
    req<unknown>("/admin/held-countries/" + encodeURIComponent(code), { method: "DELETE" }),
  retentionRuns: () => staffList<RetentionRun>("retention-runs"),
  countryRules: (code: string) => staffList<DocumentRule>(countryPath(code) + "/rules"),
  createRule: (code: string, body: Pick<DocumentRule, "sourceTypeId" | "targetTypeId" | "sourceStart" | "sourceEnd">) =>
    staffWrite(countryPath(code) + "/rules", body, "POST"),
  setRuleActive: (code: string, id: string, active: boolean) =>
    staffWrite(countryPath(code) + "/rules/" + encodeURIComponent(id), { active }, "PATCH"),
  documentLinks: (code: string) => req<DocumentLinks>("/admin/" + countryPath(code) + "/links"),
  setDocumentLinks: (code: string, body: DocumentLinks) => staffWrite(countryPath(code) + "/links", body),
  categoryRequirements: (category: string) =>
    req<{ certificateTypeIds: string[] }>("/admin/" + certificatesPath(category)),
  setCategoryRequirements: (category: string, certificateTypeIds: string[]) =>
    staffWrite(certificatesPath(category), { certificateTypeIds }),

  holdRfq: (id: string, reason: string) =>
    req<DeskStatus>(`/admin/rfqs/${id}/hold`, { method: "POST", body: JSON.stringify({ reason }) }),
  login: (email: string, password: string) =>
    req<AdminMe>("/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => req<{ ok: true }>("/admin/logout", { method: "POST" }),
  me: () => req<AdminMe>("/admin/me"),
  changePassword: (currentPassword: string, newPassword: string) =>
    req<AdminMe>("/admin/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  admins: () => req<ItemList<AdminAccount>>("/admin/admins").then((r) => r.items),
  createAdmin: (payload: { email: string; fullName: string; role: AdminRole }) =>
    req<AdminWithPassword>("/admin/admins", { method: "POST", body: JSON.stringify(payload) }),
  updateAdmin: (id: string, patch: { fullName?: string; role?: AdminRole; status?: "active" | "disabled" }) =>
    req<AdminAccount>(`/admin/admins/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  resetAdminPassword: (id: string) => req<AdminWithPassword>(`/admin/admins/${id}/reset-password`, { method: "POST" }),
  unlockAdmin: (id: string) => req<AdminAccount>(`/admin/admins/${id}/unlock`, { method: "POST" }),
  signOutAdmin: (id: string) => req<{ ok: true }>(`/admin/admins/${id}/sign-out`, { method: "POST" }),
  unlockUser: (id: string) => req<{ ok: true }>(`/admin/users/${id}/unlock`, { method: "POST" }),
  signOutUser: (id: string) => req<{ ok: true }>(`/admin/users/${id}/sign-out`, { method: "POST" }),
  stats: () => req<DashboardStats>("/admin/dashboard/stats"),
  timeline: (days = 30) => req<TimelinePoint[]>(`/admin/dashboard/timeline?days=${days}`),
  stuck: (limit = 10) => req<ItemList<StuckUser>>(`/admin/dashboard/stuck?limit=${limit}`).then((r) => r.items),
  verifyQueue: () => req<ItemList<VerifyQueueRow>>("/admin/verify/queue").then((r) => r.items),
  pendingDocs: () => req<ItemList<PendingDocRow>>("/admin/docs/pending").then((r) => r.items),
  approveDoc: (docId: string) =>
    req<{ docId: string; status: string }>(`/admin/docs/${docId}/approve`, {
      method: "POST",
    }),
  /** Remove a business's document (audited with the reason). */
  removeDoc: (docId: string, reason: string) =>
    req<void>(`/admin/docs/${docId}/remove`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  rejectDoc: (docId: string, reason: string) =>
    req<{ docId: string; status: string }>(`/admin/docs/${docId}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  /** Both calls are refused without a reason; it is stored on the audit row. */
  revealDocValue: (docId: string, reason: string) =>
    req<{ id: string; certType: string; value: string }>(`/admin/docs/${docId}/reveal`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  docFile: async (url: string, reason: string): Promise<Blob> => {
    const res = await fetch(docFileUrl(url), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const err = new Error(detailToMessage((body as { detail?: unknown })?.detail, res.status)) as AdminError;
      err.status = res.status;
      throw err;
    }
    return res.blob();
  },
  kybTypes: (country?: string) =>
    req<ItemList<AdminKybDocType>>(
      `/admin/kyb/document-types${country ? `?country=${encodeURIComponent(country)}` : ""}`,
    ).then((r) => r.items),
  createKybType: (payload: AdminKybDocTypeIn) =>
    req<AdminKybDocType>("/admin/kyb/document-types", { method: "POST", body: JSON.stringify(payload) }),
  updateKybType: (id: string, patch: Partial<Omit<AdminKybDocTypeIn, "country" | "code">>) =>
    req<AdminKybDocType>(`/admin/kyb/document-types/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  /** Opening an account shows the company's identity, so it needs a reason (audited). */
  user: (id: string, reason: string) =>
    req<UserDetail>(`/admin/users/${id}/open`, { method: "POST", body: JSON.stringify({ reason }) }),
  patchUser: (id: string, patch: UserPatch) =>
    req<UserDetail>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  users: (params: { status?: string; q?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set("status", params.status);
    if (params.q) qs.set("q", params.q);
    qs.set("limit", String(params.limit ?? 50));
    qs.set("offset", String(params.offset ?? 0));
    return req<UsersListOut>(`/admin/users?${qs}`);
  },
  verifyUser: (id: string) =>
    req<{ userId: string; businessId: string; status: string }>(`/admin/users/${id}/verify`, {
      method: "POST",
    }),
  rejectUser: (id: string, reason: string, failedItems: string[] = []) =>
    req<{ userId: string; businessId: string; status: string }>(`/admin/users/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason, failedItems }),
    }),
  kybCountries: () => req<ItemList<AdminCountry>>("/admin/kyb/countries").then((r) => r.items),
  createKybCountry: (
    country: string,
    documents: Array<Omit<AdminKybDocTypeIn, "country">>,
    details: AdminCountryFields = {},
  ) =>
    req<AdminKybDocType[]>("/admin/kyb/countries", {
      method: "POST",
      body: JSON.stringify({ country, ...details, documents }),
    }),
  updateKybCountry: (code: string, patch: AdminCountryFields & { active?: boolean }) =>
    req<AdminCountry>(`/admin/kyb/countries/${code}`, { method: "PATCH", body: JSON.stringify(patch) }),

  // ─── Listings ───
  listings: (params: { queue?: "pending" | "all"; status?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    return req<ItemList<AdminListingRow>>(`/admin/listings${qs.size ? `?${qs}` : ""}`);
  },
  listing: (id: string) => req<AdminListingDetail>(`/admin/listings/${id}`),
  /** A listing the leak filter flagged needs ``overrideReason`` and the listings.override permission. */
  approveListing: (id: string, overrideReason?: string) =>
    req<ListingStatusChanged>(`/admin/listings/${id}/approve`, {
      method: "POST",
      ...(overrideReason ? { body: JSON.stringify({ overrideReason }) } : {}),
    }),
  rejectListing: (id: string, reason: string) =>
    req<ListingStatusChanged>(`/admin/listings/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  /** "downloadable" needs checkedNoIdentity: the reviewer opened the file and it shows no name, logo or address. */
  setCertificateVisibility: (
    listingId: string,
    certificateId: string,
    visibility: "internal" | "downloadable",
    checkedNoIdentity = false,
  ) =>
    req<{ id: string; visibility: string }>(`/admin/listings/${listingId}/certificates/${certificateId}/visibility`, {
      method: "POST",
      body: JSON.stringify({ visibility, checkedNoIdentity }),
    }),

  // ─── Listing templates ───
  specParameters: (category?: string) =>
    req<ItemList<SpecParameter>>(
      `/admin/listing-templates/spec-parameters${category ? `?category=${encodeURIComponent(category)}` : ""}`,
    ).then((r) => r.items),
  createSpecParameter: (payload: SpecParameterIn) =>
    req<SpecParameter>("/admin/listing-templates/spec-parameters", { method: "POST", body: JSON.stringify(payload) }),
  updateSpecParameter: (id: string, patch: SpecParameterPatch) =>
    req<SpecParameter>(`/admin/listing-templates/spec-parameters/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  certificateTypes: (category?: string) =>
    req<ItemList<CertificateType>>(
      `/admin/listing-templates/certificate-types${category ? `?category=${encodeURIComponent(category)}` : ""}`,
    ).then((r) => r.items),
  createCertificateType: (payload: CertificateTypeIn) =>
    req<CertificateType>("/admin/listing-templates/certificate-types", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateCertificateType: (id: string, patch: CertificateTypePatch) =>
    req<CertificateType>(`/admin/listing-templates/certificate-types/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  // ─── Trade desk ───
  dealTermSheets: (code: string) =>
    req<ItemList<DeskTermSheet>>(`/admin/deals/${code}/term-sheets`).then((r) => r.items),
  draftTermSheet: (code: string) => req<DeskTermSheet>(`/admin/deals/${code}/term-sheets`, { method: "POST" }),
  editTermSheet: (id: string, body: TermSheetEdit) =>
    req<DeskTermSheet>(`/admin/term-sheets/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  issueTermSheet: (id: string) => req<DeskTermSheet>(`/admin/term-sheets/${id}/issue`, { method: "POST" }),
  withdrawTermSheet: (id: string, reason: string) =>
    req<DeskTermSheet>(`/admin/term-sheets/${id}/withdraw`, { method: "POST", body: JSON.stringify({ reason }) }),
  dealDocuments: (code: string) => req<ItemList<DeskDocument>>(`/admin/deals/${code}/documents`).then((r) => r.items),
  issueLois: (code: string) => req<ItemList<DeskDocument>>(`/admin/deals/${code}/lois`, { method: "POST" }),
  issueContracts: (
    code: string,
    body: { sales: ContractTerms; purchase: ContractTerms; legalReviewNote: string | null },
  ) => req<ItemList<DeskDocument>>(`/admin/deals/${code}/contracts`, { method: "POST", body: JSON.stringify(body) }),
  countersign: (id: string, body: SignBody) =>
    req<DeskDocument>(`/admin/documents/${id}/countersign`, { method: "POST", body: JSON.stringify(body) }),
  voidDocument: (id: string, reason: string) =>
    req<DeskDocument>(`/admin/documents/${id}/void`, { method: "POST", body: JSON.stringify({ reason }) }),
  contractTemplates: () => req<ItemList<ContractTemplate>>("/admin/contract-templates").then((r) => r.items),
  approveTemplate: (id: string, note: string) =>
    req<ContractTemplate>(`/admin/contract-templates/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
  pendingBankAccounts: () => req<ItemList<DeskBankAccount>>("/admin/bank-accounts/pending").then((r) => r.items),
  verifyBankAccount: (id: string, note: string) =>
    req<DeskBankAccount>(`/admin/bank-accounts/${id}/verify`, { method: "POST", body: JSON.stringify({ note }) }),
  rejectBankAccount: (id: string, note: string) =>
    req<DeskBankAccount>(`/admin/bank-accounts/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  revealBankAccount: (id: string, reason: string) =>
    req<{ id: string; accountNumber: string; holderName: string }>(`/admin/bank-accounts/${id}/reveal`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  statementMaps: () => req<ItemList<StatementMap>>("/admin/statement-maps").then((r) => r.items),
  createStatementMap: (body: Omit<StatementMap, "id">) =>
    req<StatementMap>("/admin/statement-maps", { method: "POST", body: JSON.stringify(body) }),
  importStatement: (mapId: string, file: File) => {
    const form = new FormData();
    form.append("mapId", mapId);
    form.append("file", file);
    return req<{
      statementId: string;
      linesTotal: number;
      linesNew: number;
      linesMatched: number;
      debitsSkipped: number;
    }>("/admin/statements", { method: "POST", body: form });
  },
  unmatchedLines: () => req<ItemList<StatementLine>>("/admin/statement-lines/unmatched").then((r) => r.items),
  matchLine: (id: string, milestoneId: string, note: string) =>
    req<StatementLine>(`/admin/statement-lines/${id}/match`, {
      method: "POST",
      body: JSON.stringify({ milestoneId, note }),
    }),
  setAsideLine: (id: string, note: string) =>
    req<StatementLine>(`/admin/statement-lines/${id}/set-aside`, { method: "POST", body: JSON.stringify({ note }) }),
  dealProduction: (code: string) => req<Production>(`/admin/deals/${code}/production`),
  productionStarted: (code: string, note: string) =>
    req<Production>(`/admin/deals/${code}/production-started`, { method: "POST", body: JSON.stringify({ note }) }),
  dealInspections: (code: string) => req<DealInspections>(`/admin/deals/${code}/inspections`),
  bookInspection: (
    code: string,
    body: { scheduledFor: string; reinspectionFeeMinor?: number; reinspectionFeeCurrency?: string },
  ) => req<DealInspections>(`/admin/deals/${code}/inspections`, { method: "POST", body: JSON.stringify(body) }),
  inspectionResult: (id: string, values: Record<string, string>, file: File) => {
    const form = new FormData();
    form.append("values", JSON.stringify(values));
    form.append("file", file);
    return req<DealInspections>(`/admin/inspections/${id}/result`, { method: "POST", body: form });
  },
  confirmInspection: (id: string, body: { containerNos: string[]; sealNos: string[]; retainedSealNo: string }) =>
    req<DealInspections>(`/admin/inspections/${id}/confirm`, { method: "POST", body: JSON.stringify(body) }),
  inspectionCertificateUrl: (id: string) => `${API_BASE}/admin/inspections/${id}/certificate`,
  cancelAfterInspection: (code: string, reason: string) =>
    req<DealInspections>(`/admin/deals/${code}/cancel-after-inspection`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  dealShipment: (code: string) => req<DealShipment>(`/admin/deals/${code}/shipment`),
  bookShipment: (code: string, body: ShipmentBooking) =>
    req<DealShipment>(`/admin/deals/${code}/shipment`, { method: "PUT", body: JSON.stringify(body) }),
  generateShippingDocuments: (code: string) =>
    req<DealShipment>(`/admin/deals/${code}/shipping-documents/generate`, { method: "POST" }),
  uploadShippingDocument: (
    code: string,
    kind: "bill_of_lading" | "insurance",
    leg: "buyer" | "seller",
    fields: Record<string, unknown>,
    file: File,
  ) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("leg", leg);
    form.append("fields", JSON.stringify(fields));
    form.append("file", file);
    return req<DealShipment>(`/admin/deals/${code}/shipping-documents`, { method: "POST", body: form });
  },
  shippingDocumentUrl: (id: string) => `${API_BASE}/admin/shipping-documents/${id}/file`,
  markShipped: (code: string) => req<DealShipment>(`/admin/deals/${code}/shipped`, { method: "POST" }),
  bankPack: (code: string) =>
    req<{
      dealCode: string;
      legs: { leg: "buyer" | "seller"; complete: boolean; missing: string[]; failing: string[] }[];
    }>(`/admin/deals/${code}/bank-pack`),
  bankPackZip: async (code: string, leg: "buyer" | "seller", reason: string): Promise<Blob> => {
    const res = await fetch(`${API_BASE}/admin/deals/${code}/bank-pack/${leg}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const err = new Error(detailToMessage((body as { detail?: unknown })?.detail, res.status)) as AdminError;
      err.status = res.status;
      throw err;
    }
    return res.blob();
  },
  deskTimeline: (code: string) =>
    req<{
      dealCode: string;
      status: string;
      nextStep: string;
      vessel: string | null;
      eta: string | null;
      blNumbers: Record<string, string>;
      steps: { status: string; label: string; state: string; reachedAt: string | null }[];
    }>(`/admin/deals/${code}/timeline`),
  documentReleaseState: (code: string) =>
    req<{ dealCode: string; dealStatus: string; unpaid: string[]; release: DocumentRelease | null }>(
      `/admin/deals/${code}/document-release`,
    ),
  requestDocumentRelease: (code: string) =>
    req<{ dealCode: string; dealStatus: string; unpaid: string[]; release: DocumentRelease | null }>(
      `/admin/deals/${code}/document-release`,
      { method: "POST" },
    ),
  waitingDocumentReleases: () => req<ItemList<DocumentRelease>>("/admin/document-releases").then((r) => r.items),
  decideDocumentRelease: (id: string, side: "finance" | "logistics", decision: "approve" | "reject", note: string) =>
    req<DocumentRelease>(`/admin/document-releases/${id}/${side}-decision`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),
  dealPayables: (code: string) => req<ItemList<Payable>>(`/admin/deals/${code}/payables`).then((r) => r.items),
  payoutQueue: (status: "requested" | "approved") =>
    req<ItemList<SellerPayout>>(`/admin/payouts?status=${status}`).then((r) => r.items),
  requestPayout: (milestoneId: string) =>
    req<SellerPayout>("/admin/payouts", { method: "POST", body: JSON.stringify({ milestoneId }) }),
  approvePayout: (id: string, note: string) =>
    req<SellerPayout>(`/admin/payouts/${id}/approve`, { method: "POST", body: JSON.stringify({ note }) }),
  rejectPayout: (id: string, note: string) =>
    req<SellerPayout>(`/admin/payouts/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  recordPayoutPaid: (id: string, bankReference: string) =>
    req<SellerPayout>(`/admin/payouts/${id}/paid`, { method: "POST", body: JSON.stringify({ bankReference }) }),
  dealAcceptance: (code: string) => req<DeskAcceptance>(`/admin/deals/${code}/acceptance`),
  recordArrival: (code: string) => req<DeskAcceptance>(`/admin/deals/${code}/arrived`, { method: "POST", body: "{}" }),
  recordDelivery: (code: string) => req<DeskAcceptance>(`/admin/deals/${code}/delivered`, { method: "POST" }),
  dealClaim: (code: string) => req<DeskClaim>(`/admin/deals/${code}/claim`),
  claimStep: (id: string, step: "review" | "survey" | "escalate", note: string) =>
    req<DeskClaim>(`/admin/claims/${id}/${step}`, { method: "POST", body: JSON.stringify({ note }) }),
  claimOffer: (id: string, amountMinor: number, note: string) =>
    req<DeskClaim>(`/admin/claims/${id}/offer`, { method: "POST", body: JSON.stringify({ amountMinor, note }) }),
  claimAward: (id: string, amountMinor: number, note: string) =>
    req<DeskClaim>(`/admin/claims/${id}/award`, { method: "POST", body: JSON.stringify({ amountMinor, note }) }),
  addChildClaim: (
    id: string,
    body: { against: "seller" | "insurer"; recoverableMinor: number; currency: string; note: string },
  ) => req<DeskClaim>(`/admin/claims/${id}/children`, { method: "POST", body: JSON.stringify(body) }),
  dropChildClaim: (childId: string, note: string) =>
    req<DeskClaim>(`/admin/child-claims/${childId}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  insurerPaid: (childId: string, bankReference: string) =>
    req<DeskClaim>(`/admin/child-claims/${childId}/recovered`, {
      method: "POST",
      body: JSON.stringify({ bankReference }),
    }),
  approveShortfall: (id: string, limitMinor: number, reason: string) =>
    req<DeskClaim>(`/admin/claims/${id}/shortfall`, { method: "POST", body: JSON.stringify({ limitMinor, reason }) }),
  addClaimEvidence: (id: string, kind: string, file: File) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return req<DeskClaim>(`/admin/claims/${id}/evidence`, { method: "POST", body: form });
  },
  claimEvidenceUrl: (id: string, evidenceId: string) => `${API_BASE}/admin/claims/${id}/evidence/${evidenceId}`,
  requestRefund: (claimId: string) => req<ClaimRefund>(`/admin/claims/${claimId}/refund`, { method: "POST" }),
  refundQueue: () => req<ItemList<ClaimRefund>>("/admin/refunds").then((r) => r.items),
  approveRefund: (id: string, note: string) =>
    req<ClaimRefund>(`/admin/refunds/${id}/approve`, { method: "POST", body: JSON.stringify({ note }) }),
  rejectRefund: (id: string, note: string) =>
    req<ClaimRefund>(`/admin/refunds/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  recordRefundPaid: (id: string, bankReference: string) =>
    req<ClaimRefund>(`/admin/refunds/${id}/paid`, { method: "POST", body: JSON.stringify({ bankReference }) }),
  settleDeal: (code: string) =>
    req<{ dealCode: string; status: string; settled: boolean; problems: string[] }>(`/admin/deals/${code}/settle`, {
      method: "POST",
    }),
  closeDeal: (code: string) =>
    req<{ dealCode: string; status: string; settled: boolean; problems: string[] }>(`/admin/deals/${code}/close`, {
      method: "POST",
    }),
  financeOverview: () =>
    req<{
      unmatchedLines: number;
      payoutsToApprove: number;
      payoutsToRecord: number;
      documentReleases: number;
      escrowReleases: number;
      openAlerts: number;
      payoutsDue: { dealCode: string; milestoneId: string; kind: string; amountMinor: number; currency: string }[];
      toSettle: { dealCode: string; problems: string[] }[];
    }>("/admin/finance/overview"),
  dealLedger: (code: string) =>
    req<{
      dealCode: string;
      balanced: boolean;
      totals: Record<string, number>;
      legs: { leg: string; balances: Record<string, Record<string, number>> }[];
      transactions: {
        id: string;
        kind: string;
        memo: string;
        reversesId: string | null;
        reversed: boolean;
        createdAt: string;
        entries: { account: string; leg: string | null; amountMinor: number; currency: string }[];
      }[];
    }>(`/admin/deals/${code}/ledger`),
  dealEscrow: (code: string) => req<DealEscrow>(`/admin/deals/${code}/escrow`),
  requestRelease: (code: string, stage: 1 | 2) =>
    req<EscrowRelease>(`/admin/deals/${code}/escrow-releases`, { method: "POST", body: JSON.stringify({ stage }) }),
  waitingReleases: () => req<ItemList<EscrowRelease>>("/admin/escrow-releases").then((r) => r.items),
  decideRelease: (id: string, side: "finance" | "logistics", decision: "approve" | "reject", note: string) =>
    req<EscrowRelease>(`/admin/escrow-releases/${id}/${side}-decision`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),
  merchantingClocks: () =>
    req<{ defaultsLast12Months: number; clocks: MerchantingClock[] }>("/admin/merchanting-clocks"),
  financeAlerts: () => req<ItemList<FinanceAlert>>("/admin/finance-alerts").then((r) => r.items),
  securityAlerts: () => req<ItemList<SecurityAlert>>("/admin/security-alerts").then((r) => r.items),
  acknowledgeSecurityAlert: (id: string) =>
    req<SecurityAlert>(`/admin/security-alerts/${id}/acknowledge`, { method: "POST" }),
  acknowledgeAlert: (id: string) => req<FinanceAlert>(`/admin/finance-alerts/${id}/acknowledge`, { method: "POST" }),
  dealMilestones: (code: string) =>
    req<ItemList<DeskMilestone>>(`/admin/deals/${code}/milestones`).then((r) => r.items),
  openSamples: () => req<ItemList<DeskSample>>("/admin/samples").then((r) => r.items),
  sampleAtHub: (id: string) => req<DeskSample>(`/admin/samples/${id}/at-hub`, { method: "POST" }),
  sealSample: (id: string, retainedSealNo: string, forwardSealNo: string) =>
    req<DeskSample>(`/admin/samples/${id}/seal`, {
      method: "POST",
      body: JSON.stringify({ retainedSealNo, forwardSealNo }),
    }),
  forwardSample: (id: string, courierRef: string) =>
    req<DeskSample>(`/admin/samples/${id}/forward`, { method: "POST", body: JSON.stringify({ courierRef }) }),
  sampleReceived: (id: string) => req<DeskSample>(`/admin/samples/${id}/received`, { method: "POST" }),
  pairWatch: () => req<ItemList<PairWatch>>("/admin/pair-watch").then((r) => r.items),
  resolvePairWatch: (id: string, outcome: "contacted" | "dismissed", note: string) =>
    req<PairWatch>(`/admin/pair-watch/${id}/resolve`, { method: "POST", body: JSON.stringify({ outcome, note }) }),
  approachReports: (status: "open" | "confirmed" | "rejected" = "open") =>
    req<ItemList<ApproachReport>>(`/admin/approach-reports?status=${status}`).then((r) => r.items),
  confirmApproachReport: (id: string, note: string) =>
    req<ApproachReport>(`/admin/approach-reports/${id}/confirm`, { method: "POST", body: JSON.stringify({ note }) }),
  rejectApproachReport: (id: string, note: string) =>
    req<ApproachReport>(`/admin/approach-reports/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  liftCircumventionFlag: (companyCode: string, reason: string) =>
    req<{ companyCode: string }>(`/admin/companies/${companyCode}/circumvention/lift`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  obligations: (scope: "due" | "open" | "done" = "due") =>
    req<ItemList<Obligation>>(`/admin/obligations?scope=${scope}`).then((r) => r.items),
  addObligation: (body: {
    kind: "licence_renewal" | "bank_report" | "other";
    subject: string;
    dueOn: string;
    ownerRole: OwnerRole;
    recurrence: Obligation["recurrence"];
  }) => req<Obligation>("/admin/obligations", { method: "POST", body: JSON.stringify(body) }),
  completeObligation: (id: string, note: string) =>
    req<Obligation>(`/admin/obligations/${id}/done`, { method: "POST", body: JSON.stringify({ note }) }),
  cancelObligation: (id: string, note: string) =>
    req<Obligation>(`/admin/obligations/${id}/cancel`, { method: "POST", body: JSON.stringify({ note }) }),
  setDocExpiry: (docId: string, expiresOn: string | null) =>
    req<void>(`/admin/docs/${docId}/expiry`, { method: "POST", body: JSON.stringify({ expiresOn }) }),
  retainedSamples: () => req<ItemList<DeskSample>>("/admin/samples/retained").then((r) => r.items),
  disposeRetained: (id: string, disposition: "return" | "destroy", note: string) =>
    req<DeskSample>(`/admin/samples/${id}/retained`, { method: "POST", body: JSON.stringify({ disposition, note }) }),
  pendingCounters: () => req<ItemList<DeskCounter>>("/admin/counters/pending").then((r) => r.items),
  dealCounters: (code: string) => req<ItemList<DeskCounter>>(`/admin/deals/${code}/counters`).then((r) => r.items),
  relayCounter: (id: string, marginPct?: string) =>
    req<DeskCounter>(`/admin/counters/${id}/relay`, {
      method: "POST",
      body: JSON.stringify(marginPct ? { marginPct } : {}),
    }),
  rejectCounter: (id: string, reason: string) =>
    req<DeskCounter>(`/admin/counters/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  heldMessages: () => req<ItemList<HeldMessage>>("/admin/chat/held").then((r) => r.items),
  releaseMessage: (id: string) => req<DeskChatMessage>(`/admin/chat/${id}/release`, { method: "POST" }),
  rejectMessage: (id: string, reason: string) =>
    req<DeskChatMessage>(`/admin/chat/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  /** 404 until the buyer has chosen an offer on the deal. */
  dealChat: (code: string) => req<DeskDealChat>(`/admin/deals/${code}/chat`),
  writeToThread: (code: string, side: "buyer" | "seller", body: string) =>
    req<DeskDealChat>(`/admin/deals/${code}/chat/${side}`, { method: "POST", body: JSON.stringify({ body }) }),
  liftSuspension: (businessId: string, reason: string) =>
    req<void>(`/admin/businesses/${businessId}/lift-suspension`, { method: "POST", body: JSON.stringify({ reason }) }),
  listRfqs: (queue: "pending" | "all") => req<{ total: number; items: DeskRfqRow[] }>(`/admin/rfqs?queue=${queue}`),
  getRfq: (id: string) => req<DeskRfqDetail>(`/admin/rfqs/${id}`),
  rematchRfq: (id: string) => req<DeskRfqDetail>(`/admin/rfqs/${id}/rematch`, { method: "POST" }),
  addRfqMatch: (id: string, listingId: string) =>
    req<DeskRfqDetail>(`/admin/rfqs/${id}/matches`, { method: "POST", body: JSON.stringify({ listingId }) }),
  removeRfqMatch: (id: string, matchId: string) =>
    req<void>(`/admin/rfqs/${id}/matches/${matchId}`, { method: "DELETE" }),
  confirmRfq: (id: string) => req<DeskStatus>(`/admin/rfqs/${id}/confirm`, { method: "POST" }),
  rejectRfq: (id: string, reason: string) =>
    req<DeskStatus>(`/admin/rfqs/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  closeRfqUnmatched: (id: string) => req<DeskStatus>(`/admin/rfqs/${id}/no-match`, { method: "POST" }),
  releaseRfq: (id: string, reason: string) =>
    req<DeskStatus>(`/admin/rfqs/${id}/release`, { method: "POST", body: JSON.stringify({ reason }) }),
  listRfqQuotes: (id: string) =>
    req<{ total: number; items: DeskQuote[] }>(`/admin/rfqs/${id}/quotes`).then((r) => r.items),
  saveCostSheet: (quoteId: string, body: CostSheetInput) =>
    req<CostSheet>(`/admin/quotes/${quoteId}/cost-sheet`, { method: "PUT", body: JSON.stringify(body) }),
  approveCostSheet: (sheetId: string) => req<CostSheet>(`/admin/cost-sheets/${sheetId}/approve`, { method: "POST" }),
  withdrawOffer: (offerId: string, reason: string) =>
    req<{ id: string; status: string }>(`/admin/offers/${offerId}/withdraw`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  publishOffer: (sheetId: string) =>
    req<{ id: string; dealCode: string; dealStatus: string; priceMinor: number; currency: string; validUntil: string }>(
      `/admin/cost-sheets/${sheetId}/publish`,
      { method: "POST", body: JSON.stringify({}) },
    ),
};
