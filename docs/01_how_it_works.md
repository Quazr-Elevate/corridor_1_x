# How Cor1x works

This document explains the business: who uses Cor1x, how a trade moves from
a buyer's request to a closed deal, how money and documents flow, and the
rules that keep it safe. For how the code is organised and changed, see
[`07_development_flow.md`](07_development_flow.md). For every table, see
[`04_data_model.md`](04_data_model.md).

Values marked *placeholder* are settings the client, the bank or counsel still
has to confirm. Staff can change them without a code change.

---

## 1. The idea in one picture

```mermaid
flowchart LR
  B["Buyer<br/>(e.g. UAE importer)"] -- "sales contract<br/>pays Corridor One X" --> C(("Corridor One X<br/>counterparty to both"))
  C -- "purchase contract<br/>pays the seller" --> S["Seller<br/>(e.g. Indian mill)"]
  S -. "goods ship under Corridor One X's name" .-> B
```

- **Corridor One X is in the middle of every trade.** It signs a *sales
  contract* with the buyer and a mirrored *purchase contract* with the seller,
  and earns the margin between them.
- **Identities are masked.** Buyer and seller see each other only as company
  codes (such as `IN-00000042`). Real names, contacts and documents stay in an
  encrypted vault that only audited staff can open.
- **Everything goes through the platform:** the chat, the samples, the
  shipping documents and the money. A *leak filter* blocks phone numbers,
  emails, links and company names in anything traders write.

---

## 2. Who uses it

### Traders

A **business** signs up, passes KYB, and then trades as a buyer, a seller or
both. Its people sign in to `/dashboard`.

### Corridor One X staff

Staff sign in to the console at `/admin`. Each staff account has one role,
and each role allows a fixed set of actions (deny by default).

| Role | Does |
|---|---|
| **Super admin** | Everything, including staff accounts and security alerts |
| **Reviewer** | KYB review of businesses and their documents, listing review |
| **Trade desk** | Works RFQs, matches and cost sheets; relays chat and counter-offers; handles samples; works buyer claims |
| **Desk manager** | Trade desk, plus approving margins outside limits, countersigning, lifting suspensions, deciding direct-approach reports |
| **Finance** | Bank statements, the books, asking for payouts and refunds, settling deals |
| **Finance manager** | Finance, plus verifying bank accounts, approving payouts, refunds and releases, approving claim shortfalls |
| **Logistics** | Production, inspection, shipment, arrival and delivery |

Two rules hold throughout:

- **Maker plus two approvers.** The person who asks for money to go out never approves it, and two others must.
- **Every staff action is audited:** who did it, when and why.

---

## 3. Joining: sign-up and KYB

1. **Sign up** with an email code and a password.
2. **Fill the business profile** and upload the KYB documents the company's
   country requires (an Indian company needs different documents from a UAE
   one).
3. **Review.** A reviewer opens each document and approves or rejects it on
   its own. Opening a file or a full number needs a reason and is audited.
   The company is verified only when no document is pending.
4. **Company code.** On verification the business gets its permanent
   company code. From then on that code is all any other trader sees.
5. **Expiry.** A reviewer can set an expiry date on an approved document, and
   the compliance calendar reminds them a week before.

---

## 4. The marketplace

- **Listings:** sellers list products with specifications (moisture, broken grains and so on), photos and certificates. A reviewer approves each listing before it appears in the market.
- **The market:** shows verified listings with the company code and region, never the name or city.
- **Credits:** some actions cost credits, such as posting an RFQ, unlocking an offer or asking for a sample. Credits come from plans or top-ups; *prices are placeholders*.

---

## 5. A deal from start to finish

Every trade is a **deal** with one status. Only the moves below are allowed,
and each move is recorded with who made it and when.

```mermaid
stateDiagram-v2
  [*] --> RFQ_OPEN
  RFQ_OPEN --> QUOTED: offer published
  QUOTED --> NEGOTIATING: buyer chooses the offer
  NEGOTIATING --> LOI_SIGNED: both sign LOIs
  LOI_SIGNED --> NEGOTIATING: LOI lapses
  LOI_SIGNED --> CONTRACTED: both contracts in effect
  CONTRACTED --> ADVANCE_PAID: buyer's first payment cleared
  ADVANCE_PAID --> IN_PRODUCTION: production starts
  IN_PRODUCTION --> INSPECTED: inspection passed
  INSPECTED --> SHIPPED
  SHIPPED --> ARRIVED: discharged at destination
  ARRIVED --> DELIVERED
  DELIVERED --> ACCEPTED: buyer accepts, or the claim window ends
  INSPECTED --> DISPUTED: claim
  SHIPPED --> DISPUTED: claim
  ARRIVED --> DISPUTED: claim
  DELIVERED --> DISPUTED: claim
  DISPUTED --> ACCEPTED: claim settled or withdrawn
  ACCEPTED --> SETTLED: every payment made, books net to zero
  SETTLED --> CLOSED: hourly close job
  RFQ_OPEN --> CANCELLED
  QUOTED --> CANCELLED
  NEGOTIATING --> CANCELLED
  CONTRACTED --> CANCELLED
  ADVANCE_PAID --> CANCELLED
  IN_PRODUCTION --> CANCELLED: failed inspection twice
```

### 5.1 Request to offer (M3)

1. **RFQ.** The buyer posts a request for quotation: product, specification,
   quantity, delivery window, incoterm, payment terms and destination. It
   stays open for a set time (14 days, *placeholder*).
2. **Matching.** The system proposes sellers who pass hard rules (capacity
   across the window, incoterm, certificates, origin) and ranks them. The
   desk confirms the matches. Requests to held countries wait for a sanctions
   check.
3. **Quotes.** Matched sellers quote, and the system works out which of the
   buyer's specifications each quote meets.
4. **Cost sheet.** The desk builds the landed cost (freight, insurance, fees,
   each in its own currency) with stored exchange rates. Old FX rates or
   freight quotes are refused. The buyer's price must keep the margin
   between its floor and ceiling (5 % and 25 %, *placeholders*); anything
   outside needs a desk manager.
5. **Offer.** The buyer sees the offer and unlocks it with credits. An RFQ
   with no quotes expires and its credits are refunded.

### 5.2 Negotiation (M4)

- **Chat through the desk.** Buyer and seller each have their own thread with
  Corridor One X, and the desk relays between them. The leak filter blocks
  contact details. Repeated attempts earn strikes and then a suspension,
  which only a desk manager can lift.
- **Counter-offers.** Either side proposes a price. The desk checks the
  margin, works the price back to the other side, and relays, adjusts or
  rejects it.
- **Samples.** The seller sends a sample to Corridor One X's hub. The hub
  splits it and seals both halves, keeps one half (the *retained* sample),
  and forwards the other to the buyer under Corridor One X's name. Every hop
  is recorded.
- **Term sheet.** The desk issues the agreed terms as a frozen, hashed
  version. Each side accepts that exact version; any change means a new
  version.

### 5.3 Contracts (M4)

1. **LOIs.** Letters of intent are generated from lawyer-approved templates and signed in the app by each side's authorised signer.
2. **Contracts.** A **sales contract** (Corridor One X ⇄ buyer) and a **purchase contract** (seller ⇄ Corridor One X) are generated together.
3. **Mirror check.** A validator confirms the two contracts mirror each other: quality limits, delivery dates, inspection, penalties and claim windows. A pair that doesn't mirror is never sent.
4. **Legal review.** Large deals need legal review before sending.
5. **Signing.** Both sides sign, the desk countersigns, and the deal becomes CONTRACTED.

### 5.4 Money in (M5)

- **Payment milestones.** Each contract's payment terms (advance, letter of
  credit, cash against documents, escrow, open account and so on) become
  scheduled payments for both sides: what the buyer pays Corridor One X, and
  what Corridor One X pays the seller, including a **retention** held until
  acceptance (10 %, *placeholder*).
- **Bank accounts.** Each company adds bank accounts. A finance manager
  verifies them, saying how, and a new account waits out a cooling-off
  period before money can go to it.
- **Statement matching.** Finance imports the bank's CSV statement.
  Payments that name the deal and come from the buyer's verified account
  match themselves; the rest are matched by hand or set aside.
- **Escrow.** On escrow terms, money is released in two stages (after
  shipment, then the retention after acceptance), approved by a finance
  manager and logistics.
- **Merchanting clocks.** For merchanting trade, the completion and outlay
  deadlines are tracked, with alerts before they're missed (the outlay cap is
  4 months, *placeholder*, waiting on the AD bank).

### 5.5 Execution (M5)

1. **Production.** The seller posts ready dates. A date after the contract's latest shipment date flags the shipment as at risk and starts the force-majeure notice clock.
2. **Inspection.** Logistics books the agency from the contract and enters the certificate's results. The system checks each value against the buyer's limits. A pass is confirmed with container, seal and retained-sample seal numbers. One re-inspection is allowed at the seller's cost; a second failure lets the desk cancel the deal.
3. **Shipment.** The booking is always in Corridor One X's name.
   - Each side's commercial invoice and packing list are generated.
   - The bill of lading and insurance are uploaded and checked: shipper and notify party, containers and seals against the inspection, the on-board date, and insurance cover of at least 110 %.
4. **Document release.** The buyer's bill of lading and insurance are released only once the buyer's payment has cleared, with a finance and a logistics approval.
5. **Bank pack.** Finance can download each side's full document set as a zip with a checksum manifest for the bank.
6. **Timeline.** Each party sees where its deal is, and only its own leg.

### 5.6 Paying the seller (M5)

- The seller is paid **only from money the buyer has already paid** up to that point.
- Before a payout can go, the seller's document pack must be complete, and the retention waits for acceptance.
- **An open claim holds every unpaid payout.**
- **Approval:** finance asks, two finance managers approve, and finance records the bank's reference after making the transfer in the bank's portal. That posts the books.

### 5.7 Arrival, acceptance and claims (M5, M6)

1. **Claim window.** Logistics records arrival, which starts the buyer's claim window (from the sales contract, e.g. 30 days), and then delivery.
2. **Accept or claim.** The buyer either **accepts** the goods or **raises a claim** with an amount, photos and a survey report. If the window ends with no claim, the goods count as accepted.
3. **The claims ladder:** raised → under review → with the surveyor → offer → settled. The desk can escalate to arbitration and record the award; the buyer can accept or turn down an offer, or withdraw.
4. **Reserve.** Raising a claim **reserves its amount in the books** at once.
5. **Child claims.** The desk records what Corridor One X will recover from the seller (under the purchase contract) or the insurer.
6. **Settlement limit.** An offer can't exceed what will be recovered unless a finance manager approves the shortfall with a reason; the gap is Corridor One X's cost.
7. **On settlement:**
   - **Refund:** the buyer is refunded through the same maker-plus-two approval, to its verified account.
   - **Seller offset:** the seller's share comes off its unpaid payments, retention first.
   - **Insurer:** money from the insurer is recorded when it arrives.
   - The seller only learns that a claim exists, never the details on the buyer's side.

### 5.8 Settlement, close and after (M5, M6)

- **Settlement** happens only when every payment is made and the buyer receivable, seller payable, escrow and claim reserve all net to zero. If not, the deal stays put and finance gets an alert naming what's left.
- **Close.** The hourly job closes settled deals. It refuses while a claim is open, a refund is unpaid or the books don't net, and tells finance once.
- **Ratings.** After close, each side rates the other company from 1 to 5 with an optional comment, and can change it for 30 days. A company's average shows beside its code only once it has three locked ratings, so no score traces back to one deal.
- **Retained sample.** Once the deal has ended with no claim open, the desk records that the hub's sealed half was returned or destroyed.

---

## 6. Keeping trade on the platform (M6)

- **Pair watch.** If a buyer and seller traded here and then go quiet past
  the reorder cycle (90 days, *placeholder*), they appear in the desk's queue
  to follow up. Nothing happens to either company automatically.
- **Reporting a direct approach.** A trader can report, from the deal page,
  that the other side asked to trade off the platform. Only the desk reads it.
  If a desk manager confirms it, the reporter gets credits (5,
  *placeholder*). The other company is **flagged**: its future deals must use
  escrow or a letter of credit on its side until a desk manager lifts the flag.

---

## 7. The books

The **trade ledger** is double-entry, in integer minor units (paise, fils,
cents), per deal and per side.

- **Insert only.** No posting is ever edited or deleted, and the database itself enforces this. A mistake is corrected by a reversal.
- **Idempotent.** Every posting has a key, so a retried request never posts twice.
- **Balanced.** Every posting nets to zero per currency. On Postgres, the database refuses an unbalanced transaction at commit.
- **Accounts:** bank, buyer receivable, buyer escrow, seller payable, retention, Corridor One X margin, FX gain/loss, fees, and the claim reserve.

| Event | Posting |
|---|---|
| Contracts take effect | Buyer owes the sales value; Corridor One X owes the seller the purchase value |
| Buyer pays (matched on the statement) | Bank up, buyer receivable down |
| Seller paid | Seller payable down, bank down |
| Claim raised | Margin reserved into the claim reserve |
| Claim settled | Reserve released; refund owed to the buyer; seller offset taken from what it is owed |
| Refund paid / insurer pays | Bank down / bank up |

---

## 8. What runs on its own

The hourly job (`backend/scripts/expire_rfqs.py`) owns RFQ expiry. Reading a queue, opening a match or saving a quotation never runs the expiry job. If a run is late, overdue requests without an offer still appear expired and cannot be worked. Check the job if eligible credit refunds are delayed.

| Job | What it does |
|---|---|
| RFQ and offer expiry | Closes expired requests and offers, refunds unused credits, and reminds buyers of offers ending tomorrow |
| Plan credits | Writes off the credits of plans that have ended |
| Documents | Lapses LOIs and contracts not signed in time |
| Merchanting clocks | Warns before deadlines and records defaults |
| Force-majeure notices | Records a missed notice from the seller |
| Acceptance | Accepts delivered goods whose claim window has ended |
| Close | Closes settled deals that have nothing open |
| Pair watch | Flags pairs gone quiet past the reorder cycle |
| Compliance calendar | Keeps obligations in step with their sources and marks what is due within 7 days |
| Security log | Raises unusual-activity alerts, purges past 180 days, archives yesterday |
| Data retention (once a day) | Removes closed accounts' branding and photos, KYB after the retention period (5 years, *placeholder*), and stray files |

---

## 9. The compliance calendar (M6)

The Tower home in the console shows what is overdue or due within 7 days,
each item with the role that owns it:

- **Generated automatically:** each running merchanting deadline (finance), each KYB document about to lapse (reviewer), and a yearly sanctions re-screen of every verified company (reviewer).
- **Added by staff:** licence renewals, bank reports and anything else.
- **Repeating items** get their next date when marked done.

---

## 10. Safety rules that apply everywhere

| Rule | Where it shows |
|---|---|
| **Identities are masked** | Traders see only company codes. No response to a trader carries a name, address or contact; a test checks every route |
| **404, not 403, for strangers** | Asking about someone else's deal, claim or file looks the same as asking about one that doesn't exist |
| **Sensitive values are encrypted** | KYB numbers and bank details are encrypted at rest, masked in lists, and revealed only through a separate, rate-limited, audited call with a reason |
| **Money never moves on one person's say-so** | Payouts, refunds, escrow and document releases all need approvers other than the person who asked |
| **State changes are actions, not edits** | A client can never set a status, an owner or an internal price; each change goes through a rule-checked move that is recorded |
| **The database is the last line** | Checks, unique indexes and triggers enforce the rules even if the application has a bug |
| **Everything leaves a trail** | Deal events, staff audit log, security log (kept 180 days for CERT-In), retention run log |
| **Data is kept only as long as needed** | KYB is kept for the retention period after an account closes, then deleted; stray files are cleared daily |

---

## 11. Glossary

| Term | Meaning |
|---|---|
| **AD bank** | Authorised Dealer bank: the Indian bank that handles the foreign-exchange side of the trade |
| **B/L** | Bill of lading: the shipping document that gives title to the goods |
| **Company code** | A trader's public identity on the platform, e.g. `IN-00000042` |
| **Cost sheet** | The desk's working of the landed cost and the margin behind an offer |
| **Incoterm** | Who pays for and carries risk on which part of the journey (FOB, CIF …) |
| **KYB** | Know your business: the company's verification documents |
| **LC** | Letter of credit: the buyer's bank promises payment against documents |
| **Leak filter** | The check that blocks contact details and company names in trader text |
| **LOI** | Letter of intent, signed before the contracts |
| **Merchanting trade** | Corridor One X buys from one country and sells to another; Indian rules set deadlines for completing it |
| **Minor units** | Money stored as whole paise, fils or cents, never as fractions |
| **Retention** | The part of the seller's price held back until the buyer accepts the goods |
| **RFQ** | Request for quotation |
