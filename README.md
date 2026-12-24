# Cor1x — Corridor One X

Cor1x is a B2B agri-trade platform for the India ⇄ UAE corridor and beyond.
Verified businesses list products and request quotes, and **Corridor One X
trades as the counterparty on both sides**: it buys from the seller and sells
to the buyer, so neither side learns who the other is until the deal is done.
The platform carries a deal from a buyer's request through negotiation,
contracts, payment, inspection, shipment and delivery, to claims, settlement
and close.

Because it holds passports, tax numbers, bank details, contracts and money,
the platform is built around identity masking, encrypted sensitive data,
double-entry books and two-person approval for every outgoing payment.

> **Start here — what it is, how it works, how we built it, where the designs and trackers are:** [`PROJECT_GUIDE.md`](PROJECT_GUIDE.md)
> **How the business works, step by step:** [`docs/01_how_it_works.md`](docs/01_how_it_works.md)
> **How the code is built and changed:** [`docs/07_development_flow.md`](docs/07_development_flow.md)

---

## What is built

| Milestone | What it delivers | Status |
|---|---|---|
| M0 Stabilise | Sign-up with email code, sessions, security headers, admin console foundations | On main |
| M1 Phase A close-out | Per-country KYB with document review, listing review, product specifications, admin roles and lockout | On main |
| M2 Masking and credits | Identity vault and company codes, the leak filter on all trader text, credit wallet, plans and top-ups | On main |
| M3 RFQ to offer | Requests for quotation, rule-based seller matching, quotes, cost sheets with FX and margin floors, paid offer unlock | On main |
| M4 Negotiation to contract | Desk-mediated chat, counter-offers, sample chain of custody, versioned term sheets, LOIs, mirrored contracts and in-app signing | On main |
| M5 Money and execution | Trade ledger, payment terms, bank statements, escrow, merchanting clocks, inspection, shipment documents, document release, seller payouts, settlement, finance console | On main |
| M6 Aftercare | Claims ladder with refunds and seller offset, close job, ratings, retained samples, pair watch and direct-approach reports, compliance calendar, data retention | On main |
| M7 Phase B gate and launch | Security hardening (2FA, S3 storage, WAF, pentest, audit chain), real reference data, legal text, launch review | Next |

The customer-facing list of features is [`docs/06_feature_catalogue.md`](docs/06_feature_catalogue.md).

---

## Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.13, FastAPI, async SQLAlchemy 2, Alembic, Pydantic 2 |
| Database | PostgreSQL 16 in production; SQLite for local runs and most tests |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS |
| Auth | Server-side sessions in HttpOnly cookies; separate sessions for traders and staff |
| Sensitive data | AES-256-GCM encryption at rest with rotatable keys; HMAC lookups for uniqueness |
| Hosting | Railway: one backend service, one frontend service, managed Postgres |
| CI | GitHub Actions: backend tests, Postgres migrations, frontend typecheck/lint/build, dependency audit |

---

## Repository layout

```
corridor_1_x/
├── backend/
│   ├── app/
│   │   ├── main.py            app factory: config checks, integrations, middleware, routers
│   │   ├── core/              config, sessions, crypto, CSRF, errors, logging, database
│   │   ├── models/            SQLAlchemy tables
│   │   ├── modules/           one folder per feature area (see below)
│   │   ├── integrations/      email, SMS, FX rates, storage, lookups — swappable providers
│   │   ├── notifications/     outbound email templates
│   │   ├── ratelimit/         rate-limit rules and limiter
│   │   └── shared/            cross-module helpers
│   ├── alembic/versions/      numbered migrations 0001 … 0058
│   ├── scripts/               hourly job, seeding, admin creation, key rotation
│   └── tests/                 pytest + httpx against the app; tests/qa holds end-to-end journeys
├── frontend/
│   ├── app/                   pages: /dashboard (traders), /admin (staff), /products, /login …
│   ├── components/            UI by area: admin, trade, business, market, ui …
│   └── lib/                   typed API clients: api.ts, adminApi.ts, trade.ts …
└── docs/
    ├── 01_how_it_works.md     the business flow, roles and rules
    ├── 04_data_model.md       every table and migration
    ├── 05_security_review.md  security controls and their evidence
    ├── 06_feature_catalogue.md
    ├── 07_development_flow.md the engineering guide
    └── tracker/               cor1x-tracker.xlsx — every work item (CX-###) and its evidence
```

### Backend modules

| Area | Modules |
|---|---|
| People and companies | `auth`, `accounts`, `verification` (KYB), `masking` (identity vault, company codes), `admin` |
| Marketplace | `catalog` (listings), `lookups`, `credits` |
| Trading | `rfq`, `quotes`, `deals` (state machine), `negotiation` (chat, counters, samples, term sheets), `contracts` |
| Money | `ledger`, `payments` (milestones, payouts, console), `banking`, `escrow`, `fx` |
| Execution | `execution` (production, inspection, shipping, document release, acceptance) |
| Aftercare | `claims`, `ratings`, `circumvention`, `obligations` (compliance calendar), `retention` |
| Operations | `security_log`, `health` |

---

## Running it locally

**Backend** (http://localhost:8000):

```bash
cd backend
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp .env.example .env
.venv/bin/python scripts/init_local_db.py
.venv/bin/uvicorn app.main:app --reload --port 8000
```

**Frontend** (http://localhost:3000; `/api/*` is proxied to the backend):

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

**Tests:**

```bash
cd backend
.venv/bin/python -m pytest -q
```

To run the suite on Postgres, set `TEST_DATABASE_URL` to an empty Postgres
database, for example `postgresql+asyncpg://postgres@127.0.0.1:5432/cor1x_test`.

**The hourly job** handles expiries, clocks, closing, calendar and retention. Before deploying, verify that a single scheduler runs the following command hourly with the backend environment. Confirm successful runs in the job logs. RFQ lists enforce the deadline immediately, but eligible refunds wait for the job. This command changes data, so keep it out of read-only validation.

```bash
cd backend
.venv/bin/python scripts/expire_rfqs.py
```

---

## How work is done

Every change belongs to a tracker row (`CX-###`) in
[`docs/tracker/cor1x-tracker.xlsx`](docs/tracker/cor1x-tracker.xlsx).

1. **Design first.** A milestone's design (schema, endpoints, rules) is
   approved before code. Decisions are recorded as `A-###` in
   `.claude/skills/cor1x-backend/references/decisions.md`.
2. **Each row in a fixed order:** migration and model, service logic, API, security pass, tests, UI, docs.
3. **One development branch.** Main receives a milestone only when it is
   finished and tested: the full suite on SQLite and Postgres, migrations up
   and down on Postgres, an end-to-end journey test, and a browser walkthrough.
4. **Deploys** to Railway happen on merge to main; the backend runs
   `alembic upgrade head` before it starts.

---

## Before launch

These are known and tracked, not forgotten:

- **Placeholders to confirm:** the LC outlay cap (AD bank, CX-078), the KYB
  retention period (counsel), the reorder cycle and the reward for a
  reported approach (client), credit prices and margin settings (client).
- **Production set-up:**
  - S3 storage (CX-010), and with it the security-log archive and the stray-file clean-up.
  - The security-alert email address.
  - Removing the demo seed from the start command.
- **M7 work:** two-step login, the admin IP allowlist, malware scanning,
  a hash-chained audit log, edge protection, the penetration test, backups
  with a tested restore, and India data residency for logs.
