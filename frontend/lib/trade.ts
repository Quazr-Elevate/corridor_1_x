/**
 * Requests for quotation, quotes and offers (M3). Prices are integers in the
 * currency's minor unit, per unit, exactly as the API sends them: format with
 * `money()` and never do float arithmetic on them.
 */
import { API_BASE, ApiError } from "@/lib/api";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    // A file upload sets its own multipart boundary.
    headers: init?.body instanceof FormData ? init?.headers : { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (body as { detail?: unknown }).detail;
    throw new ApiError(typeof detail === "string" ? detail : "Something went wrong. Try again.", res.status);
  }
  return body as T;
}

export type PaymentTerms =
  | "advance" | "lc_sight" | "lc_usance" | "advance_balance_docs" | "open_account" | "cad" | "da" | "escrow";
export const PAYMENT_TERMS: ReadonlyArray<{ value: PaymentTerms; label: string }> = [
  { value: "advance", label: "Advance payment" },
  { value: "lc_sight", label: "Letter of credit at sight" },
  { value: "lc_usance", label: "Usance letter of credit" },
  { value: "advance_balance_docs", label: "Advance, balance against documents" },
  { value: "open_account", label: "Open account" },
  { value: "cad", label: "Cash against documents" },
  { value: "da", label: "Documents against acceptance" },
  { value: "escrow", label: "Escrow" },
];
export const paymentLabel = (v: string) => PAYMENT_TERMS.find((t) => t.value === v)?.label ?? v;
export const INCOTERMS = ["EXW", "FOB", "CIF", "CFR", "DAP", "DDP"] as const;
export const DEAL_CURRENCIES = ["INR", "AED", "USD"] as const;

/** A minor-unit amount as money: 7200000 INR → ₹72,000.00. */
export function money(minor: number | null | undefined, currency: string | null | undefined): string {
  if (minor == null || !currency) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
}

/** "72000" or "72000.50" typed by a person → minor units, or null when it is not a price. */
export function toMinor(input: string): number | null {
  const clean = input.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export const fromMinor = (minor: number | null | undefined): string => (minor == null ? "" : (minor / 100).toString());

export type ClaimStatus = "raised" | "review" | "survey" | "offer" | "escalated" | "settled" | "withdrawn";
export type ClaimEvidenceKind = "photo" | "survey" | "other";

/** The buyer's own claim (CX-124). The other leg's part of it never reaches this view. */
export interface BuyerClaim {
  id: string;
  dealCode: string;
  status: ClaimStatus;
  reason: string;
  amountMinor: number | null;
  currency: string | null;
  offerMinor: number | null;
  offerNote: string | null;
  settledMinor: number | null;
  raisedAt: string;
  settledAt: string | null;
  evidence: { id: string; kind: ClaimEvidenceKind; filename: string; byBuyer: boolean; createdAt: string }[];
  refund: { status: "requested" | "approved" | "paid"; amountMinor: number; currency: string; paidAt: string | null } | null;
  canAddEvidence: boolean;
  canRespond: boolean;
  canWithdraw: boolean;
}

/** The caller's own rating of the other company on a closed deal (CX-126). */
export interface OwnRating {
  dealCode: string;
  canRate: boolean;
  locksAt: string | null;
  score: number | null;
  comment: string | null;
  updatedAt: string | null;
}

/** The reporter's own report of a direct approach (CX-127): its words and the outcome. */
export interface ApproachReport {
  id: string;
  dealCode: string;
  status: "open" | "confirmed" | "rejected";
  description: string;
  credited: number | null;
  createdAt: string;
  decidedAt: string | null;
}

/** A company's locked ratings; nothing is shown until there are three. */
export interface CompanyRating {
  companyCode: string;
  rated: boolean;
  average: number | null;
  count: number | null;
}

export interface SpecLimit {
  parameterId: string;
  code: string;
  name: string;
  unit: string | null;
  value: string;
  operator: "MIN" | "MAX" | "EQ";
}

/** What a matched seller reads. No target price and no buyer name. */
export interface RfqSellerView {
  id: string;
  dealCode: string | null;
  buyerCode: string | null;
  buyerCountry: string | null;
  category: string;
  productName: string;
  variety: string | null;
  grade: string | null;
  specs: SpecLimit[];
  quantity: string | null;
  unit: string;
  packaging: string | null;
  certificates: { certificateTypeId: string; name: string }[];
  incoterms: string[];
  paymentTerms: PaymentTerms | null;
  deliveryCountry: string | null;
  destinationPort: string | null;
  deliveryFrom: string | null;
  deliveryTo: string | null;
  notes: string | null;
  expiresAt: string | null;
}

export type RfqTracking = "draft" | "awaiting" | "quoted" | "expired" | "rejected" | "unmatched" | "cancelled";

export interface Rfq extends RfqSellerView {
  kind: "listing" | "open";
  listingId: string | null;
  status: string;
  tracking: RfqTracking;
  targetPriceMin: number | null;
  targetPriceMax: number | null;
  currency: string | null;
  missing: string[];
  rejectionReason: string | null;
  submittedAt: string | null;
  createdAt: string;
}

export interface RfqInput {
  kind?: "listing" | "open";
  listingId?: string;
  category?: string;
  productName?: string;
  variety?: string | null;
  grade?: string | null;
  specs?: { parameterId: string; value: string; operator?: string }[];
  quantity?: string | null;
  unit?: string;
  packaging?: string | null;
  certificateTypeIds?: string[];
  targetPriceMin?: number | null;
  targetPriceMax?: number | null;
  currency?: string | null;
  incoterms?: string[];
  paymentTerms?: PaymentTerms | null;
  deliveryCountry?: string | null;
  destinationPort?: string | null;
  deliveryFrom?: string | null;
  deliveryTo?: string | null;
  notes?: string | null;
}

export interface MatchedRfqRow {
  id: string;
  category: string;
  productName: string;
  quantity: string | null;
  unit: string;
  deliveryCountry: string | null;
  deliveryTo: string | null;
  expiresAt: string | null;
  opened: boolean;
  openCost: number;
  matchedAt: string | null;
}

export interface SpecAnswer {
  parameterId: string;
  name: string;
  meets: boolean;
  value: string | null;
}

export interface Quote {
  id: string;
  rfqId: string;
  priceMinor: number;
  currency: string;
  quantity: string;
  unit: string;
  incoterm: string;
  portOfLoading: string | null;
  leadTimeDays: number;
  paymentTerms: PaymentTerms[];
  validUntil: string;
  specs: SpecAnswer[];
  notes: string | null;
  editable: boolean;
  updatedAt: string;
}

export interface QuoteInput {
  priceMinor: number;
  currency: string;
  quantity: string;
  unit: string;
  incoterm: string;
  portOfLoading: string | null;
  leadTimeDays: number;
  paymentTerms: PaymentTerms[];
  validUntil: string | null;
  /** The value only: whether it meets the buyer's limit is worked out by the server. */
  specs: { parameterId: string; value: string | null }[];
  notes: string | null;
}

/** An offer. The second block is null until the buyer unlocks it. */
export interface Offer {
  id: string;
  sellerCode: string | null;
  sellerState: string | null;
  incoterm: string;
  leadTimeDays: number;
  specsMet: number;
  specsTotal: number;
  validUntil: string;
  status: "published" | "expired" | "withdrawn" | "not_chosen";
  unlocked: boolean;
  unlockCost: number;
  priceMinor: number | null;
  currency: string | null;
  quantity: string | null;
  unit: string | null;
  portOfLoading: string | null;
  paymentTerms: PaymentTerms[] | null;
}

/** One line of a deal's chat as this side sees it (A-074). */
export interface ChatMessage {
  id: string;
  /** you · the other side (by company code) · Corridor One X · an event line */
  author: "you" | "counterparty" | "corridor" | "system";
  senderCode: string | null;
  body: string;
  /** held: waiting for Corridor One X; rejected: not passed on (see note) */
  status: "delivered" | "held" | "rejected";
  note: string | null;
  createdAt: string;
}

export interface DealChat {
  dealCode: string;
  dealStatus: string;
  side: "buyer" | "seller";
  counterpartyCode: string | null;
  canWrite: boolean;
  suspended: boolean;
  messages: ChatMessage[];
}

/** A counter-offer as one side sees it (CX-101): always in that side's own currency. */
export interface Counter {
  id: string;
  /** false: the other side's, passed on by Corridor One X */
  mine: boolean;
  priceMinor: number;
  currency: string;
  quantity: string | null;
  note: string | null;
  status: "pending_desk" | "relayed" | "accepted" | "declined" | "rejected" | "superseded";
  decisionNote: string | null;
  createdAt: string;
}

export type SampleStatus =
  | "requested" | "seller_dispatched" | "at_hub" | "split_sealed" | "forwarded" | "buyer_received" | "reviewed";

/** A sample as one side sees it (CX-102): only that side's own leg. */
export interface Sample {
  id: string;
  status: SampleStatus;
  /** Seller only, while the sample is still to be sent. */
  hubAddress: string | null;
  /** The seller's own courier reference (seller only). */
  courierRef: string | null;
  /** Corridor One X's courier reference to the buyer (buyer only). */
  forwardCourierRef: string | null;
  verdict: "passed" | "failed" | null;
  reviewNote: string | null;
  hops: { status: SampleStatus; at: string }[];
  createdAt: string;
}

/** A term sheet version as one side reads it (CX-103): only that side's own price and payment terms. */
export interface TermSheet {
  version: number;
  status: "issued" | "agreed" | "declined" | "withdrawn" | "superseded";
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
  priceMinor: number;
  currency: string;
  paymentTerms: PaymentTerms;
  notes: string | null;
  /** Sent back to accept: proves which text was agreed to. */
  contentSha256: string;
  youAccepted: boolean;
  otherAccepted: boolean;
  declineNote: string | null;
  issuedAt: string | null;
  agreedAt: string | null;
}

/** An LOI or contract as its own party reads it (A-081): the full text and its hash. */
export interface DealDocument {
  id: string;
  kind: "loi" | "contract";
  status: "issued" | "party_signed" | "signed" | "effective" | "void";
  body: string;
  contentSha256: string;
  valueMinor: number;
  currency: string;
  expiresAt: string;
  voidReason: string | null;
  issuedAt: string;
  youSignedAt: string | null;
  corridorSignedAt: string | null;
  effectiveAt: string | null;
}

/** A payment milestone as its own party reads it (CX-110). */
/** The seller's production view and the desk's (CX-115). */
export interface Production {
  dealCode: string;
  dealStatus: string;
  latestShipment: string;
  updates: { readyDate: string; note: string; held: boolean; createdAt: string }[];
  risk: {
    readyDate: string;
    latestShipment: string;
    flaggedAt: string;
    noticeDueAt: string;
    noticeFiledAt: string | null;
    noticeReason: string | null;
    noticeMissedAt: string | null;
  } | null;
}

/** A party's timeline (CX-119): own next step, vessel and ETA, own B/L only. */
export interface Timeline {
  dealCode: string;
  status: string;
  steps: { status: string; label: string; state: "done" | "current" | "upcoming"; reachedAt: string | null }[];
  nextStep: string;
  vessel: string | null;
  eta: string | null;
  blNumber: string | null;
}

export interface Milestone {
  sequence: number;
  kind: "advance" | "balance" | "cad" | "lc_payment" | "da_payment" | "open_account" | "escrow_funding" | "retention";
  amountMinor: number;
  currency: string;
  dueEvent: "contract_effective" | "shipment" | "documents" | "acceptance";
  dueDays: number;
  dueAt: string | null;
  status: "open" | "cleared" | "paid" | "void";
}

export const trade = {
  listRfqs: () => call<{ total: number; items: Rfq[] }>("/rfqs"),
  getRfq: (id: string) => call<Rfq>(`/rfqs/${id}`),
  createRfq: (body: RfqInput) => call<Rfq>("/rfqs", { method: "POST", body: JSON.stringify(body) }),
  updateRfq: (id: string, body: RfqInput) => call<Rfq>(`/rfqs/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteRfq: (id: string) => call<void>(`/rfqs/${id}`, { method: "DELETE" }),
  submitRfq: (id: string) => call<Rfq>(`/rfqs/${id}/submit`, { method: "POST" }),
  sellerPreview: (id: string) => call<RfqSellerView>(`/rfqs/${id}/seller-preview`),
  listOffers: (rfqId: string) => call<{ total: number; items: Offer[] }>(`/rfqs/${rfqId}/offers`),
  unlockOffer: (offerId: string) => call<Offer>(`/offers/${offerId}/unlock`, { method: "POST" }),
  chooseOffer: (dealCode: string, offerId: string) =>
    call<{ dealCode: string; dealStatus: string; chosenOfferId: string }>(`/deals/${dealCode}/choose`, {
      method: "POST",
      body: JSON.stringify({ offerId }),
    }),
  /** 404 until an offer is chosen on the deal, and for anyone outside it. */
  dealChat: (dealCode: string) => call<DealChat>(`/deals/${dealCode}/chat`),
  listCounters: (dealCode: string) => call<{ items: Counter[] }>(`/deals/${dealCode}/counters`).then((r) => r.items),
  proposeCounter: (dealCode: string, body: { priceMinor: number; quantity?: string | null; note?: string | null }) =>
    call<Counter>(`/deals/${dealCode}/counters`, { method: "POST", body: JSON.stringify(body) }),
  answerCounter: (dealCode: string, counterId: string, accept: boolean) =>
    call<Counter>(`/deals/${dealCode}/counters/${counterId}/answer`, { method: "POST", body: JSON.stringify({ accept }) }),
  listTermSheets: (dealCode: string) => call<{ items: TermSheet[] }>(`/deals/${dealCode}/term-sheets`).then((r) => r.items),
  acceptTermSheet: (dealCode: string, version: number, contentSha256: string) =>
    call<TermSheet>(`/deals/${dealCode}/term-sheets/${version}/accept`, { method: "POST", body: JSON.stringify({ contentSha256 }) }),
  declineTermSheet: (dealCode: string, version: number, reason: string) =>
    call<TermSheet>(`/deals/${dealCode}/term-sheets/${version}/decline`, { method: "POST", body: JSON.stringify({ reason }) }),
  production: (dealCode: string) => call<Production>(`/deals/${dealCode}/production`),
  postProductionUpdate: (dealCode: string, body: { readyDate: string; note: string }) =>
    call<Production>(`/deals/${dealCode}/production-updates`, { method: "POST", body: JSON.stringify(body) }),
  forceMajeureNotice: (dealCode: string, reason: string) =>
    call<Production>(`/deals/${dealCode}/force-majeure-notice`, { method: "POST", body: JSON.stringify({ reason }) }),
  shippingDocuments: (dealCode: string) =>
    call<{ items: { id: string; kind: string; number: string; createdAt: string }[] }>(`/deals/${dealCode}/shipping-documents`).then((r) => r.items),
  shippingDocumentUrl: (dealCode: string, id: string) => `${API_BASE}/deals/${dealCode}/shipping-documents/${id}/file`,
  acceptance: (dealCode: string) =>
    call<{ dealCode: string; status: string; arrivedAt: string | null; claimWindowEndsAt: string | null;
      canAccept: boolean; canClaim: boolean; claimOpen: boolean; currency: string | null }>(`/deals/${dealCode}/acceptance`),
  acceptGoods: (dealCode: string) => call<unknown>(`/deals/${dealCode}/accept`, { method: "POST" }),
  raiseClaim: (dealCode: string, reason: string, amountMinor: number) =>
    call<BuyerClaim>(`/deals/${dealCode}/claims`, { method: "POST", body: JSON.stringify({ reason, amountMinor }) }),
  claim: (dealCode: string) => call<BuyerClaim>(`/deals/${dealCode}/claim`),
  addClaimEvidence: (dealCode: string, kind: ClaimEvidenceKind, file: File) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return call<BuyerClaim>(`/deals/${dealCode}/claim/evidence`, { method: "POST", body: form });
  },
  claimEvidenceUrl: (dealCode: string, id: string) => `${API_BASE}/deals/${dealCode}/claim/evidence/${id}`,
  acceptClaimOffer: (dealCode: string) => call<BuyerClaim>(`/deals/${dealCode}/claim/accept-offer`, { method: "POST" }),
  rejectClaimOffer: (dealCode: string, note: string) =>
    call<BuyerClaim>(`/deals/${dealCode}/claim/reject-offer`, { method: "POST", body: JSON.stringify({ note }) }),
  withdrawClaim: (dealCode: string) => call<BuyerClaim>(`/deals/${dealCode}/claim/withdraw`, { method: "POST" }),
  ownRating: (dealCode: string) => call<OwnRating>(`/deals/${dealCode}/rating`),
  rateDeal: (dealCode: string, score: number, comment: string | null) =>
    call<OwnRating>(`/deals/${dealCode}/rating`, { method: "PUT", body: JSON.stringify({ score, comment }) }),
  reportApproach: (dealCode: string, description: string) =>
    call<ApproachReport>(`/deals/${dealCode}/approach-reports`, { method: "POST", body: JSON.stringify({ description }) }),
  ownApproachReports: () => call<{ items: ApproachReport[] }>("/me/approach-reports").then((r) => r.items),
  companyRating: (companyCode: string) => call<CompanyRating>(`/companies/${encodeURIComponent(companyCode)}/rating`),
  timeline: (dealCode: string) => call<Timeline>(`/deals/${dealCode}/timeline`),
  listMilestones: (dealCode: string) => call<{ items: Milestone[] }>(`/deals/${dealCode}/milestones`).then((r) => r.items),
  listDocuments: (dealCode: string) => call<{ items: DealDocument[] }>(`/deals/${dealCode}/documents`).then((r) => r.items),
  signDocument: (dealCode: string, id: string, body: { contentSha256: string; signerRole: string; authorityConfirmed: boolean }) =>
    call<DealDocument>(`/deals/${dealCode}/documents/${id}/sign`, { method: "POST", body: JSON.stringify(body) }),
  listSamples: (dealCode: string) => call<{ items: Sample[] }>(`/deals/${dealCode}/samples`).then((r) => r.items),
  requestSample: (dealCode: string) => call<Sample>(`/deals/${dealCode}/samples`, { method: "POST" }),
  dispatchSample: (dealCode: string, id: string, courierRef: string) =>
    call<Sample>(`/deals/${dealCode}/samples/${id}/dispatch`, { method: "POST", body: JSON.stringify({ courierRef }) }),
  reviewSample: (dealCode: string, id: string, verdict: "passed" | "failed", note: string | null) =>
    call<Sample>(`/deals/${dealCode}/samples/${id}/review`, { method: "POST", body: JSON.stringify({ verdict, note }) }),
  sendDealMessage: (dealCode: string, body: string) =>
    call<ChatMessage>(`/deals/${dealCode}/chat`, { method: "POST", body: JSON.stringify({ body }) }),

  listMatched: (offset = 0, limit = 200) =>
    call<{ total: number; items: MatchedRfqRow[] }>(`/matched-rfqs?offset=${offset}&limit=${limit}`, { cache: "no-store" }),
  openMatched: (rfqId: string) => call<RfqSellerView>(`/matched-rfqs/${rfqId}/open`, { method: "POST" }),
  getQuote: (rfqId: string) => call<Quote>(`/matched-rfqs/${rfqId}/quote`),
  saveQuote: (rfqId: string, body: QuoteInput) =>
    call<Quote>(`/matched-rfqs/${rfqId}/quote`, { method: "PUT", body: JSON.stringify(body) }),
};
