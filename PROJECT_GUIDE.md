# Cor1x — Project Guide

One file to answer four questions: **what this project is**, **how it works**,
**how we built it**, and **where to read the designs and the trackers**.
Each section points to the detailed document when you need more.

---

## 1. What this project is

**Cor1x** is a B2B agri-trade platform for **Corridor One X**, built first for
the India ⇄ UAE corridor (rice, sugar, spices, pulses and other commodities).

Its central idea: **Corridor One X is the counterparty on both sides of every
trade.** It buys from the seller under a *purchase contract*, sells to the
buyer under a mirrored *sales contract*, and earns the margin in between.
Buyer and seller never deal directly and never learn each other's identity;
they see only company codes such as `IN-00000042`.

```mermaid
flowchart LR
  B["Buyer"] -- "sales contract · pays" --> C(("Corridor One X"))
  C -- "purchase contract · pays" --> S["Seller"]
  S -. "goods ship in Corridor One X's name" .-> B
```

The platform carries a deal end to end: request for quotation, negotiation,
contracts, payment, inspection, shipment, delivery, claims, settlement and
close. It holds passports, tax numbers, bank details, contracts and money, so
security is built into every part:
- identities are masked;
- sensitive values are encrypted;
- the books are double-entry and insert-only;
- money never moves without two approvers.

**Two applications, one backend:**

| App | Who | Address |
|---|---|---|
| Trader portal | Businesses buying and selling | `/dashboard` |
| Control Tower (staff console) | Corridor One X staff | `/admin` |

**Stack:** FastAPI + async SQLAlchemy + Alembic (Python 3.13) · PostgreSQL 16
(SQLite in tests) · Next.js 16 + React 19 + TypeScript + Tailwind · hosted on
Railway · CI on GitHub Actions.

---

## 2. How it works

### 2.1 The people

| Who | Does |
|---|---|
| **Trader** (buyer or seller) | Signs up, passes KYB, lists products or requests quotes, negotiates, signs, pays or ships, accepts or claims, rates |
| **Reviewer** | Approves companies' KYB documents and product listings |
| **Trade desk** | Matches requests to sellers, builds cost sheets, relays chat and counter-offers, handles samples, works claims |
| **Desk manager** | The desk, plus approving margins outside limits, countersigning contracts, lifting suspensions, deciding circumvention reports |
| **Finance** | Imports bank statements, asks for payouts and refunds, settles deals |
| **Finance manager** | Finance, plus verifying bank accounts and approving payouts, refunds, releases and claim shortfalls |
| **Logistics** | Production, inspection, shipment, arrival and delivery |
| **Super admin** | Everything, including staff accounts and security alerts |

### 2.2 The life of a deal

```mermaid
flowchart LR
  A["Join<br/>sign-up · KYB"] --> B["Request<br/>RFQ · match · quote<br/>cost sheet · offer"]
  B --> C["Negotiate<br/>desk chat · counters<br/>sample · term sheet"]
  C --> D["Contract<br/>LOIs · mirrored<br/>contracts · signing"]
  D --> E["Pay & produce<br/>milestones · bank match<br/>escrow · production"]
  E --> F["Ship<br/>inspection · B/L<br/>document release"]
  F --> G["Arrive<br/>accept or claim<br/>refund · offset"]
  G --> H["Close<br/>settle · close<br/>rate · release sample"]
```

1. **Join.** A business signs up, uploads the KYB documents its country requires, and a reviewer approves each document. On verification it gets its permanent company code.
2. **Request.** The buyer posts an RFQ.
   - The system matches sellers by hard rules: capacity, incoterm, certificates and origin.
   - Sellers quote, and the desk builds a cost sheet with exchange rates and a margin floor.
   - The buyer unlocks the offer with credits.
3. **Negotiate.** Each side chats only with Corridor One X; a leak filter blocks contact details.
   - Counter-offers go through the desk.
   - A sample passes through Corridor One X's hub, which seals and keeps half.
   - The desk issues a frozen, versioned term sheet.
4. **Contract.** Both sides sign letters of intent. Then a sales contract and a purchase contract are generated together, checked to mirror each other, and signed in the app.
5. **Pay and produce.**
   - Payment terms become scheduled payments for both sides.
   - The buyer's payments are matched from the bank statement into a double-entry ledger.
   - Escrow and merchanting deadlines are tracked, and the seller posts its production dates.
6. **Ship.** Pre-shipment inspection is checked against the buyer's limits.
   - Invoices and packing lists are generated.
   - The bill of lading and insurance are validated.
   - The buyer's documents are released only after its payment clears.
7. **Arrive.** Arrival opens the claim window, and the buyer accepts or claims.
   - **The claims ladder:** review → survey → offer → settled, or arbitration.
   - Raising a claim reserves its amount in the books.
   - The buyer is refunded, and the seller's share comes off its unpaid payments.
8. **Close.** The seller is paid only from money the buyer has paid, with two approvers.
   - The deal settles when the books net to zero.
   - An hourly job closes it.
   - Both sides rate each other.
   - The hub's sealed sample half is returned or destroyed.

### 2.3 The rules that hold everywhere

| Rule | Meaning |
|---|---|
| **Masked identities** | Traders see company codes only; a test checks no trader-facing response carries a name or contact |
| **404 for strangers** | Asking about someone else's deal looks the same as asking about one that doesn't exist |
| **Encrypted secrets** | KYB numbers and bank details are encrypted, masked in lists, revealed only with a reason (audited, rate-limited) |
| **Two approvers for money** | Payouts, refunds, escrow and document releases: the person who asks never approves |
| **One state machine per thing** | A deal's status changes only through allowed, recorded moves; clients can't set a status |
| **Insert-only books** | The ledger is never edited; mistakes are reversed; every posting balances and is idempotent |
| **The database is the last line** | Checks, unique indexes and triggers enforce the rules even if the code has a bug |

### 2.4 What runs on its own

`backend/scripts/expire_rfqs.py` runs **every hour**. It:
- expires RFQs, offers and plan credits;
- lapses unsigned documents;
- runs the merchanting clocks and records missed force-majeure notices;
- accepts goods whose claim window has ended, and closes settled deals;
- flags pairs gone quiet and keeps the compliance calendar;
- raises security alerts and keeps the security log;
- runs the data-retention clean-up once a day.

**Detail:** [`docs/01_how_it_works.md`](docs/01_how_it_works.md) (the full
business walkthrough, the ledger postings, every job, a glossary) ·
[`docs/06_feature_catalogue.md`](docs/06_feature_catalogue.md) (what customers
can do, in plain language).

---

## 3. How we developed it

### 3.1 The plan: milestones, sprints, phases

The work follows a **build plan** (`build-plan-final.html`, sections 01–22; not
yet in the repository, so tracker rows cite the section number). The plan is
split into **8 milestones** across **15 two-week sprints**:

| Milestone | Sprints (planned) | Delivers | Status |
|---|---|---|---|
| **M0** Stabilise | S1 | Security basics, sessions, admin foundations | ✅ main |
| **M1** Phase A close-out | S2–S3 | Per-country KYB, listing review, specs, staff roles | ✅ main |
| **M2** Masking and credits | S4–S5 | Identity vault, company codes, leak filter, credit wallet | ✅ main |
| **M3** RFQ to offer | S6–S7 | RFQs, matching, quotes, cost sheets, offers | ✅ main |
| **M4** Negotiation to contract | S8–S9 | Desk chat, counters, samples, term sheets, LOIs, contracts, signing | ✅ main |
| **M5** Money and execution | S10–S12 | Ledger, payments, banking, escrow, inspection, shipping, payouts, settlement | ✅ main |
| **M6** Aftercare | S13 | Claims ladder, close job, ratings, pair watch, compliance calendar, retention | ✅ main |
| **M7** Phase B gate and launch | S14–S15 | 2FA, S3 storage, WAF, pentest, audit chain, real data, legal text, launch review | ⏭ next |

The planned calendar runs from Nov 2026 to Jun 2027; the build is ahead of it.

Each row also carries a **phase**:
- **Now:** urgent fixes.
- **A:** the working system, built with test data.
- **B:** the gate before launch; it only matters once real data exists.
- **C:** after launch.

### 3.2 The working method

```mermaid
flowchart LR
  P["Plan section<br/>→ tracker row CX-###"] --> D["Design review<br/>approved → A-### decision"]
  D --> R["Build each row<br/>schema → logic → API →<br/>security → tests → UI → docs"]
  R --> B["Commit to the<br/>development branch"]
  B --> T["Milestone test<br/>SQLite + Postgres suites,<br/>migrations, journey test,<br/>browser walkthrough"]
  T --> M["PR to main<br/>CI green → merge"]
  M --> X["Railway deploy<br/>migrations run on start"]
  X --> K["Tracker rows → Done<br/>with evidence"]
```

1. **Every piece of work is a tracker row** (`CX-###`) with a "Done when" line.
   Work without a row isn't planned.
2. **Design before code.** At the start of each milestone the design (tables,
   endpoints, rules, open questions) is presented and approved. The approval
   is recorded as a numbered decision (`A-###`). Unknown business values
   become settings marked *placeholder* until the client, bank or counsel
   confirms them.
3. **Each row is built in a fixed order:**
   1. migration and model;
   2. service logic;
   3. API;
   4. security pass;
   5. tests;
   6. UI;
   7. docs.
4. **One development branch.** All work is committed there in small, described
   commits. **Main receives a milestone only when it is finished and tested.**
5. **Milestone test**, before every merge to main:
   - the full suite on SQLite and on Postgres 16;
   - migrations down and back up on Postgres;
   - an end-to-end journey test (`backend/tests/qa/`);
   - a browser walkthrough of every new screen, with the database end state checked.
6. **Merge and deploy.** A PR to main goes in once CI is green (backend tests,
   Postgres migrations, frontend build, dependency audit). Railway deploys
   automatically, and the backend runs migrations before it starts.
7. **Close the rows.** Tracker rows move to **Done** only after the merge, with
   the commit and test names as evidence.

### 3.3 Conventions that keep it consistent

- **Backend standard:** a written guide (`.claude/skills/cor1x-backend/`)
  covers the architecture, API rules, security checklist, testing, code style
  and decisions. Every change follows it.
- **Admin routes:** each `/admin` route declares exactly one permission, and a
  route-inventory script fails the build otherwise.
- **Migrations** are numbered (`0001` … `0058`), reversible, and never edited
  after merge.
- **Commits:** the subject reads "Area: what changed", and the body is grouped
  into Backend, Frontend, Docs and Tests.

---

## 4. Where to read things

### 4.1 Designs

| You want | Read |
|---|---|
| **What was decided and approved** (every design approval, with date) | `.claude/skills/cor1x-backend/references/decisions.md`: decisions `A-001` … `A-090`; also lists what is waiting on the client, bank or counsel |
| **The milestone and sprint plan** (goals, exit gates, which rows in which sprint) | `.claude/skills/cor1x-backend/references/milestones.md` |
| **How a design review is presented** | `.claude/skills/cor1x-backend/assets/design-review-template.md` |
| **The database design** (every table, column, rule and migration) | [`docs/04_data_model.md`](docs/04_data_model.md) |
| **The API design** (REST rules, errors, pagination) | `.claude/skills/cor1x-backend/references/api-standard.md` |
| **The backend architecture** (layers, modules, patterns) | `.claude/skills/cor1x-backend/references/architecture.md` and [`docs/07_development_flow.md`](docs/07_development_flow.md) |
| **The security design** (controls and their evidence) | [`docs/05_security_review.md`](docs/05_security_review.md) and `.claude/skills/cor1x-backend/references/security.md` |
| **Every screen, layout and component** (the UI knowledge base) | [`docs/08_ui_knowledge_base.md`](docs/08_ui_knowledge_base.md) |
| **The visual / UI design** ("Corridor Materials") | [`frontend/DESIGN.md`](frontend/DESIGN.md) and the live style guide at https://portal-web-production-01fd.up.railway.app/styleguide |
| **The business flow** | [`docs/01_how_it_works.md`](docs/01_how_it_works.md) |

### 4.2 Trackers

| You want | Read |
|---|---|
| **Every work item and its status** | [`docs/tracker/cor1x-tracker.xlsx`](docs/tracker/cor1x-tracker.xlsx) |
| **The same, as a dashboard** | [`docs/tracker/index.html`](docs/tracker/index.html): serve it with `python -m http.server 4100 --directory docs/tracker` and open http://localhost:4100 (or open the page and load the .xlsx with "Open file") |
| **Bug sheets from testing rounds** | [`docs/testing/Book1.xlsx`](docs/testing/Book1.xlsx) |

**The tracker workbook** has four sheets:

| Sheet | Holds |
|---|---|
| **Tracker** | One row per work item (`CX-###`) |
| **Roadmap** | Milestones, sprints and epics |
| **Summary** | Counts by status and milestone |
| **Legend** | What each column and value means |

The columns that matter most in **Tracker**:

| Column | Meaning |
|---|---|
| **ID** | `CX-###`, quoted in commits and PRs |
| **Status** | Open · In progress · Done · Won't do. **Done** means merged to main, with evidence |
| **Description / Suggested action** | The problem and the "Done when" line |
| **Why postponed / decision needed** | What it waits on: client, bank, counsel |
| **Notes** | The evidence: commit hashes, test names, decisions |
| **Phase / Milestone / Sprint / Epic** | Where it sits in the plan |

### 4.3 Code and tests

| You want | Look in |
|---|---|
| Backend feature code | `backend/app/modules/<area>/`: service, router and schemas per area |
| Database tables | `backend/app/models/` and `backend/alembic/versions/` |
| Trader screens | `frontend/app/dashboard/` and `frontend/components/trade/` |
| Staff screens | `frontend/app/admin/` and `frontend/components/admin/` |
| Tests | `backend/tests/` (≈1,000 tests); end-to-end journeys in `backend/tests/qa/` |
| Hourly job and admin scripts | `backend/scripts/` |
| How to run it locally | [`README.md`](README.md) |

---

## 5. Where things stand

- **Built and live:** M0 to M6, merged to main and deployed on Railway. The full suite passes: 1,023 tests on SQLite. On Postgres, 4 tests fail that are known and tracked (CX-187: they expect SQLite's error messages).
- **Next:** M7, the Phase B gate. This means hardening (two-step login, S3 file storage with malware scanning, admin IP allowlist, hash-chained audit log, WAF, penetration test, tested backups), then launch preparation (real reference data, privacy and terms text, breach runbook, data export, launch review).
- **Waiting on others:**
  - **AD bank:** the LC outlay cap.
  - **Counsel:**
    - the KYB retention period;
    - hosting and data residency;
    - legal text.
  - **Client:** credit prices, margins, the reorder cycle and the report reward.
  - **Accountant:** the tax invoice.
  - Each item is a tracker row and a *placeholder* setting, so nothing is blocked in code.
