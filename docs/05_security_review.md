# Security & data-protection review — Corridor One X

**Date:** 31 October 2026 · **Code:** `main` @ `6a50644` + ported QA suite · **Scope:** backend API, web app, data at rest, dependencies
**Policy checked against:** the security plan agreed in this project (authentication, authorization, data storage — 36 items, tracker CX-031…CX-060) and the data-handling commitments in the Platform Overview (DPDP Act 2023, UAE PDPL, CERT-In).

## RFQ integrity and verification · 27 December 2026 · PR #19

The shared backend at `d196e2e` locks owner-scoped drafts before changes and rechecks eligibility for new paid access, quotes and offer selection. Reopening a previously paid item remains free. See `backend/tests/test_trade_reentry.py`. Expiry reads leave settlement to the hourly job. Scheduling is still pending under CX-178.

The local suite passed 1,045 checks per database. Another 106 branching scenarios passed on each engine. The Railway check used anonymous reads and CORS preflights only. GitHub audit runs 52066862911 and 52138236016 both reported Pillow, pypdf and node-semver. These dependency findings remain open.

## Control Tower follow-up · 22 December 2026 · CX-217

The workspace checks the permissions from the current staff session before mounting a protected route. The trade desk can read trade settings. Writes require `trade.configure`. Credit settings require `credits.manage`. The role editor excludes the signed-in account and requires confirmation. Business details still require a reason. Backend route dependencies remain the authorization boundary.

`docs/testing/admin_portal.py` uses simulated responses to check restricted navigation, read-only trade settings, logistics access and cancellation of a role change. `docs/testing/admin_workspace.py` checks the access-reason flow. These frontend checks do not exercise a live staff account.

## How this was checked

Evidence, not code reading alone:

| Method | What it covered |
|---|---|
| Route inventory (programmatic, all 64 API routes) | Which authentication each endpoint requires |
| Live probes against the running API | Cookie flags, CSRF, CORS, enumeration, cross-business access, admin access, tampered cookies, path traversal, response headers, data in responses |
| Database scan (every text column of every table) | Plaintext GSTIN / PAN / FSSAI / Aadhaar-like values, password and code hashing, encryption coverage |
| File scan (email outbox, uploads) and live server logs | Secrets or personal data written to disk / logs |
| Git scan | Committed secrets, keys, databases |
| Dependency audit (`pip-audit`, `npm audit --omit=dev`) | Known vulnerabilities (CVE / GHSA) |
| Automated tests — **191 passing** | Business rules, ownership checks, encryption, audit, migrations (incl. 44 QA flow tests) |

Status: ✅ meets policy · ⚠️ partial · ❌ gap · ⏳ planned (agreed phase) · 🔧 deploy-time (can't be verified locally).

---

## Update — Phase A implemented (31 Oct 2026, migration `0024_identity_access`)

| Finding / control | Now |
|---|---|
| F1 / A12 / B8 / B9 / B12 — shared admin password, no roles | ✅ Named `admin_users` (super_admin, reviewer); every `/admin` route declares one permission, enforced by a route-matrix test; countries, document types, admins and trader unlocks are super-admin only; temporary passwords must be changed at first sign-in |
| F7 / A7 / A8 — sessions | ✅ Server-side sessions (opaque token, SHA-256 stored); a trader keeps **up to five devices** (the sixth sign-in signs out the oldest; each device can be signed out from Settings, A-044) and an admin **one**; traders 12 h idle / 7 days, admins 30 min / 8 h; logout, password change/reset, deletion, disabling and admin "sign out" revoke immediately |
| F7 / A9 — lockout | ✅ 5 wrong passwords → 15 min, then 30 min, then locked until support unlocks (users and admins); every step logged in `auth_events` |
| F7 / A10 — password reset | ✅ Emailed 6-digit code, same answer for unknown emails, signs out every device, does not lift a support lock |
| F4 / D6 — insecure defaults | ✅ `DEBUG` now defaults to off; with DEBUG off the API refuses to start with a dev/short `SESSION_SECRET`, `LOOKUPS_STUB`, SQLite, `COOKIE_SECURE=false`, rate limiting off, or `PAYMENT_PROVIDER=test` in any letter case (CX-151, 21 Nov 2026). The console mailer (it logs sign-in codes) is only warned about at startup until an email provider is set (A-068) |
| F5 / A6 — Secure cookie | ✅ Secure whenever DEBUG is off (overridable with `COOKIE_SECURE`) |
| F6 / D4 / D5 — headers, caching | ✅ nosniff, Referrer-Policy, Permissions-Policy, CSP `frame-ancestors` (frontend origins), COOP, HSTS on HTTPS, `Cache-Control: no-store` by default |
| F11 / C8 — actor in logs | ✅ Access log carries `actor=user:<id>` / `admin:<id>`; sign-in events store a truncated IP (/24, /48) only |
| F13 / D2 — CORS localhost | ✅ Only in DEBUG |
| Admin IP allowlist | ✅ `ADMIN_IP_ALLOWLIST` built, empty = off (testing phase) |
| `admin_actions` attribution | ✅ `admin_user_id` FK on every new audit row |
| Still open from Phase A | ⏳ Hash-chained audit log (F12, with Phase B's insert-only role) |
| Added in M1 (Nov 2026) | ✅ Reason required and stored for every admin number reveal and file open (B10, CX-066); uploaded images re-encoded without EXIF/XMP/GPS (CX-067); market shows the seller's state, never the city (CX-068); email on password change and on sign-in from a browser not seen before (CX-034); listings are reviewed before they reach the market, and a client can never set a listing's status (CX-071); the price range and price filters are returned only to a signed-in, verified business (A-022); listing documents are internal until an admin approves them, and downloads are logged (CX-075) |

Tests: 238 passing (47 new). Phase B (2FA before launch, private encrypted storage + malware scan, Redis limits, Vault/KMS, Cloudflare, central logs, DB hardening) and the dependency upgrades (F2, F3) are unchanged.

## 1. Executive summary

**Strong today:** access control between businesses, encryption and masking of KYB numbers, no secrets or personal data in logs or git, cross-site request protection, audited admin views, KYB data removed on account deletion, Aadhaar blocked.

**Must fix before real data** (in priority order):

1. **Admin access is one shared password with no 2FA** — no individual accountability. *(Phase A: named admins + roles; 2FA before launch.)*
2. **Known vulnerabilities in dependencies** — 1 critical (Next.js) and several high (Starlette, python-multipart, cryptography, Jinja2). *(Upgrade — new item.)*
3. **Insecure defaults** — `DEBUG` defaults to true and session secrets default to dev strings; production only refuses to start for missing KYB keys. *(CX-001.)*
4. **Session cookie `Secure` flag depends on `CROSS_SITE_COOKIES`** — a same-domain HTTPS deployment would send the session cookie without `Secure`. *(New finding.)*
5. **No security headers / no `Cache-Control: no-store`** on personal responses. *(Phase A.)*
6. **Files on local disk, unencrypted at rest; no malware scan.** *(Phase B.)*

**Scorecard** (64 controls): ✅ 30 · ⚠️ 5 · ❌ 11 · ⏳ 14 · 🔧 4

---

## 2. Authentication

| ID | Control | Policy | Status | Evidence |
|---|---|---|---|---|
| A1 | Password storage | Slow salted hash | ✅ | All `users.password_hash` are bcrypt (`$2b$`); >72-byte passwords refused |
| A2 | Equal timing for unknown emails | No account enumeration | ✅ | Dummy hash verified for unknown emails (`auth/service.py`) |
| A3 | Generic login error | No account enumeration | ✅ | Wrong password and unknown email both return "Invalid email or password." |
| A4 | Signup email proof | Work email, one-time code | ✅ | Personal/disposable domains refused; codes HMAC-hashed (64-char), 10-min TTL, 5 attempts, single use |
| A5 | Session cookie | HttpOnly, signed, revocable | ✅ | `HttpOnly; SameSite=lax`; tampered cookie → 401; "log out everywhere" revoked a second device (401) |
| A6 | Session cookie `Secure` in production | Always over HTTPS | ❌ | `Secure` only when `CROSS_SITE_COOKIES=true` (`core/security.py`) — **new finding** |
| A7 | Device limit per user | Traders up to five devices (A-044), admins one | ✅ | `test_a_trader_keeps_five_devices_and_the_sixth_signs_out_the_oldest`, `test_an_admin_still_has_one_session` |
| A8 | Session lifetime / idle timeout | 12h idle · 7d max (users); 30m / 8h (admins) | ⏳ A | Today fixed 24h (users), 12h (admins) |
| A9 | Account lockout | 5 fails → 15 min, doubling | ⏳ A | Not present; only rate limits |
| A10 | Password reset | Email code; revoke all sessions | ⏳ A | Not present (CX-005) |
| A11 | Rate limits on auth | Per IP + per email | ⚠️ | Present on signup/login/admin login; **in-memory** — reset on deploy, not shared across instances (CX-009) |
| A12 | Admin authentication | Named accounts, roles | ❌ → A | **Single shared password** (`ADMIN_PASSWORD_HASH`); admin cookie can't be revoked (CX-029) |
| A13 | Two-factor (admins + users) | Mandatory | ⏳ B (before launch) | Not present — moved to pre-launch by decision |
| A14 | New-device / password-change alerts | Email the user | ⏳ A/B | Not present |

## 3. Authorization & access to data

| ID | Control | Policy | Status | Evidence |
|---|---|---|---|---|
| B1 | Every non-public route authenticated | Deny by default | ✅ | Inventory: 26 user, 21 admin, 17 public-by-design routes; no `/me` or `/admin` route without auth (only `/admin/logout`, harmless) |
| B2 | Cross-business access (BOLA) | Owner only; no existence leak | ✅ | Live: another business's file → 404; tests: stranger can't list/reveal/edit/delete/download entries |
| B3 | User session on admin routes | Refused | ✅ | `/admin/verify/queue`, `/admin/docs/{id}/reveal` with user cookie → 401 |
| B4 | KYB file access | Owner or admin only | ✅ | No session → 401; legacy public path → 404 |
| B5 | Public market masking | No seller name, contact or internal id | ✅ | `/public/products` seller keys = `companyCode, state, verified` (M2: the business id is no longer returned); no emails in response |
| B6 | Contact reveal | Retired: Cor1x is the counterparty (A-026) | ✅ off | `CONTACT_REVEAL_ENABLED=false` by default; the route answers 404 and writes nothing (`test_contact_reveal_is_off_by_default`). Code removed one sprint after S4 (CX-083) |
| B16 | Credit spend (M2) | Atomic, idempotent, never below zero | ✅ | Guarded UPDATE plus ledger insert in one transaction; `ck_credit_wallets_balance`; tests on SQLite and a concurrent run on Postgres 16 (two of four spends win; five retries with one key charge once) |
| B17 | Free quota cannot be farmed (M2) | Keyed on the registration number's hash | ✅ | `test_free_rfqs_belong_to_the_registration_number_not_the_account` |
| B18 | Payment webhook (M2) | Signature over the raw body; idempotent on the event id; amount and currency must match the order | ✅ test provider · ⏳ not yet run against Razorpay | Unsigned or mis-signed → 401; underpaid → acknowledged, not credited; redelivery credits once. The browser never credits a wallet |
| B19 | Leak filter (M2) | Free text another party reads carries no phone, email, link or handle | ✅ listings, RFQs, quotes, chat, counter-offer notes, sample and term-sheet notes | `shared/leakfilter.py`; chat: PASS relays, REVIEW holds for the desk, BLOCKED refuses and records a strike (`tests/test_negotiation.py`) |
| B20 | Notification template lint (M2) | A template cannot print a counterparty's identity | ✅ | `tests/test_notification_lint.py` |
| B21 | Deal state machine (M3) | One transition table; an illegal move is refused; every move is recorded | ✅ | `modules/deals/machine.py`; `tests/test_deals.py` runs all 256 status pairs |
| B22 | RFQ visibility (M3) | A seller sees an RFQ only after the desk confirms the match, and never the buyer's name or target price | ✅ | `test_nothing_reaches_a_seller_until_the_desk_confirms`, `test_a_seller_pays_once_to_open_and_never_sees_the_price_or_the_buyer` |
| B23 | Trade desk works from codes (M3) | The desk roles have no directory, KYB or unmask permission | ✅ | `test_desk_roles_see_the_queue_and_nothing_else`; the desk screens return company codes only |
| B24 | Held countries (M3) | An RFQ touching a listed country stops for the desk | ✅ mechanism · ⏳ the list is empty until the client's compliance contact fills it | `test_an_rfq_touching_a_held_country_stops_for_the_desk` |
| B25 | Purchase price never reaches a buyer (M3) | The offer has no cost column; no external response model has a cost, margin or purchase-price field | ✅ | `test_no_external_response_model_can_carry_a_cost_or_the_purchase_price`; `test_a_buyer_sees_terms_for_free_and_the_price_after_unlocking_once` checks the payloads |
| B26 | Margin under the floor needs a second person (M3) | Approver ≠ author, in code and as a CHECK | ✅ | `margin.approve` (desk manager); `ck_cost_sheets_second_approver`; `test_a_margin_under_the_floor_needs_a_manager_who_is_not_the_author` |
| B27 | FX rate stored on the sheet (M3) | Priced once, never re-read | ✅ | `test_a_cross_border_sheet_stores_the_rate_and_buffer_it_was_priced_at` |
| B28 | Leak strikes suspend (M4) | Three blocked messages in 90 days stop all writes; only `suspensions.lift` (desk manager) restores, with a reason, audited | ✅ | `tests/test_negotiation.py` |
| B29 | Each side sees only its own price (M4) | Counter-offers and term sheets show a side its own price; the other side's, the margin and the formula stay with the desk | ✅ | `test_a_buyer_counter_reaches_the_seller_as_a_seller_price`, `test_a_version_is_drafted_issued_and_agreed_by_both` |
| B30 | Sample chain of custody (M4) | No forward before both halves are sealed (service and `ck_samples_sealed_before_forward`); every hop timestamped; each side sees only its own courier leg | ✅ | `tests/test_samples.py` |
| B32 | A document never names the other side (M4, CX-106) | Rendering checks the text against every vault value of the other company and its people; a hit refuses the document | ✅ | `test_a_document_naming_the_other_side_is_never_created`; vault read through `masking.identity_markers` |
| B33 | Signatures bind the exact text (M4) | A signature stores the SHA-256 the signer sent, which must match the document; authority confirmed; IP truncated; signatures insert only; countersign needs `documents.sign` (desk manager) | ✅ | `tests/test_lois.py`, `test_migration_0042.py`; Postgres 16 triggers checked by hand |
| B35 | Contracts mirror (M4, CX-105) | Ten rules; penalties compared as money in one currency, recovery rounded down and payout up; a pair that doesn't mirror is never stored (422 naming the field) | ✅ rules as approved in A-081 · ⏳ to check against plan 9.1 | `tests/test_mirror.py` (216,000 / 232,200 / 185,760), `test_contracts_mirror_then_take_effect_together` |
| B36 | Legal review above a value (M4, CX-109) | Contracts above `LEGAL_REVIEW_THRESHOLD_USD` need the reviewer recorded (audited); an unknown rate counts as above | ✅ mechanism · ⏳ threshold is a placeholder (USD 250,000) | `test_contracts_mirror_then_take_effect_together` |
| B37 | Trade ledger can't be rewritten (M5, CX-111) | Append only (triggers on both databases); every transaction nets to zero per currency (service, and a deferred constraint trigger on Postgres); idempotent posting; corrections only by a reversal, once, by a finance manager with a reason, audited | ✅ | `tests/test_ledger.py`, `test_migration_0044.py`; Postgres 16: unbalanced commit refused, update refused |
| B38 | Bank details (M5, CX-020) | Number and holder encrypted with the KYB keys, masked in every list, full value only by a finance manager's reveal with a reason (50/h, audited); verification by a finance manager; a changed account retires the old one, is verified again and restarts the cooling-off | ✅ | `tests/test_banking.py`; included in `scripts/rotate_keys.py` |
| B39 | Buyer money clears only on an exact match (M5, CX-112) | Same amount and currency, from one of the buyer's verified accounts (keyed hash); automatic only when the reference names the deal and one open milestone fits; never allocated by guesswork; a hand match meets the same rules, with a note, audited; a statement file is imported once | ✅ | `test_an_exact_payment_from_the_buyers_account_clears_its_milestone`, `test_a_hand_match_still_needs_the_amount_and_the_buyers_account` |
| B40 | Escrow releases need two people (M5, CX-113) | Finance asks; a finance manager and logistics approve on separate routes, each with one permission; the same person can't approve both sides or their own request (403, also unique per release and person in the database); nothing is released on an uncleared deposit or a deal not yet shipped / accepted, re-checked at the second approval; idempotent posting; every step audited | ✅ | `tests/test_escrow.py` |
| B41 | Merchanting deadlines watched (M5, CX-114) | Completion and outlay clocks; finance warned 30 days ahead, defaults recorded once, an alert at the second default in a year; limits are settings | ✅ mechanism · ⏳ 9 months and the outlay cap to confirm with the AD bank | `test_clocks_warn_a_month_ahead_and_count_defaults` |
| B42 | Security logs kept 180 days (CERT-In, CX-056) | Refusals, rate limits and downloads in `security_events` alongside `auth_events` and `admin_actions`; no update, no delete under 180 days (database triggers); retention setting can't go under 180; daily archive with a SHA-256 manifest | ✅ mechanism · ⏳ archive needs an S3 bucket with a ≥180-day lifecycle in production · ⏳ India data residency to confirm | `tests/test_security_log.py`, `test_migration_0048.py` |
| B43 | Alerts on unusual activity (CX-046) | Hourly counts of failed sign-ins, refusals, sensitive reveals and downloads against thresholds; one alert per check, subject and hour; email to `SECURITY_ALERT_EMAIL` and the Tower (super admin) | ✅ mechanism · ⏳ thresholds are placeholders; `SECURITY_ALERT_EMAIL` to set | `test_breaches_raise_one_alert_an_hour_for_the_super_admin`, `test_the_hourly_job_emails_new_alerts` |
| B44 | Shipping documents stay on their own leg (M5, CX-117) | Each document belongs to one leg; a party lists and opens only its own (other leg: 404); generated documents pass the identity lint against the other side; downloads logged; uploads sniffed (PDF or image, 10 MB) | ✅ | `test_each_party_sees_only_its_own_leg` |
| B45 | Bank pack only complete, and only for finance (M5, CX-118) | A leg's zip is built only when every document is in and passing (`require_complete`, reused by S12 payouts); finance permission; POST with a reason, audited, 30 an hour per admin, logged in the security log | ✅ | `test_a_pack_is_given_only_when_complete` |
| B46 | Timeline shows a party only its own leg (M5, CX-119) | Built from the deal's status; vessel and ETA only; a party's own B/L number, never the other leg's; outsiders 404 | ✅ | `test_each_party_sees_its_own_next_step_and_bill_of_lading` |
| B47 | No document release on uncleared funds (M5, CX-120) | The funds check runs at request and at the last approval, for every role including super admin; finance-manager and logistics approvers, two people, never the requester; the buyer can't list or open its B/L or insurance until sent | ✅ | `test_nothing_is_released_on_uncleared_funds_by_anyone`, `test_two_people_release_and_then_the_buyer_has_its_documents` |
| B48 | Seller payouts: maker-checker on paid-in money (M5, CX-121) | Two `payouts.approve` holders, never the maker; blockers re-run at the second approval; buyer paid up to the payout's event; seller pack complete; verified account past cooling-off, unchanged since the request (a replaced account stops it); open claim holds; idempotent ledger posting with the bank reference; audited | ✅ | `tests/test_payouts.py` |
| B49 | Acceptance by the buyer only; settlement fails closed (M5, CX-122) | Accept and claim only for the buyer's signed-in user (others 404); claim text through the leak filter; a claim holds every unpaid payout; settling leaves the deal ACCEPTED with a finance alert unless every milestone is done and receivable, escrow and payable net to zero | ✅ | `tests/test_acceptance.py` |
| B50 | Claims: money moves only on the ladder's rules (M6, CX-124) | One transition table for the ladder, with who may make each move (buyer or desk); the amount is reserved in the ledger in the same transaction as the claim; no offer or settlement above what child claims will recover without a `claims.approve_shortfall` holder's recorded reason; the seller offset and refund post idempotent ledger entries; refunds need two `payouts.approve` holders, never the maker, to the buyer's verified account fixed at the request; settlement fails closed until `claim_reserve` nets | ✅ | `tests/test_claims.py` |
| B51 | Claims: each side sees only its own leg (M6, CX-124) | Buyer routes are party-scoped (seller and strangers 404); the buyer's view leaves out child claims, the shortfall and desk files; evidence is type-checked by content, 10 MB and 20 files at most, served `no-store` and logged as a download; reasons and notes go through the leak filter | ✅ | `test_only_the_buyer_sees_and_moves_its_claim`, `tests/test_masking.py` |
| B52 | Close only when nothing is open; ratings can't be traced (M6, CX-126) | Close (job or finance) refuses with an open claim, an unpaid refund, an open milestone or an account that doesn't net, and alerts finance once; ratings only by a party to the closed deal (others 404), one per company per deal, comment through the leak filter, locked 30 days after close; averages count locked ratings only and appear from three; the rater never sees the other side's rating; the retained sample is released once, only after the deal ends with no open claim, audited | ✅ | `tests/test_close_and_ratings.py` |
| B53 | Circumvention: reports, credits and secured terms (M6, CX-127) | Only a party to a deal reports on it (others 404) and sees only its own reports; the reported company is never told; confirming needs `circumvention.decide` (desk manager), once, with a reason; the credit is an idempotent ADJUSTMENT; a flagged company's side of a term sheet must be escrow or LC at issue; lifting the flag needs the same permission and a reason; every decision audited. The pair watch only queues pairs for the desk | ✅ | `tests/test_circumvention_and_calendar.py` |
| B54 | Compliance calendar (M6, CX-128) | Read with `dashboard.view`; adding, completing and cancelling need `calendar.manage` (desk and finance managers); generated obligations can't be cancelled by hand and follow their source; KYB expiry set only by `kyb.review`; audited | ✅ | `test_the_calendar_generates_shows_due_and_rolls_recurring_obligations` |
| B55 | Retention and file clean-up (M6, CX-057, CX-015) | Closing an account keeps KYB for `kyb_retention_years` and frees its numbers; the daily job deletes KYB rows and files after the retention, branding and photos at once, and files no row points at once a day old, only in the managed folders (never the security-log archive); rows commit before files are deleted, failures are counted and retried; every run is a `retention_runs` row, visible with `security.view` | ✅ mechanism · ⏳ retention years to confirm with counsel · ⏳ orphan check needs S3 listing once storage moves to S3 | `tests/test_retention_cleanup.py`, `test_migration_0058.py` |
| B34 | Templates need a lawyer (M4, CX-108) | No document is sent from a template version a super admin hasn't approved with the lawyer's details | ✅ mechanism · ⏳ no template approved by a lawyer yet | `test_no_lawyer_no_lois` |
| B31 | Agreed terms can't change (M4) | Terms hashed on issue; acceptance must quote the hash; trigger `trg_term_sheets_frozen` refuses any change to issued terms on SQLite and Postgres | ✅ | `test_the_database_refuses_a_change_to_issued_terms`, `test_migration_0040.py`; Postgres 16 checked by hand |
| B13 | Identity vault (M2) | Company name, address and website readable only through `modules/masking` | ✅ | `business_identities` (0027); `test_only_the_masking_module_reads_the_vault` |
| B14 | Response guard (M2) | No identity field in any response outside `/admin`, except a listed own-account route | ✅ | `test_no_external_response_can_carry_an_identity_field` walks every route's response model; a stale exception fails the test |
| B15 | Audited staff unmask (M2) | Each opening of a company's identity is logged; volume is limited and flagged | ✅ | `identity.unmasked` on account detail, listing review and code lookup; 120 an hour per admin, alert row at 40; lookup by code needs `identity.unmask` and a reason |
| B7 | Full KYB numbers only on deliberate action | Masked in lists | ✅ | Live: no full GSTIN/PAN in `/me` or the entry list; reveal rate-limited (30/h user, 200/h admin) |
| B8 | Admin roles (super admin / reviewer) | Least privilege | ❌ → A | All admins can do everything |
| B9 | Route-permission matrix test | Every admin route declares a permission | ⏳ A | Not present |
| B10 | Reason required for admin reveal/download | Purpose-bound access | ✅ | `POST /admin/docs/{id}/reveal` and `/file` refuse a request without a reason (422) and store it on `admin_actions.reason` |
| B10a | Reason required to open an account; name lists traced | Purpose-bound access | ✅ | `POST /admin/users/{id}/open` needs a reason, stored on `identity.unmasked`; every staff list page that shows names writes `identity.listed` with the count (CX-168, CX-169, 21 Nov 2026) |
| B10b | Seller identity kept out of listing text and files | Masking | ✅ | Leak flags block approval unless a super admin gives a reason; the writer's own name is refused on listings, RFQs and quotes; PDFs stored without metadata; buyer downloads named by company code; a reviewer confirms a certificate shows no identity before it is downloadable (CX-165–CX-167, CX-170) |
| B11 | Tenant isolation at database level | Row-level security | ⏳ C | App-level checks only |
| B12 | Super admin only: countries & admin users | Agreed | ⏳ A | Today any admin can manage countries/doc types |

**B10a browser check (CX-218).** The application preview uses the verification queue response. Open review requests a reason for that business before the console requests the protected account. With simulated API responses, `docs/testing/admin_workspace.py` checks that cancelling sends no account request, that opening a different business asks again and that a staff role without review permission skips the queue request. The server remains responsible for authorization and audit logging.

## 4. Data protection

| ID | Control | Policy | Status | Evidence |
|---|---|---|---|---|
| C1 | KYB numbers encrypted at rest | AES-256-GCM, app-level | ✅ | DB scan: **no plaintext GSTIN/PAN/FSSAI anywhere**; all value entries have ciphertext + key version (matches were example placeholders and phone numbers only) |
| C2 | Duplicate numbers without decrypting | Keyed hash | ✅ | `value_hash` (HMAC-SHA256) + partial unique index; tests |
| C3 | Masked display | Last 4 only | ✅ | `valueMasked` e.g. `••••K1Z9` |
| C4 | Keys outside DB/git; rotatable; refuse to start without them | — | ✅ | `KYB_ENC_KEYS` / `KYB_HASH_KEY` env, versioned; production refusal tested. Rotation of every secret without sign-outs (CX-035): `SESSION_SECRET_PREVIOUS`, `KYB_HASH_KEY_PREVIOUS`, `scripts/rotate_keys.py` re-encrypts and rehashes; runbook in `07` §12; `tests/test_key_rotation.py` |
| C5 | Keys in a key-management service | Vault / KMS | ⏳ B | Env keys today |
| C6 | Aadhaar never collected | Aadhaar Act | ✅ | DB check constraint + API refuse Aadhaar types / "Other" names |
| C7 | No secrets / personal data in logs | — | ✅ | Access log = method, path, status, duration, request ID; **no IPs, bodies or PII**; scan of outbox/uploads: no KYB numbers |
| C8 | Actor in access logs (who did it) | Investigations / CERT-In | ⚠️ | Request log has no user/admin ID (admin actions *are* attributed in `admin_actions`) — **new finding** |
| C9 | Admin views audited | Every number reveal / file view | ✅ | `kyb.value_viewed`, `kyb.file_viewed` rows confirmed; no values in details |
| C10 | Audit log tamper-evident / append-only | Hash chain; insert-only role | ⏳ A/B | Ordinary table today |
| C11 | Files encrypted at rest, private bucket | S3/MinIO + KMS | ❌ → B | Server disk (`uploads/`), not encrypted; not durable on Railway restarts (CX-004/CX-010) |
| C12 | Upload safety | Type from content, size limits | ✅ | Magic-byte sniffing (PDF/JPEG/PNG/WEBP), 10 MB / 5 MB limits, sanitised names, `nosniff`; disguised HTML refused (test) |
| C13 | Malware scan of uploads | ClamAV | ❌ → B | Not present |
| C14 | Path traversal | Blocked | ✅ | `/uploads/products/..%2F..%2F.env`, `/uploads/branding/..%2F..%2Fcor1x.db` → 404 |
| C15 | Erasure on account deletion | Anonymise + remove KYB | ✅ | Personal fields anonymised, sessions revoked, KYB entries + files deleted (tests). Settings requires a 1.2-second hold to prevent accidental closure. `docs/testing/settings.py` checks early release, Escape, server errors and a single confirmed request against isolated responses (CX-197). |
| C16 | Replaced files removed | No orphaned KYB copies | ✅ | Old file deleted when an entry or logo/banner is replaced; ⚠️ orphaned product photos remain (CX-015) |
| C17 | No secrets in git | — | ✅ | No `.env`, keys or databases tracked; no key-like strings in code |
| C18 | Database private network, TLS, least-privilege roles | — | 🔧 B | Railway configuration — not verifiable locally (CX-013) |
| C19 | Encrypted backups + tested restore | — | 🔧 B | Not verified |

## 5. Platform & application security

| ID | Control | Policy | Status | Evidence |
|---|---|---|---|---|
| D1 | Cross-site request forgery | Origin check | ✅ | `POST` from `https://evil.example` → 403 |
| D2 | CORS | Allow-list | ✅ / ⚠️ | Foreign origin gets no CORS header; ⚠️ any `localhost` port is always allowed, also in production (CX-012) |
| D3 | Input validation | Strict schemas | ✅ | Pydantic models with lengths/patterns; DB constraints |
| D4 | Security headers (HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy) | Required | ❌ → A | None sent (checked on `/me`) |
| D5 | `Cache-Control: no-store` on personal responses | Required | ❌ → A | Not sent on `/me` (KYB files do send `private, no-store`) |
| D6 | Insecure defaults | Refuse to start | ❌ | `DEBUG=true` and dev session secrets by default (CX-001) |
| D7 | Dependencies free of known vulnerabilities | — | ✅ | Upgraded 15 Nov 2026 (CX-061, CX-062): `pip-audit` and `npm audit --omit=dev` report none. §7 lists what was found |
| D8 | WAF / bot protection / DDoS | Cloudflare | ⏳ B | Not present |
| D9 | Security scanning in CI | Dependabot, CodeQL, pip-audit | ⏳ B | Dependency audit is in `.github/workflows/ci.yml` (CX-063, not yet run on GitHub); code scanning stays with CX-134 |
| D10 | Central logging + alerts, 180-day retention | CERT-In | 🔧 B | Not present |

## 6. Privacy & compliance (DPDP / PDPL / CERT-In)

| ID | Control | Status | Evidence |
|---|---|---|---|
| E1 | Consent recorded (date + policy version) | ✅ | `users.consent_at`, `consent_version`. Signup requires acceptance. Only the August and December editions are allowed. Omission preserves the legacy edition. See `tests/test_auth.py`. |
| E2 | Purpose limitation / minimisation | ✅ | No card, bank or Aadhaar data; public views minimal |
| E3 | Right to access & correct | ✅ | `/me`, business profile, entry list; documents downloadable by owner |
| E4 | Right to erasure | ✅ | Self-service deletion (C15) |
| E5 | Data export (machine-readable copy) | ⚠️ | No one-click export yet |
| E6 | Retention periods defined + enforced | 🔧 | KYB kept `kyb_retention_years` (5, placeholder to confirm with counsel) after closure, then deleted by the daily clean-up; orphaned files removed; every run logged (CX-057, A-090). Trade-record retention not yet defined |
| E7 | Breach runbook (6-hour CERT-In) | ❌ | Not written (CX-055) |
| E8 | Privacy Policy matches reality | ⚠️ | Text outdated (CX-006) |
| E9 | Hosting location / cross-border (UAE) | 🔧 | Railway (Singapore) for testing; client's own server later — counsel to confirm |

## 7. Dependency vulnerabilities (31 Oct 2026)

| Package | Version | Advisories | Upgrade to | Severity / note |
|---|---|---|---|---|
| **next** (frontend) | 14.2.x | critical | next 16.x (breaking) or latest patched 14.x/15.x line | **Critical** — plan an upgrade |
| postcss (via next) | — | 1 | with next | High |
| zod | <4.6.6 | 1 | 4.6.7 (breaking) | High |
| source-map-js | 1.2.1 | 1 | `npm audit fix` | High (build-time) |
| **starlette** (FastAPI) | 0.40.0 | 7 | ≥ 1.3.1 (with a FastAPI upgrade) | High — request handling / DoS |
| **python-multipart** | 0.0.12 | 7 | ≥ 0.0.31 | High — upload parsing DoS |
| **cryptography** | 46.0.3 | 7 | ≥ 50.0.0 | High |
| jinja2 | 3.1.4 | 3 | ≥ 3.1.6 | Medium (templates are ours) |
| python-dotenv | 1.0.1 | 1 | ≥ 1.2.2 | Low |

---

## 8. Findings & actions (prioritised)

| # | Severity | Finding | Action | When |
|---|---|---|---|---|
| F1 | Critical | Shared admin password, no roles, non-revocable admin cookie | Named admins (super admin / reviewer), permissions, server-side admin sessions | Phase A |
| F2 | Critical | Next.js critical advisory | Upgrade Next.js (test the app after) | Now |
| F3 | High | Backend dependency advisories (Starlette, python-multipart, cryptography, Jinja2) | Upgrade FastAPI/Starlette, python-multipart, cryptography, Jinja2; run full tests | Now |
| F4 | High | Insecure defaults (DEBUG, session secrets) | Refuse to start in production with defaults (CX-001) | Phase A |
| F5 | High | `Secure` cookie flag tied to `CROSS_SITE_COOKIES` | Always `Secure` when not in debug / on HTTPS | Phase A (small) |
| F6 | High | No security headers; no `no-store` on personal data | Add headers middleware (X-Frame-Options `SAMEORIGIN` to keep PDF previews) | Phase A |
| F7 | High | No lockout, no password reset, concurrent sessions | Server-side sessions (one device), lockout, reset | Phase A |
| F8 | High | Files on disk, unencrypted, no malware scan | Private S3-compatible storage (MinIO on own server), ClamAV | Phase B |
| F9 | High | No 2FA | Mandatory 2FA, admins + users | Phase B (before launch) |
| F10 | Medium | In-memory rate limits | Redis-backed limiter | Phase B |
| F11 | Medium | Access logs lack actor ID | Add user/admin ID (not IP) to the request log | Phase A (small) |
| F12 | Medium | Audit log not tamper-evident | Hash chain + insert-only DB role | Phase A/B |
| F13 | Medium | CORS allows any localhost in production | Only in debug (CX-012) | Phase A (small) |
| F14 | Medium | Retention, breach runbook, privacy text | Agree with counsel; write runbook; update policy | Before launch |
| F15 | Low | DB network / roles / backups unverified | Verify on Railway; plan for own server | Phase B |
| F16 | Low | Old migration 0010 can't build a fresh SQLite DB | Fix or squash old migrations | Later |

## 9. Revised roadmap

| Phase | Scope |
|---|---|
| **Now** | F2, F3 dependency upgrades |
| **A — identity & access core** | F1 admins + roles (super admin, reviewer) + permission matrix test; F7 server-side sessions (one device, new login replaces old), device list, remote logout, lockout, password reset; F4 insecure defaults; F5 Secure cookie; F6 security headers + no-store; F11 actor in logs; F13 CORS; reveal reasons; IP-allowlist setting (off); super-admin-only countries/admins |
| **B — before launch** | F9 **mandatory 2FA (admins + users)**; F8 private encrypted file storage + malware scan; F10 Redis limits; F12 append-only audit; Vault/KMS keys; Cloudflare; central logs (180 days); DB network/roles/backups; IP allowlist on; F14 legal items; penetration test decision |
| **C — after launch** | Passkeys, admin SSO, row-level security, crypto-shredding, ISO 27001 / SOC 2 readiness |
