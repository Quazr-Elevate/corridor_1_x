# AGENTS.md — knowledge base for AI models working on Cor1x

Read this before you change anything in this repository. It tells you what
the project is, which document answers which question, the rules you must
not break, and the practical facts about the codebase that aren't written
anywhere else. Where a topic is already documented, this file points to it
instead of repeating it.

---

## 1. The project in ten lines

- **Cor1x** is a B2B agri-trade platform for **Corridor One X** (India ⇄ UAE first).
- **The model:** Corridor One X is the **counterparty on both sides**. It buys from the seller (purchase contract), sells to the buyer (mirrored sales contract), and keeps the margin.
- **Masking:** traders never see each other's identity, only **company codes** (e.g. `IN-00000042`). Names and contacts live in an encrypted vault.
- **Two front ends, one backend:** the trader portal is `/dashboard`; the staff console ("Control Tower") is `/admin`.
- **Stack:** FastAPI + async SQLAlchemy 2 + Alembic (Python 3.13); PostgreSQL 16 in production, SQLite in tests; Next.js 16 + React 19 + TypeScript + Tailwind; Railway hosting; GitHub Actions CI.
- **Status:** milestones **M0–M6 are built and on `main`**. **M7** (the Phase B security gate and launch) is next.
- **Repository:** `Quazr-Elevate/corridor_1_x`. Railway deploys from `main`.

---

## 2. Which document answers which question

All of these are on `main`. Read the one you need; don't guess.

| Question | Read |
|---|---|
| What is this project, how does it work, how was it built, where are the designs and trackers? | [`PROJECT_GUIDE.md`](PROJECT_GUIDE.md): start here |
| Stack, repo layout, modules, how to run locally | [`README.md`](README.md) |
| The business flow end to end (roles, deal lifecycle, ledger postings, hourly jobs, glossary) | [`docs/01_how_it_works.md`](docs/01_how_it_works.md) |
| Every table, column, constraint and migration | [`docs/04_data_model.md`](docs/04_data_model.md) |
| Security controls and their evidence (B1…, E1…) | [`docs/05_security_review.md`](docs/05_security_review.md) |
| What customers can do, in plain language | [`docs/06_feature_catalogue.md`](docs/06_feature_catalogue.md) |
| Engineering flow: layers, request path, conventions, local setup, worked example | [`docs/07_development_flow.md`](docs/07_development_flow.md) |
| **Every screen, page, layout, shell, navigation item, component and design token** (the UI knowledge base) | [`docs/08_ui_knowledge_base.md`](docs/08_ui_knowledge_base.md): read before any frontend work |
| UI design rules ("Corridor Materials") | [`frontend/DESIGN.md`](frontend/DESIGN.md) and https://portal-web-production-01fd.up.railway.app/styleguide |
| **The backend engineering standard** (how every change is made) | [`.claude/skills/cor1x-backend/SKILL.md`](.claude/skills/cor1x-backend/SKILL.md) |
| Architecture and real code patterns | [`.claude/skills/cor1x-backend/references/architecture.md`](.claude/skills/cor1x-backend/references/architecture.md) |
| API rules (REST, errors, pagination, status codes) | [`.claude/skills/cor1x-backend/references/api-standard.md`](.claude/skills/cor1x-backend/references/api-standard.md) |
| Security checklist for every change | [`.claude/skills/cor1x-backend/references/security.md`](.claude/skills/cor1x-backend/references/security.md) |
| Testing: fixtures, what each feature must prove | [`.claude/skills/cor1x-backend/references/testing.md`](.claude/skills/cor1x-backend/references/testing.md) |
| Code, comment, error-message, commit and PR style | [`.claude/skills/cor1x-backend/references/code-style.md`](.claude/skills/cor1x-backend/references/code-style.md) |
| **Approved design decisions** (`A-001`…`A-090`), and what waits on the client, bank or counsel | [`.claude/skills/cor1x-backend/references/decisions.md`](.claude/skills/cor1x-backend/references/decisions.md) |
| Milestones, sprints, exit gates, which row lands where | [`.claude/skills/cor1x-backend/references/milestones.md`](.claude/skills/cor1x-backend/references/milestones.md) |
| How to present a design review | [`.claude/skills/cor1x-backend/assets/design-review-template.md`](.claude/skills/cor1x-backend/assets/design-review-template.md) |
| **Every work item and its status** | [`docs/tracker/cor1x-tracker.xlsx`](docs/tracker/cor1x-tracker.xlsx) (sheet *Tracker*) and its dashboard [`docs/tracker/index.html`](docs/tracker/index.html) |
| End-to-end journey tests and what each covers | [`backend/tests/qa/README.md`](backend/tests/qa/README.md) |

### When documents disagree

1. **The code and its tests** win.
2. Then **`decisions.md`** (the latest `A-###` overrides earlier ones).
3. Then `docs/04_data_model.md` and `docs/05_security_review.md`.
4. Then everything else.

Known stale spots:
- `backend/README.md` still describes the "contact reveal" feature, which was retired (A-026 / A-030).
- `docs/07_development_flow.md` mentions migrations "0001 … 0024"; the head is now `0059_approved_price`.

If you find a disagreement, say so; don't silently pick a side.

`frontend/AGENTS.md` is written by `next dev` and gitignored. It's a Next.js notice, not project knowledge (see §6.6).

---

## 3. Rules you must not break

The full list, with the reason for each, is in `SKILL.md` ("Non-negotiables"). In short:

1. **Design gate.** Don't write code for a milestone whose design isn't approved in `decisions.md`.
   - If asked to build an unapproved row, present the design (schema, endpoints, errors, security) using the template, and ask.
   - If the user states a design themselves, that is the approval: build it and record it as a new `A-###`.
2. **Every route has auth**, or is deliberately public.
3. **Every `/admin` route declares exactly one `Can…` permission.**
4. **Ownership.** A resource owned by a business is fetched *with the owner in the query*; strangers get **404**, never 403.
5. **Response models.** Return explicit response models, never ORM objects. **No identity field may reach a trader-facing response**; `tests/test_masking.py` checks every route.
6. **Clients never send status, owner IDs or internal prices.** A state change is an action route that goes through the entity's single transition function and writes an audit row.
7. **Services** raise `app/core/errors` exceptions and never import FastAPI.
8. **Migrations** are numbered, reversible, backfilled, and **never edited after merge**.
9. **Money:**
   - integer minor units plus a currency;
   - idempotent postings;
   - the ledger is insert-only;
   - payouts, refunds and releases need **two approvers who are not the maker**.
10. **Sensitive values** are encrypted at rest, masked in lists, and revealed only by a separate, rate-limited, audited call with a reason.
11. **Logs** carry no secrets, codes, KYB numbers, file contents or full IPs.
12. **Tests:** never weaken, skip or delete one to get green.
13. **Honesty.** Report what you verified and how.
    - A tracker row is **Done** only after its milestone is merged to `main`, with evidence in Notes.
    - Never invent regulatory or bank figures; make them *placeholder* settings and say they need confirming.

---

## 4. How work is done here

- **Tracker first.** Every change belongs to a row `CX-###`. No row means not planned: propose one.
- **Order inside a row:**
  1. migration and model, plus `docs/04_data_model.md`;
  2. service logic;
  3. API;
  4. security pass;
  5. tests;
  6. UI;
  7. docs (`06_feature_catalogue.md` if customers see it, `05_security_review.md` if a control changed).
- **Branches:**
  - Work on the development branch, never directly on `main`.
  - `main` receives a milestone **only when the user explicitly asks** ("push it to main"), and only after the milestone test.
  - Merging is a PR (`gh api repos/Quazr-Elevate/corridor_1_x/pulls`); merge after all four CI checks pass.
- **Milestone test**, before any merge:
  - the full suite on SQLite and on Postgres;
  - migrations down and back up on Postgres;
  - an end-to-end journey test in `backend/tests/qa/`;
  - a browser walkthrough of every new screen, with the database end state checked.
- **After the merge:**
  - Confirm both Railway services deployed and the backend log shows `Running upgrade …` for the new migrations.
  - Then mark the rows Done with the merge commit as evidence.
- **Commits:** the subject is `Area: what changed, the specifics`. The body is grouped Backend / Frontend / Docs / Tests and ends with the test evidence. Never "update" or "fix stuff". The PR body follows the template in `code-style.md`.
- **Placeholders.** Unknown business numbers become `trade_settings` rows with `is_placeholder = true`. They are listed in `decisions.md` under "Waiting on someone outside the team".

---

## 5. Identifiers you will see

| ID | Meaning | Where defined |
|---|---|---|
| `CX-###` | A tracker row (work item) | `docs/tracker/cor1x-tracker.xlsx` |
| `A-###` | An approved decision | `decisions.md` |
| `M0`–`M7` | Milestones | `milestones.md` |
| `S1`–`S15` | Two-week sprints | `milestones.md` |
| Now / A / B / C | Phases: urgent / working system / before launch / after launch | `milestones.md`, `decisions.md` A-001 |
| `B##`, `E#`, `D##`, `F##` | Security controls and findings | `docs/05_security_review.md` |
| `DL-########` | A deal code | generated |
| `IN-########`, `AE-…` | A company code | `app/modules/masking` |
| `00NN_name` | A migration | `backend/alembic/versions/` |

---

## 6. Codebase facts not written down elsewhere

### 6.1 Where things live

| Thing | Location |
|---|---|
| Feature code | `backend/app/modules/<area>/`: `service.py` (rules), `router.py` (trader routes), `schemas.py`, `views.py` |
| Staff routes | `backend/app/modules/admin/<area>.py`, mounted in `admin/router.py` |
| App wiring | `backend/app/main.py`: new trader routers are added to its router list |
| Admin permissions | `admin/permissions.py` (`Perm` enum and the role sets `TRADE_DESK`, `DESK_MANAGER`, `FINANCE`, `FINANCE_MANAGER`, `LOGISTICS`). The `Can…` aliases are in `admin/deps.py` |
| Deal state machine | `app/modules/deals/machine.py`: the `MOVES` table and `transition()`. Status constants are in `app/models/deal.py` (`DealStatus`) |
| Claims ladder | `app/modules/claims/ladder.py`: `MOVES` maps each move to who may make it |
| Party scoping (buyer/seller/404) | `app/modules/negotiation/service.py: party(db, user, code)` |
| Leak filter | `app/shared/leakfilter.py`, called with `masking.legal_name_for_text_check(db, business_id)` |
| Ledger | `app/modules/ledger/service.py: post(...)` with `Line(account, amount_minor, currency, leg)`. **Debit is positive.** Accounts are in `app/models/ledger.py: ACCOUNTS` |
| Settings the client decides | `trade_settings` table. Read them with `app.modules.rfq.service.setting(db, key)` |
| Hourly job | `backend/scripts/expire_rfqs.py`: add new sweeps here |
| Trader API client | `frontend/lib/trade.ts` (`call()`), plus `lib/api.ts` |
| Staff API client | `frontend/lib/adminApi.ts` (`req()`). The base URL is `/api/v1`, proxied to the backend by `next.config.mjs` |

### 6.2 Patterns to follow

- **New admin permission:**
  1. Add it to `Perm`.
  2. Add it to the right role sets.
  3. Add a `Can…` alias in `deps.py`.
  4. Add the string to the `AdminPermission` union in `frontend/lib/adminApi.ts`.
  5. If a role's permission set is pinned in a test (e.g. `tests/test_rfq.py::test_desk_roles_see_the_queue_and_nothing_else`), update it deliberately.
- **Route inventory.** `python .claude/skills/cor1x-backend/scripts/route_inventory.py` lists every route and fails if an `/admin` route lacks a permission. It takes the first `Can\w+` word in a route's signature as the permission, so **never name a schema or class starting with `Can`**. A schema once had to be renamed from `CancelIn` to `DealCancellationIn` for this reason.
- **New `trade_settings` key.** Add it in **two places**:
  - `app/modules/rfq/seed.py`, which tests and fresh databases use;
  - an `op.bulk_insert` in the migration, which existing databases use.
- **New file-serving route for traders.** It has no response model, so add it to `NO_BODY` in `tests/test_masking.py`, with a comment naming the test that proves it's scoped.
- **Money on a seller milestone.** Use `PaymentMilestone.payable_minor` (the amount minus any claim offset), not `amount_minor`.
- **Ledger postings.** Each posting gets a unique, meaningful idempotency key, such as `payout:{id}`, `claim:{id}:reserve` or `refund:{id}`. The same key with different lines is refused.
- **SQLite migrations that rebuild a table** (`batch_alter_table(recreate="always")`) drop that table's triggers. Re-create them; `0055_claims_ladder` does this for the ledger's insert-only triggers. Postgres uses `ALTER … DROP/ADD CONSTRAINT` instead.
- **Ordering inside a service.** Set a status and the fields its check constraint requires in the same step. A query in between triggers autoflush and the database refuses the half-written row.

### 6.3 Tests

- **Run:** `cd backend && python -m pytest -q` (about 1,000 tests, around 6 minutes). There is no `pytest-xdist`, so don't pass `-n`.
- **On Postgres:** set `TEST_DATABASE_URL=postgresql+asyncpg://…/<empty db>`. Drop and recreate the database between runs, or seeding fails on duplicate keys.
- **Known failures:** 4 tests fail on Postgres (`test_constraints` ×2, `test_fx` ×2, tracked as **CX-187**). They expect SQLite's error messages. Don't "fix" them by weakening assertions.
- **Helpers you will reuse:**

| Helper | What it gives you |
|---|---|
| `parties` fixture (`tests/test_quotes.py`) | A buyer and a seller with clients and a listing |
| `_new_admin(admin_client, make_client, role=, email=)` (`tests/test_admin_accounts.py`) | A staff client in any role (password `Reviewer-pass-2026!`); emails must be unique per test |
| `signup_and_login`, `set_status`, `png_bytes()`, `PDF_BYTES` (`tests/conftest.py`) | Basic trader set-up and valid file bytes |
| `_shipped` (`test_bank_pack_timeline.py`) | A shipped deal |
| `_arrived`, `_paid_out` (`test_acceptance.py`) | An arrived deal; a paid payout |
| `_payables`, `_team`, `_seller_account` (`test_payouts.py`) | Seller payables; a finance team; a verified seller account |
| `_settled` (`test_close_and_ratings.py`) | A settled deal |

- **Migration tests** live in `tests/test_migration_00NN.py`. They build an old database with `test_migration_0020._build_0019`, upgrade, check, then downgrade.

### 6.4 Running the app locally for a browser check

- **Backend:** `uvicorn app.main:app --port 8000` with a `.env` (see `backend/.env.example`). The frontend: `npx next dev -p 3000`.
- **Seeding:** the M5 and M6 walkthroughs seeded a realistic deal by running a scratch pytest that uses the fixtures above, then copying the test SQLite database. Point `DATABASE_URL` at that copy.
- **Playwright:**
  - Use **one browser and one page at a time**. Hold-to-confirm buttons (`HoldButton`) need animation frames, which background pages don't get.
  - After a backend restart, the Next dev proxy can return `ECONNRESET`; retry the login.
  - The KYB review page opens an access-reason dialog before anything else.
- **Check the database, not page text.** A walkthrough once passed on the wrong "Accepted." text.

### 6.5 Frontend conventions

The full UI reference (routes, shells, navigation, what each composite screen
shows in order, exact token values, the component inventory, patterns and
known inconsistencies) is [`docs/08_ui_knowledge_base.md`](docs/08_ui_knowledge_base.md).
The essentials:


- **Follow `frontend/DESIGN.md`.** Surfaces are cream for traders, ink for the Control Tower, and night for sign-in.
- **Building blocks:**
  - `Select`, `Input`, `Textarea` from `components/ui/Field`. Don't use a native `<select>`: its menu breaks in dark mode.
  - `HoldButton` from `components/ui/Controls` for consequential confirmations.
  - `RejectSheet` (`components/admin/RejectSheet.tsx`) for any staff action that needs a written reason (at least 10 characters).
- **Money:** display it with `money(minor, currency)` and parse input with `toMinor()`, both from `lib/trade.ts`. Never do float arithmetic on money.
- **Checks:** `npx tsc --noEmit -p .` and `npm run lint`. Lint warnings about `setState` in effects are the existing pattern across components.

### 6.6 Next.js 16

This Next.js version has breaking changes from older versions. Before writing
framework-level code (routing, middleware, config), read the guide in
`frontend/node_modules/next/dist/docs/`.

---

## 7. Current state and open items

- **Migrations:** head is `0059_approved_price`.
- **Tests:** 1,023 passing on SQLite. On Postgres, 1,019 pass; the 4 failures are the known CX-187 ones.
- **Live:** `main` is deployed to Railway (backend and frontend services, managed Postgres).
- **Before launch:**
  - Remove the demo seed from the production start command.
  - Set up S3 storage (CX-010).
  - Set the security-alert email address.
  - Finish the M7 items (2FA, IP allowlist, malware scanning, hash-chained audit log, WAF, pentest, tested backups, India log residency).
- **Placeholders waiting on others:**
  - **AD bank:** the LC outlay cap (CX-078).
  - **Counsel:** KYB retention, hosting and residency (CX-137), legal text.
  - **Client:** credit prices, margins, the reorder cycle, the report credit.
  - **Accountant:** the tax invoice (CX-147).
  - Each is listed in `decisions.md`.

---

## 8. Before you say "done"

- [ ] The row's "Done when" lines are each met, with a test or command as evidence.
- [ ] `python -m pytest -q` is green (and on Postgres, if you touched migrations or SQL).
- [ ] The route inventory passes.
- [ ] Docs are updated: the data model, plus the security review and feature catalogue where relevant.
- [ ] The tracker row's Notes have the commit hash and test names; its status is "In progress" until merged to main.
- [ ] Nothing pushed to `main` without the user's explicit request.
