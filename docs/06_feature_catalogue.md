# Corridor One X — Feature catalogue

**Living document.** Every feature is added here when it is built, in plain
language for Corridor One X (the customer). At hand-over it becomes the
customer's *Platform features & security* document (exported to PDF).

Last updated: 27 December 2026 · Status key: ✅ built and tested · 🔜 planned (phase noted)

---

## 1. Traders (buyers and sellers)

### 1.1 Sign-up
- ✅ Register in light or dark mode. Enter your name, company name, country of registration and work email. Correcting the email keeps your other details.
- ✅ Paste or autofill the six-digit code, then create and confirm a password. The business profile loads while the account confirmation appears.
- ✅ **Work email proof**: a 6-digit code is emailed (valid 10 minutes, 5 tries, one use). Free-mail and disposable addresses are refused.
- ✅ The account is created only after the code is confirmed; acceptance of the Terms and Privacy Policy is recorded with date and version. The original portal uses 29 August 2026 and the redesigned portal uses 27 December 2026. Existing records stay unchanged.
- The Terms and Privacy Policy explain public listing visibility, company codes, message screening, staff access and how wallet credits work. Legal review is pending under CX-006.
- ✅ The verification team checks for duplicate company names during business review.
- ✅ A **quick tour** after sign-up (can be skipped).

### 1.2 Signing in and account security
- ✅ **Help during sign-in, registration and password recovery** opens in the left pane on laptops and in a bottom sheet on phones. Closing it keeps your place and what you typed.
- ✅ Email + password sign-in with a generic error (it never reveals whether an email has an account).
- ✅ Choose a light or dark appearance and show or hide the password. After sign-in, a brief confirmation appears while the requested page loads.
- ✅ **Up to five active sessions.** Signing in on a sixth device ends the oldest active session.
- ✅ Automatic sign-out after **12 hours without activity**, and after **7 days** in any case.
- ✅ **Lockout**: 5 wrong passwords → locked 15 minutes; again → 30 minutes; a third time → locked until Corridor support unlocks it.
- ✅ **Forgot password** works in both themes. Request a six-digit code by email, then enter it with your new password. You can correct the email address or request another code after one minute. A successful reset signs you out on every device and returns you to sign-in.
- ✅ **Security & access** shows signed-in devices, network prefixes and recent activity. Traders can sign out here, on another device or everywhere. Changing the password requires the current password and ends other sessions.
- ✅ **Preferences** saves Daybreak or Night Passage in this browser and the display currency on the account. Listings and filters use that currency. Trades keep their agreed currency.
- ✅ **Account closure** supports the DPDP right to erasure. It explains which personal details are erased and which business records must be retained. Hold to confirm permanent closure and sign out everywhere or release early to cancel.
- 🔜 Two-factor authentication with an authenticator app (Phase B, before launch).

### 1.3 Business profile & KYB (verification)
- ✅ **Verification checklist** in Daybreak and Night Passage. Open the banner progress on mobile or use the laptop checklist to go straight to missing details. Verified businesses can copy their company code. Rejected businesses can open the review note and correct an individual document.
- ✅ **Business profile** holds the company name, logo, banner, registered address and country. Only countries open for onboarding are available.
- ✅ **Account & Passport** lets the trader edit contact details, business operations, web links, trading preferences, target markets and an introduction. The digital Passport shows the verification status and a verified trader can copy their company code.
- ✅ **Buyer view** flips the Passport to show the public seller identity and a published listing from the catalogue. Drafts and private account information stay out of this preview.
- ✅ **Documents per country** — the list (e.g. GSTIN, PAN, IEC, FSSAI for India) is set by Corridor admins; each row specifies **a number, a file, both, or either**; "Other" documents can be added.
- ✅ Format checks on numbers; duplicates across businesses refused where a number must be unique.
- ✅ **Sensitive numbers are encrypted** and shown masked (last 4 characters); the owner can reveal the full number on purpose.
- ✅ Aadhaar is never accepted.
- ✅ Files: PDF / JPG / PNG / WEBP, checked by content (not by name), size-limited; previewed in the app.
- ✅ **Submit for review** once all required items are present; the app shows what's missing.
- ✅ After a rejection the trader sees the reason and **exactly which items were flagged**; flagged items must be replaced before resubmitting.
- ✅ A verified business goes back to review automatically if its KYB details change (company name, address, city, country, required documents).
- ✅ **Verified badge** on the dashboard and in the market; email when approved or rejected.

### 1.4 Products & market
- ✅ **My Listings** lets sellers search, filter and page their own inventory. Needs attention groups drafts, rejected listings and edits, paused products and expired prices. Compare pending changes with approved values or hold to discard them.
- ✅ **Create & Edit Listing** guides sellers through product details, category specifications, supply and pricing, files and review. Open the buyer preview to check the cover and commercial terms. Save the initial draft explicitly. Valid edits to an existing draft save automatically. Published changes have a separate comparison and confirmation.
- ✅ Product listings: name, category, grade, variety, HS code, origin country and state, packaging, quantity, unit, minimum order (MOQ), monthly capacity, lead time, a **price range** with currency and validity date, accepted incoterms, port of loading, description, 1–5 photos.
- Certificate uploads and replacements show the instructions for that document type. The business profile checks document number formats when configured, before requesting confirmation. The server enforces the final checks.
- ✅ **Listing review (M1):** a listing starts as a draft, is submitted once the checklist is met and the business is verified, and reaches the market only when a reviewer approves it. The seller sees the reviewer's reason on a rejection, and can withdraw, pause, resume or delete a listing.
- ✅ **Editing a published listing (M1):** price validity, quantity and MOQ update immediately. A change of more than 20% from the approved price to either bound, a currency change or an edit to product details goes to review. Buyers continue to see the approved version during review.
- ✅ **Specifications (M1):** each category has a template of specification rows (Rice, Spices and Pulses to start); the seller states a value, whether it is a minimum, maximum or exact, and optionally the test method.
- ✅ **Listing documents (M1):** certificate of analysis, quality test report and product certificate; internal until a reviewer approves one for download by verified buyers. Every download is logged.
- ✅ **Prices** are available to verified businesses and the listing owner. A restricted price is marked “Verified only”. A visible but unpriced lot is marked “On request”. Only verified businesses can filter by price.
- Each lot has an **L- reference** separate from the supplier code. The filter panel shows category and origin counts. Verified buyers see an indicative market range when conversion rates are available. Guests can register from the lot and return after the business profile step.
- ✅ Public **market** with search, category, variety, origin, price range and quantity filters. The quantity filter checks the seller’s minimum in the lot’s own unit. Listed stock appears separately.
- A buyer can save a draft below a listing’s minimum order. Submission checks the current minimum across MT, kg and quintals before using a free request or charging credits (CX-216).
- ✅ Inspect photos, specifications and approved certificate names. Compare two lots side by side. Signed-in traders can review a quantity and create an editable RFQ draft for another business’s lot. The buyer submits separately after verification.
- ✅ **Display currency** (INR / AED / USD) with indicative conversion from daily exchange rates.
- ✅ Seller identity is **masked** in the market: a company code such as `IN-482913`, the state and the verified badge. Never the name, the city or a contact.
- ✅ **Company code (M2):** each business gets its code when it is first verified and keeps it for life.
- ✅ **Listing text is checked (M2):** a phone number, email, web address or messaging handle in a listing is refused with a message saying what to remove. Text that only looks doubtful is saved and flagged to the reviewer.
- ⛔ **Contact reveal is retired (M2).** Corridor One X is the counterparty for both sides, so a buyer is no longer handed the seller's name and email.

### 1.5 Credits (M2)
- ✅ **Credit Wallet:** one company balance across Buying and Selling. Separate plan credits from non-expiring credits, check costs and free requests, hide the balance, filter activity and open transaction details. The wallet fits on mobile and laptop in Daybreak and Night Passage.
- ✅ **Free RFQs:** ten per verified company, tied to its registration number.
- ✅ **Plans and top-ups:** verified businesses can review a purchase before continuing to Razorpay when checkout is enabled. The wallet checks for the confirmed purchase before showing success. Traders can return to their original matched request without opening it automatically. Plan credits are spent first and expire at the end of the plan. Top-up credits never expire. Plan benefits continue through the grace period.
- ⏳ Prices shown are placeholders until the client sets them. The tax invoice document is not built: it needs the company's GST details.

### 1.6 Requests for quotation (M3)
- ✅ **Buyer requests** brings drafts, open requests and trades together. Search by product, destination or deal code. Continue on a phone or laptop in Daybreak or Night Passage.
- ✅ **Create RFQ** guides buyers through product, quality, quantity, delivery, terms and review. Save a draft, correct missing limits, check the seller preview and hold to submit at the current credit price.
- ✅ **Draft a request** from a listing or for the open market: product, grade, specification limits, quantity, packaging, certificates needed, incoterms, payment terms, delivery country, port and window, a target price and notes. A draft is free and can be written before verification.
- ✅ **Submit** once verified. It takes one of the ten free requests, or credits. The request shows what is still missing before it can be sent. For a listing, meet the current minimum quantity. A smaller request stays in drafts and costs nothing. Submitting the same draft from two devices creates only one deal.
- ✅ **During re-verification** you can revisit requests and prices you already paid to open. Wait for approval before paying to open a new match, sending or revising a quote, unlocking a new price or choosing an offer.
- ✅ **Preview** exactly what a seller will read. The target price and the buyer's name are never shown to a seller.
- ✅ **Matched requests** for sellers: the desk sends a request only to sellers whose listing meets it. Preview the quantity, destination, delivery date and time left for free. Check the credit cost before holding to open. Reopen for free, prepare a quotation, review sent quotes or check missed requests from the last 30 days.
- ✅ A request the desk refuses, or that no seller fits, is **refunded** automatically.
- ✅ **RFQ expiry.** When the deadline passes without a published offer, the request leaves the working queues. Viewing an RFQ list does not cancel deals or issue refunds. When the expiry job runs, it closes the deal and returns the credit or free request if no seller quoted. Automatic scheduling is pending on Railway.
- ✅ **Seller quotations.** Price a full or partial quantity in the requested unit. Compare required quality values, choose shipping and payment terms, then review the total and hold to submit. A seller can revise their single quotation until Corridor One X starts pricing it.
- ✅ **Offers (buyers):** each offer shows the seller's code, lead time, incoterm and specifications met for free. Unlocking shows the price and terms and costs credits once. The buyer never sees what the seller quoted.

### 1.7 Negotiation (M4)
- Request rows show the destination country alongside quantity and reference. In buyer and seller chat, Enter adds a line. Use Ctrl or Command + Enter to send, or use the send button.
- ✅ **Buyer workspace** opens the relevant section for the deal stage. Jump between offers, request details, chat, counters, samples, terms, signing, tracking, files, payments, acceptance, claims, rating and private reporting. Long records and documents use pages. A buyer reviews the current document before confirming authority to sign.
- ✅ Sellers can open Trade from their quotation to compare prices and totals, message the buyer through the desk and review each offer. They can send a counter, accept or decline. The trade menu opens samples, documents, payments and other trade tools.
- ✅ **Choose an offer:** the buyer goes ahead with one unlocked offer. Negotiation opens with that seller; the other sellers are told their quote wasn't taken.
- ✅ **Chat through Corridor One X:** each side writes to Corridor One X in its own thread. A clean message reaches the other side under the sender's company code. One that may name a company waits for Corridor One X; one with a phone number, email or link is refused.
- ✅ **Three refused messages in 90 days suspend the company** from writing, quoting and requesting. Reading stays open. Only a desk manager can lift it.
- ✅ **Counter-offers:** either side proposes a new price in its own currency. Corridor One X checks it, then the other side sees what it means in their currency and accepts or declines. Neither side sees the other's price.
- ✅ **Samples:** the buyer asks for a sample (paid in credits). The seller sends it to Corridor One X's hub, which splits it, seals both halves, keeps one for disputes and sends the other to the buyer under its own name. The buyer records whether it passed. Each side sees only its own courier leg.
- ✅ **Term sheet:** Corridor One X drafts the terms (product, quality, quantity, price, payment, incoterm, ports, delivery window). Each side reads its own price and accepts the exact version it read, or says what needs to change. When both accept, the version is agreed and can never change; new terms mean a new version, which replaces it once both accept.
- ✅ **Seller review:** Open Review term sheet from the trade menu. Compare the proposed version with agreed terms, review product and shipping details, and open earlier versions in History. Hold to accept or explain why you decline.
- ✅ **Letters of intent:** once the term sheet is agreed, each side receives its own letter of intent with Corridor One X, naming only itself, at its own price. It is read and signed in the app: the signer confirms they may sign for their company. Corridor One X countersigns. If both letters aren't signed within five business days, both lapse and new ones can be issued.
- ✅ **Seller letter review** lets sellers open Letter of intent in the trade menu. Page through the issued letter, enlarge the text and check the amount and deadline. Enter your role, confirm authority and hold to sign. History keeps earlier letters available and shows both signature times.
- ✅ **Contracts:** after both letters are signed, the buyer receives a sales contract and the seller a purchase contract, each with Corridor One X. They are signed the same way. Both take effect at the same moment, when Corridor One X signs the second; the deal is then contracted. Contracts not signed within five business days of the letters lapse with them.
- ✅ **Seller purchase contract review** opens from the trade menu or Trade tools. Follow the review progress or jump from a penalty, claim window or quantity tolerance to its clause. Once you’ve visited every page, confirm your role and authority and hold to sign. Check the signature record to see when the contract takes effect. History retains earlier copies and void reasons.
- ✅ **Payment schedule:** when the contracts take effect, each side sees its own payments: the buyer what it pays Corridor One X and when, the seller what Corridor One X pays it, with a 10 % retention held until the buyer accepts the goods. Eight payment terms: advance, advance and balance against documents, cash against documents, letter of credit at sight, usance letter of credit, documents against acceptance, open account, escrow.
- ✅ **Bank accounts** lets a verified company add or replace an account per currency in Settings. The number is stored encrypted and shown masked. Review the details before submitting. Corridor One X verifies each new account before payment. Rejection reasons and replaced accounts remain available for review.
- ✅ **Production updates (seller)** — Open shipment readiness from the purchase contract or trade tools. Compare the planned ready date with the shipment deadline, review the note and send it. Check the journey and update history. A late estimate flags risk. If an event outside your control caused the delay, review and hold to file a force majeure notice. A later estimate keeps the original notice deadline. Late filing preserves any recorded missed deadline.
- ✅ **Seller shipment tracking** — Open a shipment from Seller Home, negotiations, readiness or trade tools. Check the next step, estimated arrival, confirmed milestones and payment schedule. Switch between the illustrative route and vessel in transit. Review and download your issued invoice, packing list and any shipping files released to you. The shipment remains in transit if the estimate passes without confirmed arrival.
- ✅ **Seller payment schedule** — Open the next payment from Home or review a trade from its contract, shipping summary or tools. Select an instalment to see its share, condition and recorded status. Check the saved account for its currency in Settings. The schedule shows contract amounts before claim deductions. Your bank confirms receipt.
- ✅ **Seller disputes and claims** — Check a trade’s status, see which payouts are on hold and review your purchase contract and shipping files. The gauge shows original scheduled amounts. A hold pauses unpaid payouts without confirming a deduction. Corridor One X contacts the seller if it needs more information.
- ✅ **Shipping documents (buyer and seller):** each side sees and downloads its own invoice and packing list once logistics has them; the buyer gets its bill of lading and insurance certificate once its payment has cleared and Corridor One X releases them; never the other side's.
- ✅ **Deal timeline (buyer and seller):** where the deal is from contract to close, when each step was reached, your own next step, and once shipped the vessel, ETA and your own bill of lading number; never the other side's.
- ✅ **Accept or claim (buyer):** once the goods arrive, accept them or raise a claim before the window closes (the contract's claim period, from arrival). A claim puts payments to the seller on hold until Corridor One X settles it; with no claim, the goods count as accepted when the window ends.
- ✅ **Payments received:** a buyer's payment is marked received when it reaches Corridor One X's bank from the buyer's verified account for the exact amount due.
- ⏳ The retention (10 %) and the four-month outlay cap are placeholders until the client and the bank confirm them.
- ⏳ The letter and contract texts are drafts until a trade lawyer approves them; nothing is sent for signature before then.
- ✅ Sellers can open pending sample requests from Home, copy the hub address, review their courier reference and hold to confirm dispatch. Sample history shows the hub handoff, their own tracking reference and the buyer’s feedback.
- ⏳ The sample fee is a placeholder (5 credits) until it is set from a courier quote.

### 1.8 Seller Home
- ✅ Companies that buy and sell start on Selling. Buying opens in a separate tab and leaves the seller's work in place.
- ✅ See your business banner, verification progress, sales, active trades, unanswered requests and next payment. Sales use the seller's effective contracts and stay separate by currency.
- ✅ Open a list of new matches, quotations to prepare, sample requests, negotiations, fulfilment work or listings needing review. Check the credit charge before opening a new match.
- ✅ Compare the last seven days, thirty days or twelve months. See RFQs due in the next 24 hours and those missed in the selected period. Open either list directly from the chart.
- ✅ Check the ports and expected arrival of a shipment. The route illustrates the share of scheduled travel time elapsed. The bell lists current account and trade updates.

### 1.9 Buyer Home

- Buyers can draft an RFQ, review their decision queue and compare offers by masked seller code, lead time and available price. The request page handles unlocking and choosing an offer.
- See the next open payment and incoming shipments. The vessel animation illustrates transit. The progress bar shows time elapsed between shipment and the expected arrival.
- Compare effective contract values over thirty days or six months. Each currency has its own totals. Open Insights on a phone for both charts and shipments.

---

## 2. Corridor operations (admin console — "Control Tower")

The dashboard shows the queues available to the signed-in operator. Reviewers can move between a record, its documents and the decision. Trade staff can filter RFQs and check the buyer code, quantity and match counts before opening a request. Finance staff can open the related queue from each workload total.

Settings includes credit prices and plans, trade controls, country document checks and links, required certificates by listing category and staff management. The desk can read trade controls. Changes require the corresponding management permission. Placeholder prices remain labelled until a staff member explicitly sets them. Security staff can inspect retention runs from the overview.

### 2.1 Admin accounts and roles
- Staff can switch between Daybreak and Night Passage on the bridge display, replace a temporary password at first sign-in or sign out to use another account.
- ✅ **Named admin accounts** — no shared password.
- ✅ The staff editor supports all seven roles. Super admins can choose Reviewer, Trade desk, Desk manager, Finance, Finance manager, Logistics or Super admin for another staff member. Role changes show the old and new role before confirmation.
- ✅ Super admins create admins; a **temporary password** is shown once and must be changed (12+ characters) at first sign-in.
- ✅ Super admins can change roles, disable / enable, reset passwords, unlock and sign out other admins; at least one active super admin is always kept, and nobody can demote or disable themselves.
- ✅ Admin sessions: **one device**, end after **30 minutes idle** or **8 hours**; same lockout rules as traders.
- ✅ **Network restriction** setting (admin access only from listed IPs) — built, switched off during testing.
- 🔜 Two-factor authentication for admins (Phase B, before launch).

### 2.2 Reviews (KYB)
- Staff with review access can search, sort and filter pending submissions and document updates. Select a case to preview its queue details, then choose Open review to access the account.
- Daybreak and Night Passage use the staff sign-in preference. A sidebar on laptops and dock on phones group destinations by staff permissions.
- ✅ **One combined review** of the business profile and its documents.
- ✅ Approve → business verified and its required documents approved.
- ✅ Reject → the reviewer must tick the failed items and give a reason; the trader is emailed.
- ✅ Revoke a verified badge; reopen a review.
- ✅ Full numbers and files open only on deliberate action, **rate-limited and logged** (who viewed what, when).
- The console asks for a reason for each business and reuses it for protected details during that visit.

### 2.3 Directory and support
- ✅ Directory of all accounts with search and status filters; account detail with profile, documents, onboarding timeline.
- ✅ Edit business details (audited).
- ✅ **Sign-in & security** card per trader: lock state, signed-in device; super admins can **unlock** an account and **sign out** its device.
- ✅ **Identity access is logged (M2):** opening an account or a listing under review records who looked at which company. A super admin can turn a company code back into a name by giving a reason. Unusual volume is flagged in the audit trail.

### 2.3a Listing review (M1)
- ✅ Queue of new submissions and edits to published listings; the reviewer sees the listing, the seller behind it, and for an edit the published value next to the proposed one.
- ✅ Approve (publish, or apply the edit), reject with a reason, or take a published listing down. Every decision is in the audit trail.
- ✅ Mark each listing document internal or downloadable.
- ✅ Listing templates: specification rows and document types per category, required or optional, retired but never deleted.
- ✅ Opening a KYB file or revealing a full KYB number asks for a reason once per business; the reason is stored with the audit entry.

### 2.4 Countries and document types
- ✅ Super admins **open a country together with its required documents** (name, flag, dial code, currency, address labels, postcode format).
- ✅ Pause / reopen a country for new businesses; add, edit, hide documents; mark required or optional.
- ✅ Reviewers can view the lists but not change them.

### 2.5 Dashboard
- ✅ Live counts (sign-ups, businesses by status, products, pending reviews), sign-up timeline, businesses stuck in onboarding, India ⇄ UAE corridor view.

### 2.6 Audit trail
- ✅ Every admin decision and edit is recorded (admin, action, target, reason, time).
- ✅ Every sign-in, failure, lockout, logout and password event is recorded (network shortened, never the full IP).
- 🔜 Tamper-evident (hash-chained, insert-only) audit log (Phase B).

---

## 3. Data protection & security (summary for the customer)

| Area | What the platform does |
|---|---|
| Passwords | Stored only as slow salted hashes (bcrypt); never visible to anyone |
| KYB numbers | Encrypted (AES-256-GCM) with keys kept outside the database; masked by default |
| Access between businesses | A business can never see or change another business's documents (tested) |
| Sessions | Server-side, revocable instantly; traders on up to five devices (each can be signed out from Settings), admins on one; idle and absolute timeouts |
| Brute force | Lockout after repeated wrong passwords; rate limits on sign-in, sign-up and reset |
| Web protections | Cross-site request blocking, strict CORS, security headers, no caching of personal data, Secure cookies on HTTPS |
| Logs | No passwords, numbers or document contents in logs; who-did-what recorded |
| Privacy (DPDP / UAE PDPL) | Consent recorded; access, correction and erasure built in; Aadhaar never collected |
| Testing | 238 automated tests, including security and cross-business access tests |

Planned before launch (Phase B): two-factor authentication, private encrypted file storage with malware scanning, shared rate limiting, key management service, web application firewall, central log retention (180 days, CERT-In), database hardening and backups, dependency upgrades. Full detail: `docs/05_security_review.md`.

---

### 2.7 Trade desk (M3)
- ✅ **Request queue:** new requests with the sellers the rules propose and why. The desk adds or removes sellers, confirms, rejects with a reason, or closes a request as unmatched.
- ✅ **Hard rules:** same category, monthly capacity covers the quantity, required specifications within the buyer's limits, lead time inside the delivery window. The desk cannot add a seller who fails one.
- ✅ **Roles:** trade desk and desk manager. They see company codes, never names.
- ✅ **Ranked proposals:** among the sellers that pass every rule, the best ten are proposed, ranked out of 100 on optional specifications met, price against the buyer's target, and how often the seller quotes when sent a request. The desk sees the score and why.
- ✅ **Cost sheet:** the desk adds freight, insurance, inspection and other costs to a quote (each in rupees, dirhams or dollars, converted once at the stored rate), converts once at a stored rate with a buffer, and sets the margin. A freight figure older than seven days is refused. A margin under the floor needs a desk manager other than the author.
- ✅ **Publish the offer:** the buyer gets the selling price; the deal moves to Quoted. The offer ends at least two days before the quote behind it.
- ✅ **Held countries** and the desk's settings (how long a request stays open and others), set by a super admin.

### 2.8 Negotiation desk (M4)
- ✅ **Held messages:** release or reject, with a reason the sender reads. The desk reads both threads of a deal and can write into either.
- ✅ **Counter-offers:** each shows what it means for the other side and the margin left. Pass it on at the sheet's margin or another; outside the floor or ceiling only a desk manager may.
- ✅ **Samples in progress:** record arrival at the hub, the two seal numbers, the forward courier and delivery. A sample can't be forwarded before both halves are sealed.
- ✅ **Term sheet:** draft a version (the first starts from the chosen offer at the last accepted counter's prices), edit it, and issue it to both sides. Issuing fixes the text. A margin outside the limits needs a desk manager. A version can be withdrawn until it is agreed.

- ✅ **Contracts (desk):** set each contract's own terms (quantity tolerance, shipment window, inspection, penalties, claim window, law, seat, force majeure). The two contracts are refused, naming the term, unless every promise to the buyer is backed by the seller: penalties are compared as amounts of money, not percentages. Contracts above a set value need the lawyer who reviewed them recorded first.
- ✅ **Letters of intent (desk):** issue both letters from the agreed term sheet (refused if they would disagree, or would show the other side's identity), countersign as Corridor One X (desk manager), void with a reason. Templates are listed with their approval; a super admin records the lawyer's approval of each version.

### 2.9 Finance (M5)
- ✅ **Bank accounts:** verify or reject a company's account, saying how it was checked; see the full number only with a recorded reason.
- ✅ **Bank statements:** describe each bank's CSV export once, then import statements. Payments that name the deal and match a payment due from the buyer's verified account are matched automatically; the rest wait for finance to match by hand, under the same rules, or set aside with a reason.
- ✅ **Escrow releases:** on escrow terms, finance asks for release 1 once the goods have shipped and release 2 (the retention share) once the buyer has accepted them; each needs a finance manager and logistics, two different people, neither the one who asked.
- ✅ **Merchanting deadlines:** each deal's completion deadline and the outlay recovery deadline, nearest first; finance is alerted a month ahead, when a deadline is missed, and at the second default in twelve months.
- ✅ **Security alerts:** the Tower home shows unusual activity in the last hour (failed sign-ins, refused requests, sensitive values opened, downloads) to the super admin, who marks each as looked into; each is also emailed to the operations address.
- ✅ **Execution (logistics):** open a deal by code to see the seller's ready dates and any shipment at risk; confirm production has started once the buyer's advance is in. Deals on terms with nothing to pay before production move straight on.
- ✅ **Inspection (logistics):** book the contract's agency at least 7 days before the ready date; upload the certificate and enter its values, and the system marks each against the buyer's limits; confirm a pass with the container, seal and retained-sample seal numbers. One re-inspection at the seller's cost; after a second failure the desk can cancel the deal.
- ✅ **Shipment (logistics):** record the booking (always in Corridor One X's name), generate each side's invoice and packing list, upload the bill of lading and insurance with their details; the system checks shipper and notify party, containers and seals against the inspection, the on-board date and cover of at least 110 %; mark shipped once everything passes.
- ✅ **Bank document packs (finance):** check whether each side's documents are all in and passing, and download a side's pack (documents, inspection certificate and a SHA-256 manifest) as a zip for the AD bank, with a recorded reason. Seller payouts (S12) refuse an incomplete pack.
- ✅ **Document releases (finance, logistics):** release the buyer's bill of lading and insurance once its payment has cleared. Finance asks; a finance manager and logistics approve, two different people, never the one who asked.
- ✅ **Seller payouts (finance):** each seller payment shows what stops it (buyer not paid up to that point, documents incomplete, account cooling off, an open claim); finance asks, two finance managers approve (never the one who asked), and finance records the bank's reference once the transfer is made, which updates the books.
- ✅ **Arrival to close (logistics, desk, finance):** logistics records arrival and delivery; finance settles an accepted deal only when every payment is made and the books net (otherwise an alert says what's left), then closes it.
- ✅ **Finance console:** the Finance page opens on what is waiting (payments to match, payouts to approve or record, document and escrow releases, alerts), the payouts that can go now with one click to ask for them, accepted deals to settle with what still blocks each, and any deal's books.
- ✅ **Desk timeline:** the deal's steps with both bills of lading and the next internal step, on the Execution page.
- ✅ **The books:** each deal's buyer and seller sides in one view, balanced per currency.

### 2.10 Claims (M6)
- ✅ **Raising a claim (buyer):** within the claim window, say what is wrong and the amount; payments to the seller wait. Add photos, a survey report or other files (PDF, JPG, PNG, WEBP up to 10 MB), see where the claim is, accept or turn down Corridor One X's offer, or withdraw the claim. Once settled, see the refund's progress to the verified bank account.
- ✅ **Working a claim (desk):** on the Execution page, move it to review, to a surveyor, or to arbitration; add what will be recovered from the seller or the insurer; make an offer (no more than will be recovered) or record the arbitration award. Files the desk adds aren't shown to the buyer.
- ✅ **Shortfall approval (finance manager):** let a claim settle above what will be recovered, with a reason; the gap is Corridor One X's cost.
- ✅ **Seller offset:** on settlement, the seller's share comes off its unpaid payments, retention first; payouts show the reduced amount.
- ✅ **Claim refunds (finance):** ask for the refund of a settled claim; two finance managers approve, never the one who asked; record the bank's reference once sent. Finance records an insurer's payment with its bank reference.
- ✅ **Closing deals:** settled deals close by themselves every hour once nothing is left open (a claim, a refund, a payment or a ledger balance); otherwise finance gets one alert saying what is left.
- ✅ **Seller trade review (CX-211)** brings the trade summary, private rating and direct-approach reporting together. Sellers can open a closed trade from its submitted quotation, check their rating deadline and follow their own reports. Reporting is also available while trading.
- ✅ **Ratings (traders):** after a deal closes, each side rates the other company 1 to 5 with an optional comment and can change it for 30 days. A company's average shows beside its code once it has three locked ratings; nobody sees what was written about them on a single deal.
- ✅ **Retained samples (desk):** once a deal has closed or been cancelled with no claim open, the desk marks the hub's sealed half returned to the seller or destroyed, saying how.
- ✅ **Reporting a direct approach (traders):** on a deal page, tell Corridor One X the other side asked to trade outside the platform; only the desk reads it. A confirmed report earns credits (5, to be confirmed by the client).
- ✅ **Pairs gone quiet (desk):** buyers and sellers who traded here and haven't since, past the reorder cycle (90 days, to be confirmed), listed for the desk to follow up and record what it did.
- ✅ **Direct-approach decisions (desk manager):** confirm a report (the reporter is credited; the other company must use escrow or a letter of credit on its future deals) or reject it; lift a company's flag with a reason.
- ✅ **Compliance calendar (Tower):** what is overdue or due within 7 days, with its owner: merchanting deadlines, KYB documents about to lapse (reviewers set the expiry date when approving), yearly sanctions re-screens, and licence renewals or bank reports staff add. Repeating items roll on when marked done.
- ✅ **Data retention:** when a company closes its account, its KYB documents are kept for the retention period (5 years after closure, to be confirmed with counsel) and then deleted; its logo, banner and product photos are removed straight away; files no longer linked to anything are cleared daily. The super admin can see each clean-up run and what it removed.

## Change log

| Date | Added |
|---|---|
| 18 Dec 2026 | Seller Home in Daybreak and Night Passage (CX-193). |
| Dec 2026 (M6, sprint S13) | Claims ladder with evidence, child claims, shortfall approval, seller offset and refunds; closing deals, ratings, retained sample release; direct-approach reports, pair watch, compliance calendar; data retention clean-up |
| Nov 2026 (M4, sprint S8) | Choosing an offer, chat through the desk with the leak filter and suspension, counter-offers, sample chain of custody, versioned term sheet |
| 31 Oct 2026 | Catalogue started. Phase A security: named admins and roles, one-device sessions, timeouts, lockout with support unlock, forgot password, sign-in activity, admin accounts page, security headers |
| Nov 2026 (M1) | Listing review, price range, specifications, listing documents, prices for verified businesses only, market shows state not city, reason required for admin views of KYB data, image metadata stripped on upload, security emails |
| Nov 2026 (M3, screens) | Requests page, request editor with checklist and seller preview, offers with unlock, seller's matched requests and quote form, "Request a quote" on a listing, trade desk page |
| Nov 2026 (M3, sprint S7, API) | Seller quotes, cost sheets with stored FX and margin approval, offers with paid unlock |
| Nov 2026 (M3, sprint S6, API) | Deals and their state machine, requests for quotation, matching by hard rules, trade desk queue and roles, held countries, automatic refund and expiry |
| Nov 2026 (M2, sprint S5) | Credit wallet and ledger, free RFQ quota, plans and top-ups with a payment webhook, listing text checked by the leak filter, notification template lint |
| Nov 2026 (M2, sprint S4) | Identity vault, company codes, market shows the code instead of an internal id, contact reveal retired, identity access by staff logged and limited |
| Earlier | Sign-up with email code, business profile and per-country KYB, combined review, countries, products and market, currency display, contact reveal, admin console |
