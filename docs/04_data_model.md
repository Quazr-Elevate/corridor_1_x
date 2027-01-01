# Cor1x data model — target schema (v1)

Status: **approved design, not yet implemented.** This replaces the current
schema (migrations up to `0018_hardening`). Implementation = one migration
(`0019_business_entity`) that moves existing data into this shape.

## Principles

1. **The business is the main entity.** Verification, documents, listings and
   contact reveals belong to the business, not to a person.
2. **Users are people who log in and belong to one business.** Today every
   user is the business `owner`; more users per business (RBAC) later means
   adding `users` rows — no data reshaping.
3. **Signup proves inbox ownership in place** (6-digit email code on the same
   screen). No admin approval and no documents at signup.
4. **Verification is enforced at the moment of action:** a listing is visible
   in the market, and a seller's contact can be revealed, only when the
   business(es) involved are `verified`. Admin reviews a business only after it
   presses "Send for verification".
5. Countries use ISO 3166-1 alpha-2 (`IN`, `AE`); currencies ISO 4217 (`INR`).
   All timestamps are UTC `timestamptz`. All primary keys are UUIDs.

## Overview

```
                        ┌───────────────────┐
                        │    businesses     │  the company — verified, trades
                        └───────────────────┘
                          ▲        ▲       ▲
              business_id │        │       │ business_id
        ┌─────────────────┘        │       └──────────────────┐
   ┌─────────┐          ┌──────────────────┐        ┌────────────────────┐
   │  users  │          │     products     │        │ business_documents │
   │ (people)│          │    (listings)    │        │    (KYB files)     │
   └─────────┘          └──────────────────┘        └────────────────────┘
                                 ▲
                      product_id │
                        ┌──────────────────┐
                        │ contact_reveals  │  buyer_business_id → businesses
                        └──────────────────┘  seller_business_id → businesses

   email_codes    — signup / password-reset codes, keyed by email (no FK)
   admin_actions  — append-only audit log (no FK)
```

## Enums

| Enum | Values |
|---|---|
| `business_status` | `draft` · `pending_verification` · `verified` · `rejected` |
| `user_role` | `owner` · `admin` · `member` (only `owner` used now) |
| `account_status` | `active` · `disabled` |
| `doc_status` | `pending` · `approved` · `rejected` |
| `email_code_purpose` | `signup` · `reset_password` · `invite` (only `signup` used now) |

## 1. `businesses`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| legal_name | varchar(200) | yes | filled on the Passport |
| legal_name_normalized | varchar(200) | yes | **unique**; lowercased/trimmed, synced automatically |
| entity_type | varchar(30) | yes | `proprietorship` · `partnership` · `llp` · `private_ltd` · `public_ltd` |
| industry | varchar(120) | yes | |
| operating_countries | char(2)[] | yes | ISO alpha-2 (JSON list on SQLite) |
| website_url | varchar(300) | yes | |
| website_normalized | varchar(300) | yes | **unique**; synced automatically |
| address_line | varchar(200) | yes | company address |
| city | varchar(100) | yes | shown in the market as "city, state" |
| state | varchar(100) | yes | |
| pincode | varchar(10) | yes | |
| country | char(2) | no | default `IN` |
| google_business_url | varchar(300) | yes | |
| facebook_url | varchar(300) | yes | |
| trade_position | varchar(10) | yes | `seller` · `buyer` · `both` |
| seller_type | varchar(60) | yes | miller/producer, exporter, trader, aggregator… |
| export_status | varchar(40) | yes | exporting · first-time · domestic only |
| target_markets | char(2)[] | yes | ISO alpha-2 |
| target_buyer_types | varchar(40)[] | yes | importer, wholesaler, retail chain, food processor, HoReCa… |
| company_introduction | text | yes | public "About us" |
| verification_status | business_status | no | default `draft` |
| verification_submitted_at | timestamptz | yes | set on "Send for verification" |
| verified_at | timestamptz | yes | set when admin approves |
| verification_rejected_reason | varchar(500) | yes | admin's note when rejected |
| created_at | timestamptz | no | default now() |
| updated_at | timestamptz | no | default now(), on update |
| deleted_at | timestamptz | yes | soft delete |

Indexes: `uq_businesses_legal_name_normalized`, `uq_businesses_website_normalized`
(unique, NULLs allowed), `ix_businesses_verification_status`.

**7 mandatory fields for "Send for verification"**: owner's full name,
position, phone (on `users`); legal_name, industry, operating_countries,
trade_position (on `businesses`).

## 2. `users`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| business_id | uuid | no | FK → businesses.id, ON DELETE RESTRICT; indexed, **not unique** |
| role | user_role | no | default `owner` — what the person may do in the app (permissions), unlike `position` |
| email | varchar(200) | no | **unique**, lowercased; the login handle (a verified work email) |
| password_hash | varchar(255) | no | bcrypt; set at signup |
| account_status | account_status | no | default `active` |
| email_verified_at | timestamptz | no | set at signup when the email code is confirmed |
| full_name | varchar(100) | no | one field — names don't always split into first/last |
| position | varchar(120) | yes | job title, free text (CEO, Director, Export Manager) — display only |
| phone | varchar(20) | yes | |
| phone_normalized | varchar(20) | yes | **unique**; digits and `+` only, synced automatically |
| session_version | integer | no | default 0; also stamped in the session cookie. Bumping it rejects every older cookie → logs out all devices (password change, "log out everywhere", account deletion) |
| consent_at | timestamptz | yes | terms/privacy acceptance (DPDP / PDPL) |
| consent_version | varchar(30) | yes | Edition accepted at signup. The legacy UI omits the field and records `2026-08-29`. The redesigned UI sends `2026-12-27`. |
| last_login_at | timestamptz | yes | |
| created_at | timestamptz | no | default now() |
| updated_at | timestamptz | no | default now(), on update |
| deleted_at | timestamptz | yes | soft delete (DPDP erasure; email anonymised) |

Indexes: `ix_users_business_id` (`uq_users_email` and `uq_users_phone_normalized` moved to `user_identities` in 0035).

## 3. `email_codes`

One-time 6-digit codes sent to an inbox. Keyed by email because the user does
not exist yet at signup.

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| email | varchar(200) | no | lowercased; indexed |
| purpose | email_code_purpose | no | `signup` now |
| code_hash | char(64) | no | SHA-256 of the code (+ server secret); never stored plain |
| attempts | integer | no | default 0; code is dead after 5 wrong tries |
| expires_at | timestamptz | no | 10 minutes after issue |
| verified_at | timestamptz | yes | set when the correct code is entered |
| consumed_at | timestamptz | yes | set when the account is created with it (single use) |
| created_at | timestamptz | no | default now() |

Index: `ix_email_codes_email_purpose` (email, purpose). Issuing a new code for
the same email + purpose invalidates older ones. Sending is rate-limited per
email and per IP.

## 4. `business_documents`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| business_id | uuid | no | FK → businesses.id, ON DELETE CASCADE; indexed |
| uploaded_by_user_id | uuid | yes | FK → users.id, ON DELETE SET NULL |
| doc_type | varchar(150) | no | e.g. "GST Certificate", "FSSAI License", "IEC" |
| original_filename | varchar(300) | no | |
| storage_key | varchar(400) | no | key in storage (local disk / S3) |
| mime_type | varchar(120) | no | detected from file bytes (PDF/JPEG/PNG/WEBP) |
| size_bytes | integer | no | max 10 MB |
| status | doc_status | no | default `pending` |
| rejection_reason | varchar(500) | yes | |
| reviewed_at | timestamptz | yes | |
| reviewed_by | varchar(200) | yes | admin email |
| uploaded_at | timestamptz | no | default now() |

Files are served only to users of the owning business and to admins.

## 5. `products` (listings)

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| business_id | uuid | no | FK → businesses.id, ON DELETE CASCADE — the owner |
| created_by_user_id | uuid | yes | FK → users.id, ON DELETE SET NULL |
| name | varchar(200) | no | 2–200 chars |
| category | varchar(50) | no | Rice · Sugar · Wheat · Pulses · Spices · Oilseeds · Cotton · Millets · Tea · Coffee · Other |
| variety | varchar(100) | yes | |
| origin_state | varchar(100) | yes | |
| packaging | varchar(50) | yes | Jute · PP woven · HDPE · Bulk · Other |
| quantity | numeric(12,2) | yes | ≥ 0 |
| unit | varchar(10) | no | `MT` · `kg` · `quintal`; default `MT` |
| moq | numeric(12,2) | yes | ≥ 0, ≤ quantity |
| price_per_unit | numeric(12,2) | yes | ≥ 0 |
| currency | char(3) | no | ISO 4217; default `INR` |
| description | text | yes | ≤ 5000 chars |
| photos | json | no | list of 1–5 URLs produced by our upload route |
| created_at | timestamptz | no | default now() |
| updated_at | timestamptz | no | default now(), on update |
| deleted_at | timestamptz | yes | soft delete (seller removes a listing) |

Indexes: `ix_products_business_id`, `ix_products_category_created_at`.

**Visible in the market** when: product not deleted AND owning business
`verified` AND not deleted.

## 6. `contact_reveals`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| buyer_business_id | uuid | no | FK → businesses.id, ON DELETE CASCADE |
| revealed_by_user_id | uuid | yes | FK → users.id, ON DELETE SET NULL |
| seller_business_id | uuid | no | FK → businesses.id, ON DELETE CASCADE |
| product_id | uuid | no | FK → products.id, ON DELETE CASCADE |
| revealed_at | timestamptz | no | default now() |

Constraints: **unique (buyer_business_id, product_id)**; index
(buyer_business_id, revealed_at) for the 20-per-hour limit per buyer business.
Rule: buyer and seller businesses must both be `verified`; a business cannot
reveal its own listing.

## 7. `admin_actions`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| admin_email | varchar(200) | no | |
| action | varchar(50) | no | `business.verify` · `business.reject` · `business.update` · `doc.approve` · `doc.reject` |
| target_type | varchar(30) | no | `business` · `user` · `document` |
| target_id | varchar(64) | no | target UUID as text |
| reason | varchar(500) | yes | |
| details | json | yes | e.g. edited field names |
| created_at | timestamptz | no | default now() |

Indexes: (target_type, target_id), (created_at). Admin login stays
environment-configured (single operator); an `admin_users` table comes when
there is more than one operator.

## Flows on this schema

**Signup (one screen)**
1. User enters work email → domain check (no free-mail / disposable) →
   `email_codes` row (`signup`, 10 min) → code emailed.
2. User enters the code → `verified_at` set.
3. Full name, position, password, terms consent appear → submit →
   in one transaction: `businesses` (`draft`), `users` (`owner`, `active`,
   `email_verified_at`), code `consumed_at` → logged in.

**Browse** — any logged-in user can explore the market.

**Verify the business** — fill the Passport (7 mandatory fields, optional
documents) → "Send for verification" → `pending_verification` → admin approves
(`verified`) or rejects (`rejected` + reason) → `admin_actions` row + email.

**Sell** — listings can be created any time; visible only once `verified`.

**Buy** — revealing a seller's contact requires both businesses `verified`.

**Future** — password reset reuses `email_codes` (`reset_password`); team
members are invited with `email_codes` (`invite`) and get `users` rows with the
same `business_id` and `admin`/`member` roles.

## Migration from the current schema (`0019_business_entity`)

| Current | Target |
|---|---|
| `business_profiles` | renamed `businesses`; per-user 1:1 link dropped |
| `users.status` (verification part) + `verification_submitted_at`, `verified_at`, `verification_rejected_reason` | moved to `businesses` (`verified`→`verified`, `rejected`→`rejected`, `pending_verification`→`pending_verification`, else `draft`) |
| `users` | gains `business_id`, `role` (`owner`), `account_status` (`active`), person fields from `profiles` |
| `profiles.full_name`, `phone`, `position`, `consent_*` | → `users` |
| `profiles.department` | dropped |
| `profiles.address_line`, `city`, `state`, `pincode`, `country`, `google_business_url`, `facebook_url` | → `businesses` (country converted to ISO alpha-2) |
| `profiles.website_url` | → `businesses.website_url` if the business has none |
| `profiles` | dropped |
| `verification_docs` | renamed `business_documents`; `cert_type`→`doc_type`, `filename`→`original_filename`, `stored_path`→`storage_key`; `user_id` → `business_id` + `uploaded_by_user_id` |
| `products.user_id` | → `business_id` + `created_by_user_id`; new `currency` (`INR`), `deleted_at` |
| `contact_reveals.buyer_id` / `seller_id` | → `buyer_business_id` + `revealed_by_user_id` / `seller_business_id` |
| `temp_credentials` | dropped; replaced by `email_codes` |
| `users.must_change_password`, `UserStatus.active` | dropped |
| business columns `main_objective`, `business_role`, `nature_of_business`, `business_type`, `udyam`, `bank_*`, `ifsc_verified_at`, `onboarded_at` | dropped |
| 3-letter country codes in arrays | converted to alpha-2 |

Every existing user gets exactly one business (their current business profile,
or a new `draft` one) and becomes its `owner`. **Accounts that never set a real
password (only ever had a temporary password) are deleted** by the migration,
together with their business data — there is no production data yet.

## Why each users / email_codes / contact_reveals column exists

- `role` vs `position`: role = permissions (system-set), position = job title
  (display). They can differ (an Export Manager may own the account).
- `consent_at` / `consent_version`: proof of Terms/Privacy acceptance and which
  version, required by DPDP (India) / PDPL (UAE).
- `email_codes.created_at`: resend cooldown, per-email/IP send limits, cleanup;
  `verified_at`: gates the account-creation step and bounds it to 30 minutes;
  `consumed_at`: single use, funnel metrics.
- `contact_reveals`: the ledger of introductions — idempotent re-display,
  anti-scraping limit, proof of introduction (circumvention), seller interest
  insight, buyer "my contacts", ops visibility and analytics.

## Indexes and table-level constraints

Rule: every index below exists because a real query needs it (or it backs a
uniqueness/integrity rule). No speculative indexes — each one costs write speed.
Integrity rules live in the database (UNIQUE / CHECK / FK), so a bug or a race in
application code can never store bad data. Partial indexes (`WHERE …`) work on
both Postgres and SQLite.

### businesses
| Name | Definition | Why |
|---|---|---|
| `uq_businesses_legal_name_normalized` | UNIQUE (legal_name_normalized) WHERE deleted_at IS NULL | one live company per legal name (deleted ones don't block re-registration) |
| `uq_businesses_website_normalized` | UNIQUE (website_normalized) WHERE deleted_at IS NULL | one live company per website |
| `ix_businesses_verification_queue` | (verification_status, verification_submitted_at) | admin KYB queue (pending, oldest first); market join on `verified` |
| `ck_businesses_trade_position` | CHECK trade_position IN ('seller','buyer','both') OR NULL | |
| `ck_businesses_entity_type` | CHECK entity_type IN (…5 values…) OR NULL | |
| `ck_businesses_country` | CHECK length(country) = 2 | ISO alpha-2 |
| `ck_businesses_verified_has_date` | CHECK verification_status <> 'verified' OR verified_at IS NOT NULL | state consistency |
| `ck_businesses_rejected_has_reason` | CHECK verification_status <> 'rejected' OR verification_rejected_reason IS NOT NULL | the user always sees why |
| `ck_businesses_submitted_has_date` | CHECK verification_status = 'draft' OR verification_submitted_at IS NOT NULL | |

### users
| Name | Definition | Why |
|---|---|---|
| `uq_users_email` | UNIQUE (email) | login lookup + one account per email |
| `ck_users_email_lowercase` | CHECK email = lower(email) | stops `A@x.com` / `a@x.com` duplicates |
| `uq_users_phone_normalized` | UNIQUE (phone_normalized) WHERE deleted_at IS NULL | one live account per phone |
| `uq_users_one_owner_per_business` | UNIQUE (business_id) WHERE role = 'owner' AND deleted_at IS NULL | exactly-one-owner rule, ready for teams |
| `ix_users_business_id` | (business_id) | users of a business; FK lookups |
| `ck_users_session_version` | CHECK session_version >= 0 | |

### email_codes
| Name | Definition | Why |
|---|---|---|
| `ix_email_codes_lookup` | (email, purpose, created_at DESC) | latest code for an email; cooldown + "5 per hour" counts |
| `ix_email_codes_expires_at` | (expires_at) | cleanup job |
| `ck_email_codes_attempts` | CHECK attempts BETWEEN 0 AND 5 | |
| `ck_email_codes_order` | CHECK consumed_at IS NULL OR verified_at IS NOT NULL | can't consume an unverified code |

### business_documents
| Name | Definition | Why |
|---|---|---|
| `ix_business_documents_business` | (business_id, uploaded_at DESC) | a business's documents, newest first |
| `ix_business_documents_pending` | (uploaded_at) WHERE status = 'pending' | admin document queue |
| `ix_business_documents_uploaded_by` | (uploaded_by_user_id) | FK (SET NULL on user delete) |
| `ck_business_documents_size` | CHECK size_bytes > 0 AND size_bytes <= 10485760 | 10 MB cap |
| `ck_business_documents_rejected_reason` | CHECK status <> 'rejected' OR rejection_reason IS NOT NULL | |

### products
| Name | Definition | Why |
|---|---|---|
| `ix_products_market` | (category, created_at DESC) WHERE deleted_at IS NULL | public market: category filter, newest first |
| `ix_products_market_all` | (created_at DESC) WHERE deleted_at IS NULL | market "All" view |
| `ix_products_business` | (business_id, created_at DESC) WHERE deleted_at IS NULL | seller's listings page; visibility join |
| `ix_products_created_by` | (created_by_user_id) | FK (SET NULL) |
| `ck_products_category` | CHECK category IN (11 values) | |
| `ck_products_unit` | CHECK unit IN ('MT','kg','quintal') | |
| `ck_products_currency` | CHECK length(currency) = 3 | ISO 4217 |
| `ck_products_amounts` | CHECK quantity >= 0 AND moq >= 0 AND price_per_unit >= 0 (each when not NULL) | |
| `ck_products_moq_le_quantity` | CHECK moq IS NULL OR quantity IS NULL OR moq <= quantity | |
| `ck_products_name_length` | CHECK length(trim(name)) >= 2 | |

### contact_reveals
| Name | Definition | Why |
|---|---|---|
| `uq_contact_reveals_buyer_product` | UNIQUE (buyer_business_id, product_id) | reveal once; idempotent re-display |
| `ix_contact_reveals_buyer_time` | (buyer_business_id, revealed_at DESC) | 20-per-hour limit; buyer's "my contacts" |
| `ix_contact_reveals_seller_time` | (seller_business_id, revealed_at DESC) | seller insight ("8 buyers viewed you") |
| `ix_contact_reveals_product` | (product_id) | per-listing interest; FK cascade |
| `ix_contact_reveals_revealed_by` | (revealed_by_user_id) | FK (SET NULL) |
| `ck_contact_reveals_not_self` | CHECK buyer_business_id <> seller_business_id | no self-reveal |

### admin_actions
| Name | Definition | Why |
|---|---|---|
| `ix_admin_actions_target` | (target_type, target_id, created_at DESC) | history of one business/user/document |
| `ix_admin_actions_created_at` | (created_at DESC) | recent activity feed |
| `ix_admin_actions_admin` | (admin_email, created_at DESC) | per-operator audit |

### Later, when the catalog grows (not now)
Market text search uses `ILIKE '%term%'`, which no normal index can speed up.
Past ~10k listings, add Postgres `pg_trgm` GIN indexes on `products.name` and
`products.description` (or full-text search). Not needed at current scale.

## Exchange rates (multi-currency prices)

Principle: **a listing's price is never changed** — it is stored exactly as the
seller entered it (`price_per_unit` + `currency`). Conversion is only for
display and for comparing/filtering across currencies. The common unit is
**USD** (international commodity trade is quoted in USD/MT).

### 8. `exchange_rates`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK |
| base | char(3) | no | always `USD` |
| quote | char(3) | no | ISO 4217, e.g. `INR`, `AED` |
| rate | numeric(18,8) | no | 1 USD = `rate` × quote; > 0 |
| as_of | date | no | the day the rate applies to |
| source | varchar(50) | no | `frankfurter` · `fawazahmed0` · `pegged` · `manual` |
| fetched_at | timestamptz | no | default now() |

Constraints / indexes:
| Name | Definition | Why |
|---|---|---|
| `uq_exchange_rates_quote_day` | UNIQUE (base, quote, as_of) | one rate per currency per day |
| `ix_exchange_rates_latest` | (quote, as_of DESC) | "latest rate for X" |
| `ck_exchange_rates_rate_positive` | CHECK rate > 0 | |
| `ck_exchange_rates_codes` | CHECK length(base) = 3 AND length(quote) = 3 | |

### Changes to `products`

| Column | Type | Null | Notes |
|---|---|---|---|
| price_usd | numeric(14,2) | yes | `price_per_unit ÷ rate(currency)`; NULL when there is no price |
| price_usd_as_of | date | yes | which day's rate produced `price_usd` |

| Name | Definition | Why |
|---|---|---|
| `ix_products_market_price` | (category, price_usd) WHERE deleted_at IS NULL | market price-range filter |
| `ck_products_price_usd` | CHECK price_usd IS NULL OR price_usd >= 0 | |

`price_usd` is set when a listing is created/edited (latest rate) and refreshed
for all listings after each daily rate fetch.

### Change to `users`

| Column | Type | Null | Notes |
|---|---|---|---|
| display_currency | char(3) | no | currency the user sees converted prices and types filter amounts in; default from the business country (IN → INR, AE → AED, else USD); user-changeable |

`ck_users_display_currency`: CHECK display_currency IN the supported list.

### Supported currencies
`INR`, `AED`, `USD` now (one config list; adding a currency = adding its code).
`USD`→`USD` = 1. `AED` is pegged (3.6725) and used as a fallback if no provider
returns it.

### Rate fetching
- A daily job (and on backend start if today's rates are missing) fetches
  USD-based rates for the supported currencies.
- Provider order: **Frankfurter v2** (`api.frankfurter.dev/v2/rates`, free, no
  key, open source, self-hostable) → **fawazahmed0 currency-api** (jsDelivr
  CDN, free, no key) → keep the last stored rates.
- Implemented as a swappable integration (`app/integrations/fx`), like email
  and SMS; a `console`/static provider serves fixed rates in tests and offline
  development.
- The app never calls the external API while a user waits — requests read the
  `exchange_rates` table only.

### Display & filtering rules
- Cards show the seller's real price first, conversion second:
  `AED 520 / MT · ≈ ₹11,800` (the "≈" part only when the viewer's display
  currency differs; labelled indicative, with the rate date on hover).
- The market price filter takes min/max in the viewer's display currency,
  converts them to USD and filters on `price_usd`.
- Deals are always in the seller's currency.

---

## KYB profile (`0021_kyb_profile`)

Approved 2026-10-24. Sign-up collects **full name, country, company name and
work email**; the 6-digit code proves the email; then the user sets a
password. The business profile (logo, banner, KYB entries) can be skipped and
completed later; a quick tour is offered on first sign-in.

### 9. `kyb_document_types` (new) — admin-managed list per country

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | PK | |
| `country` | char(2) | no | `IN`, `AE`… |
| `code` | varchar(40) | no | slug: `gstin`, `pan`, `udyam`, `iec`, `fssai`, `trade_licence`, `trn` |
| `name` | varchar(150) | no | dropdown label |
| `input_kind` | enum `kyb_input_kind` | no | `value` · `file` · `value_or_file` · `value_and_file` |
| `value_pattern` | varchar(200) | yes | format check (full match) |
| `value_placeholder` | varchar(60) | yes | |
| `help_text` | varchar(300) | yes | |
| `is_mandatory` | bool | no | required before KYB submission (default false) |
| `is_unique` | bool | no | one value per business across the platform (default true) |
| `sort_order` | smallint | no | default 0 |
| `active` | bool | no | hidden instead of deleted (default true) |
| `created_at` / `updated_at` | timestamptz | no | |

Constraints: `uq_kyb_document_types_country_code (country, code)`,
`ck_kyb_document_types_country`, `ck_kyb_document_types_code`,
`ck_kyb_document_types_no_aadhaar` (codes `aadhaar` / `aadhar` refused —
Aadhaar Act). Index `ix_kyb_document_types_dropdown (country, active, sort_order)`.

Seed: **IN** — GSTIN (value, mandatory), PAN (value, mandatory), Udyam (value),
IEC (value, "needed to export"), FSSAI (value + file). **AE** — Trade licence
(file, mandatory), TRN (value).

### Changes to `business_documents` — one row = one KYB entry

| Column | Change |
|---|---|
| `document_type_id` | **new** uuid → `kyb_document_types` (`ON DELETE RESTRICT`); null = "Other" |
| `doc_type` | kept — the type's name, or the custom name typed for "Other" |
| `value_encrypted` | **new** text — AES-256-GCM ciphertext; plain values are never stored |
| `value_key_version` | **new** smallint — key that encrypted it (rotation) |
| `value_hash` | **new** char(64) — HMAC-SHA256 of the normalised value (duplicate checks) |
| `value_last4` | **new** varchar(4) — masked display hint |
| `value_unique` | **new** bool — copied from the type's `is_unique` when saved |
| `original_filename`, `storage_key`, `mime_type`, `size_bytes` | now **nullable** — a file is optional |
| `updated_at` | **new** — entries can be corrected |

Constraints: `ck_business_documents_has_content` (value or file),
`ck_business_documents_file_complete` / `ck_business_documents_value_complete`
(all-or-none), `ck_business_documents_size` (null or 1 B–10 MB),
`ck_business_documents_doc_type`, existing `ck_business_documents_rejected_reason`.
Partial unique indexes: `uq_business_documents_business_type
(business_id, document_type_id) WHERE document_type_id IS NOT NULL` and
`uq_business_documents_unique_value (document_type_id, value_hash) WHERE
value_unique AND value_hash IS NOT NULL AND status <> 'rejected'`.

Existing rows keep their file and name and appear as "Other".

### Other column changes

* `businesses.logo_key`, `businesses.banner_key` — varchar(400), public images (dashboard hero).
* `users.tour_completed_at` — timestamptz; null → show the quick tour.

### Encryption keys (configuration, never in the database or git)

* `KYB_ENC_KEYS` — `version:base64key` list; newest encrypts, all decrypt.
* `KYB_HASH_KEY` — separate key for `value_hash`.
* Production refuses to start without them; development uses a marked local key.

### Access

| Data | Owner | Other businesses / public | Admin |
|---|---|---|---|
| Logo, banner, company name, verified badge | ✓ | ✓ | ✓ |
| KYB value, masked | ✓ | ✗ | ✓ |
| KYB value, full (dedicated reveal call) | ✓ own | ✗ | ✓ — logged `kyb.value_viewed` |
| KYB file | ✓ own | ✗ | ✓ — reason required, logged `kyb.file_viewed` |

### KYB submission rule

Company name + registered address with country + every **mandatory** document
type for that country. Logo, banner and other profile fields are optional.

---

## Combined KYB review (`0022_reject_items`)

Approved 2026-10-31.

* `businesses.verification_rejected_items` — JSON list, nullable. Keys the
  admin ticked when rejecting: profile fields (`legalName`, `addressLine`,
  `country`) and KYB entries (`kyb:<code>` for listed documents,
  `doc:<entry id>` for "Other"). Flagged entries are rejected with the same
  reason. Cleared on resubmit and on approval.

Rules (API, not schema):

* **Countries** — a country exists only once an admin adds it *together
  with* its documents (`POST /admin/kyb/countries`, ≥ 1 required). The last
  active required document of a country can't be hidden or made optional.
  Businesses may only pick set-up countries (`GET /kyb/countries`).
* **One review** — `/admin/verify` reviews profile and documents together.
  Approving a business approves its pending documents. The queue also lists
  verified businesses with new pending documents (reviewed per document; the
  business stays verified).
* **Re-review** — a verified business that changes its company name,
  address or country, or adds / changes / removes a *required*
  document, goes back to `pending_verification` (its listings leave the
  market until re-approved). The UI asks for confirmation first.

---

## Countries (`0023_countries`)

Approved 2026-10-31.

### 10. `countries`

| Column | Type | Null | Notes |
|---|---|---|---|
| `code` | char(2) | PK | ISO 3166-1 alpha-2; `ck_countries_code` (2 upper-case letters) |
| `name` | varchar(100) | no | unique (`uq_countries_name`) |
| `flag` | varchar(8) | yes | emoji |
| `dial_code` | varchar(6) | yes | `+91`; `ck_countries_dial_code` |
| `default_currency` | char(3) | no | INR / AED / USD (`ck_countries_default_currency`) — a new user's display currency |
| `active` | bool | no | open for onboarding; false = paused (existing businesses unaffected) |
| `created_by` / `updated_by` | varchar(200) | no | admin email or `system` |
| `created_at` / `updated_at` | timestamptz | no | |

Index `ix_countries_active`. Never deleted.

Foreign keys (ON DELETE RESTRICT): `businesses.country` → `countries.code`
(`fk_businesses_country`), `kyb_document_types.country` → `countries.code`
(`fk_kyb_document_types_country`). `operating_countries` / `target_markets`
stay free lists (informational).

Seed: India and the UAE, plus every code already used by businesses or
document types (known codes from a 20-country reference; unknown codes as a
paused placeholder named by its code).

Rules: a country is offered to businesses when `active` **and** it has an
active required document. `POST /admin/kyb/countries` creates (or completes a
seeded) country together with its documents; `PATCH /admin/kyb/countries/{code}`
edits details or pauses / resumes. Every country is typed in full by the
admin — there is no built-in country list and no address-form labels
(dropped in 0036). Changes are audited (`kyb_country.create` / `kyb_country.update`).

## Identity & access (`0024_identity_access`)

Phase A of the security plan (`docs/05_security_review.md`). Signed cookies
are replaced by server-side sessions; every cookie issued before 0024 stops
working (users sign in again).

### 11. `admin_users` — named admin accounts

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | PK | |
| `email` | varchar(200) | no | unique (`uq_admin_users_email`), lower-case (`ck_admin_users_email_lowercase`) |
| `full_name` | varchar(100) | no | |
| `role` | enum `admin_role` | no | `super_admin` \| `reviewer` (permissions in `app/modules/admin/permissions.py`) |
| `status` | enum `admin_status` | no | `active` \| `disabled` (disabling ends the session) |
| `password_hash` | varchar(255) | no | bcrypt |
| `must_change_password` | bool | no | temporary password — only `/admin/me` + `/admin/change-password` until changed |
| `password_changed_at` | timestamptz | yes | |
| `failed_login_count` / `lockout_count` / `locked_until` | int / int / timestamptz | no / no / yes | lockout (below) |
| `last_login_at` | timestamptz | yes | |
| `created_by` | varchar(200) | no | creator's email or `bootstrap` |
| `created_at` / `updated_at` | timestamptz | no | |

Empty after the migration: signing in with `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH`
while it is empty creates the first super admin.

| Permission | super_admin | reviewer |
|---|---|---|
| `dashboard.view`, `users.view`, `users.edit` | ✓ | ✓ |
| `kyb.review` (verify / reject businesses and documents) | ✓ | ✓ |
| `kyb.sensitive_view` (reveal numbers, open files — audited) | ✓ | ✓ |
| `catalog.view` (countries, document types) | ✓ | ✓ |
| `catalog.manage` (create / edit countries, document types) | ✓ | |
| `accounts.security` (unlock traders, sign them out) | ✓ | |
| `admins.manage` (create / edit / reset / unlock / sign out admins) | ✓ | |

### 12. `user_sessions` / `admin_sessions` — server-side sessions

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | PK | |
| `user_id` / `admin_user_id` | uuid | no | FK → `users` / `admin_users`, ON DELETE CASCADE |
| `token_hash` | char(64) | no | SHA-256 of the cookie token; unique |
| `created_at` | timestamptz | no | |
| `last_seen_at` | timestamptz | no | refreshed ≤ once a minute; idle expiry = this + idle TTL |
| `expires_at` | timestamptz | no | absolute cap |
| `revoked_at` / `revoked_reason` | timestamptz / varchar(30) | yes | `logout`, `replaced`, `logout_all`, `password_changed`, `password_reset`, `account_deleted`, `account_disabled`, `admin_revoked` |
| `ip_prefix` | varchar(64) | yes | truncated IP — IPv4 /24, IPv6 /48 (never the full address) |
| `user_agent` | varchar(200) | yes | |

Partial unique index `uq_*_one_active` on the owner where `revoked_at IS NULL`
→ **one active session per admin**; a trader keeps up to five (0032, A-044), the next sign-in revoking the oldest
(`replaced`). Timeouts: traders 12 h idle / 7 days absolute; admins 30 min /
8 h (`USER_SESSION_*`, `ADMIN_SESSION_*`).

### 13. `auth_events` — security log

`subject_type` (`user` | `admin`), `subject_id` (null for an unknown email —
the email isn't stored), `event` (`login_succeeded`, `login_failed`,
`locked`, `locked_support`, `unlocked`, `logout`, `session_replaced`,
`sessions_revoked`, `password_changed`, `password_reset_requested`,
`password_reset`), `ip_prefix`, `user_agent`, `details` (JSON), `created_at`.
Indexes `ix_auth_events_subject`, `ix_auth_events_created_at`.

### Changes to `users` and `admin_actions`

* `users.failed_login_count`, `users.lockout_count` (≥ 0 checks), `users.locked_until`.
  Lockout: 5 wrong passwords → 15 min; the next → 30 min; the 3rd lockout →
  locked until support unlocks (`lockout_count ≥ 3`, `locked_until` null).
  A successful sign-in resets both counters; a password reset clears a
  temporary lock but not a support lock.
* `admin_actions.admin_user_id` → `admin_users.id` (ON DELETE SET NULL; null
  for rows before 0024). `admin_email` is kept for readability.
* `users.session_version` is no longer read (kept for history; still bumped).

## Two-factor columns (`0025_totp_columns`)

Columns only; nothing reads or writes them until 2FA ships in Phase B
(build plan 1.2, CX-070). Added now so that change is a screen, not a
migration on a full table.

| Table | Column | Type | Notes |
|---|---|---|---|
| `users`, `admin_users` | `totp_secret_encrypted` | text, null | AES-256-GCM ciphertext (`core/crypto.py`) |
| `users`, `admin_users` | `totp_secret_key_version` | smallint, null | Key version the secret was written under |
| `users`, `admin_users` | `backup_codes` | JSON, null | Hashes of one-time backup codes, never the codes |

`ck_users_totp_secret_pair` / `ck_admin_users_totp_secret_pair`: the secret
and its key version are both set or both null.

## Listing review (`0026_listing_review`)

Build plan section 03. Listings are reviewed before they reach the market,
carry commercial terms and template-driven specifications, and can hold
certificates.

### Changes to `products`

| Column | Type | Notes |
|---|---|---|
| `status` | varchar(20), default `draft` | `draft`, `under_review`, `published`, `rejected`, `paused`. Changed only by `catalog/lifecycle.transition` |
| `submitted_at`, `published_at`, `reviewed_at` | timestamptz, null | Review trail |
| `reviewed_by` | uuid, null, FK `admin_users` (SET NULL) | Last reviewer |
| `rejection_reason` | varchar(500), null | Shown to the seller |
| `pending_revision` | JSON, null | Reviewed fields a seller changed on a published listing; applied on approval |
| `revision_submitted_at` | timestamptz, null | When the edit was sent |
| `revision_rejection_reason` | varchar(500), null | Why the last edit was turned down |
| `grade`, `hs_code`, `origin_country`, `port_of_loading` | text, null | Commercial terms |
| `incoterms` | JSON list, default `[]` | EXW, FOB, CIF, CFR, DAP, DDP |
| `price_max` | numeric(12,2), null | `price_per_unit` is the range minimum |
| `price_usd_max` | numeric(14,2), null | USD mirror of `price_max` |
| `price_valid_until` | date, null | |
| `lead_time_days` | integer, null | |
| `capacity_per_month`, `capacity_unit` | numeric(12,2) / varchar(10), null | |

Checks: `ck_products_status`, `ck_products_price_range` (a maximum needs a
minimum and is not below it), `ck_products_lead_time`, `ck_products_capacity`.
Index `ix_products_review_queue (status, submitted_at)` on live rows.

Market rule: a product is visible when `status = 'published'`, it is not
deleted, and its business is verified and not deleted.

Backfill: listings of verified businesses became `published`; all others
`draft`. Existing prices became a one-point range.

### 14. `spec_parameters` — category specification template

`id`, `category`, `code` (unique per category, lower-case), `name`,
`value_type` (`number` | `text`), `unit`, `default_operator` (`MIN` | `MAX` |
`EQ`), `test_method`, `is_required`, `sort_order`, `active`, timestamps.
Never deleted; retire with `active = false`.

### 15. `product_specs` — a listing's values

`id`, `product_id` (FK, CASCADE), `parameter_id` (FK, RESTRICT),
`value_number` numeric(14,4) or `value_text` (exactly one), `operator`,
`test_method`. Unique `(product_id, parameter_id)`.

### 16. `certificate_types`

`id`, `category` (a product category, or `*` for every category), `code`,
`name`, `help_text`, `is_required`, `sort_order`, `active`, timestamps.

### 17. `product_certificates`

`id`, `product_id` (FK, CASCADE), `certificate_type_id` (FK, RESTRICT),
`storage_key`, `original_filename`, `mime_type`, `size_bytes`, `visibility`
(`internal` | `downloadable`), `visibility_set_by` (FK `admin_users`),
`visibility_set_at`, `uploaded_by_user_id`, `created_at`. One file per
`(product_id, certificate_type_id)`; replacing it resets it to `internal`.

### 18. `certificate_downloads` — append-only download log

`id`, `certificate_id`, `product_id`, `buyer_business_id`, `user_id`,
`downloaded_at`.

---

## Identity vault (`0027_identity_vault`)

Build plan section 18 (decisions A-026 to A-029). A company's name, address
and website live in one table that only `app/modules/masking` reads. Every
other module holds `businesses.company_code`.

### 19. `business_identities` — the vault row of a business

| Column | Type | Notes |
|---|---|---|
| `business_id` | uuid, PK, FK `businesses` (CASCADE) | One row per business |
| `legal_name` | varchar(200), null | |
| `legal_name_normalized` | varchar(200), null | UNIQUE `uq_business_identities_legal_name_normalized`; synced by the model |
| `website_url` | varchar(300), null | |
| `website_normalized` | varchar(300), null | UNIQUE `uq_business_identities_website_normalized` |
| `address_line` | varchar(400), null | The whole registered address in one block (0036 folded `city` and `pincode` into it). `state` and `country` stay on `businesses` for the market |
| `google_business_url`, `facebook_url` | varchar(300), null | |
| `created_at`, `updated_at` | timestamptz | |

The row is **deleted** when the business is erased, so the two UNIQUE indexes
are plain (no `WHERE deleted_at IS NULL`) and a name is free again after
erasure.

### Changes to `businesses`

| Column | Change | Notes |
|---|---|---|
| `legal_name`, `legal_name_normalized`, `website_url`, `website_normalized`, `address_line`, `city`, `pincode`, `google_business_url`, `facebook_url` | removed | Moved to `business_identities`, with their two partial indexes |
| `company_code` | added, varchar(12), null, UNIQUE `uq_businesses_company_code` | `{ISO2}-{6 random digits}`. Issued the first time the business is verified; never changed or reused |

Backfill: every live business gets a vault row with its values; a
soft-deleted business gets none; every verified business gets a code.

Not moved in M2: `users.full_name`, `users.email` and `users.phone`. Sign-in
reads the email, so they stayed on `users` until `0035_user_identity_vault`
moved them to `user_identities` (CX-149, below).

### Audit actions added (in `admin_actions`)

| Action | Written when | Details |
|---|---|---|
| `identity.unmasked` | An admin opens an account, a listing under review, or looks a company up by its code | `purpose`, `company_code`; `reason` for a code lookup. Never the name |
| `identity.bulk_access` | An admin passes 40 unmasks in an hour (once per hour) | `threshold`, `window_sec` |

---

## Credits (`0028_credits`)

Build plan section 17 (decisions A-031, A-032). Credits pay for platform
actions. They are separate from the trade ledger of M5 and never carry trade
money. Every amount of money here is an integer in the currency's minor unit.

| # | Table | What | Key rules |
|---|---|---|---|
| 20 | `credit_wallets` | One row per company: `balance`, `plan_code`, `plan_expires_at` | `ck_credit_wallets_balance` (`balance >= 0`). Created on first read |
| 21 | `credit_ledger` | Append-only lines: `entry_type`, `amount`, `balance_after`, `free`, `reference_type`/`reference_id`, `idempotency_key` | UNIQUE (`business_id`, `idempotency_key`). A spend type has `amount <= 0`, a top-up type `amount > 0` (`ck_credit_ledger_sign`). Never updated or deleted |
| 22 | `credit_free_quotas` | Free uses of an action per registration number: `action`, `registration_hash`, `allowance`, `used` | UNIQUE (`action`, `registration_hash`); `used <= allowance`. Outlives the account |
| 23 | `credit_prices` | Credits per paid action; `is_placeholder` until the client sets it | One row per action |
| 24 | `credit_plans` | Plans (`period_days`) and top-ups on sale: `credits`, `price_minor`, `currency` | UNIQUE `code`; a plan has a period, a top-up has none |
| 25 | `plan_purchases` | One checkout, with the plan's terms copied in; `status` created / paid / failed; `invoice_number` | UNIQUE (`provider`, `provider_order_id`); UNIQUE `invoice_number` |
| 26 | `payment_events` | Webhook deliveries and what was done with each (`outcome`) | UNIQUE (`provider`, `event_id`) makes a redelivery harmless |
| 27 | `idempotency_keys` | The stored answer to a request that must not run twice | UNIQUE (`business_id`, `route`, `key`) |

Entry types: `RFQ_POST`, `OFFER_UNLOCK`, `RFQ_VIEW`, `LISTING_BOOST`,
`AI_QUERY`, `SAMPLE_FEE` (spends); `PLAN_PURCHASE`, `TOP_UP`; `ADJUSTMENT`,
`REVERSAL`.

The balance always equals the sum of the company's ledger lines. A spend is
one `UPDATE … WHERE balance + amount >= 0` and one ledger insert in the same
transaction. `registration_hash` is the keyed hash of the company's first
required KYB number (`business_documents.value_hash`), so the free quota
follows the registration number, not the account.

Seeded prices and plans are placeholders (A-031).

---

## Deals and RFQs (`0029_deals_rfqs`)

Build plan sections 05 and 20 (decisions A-033 to A-042).

| # | Table | What | Key rules |
|---|---|---|---|
| 28 | `deals` | A trade in progress: `code` (`DL-48291357`), buyer, seller (null until M4), `status`, `cancel_reason`, `version` | UNIQUE `code`; `ck_deals_status` (16 states); a cancelled deal has a reason; buyer ≠ seller. `status` changes only in `modules/deals/machine.py` |
| 29 | `deal_events` | Append-only trail: `from_status`, `to_status`, `action`, `actor_type` (user / admin / system), `actor_id`, `details` | One row per state change, plus the one that opens the deal |
| 30 | `rfqs` | A buyer's request: kind, listing, category, product, variety, grade, `specs` (JSON snapshot of the buyer's limits), quantity, unit, packaging, `certificate_type_ids`, target price range (minor units, desk only), currency, incoterms, payment terms, delivery country, port, window, notes; `status`, `expires_at`, `desk_reason` | UNIQUE `deal_id`; `draft` rows have no deal; statuses draft, submitted, held, matched, rejected, unmatched, expired |
| 31 | `rfq_matches` | A seller proposed or confirmed for an RFQ: `listing_id`, `status` (proposed / confirmed / removed), `source` (rule / desk), `reasons` (each hard rule and how it was met), `viewed_at` | UNIQUE (`rfq_id`, `seller_business_id`) |
| 32 | `held_countries` | Countries whose RFQs stop for a compliance look | Starts empty; the list is the client's (A-039) |
| 33 | `trade_settings` | The desk's numbers: `rfq_open_days`, `quote_valid_days`, `min_margin_pct`, `fx_buffer_pct`, `freight_max_age_days` | `is_placeholder` until an admin sets it (A-037, A-040) |

`admin_role` gains `trade_desk` and `desk_manager`.

Prices on an RFQ are integers in the currency's minor unit, per `unit`.
The deal transition table is `MOVES` in `modules/deals/machine.py`: the 24
edges of the diagram in `07_development_flow.md` §8.

---

## Quotes, cost sheets and offers (`0030_quotes_offers`)

Build plan section 06. Three records for three audiences. Every price is an
integer in the currency's minor unit, per `unit`.

| # | Table | Who reads it | What | Key rules |
|---|---|---|---|---|
| 34 | `quotes` | The seller and the desk | The seller's price (`price_minor`, the purchase price), currency, quantity, incoterm, port, lead time, payment terms, `valid_until`, `specs` (an answer per required limit), notes | UNIQUE `match_id`: one quote per seller per RFQ |
| 35 | `cost_sheets` | The desk only | Purchase price and seven cost lines per unit in the purchase currency; `deal_currency`, `fx_rate`, `fx_as_of`, `fx_buffer_pct`; `margin_pct`, `min_margin_pct`; `sell_price_minor`; `status` draft / pending_approval / ready / published; `created_by`, `approved_by` | UNIQUE `quote_id`; `ck_cost_sheets_second_approver` (`approved_by <> created_by`) |
| 36 | `offers` | The buyer and the desk | `price_minor` (the selling price) in the deal currency, quantity, incoterm, port, lead time, payment terms, `specs_met` / `specs_total`, `valid_until`, `status` | UNIQUE `cost_sheet_id`. No cost, margin or purchase-price column |
| 37 | `offer_unlocks` | — | Which buyer business paid to see an offer | UNIQUE (`offer_id`, `buyer_business_id`) |

**Deal currency.** A deal between businesses in different countries is priced
in USD; a domestic deal stays in the seller's quote currency. The FX rate is
read once, when the cost sheet is saved, and stored on the sheet with the
buffer; nothing looks it up again. (An earlier note in this document said
deals are in the seller's currency. That holds for domestic deals only.)

Selling price = total cost × `fx_rate` × (1 + buffer %) × (1 + margin %),
rounded up to the minor unit.


---

## Desk limits (`0031_desk_limits`)

CX-181, CX-182, CX-183 and CX-186, from the M0–M3 walkthrough review.

| Table | Change | Why |
|---|---|---|
| `trade_settings` | Two rows, placeholders until the client sets them: `max_margin_pct` (25) and `fx_max_age_days` (3) | A margin over the ceiling, or a rate older than the limit, needs a desk manager |
| `cost_sheets` | `max_margin_pct` (the ceiling when the sheet was saved; null on older sheets) and `approval_reasons` (JSON list: under the floor, over the ceiling, an old rate) | `status` is `pending_approval` exactly when the list is not empty |
| `offers` | `expiry_reminded_at` | The buyer is reminded once, the day before an offer ends |
| `offers` | `uq_offers_cost_sheet_id` becomes the partial unique index `uq_offers_cost_sheet_live` (`status <> 'withdrawn'`) | One live offer per sheet. Withdrawing an offer reopens its sheet as `draft`, so a corrected offer can follow |

**`fx_as_of`** is now the older of the two rates behind a conversion (for a
cross-rate such as INR to AED), since that is the one whose age matters.

**Scheduled job.** `scripts/expire_rfqs.py` closes overdue RFQs (refunding
the buyer when no seller quoted, A-053), expires overdue offers and sends
the day-before reminders. Run it hourly in production (a Railway cron
service with the backend's variables).


---

## Trader sessions and company names (`0032_trader_sessions`)

| Table | Change | Why |
|---|---|---|
| `user_sessions` | `uq_user_sessions_one_active` becomes the plain partial index `ix_user_sessions_active` | A trader keeps up to five live sessions (A-044); `app/modules/auth/sessions.py` signs out the oldest. Admins keep their unique index |
| `business_identities` | `uq_business_identities_legal_name_normalized` becomes `ix_business_identities_legal_name_normalized` | Two firms may share a name (A-046); the KYB review shows `sameNameAs` |

## Country rules and category requirements (`0033_country_rules`)

| Table | Columns | Rules |
|---|---|---|
| `country_document_rules` | `country`, `kind` (`slice_equals`), `source_type_id`, `source_start`, `source_end`, `target_type_id`, `active` | Characters `source_start`..`source_end` (1-based) of the source number must equal the target number. Checked at submission and approval. India: GSTIN 3–12 = PAN (A-047) |
| `countries` | `quota_document_type_id`, `group_document_type_id` | The free-RFQ quota keys on the first; businesses sharing the second are flagged `relatedTo` in review. India: GSTIN and PAN (A-052) |
| `kyb_document_types` | India's `pan.is_unique` → false | One PAN may stand behind several GSTINs, each its own business |
| `category_certificate_requirements` | `category`, `certificate_type_id` | The documents a listing in a category must carry (A-049) |
| `spec_parameters` | Templates for Sugar, Wheat, Oilseeds, Cotton, Millets, Tea, Coffee and Other; Spices and Pulses rows made required | As approved in the walkthrough review |

## Plan credit expiry and invoice numbers (`0034_credit_expiry_invoices`)

| Table | Change | Why |
|---|---|---|
| `credit_wallets` | `plan_credits` (≥ 0) | The part of the balance that came from plans. Spends use it first; when the plan ends the rest is written off (A-051). Wallets start at 0, so credits bought before this migration don't expire |
| `credit_ledger` | Entry type `EXPIRY` (amount ≤ 0) | The write-off line |
| `plan_purchases` | `invoice_fy`; unique (`invoice_fy`, `invoice_number`) | Invoice numbers restart each Indian financial year: `C1X/2026-27/0001` (A-065) |
| `invoice_counters` | `fy` (PK), `last_number` | Taken with one guarded UPDATE, so two payments can't share a number |

## User identity vault (`0035_user_identity_vault`)

CX-149 (A-028, A-043, A-070). A trader's name, work email and phone move from
`users` to a vault table that only `app/modules/masking` reads, as the
company's identity did in 0027. Same database and plain text for now (A-027);
encryption and a separate role are CX-054.

### 20. `user_identities` — the vault row of a person

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid, PK, FK `users` (CASCADE) | One row per live account |
| `full_name` | varchar(100) | |
| `email` | varchar(200) | The sign-in handle. Lowercase (`ck_user_identities_email_lowercase`), UNIQUE `uq_user_identities_email` |
| `phone` | varchar(20), null | |
| `phone_normalized` | varchar(20), null | UNIQUE `uq_user_identities_phone_normalized`; synced by the model |
| `created_at`, `updated_at` | timestamptz | |

The row is **deleted** when the account is deleted, so both UNIQUE indexes are
plain and the email can sign up again (A-070).

### Changes to `users`

`email`, `full_name`, `phone`, `phone_normalized` removed, with
`uq_users_email`, `uq_users_phone_normalized` and `ck_users_email_lowercase`.
`position` (job title) stays. Backfill: every live user gets a vault row; a
soft-deleted user gets none. Downgrade restores the columns and gives
accounts without a vault row the old `deleted-{id}@deleted.local` placeholder.

### Who reads it (all through `app/modules/masking`)

| Read | Audited |
|---|---|
| Sign-in, sign-up, password reset: `user_by_email`, `email_taken` | No: the person identifies themselves |
| The person's own profile: `own_person` | No |
| System emails: `contact_of` | No: the email log records each send |
| Console lists (directory, KYB queue, documents, stuck sign-ups): `people_for_staff` | `identity.listed` with `kind: person` |
| Opening an account: `person_for_staff` after `unmask_for_staff` | The `identity.unmasked` row carries `user_id` |
| Contact reveal to a paying buyer: `person_for_contact_reveal` | Recorded in `contact_reveals` |

The hourly job (`scripts/expire_rfqs.py`) also deletes `email_codes` older
than 24 hours, so an email held there before the account exists doesn't stay.

## One address field (`0036_single_address`)

The registered address is one free-text block, written the way the company
writes it. The split into address line / city / PIN code fitted India and
nothing else, and the per-country labels that tried to rename those fields
(`region_label`, `postal_label`, `postal_pattern`) went with it.

| Table | Change |
|---|---|
| `business_identities` | `address_line` widened to varchar(400); `city` and `pincode` folded into it (`line, city, pincode`, blanks skipped) and dropped |
| `countries` | `region_label`, `postal_label`, `postal_pattern` dropped |
| `businesses` | unchanged — `state` stays: it is the region the market shows on a listing, and it is not in the vault |

KYB now needs company name, registered address and country (city is no
longer a separate requirement). The merge is one-way: downgrade restores the
columns empty and the labels with their old defaults.

## Negotiation chat (`0037_negotiation_chat`)

M4 · S8, CX-099 and CX-100 (A-074, A-075). The buyer chooses one unlocked
offer; the deal moves QUOTED → NEGOTIATING and two threads open. Each side
talks only to Corridor One X; the leak filter stands between them.

| Table | Change | Notes |
|---|---|---|
| `deals` | `chosen_offer_id` (FK `offers`, SET NULL) | The offer the buyer went ahead with; it fixes `seller_business_id` |
| `offers` | `status` gains `not_chosen` | The deal's other live offers when one is chosen |
| `chat_threads` | new: `deal_id`, `side` (`buyer` / `seller`) | Unique (deal, side) |
| `chat_messages` | new: `thread_id`, `origin` (`own` / `relay` / `desk` / `system`), `body`, `status` (`delivered` / `held` / `rejected`), `author_user_id`, `author_business_id`, `sender_code`, `admin_id`, `relayed_from_id`, `flags`, `review_note`, `reviewed_at` | Never edited or deleted. A relay is the copy of a cleared message in the other thread, carrying the sender's company code. A rejected message carries the desk's note |
| `leak_strikes` | new: `business_id`, `user_id`, `deal_id`, `reasons` | A blocked message; its text is not kept. Three within 90 days suspend the company |
| `businesses` | `suspended_at`, `suspended_reason` (both or neither) | A suspended company reads but can't send messages, quote or submit requests; a desk manager lifts it (`suspensions.lift`) |

## Counter-offers (`0038_counter_offers`)

M4 · S8, CX-101 (A-078). A side proposes a price in its own currency; the
desk sees what it means for the other side and passes it on or refuses it.

| Column | Notes |
|---|---|
| `deal_id`, `side` | Who proposed it |
| `price_minor`, `currency` | The proposer's price per unit, in their currency (the offer's for the buyer, the quote's for the seller) |
| `implied_minor`, `implied_currency` | What it means for the other side, back-solved through the deal's cost sheet at `margin_pct`. From a buyer price: `floor(price ÷ (rate × (1 + buffer) × (1 + margin))) − other costs`; from a seller price: `ceil((price + other costs) × rate × (1 + buffer) × (1 + margin))`. Rounding favours Corridor One X |
| `margin_pct` | The sheet's, or the one the desk passed it on at (outside the floor and ceiling only a desk manager may) |
| `status` | `pending_desk` → `relayed` → `accepted` / `declined`; `rejected` (with `decision_note`); `superseded` by a newer one from the same side |
| `quantity`, `note` | Optional; the note passes the leak filter |

## Samples (`0039_samples`)

M4 · S8, CX-102 (A-077). The buyer asks for a sample and pays the sample
fee in credits (`SAMPLE_FEE`, idempotency key `sample:<id>`). The seller
ships it to the Corridor One X hub, which splits it, seals both halves,
keeps one and forwards the other under Corridor One X's name.

### `samples`

| Column | Notes |
|---|---|
| `deal_id` | The deal in negotiation. One open (not `reviewed`) sample per deal at a time |
| `status` | `requested` → `seller_dispatched` (seller) → `at_hub` → `split_sealed` → `forwarded` → `buyer_received` (desk) → `reviewed` (buyer). Changed only through `samples._move` |
| `requested_by_user_id` | The buyer's user who asked |
| `seller_courier_ref` | The seller's leg. Shown to the seller and the desk only |
| `retained_seal_no`, `forward_seal_no` | Set together at `split_sealed`, and must differ. Check `ck_samples_sealed_before_forward`: no status from `split_sealed` on without both |
| `forward_courier_ref` | Corridor One X's leg to the buyer. Shown to the buyer and the desk only |
| `verdict`, `review_note` | `passed` / `failed`, set with `reviewed` (check `ck_samples_reviewed_has_verdict`); the note passes the leak filter |

### `sample_events`

Insert only: one row per hop with `from_status`, `to_status`, `actor_type`
(`user` / `admin`), `actor_id` and the time. The buyer's view lists only
`requested`, `forwarded`, `buyer_received` and `reviewed`; the seller's only
`requested`, `seller_dispatched`, `at_hub` and `reviewed`. Desk hops are
also written to `admin_actions` (`sample.at_hub`, `sample.sealed`,
`sample.forwarded`, `sample.received`).

## Term sheets (`0040_term_sheets`)

M4 · S8, CX-103 (A-076, A-079). One row per version of a deal's terms; the
single source for the LOIs and contracts (S9). Corridor One X is the
counterparty to both sides, so a version holds both prices.

| Column | Notes |
|---|---|
| `deal_id`, `version` | Unique together; versions count up from 1 |
| `status` | `draft` → `issued` → `agreed` / `declined`; `withdrawn` (desk, from draft or issued); `superseded` (an agreed version replaced by a later agreed one) |
| `product`, `quality`, `packaging`, `quantity`, `unit` | The goods. `quality` is the specification text, prefilled from the request |
| `incoterm`, `port_of_loading`, `destination_port`, `delivery_from`, `delivery_to` | Delivery. Check: the window ends on or after its start |
| `buyer_price_minor`, `buyer_currency`, `buyer_payment_terms` | What the buyer pays Corridor One X, per unit. Only the buyer and the desk see it |
| `seller_price_minor`, `seller_currency`, `seller_payment_terms` | What Corridor One X pays the seller, per unit. Only the seller and the desk see it |
| `margin_pct` | Desk only: the margin the two prices leave through the cost sheet, recomputed on every save and on issue |
| `content_sha256` | SHA-256 of the canonical JSON of the terms, the deal code and the version, set on issue. Check: every status but `draft` and `withdrawn` has it |
| `buyer_accepted_at/by`, `seller_accepted_at/by`, `agreed_at` | Check: `agreed` and `superseded` need both acceptances and `agreed_at` |
| `declined_side`, `decline_note`, `withdraw_note` | Checks: a declined or withdrawn version has its note |
| `superseded_at`, `superseded_by_id` | Set on the old agreed version when a new one is agreed |

**Indexes.** `uq_term_sheets_open` (one `draft` or `issued` per deal) and
`uq_term_sheets_agreed` (one `agreed` per deal), both partial.

**Frozen terms.** Trigger `trg_term_sheets_frozen` (SQLite and Postgres)
refuses an UPDATE that changes any term, either price, the margin, the
version, the deal or the hash once `content_sha256` is set. Status and
acceptance columns can still move. The models attach the same trigger, so
schemas built without migrations (the tests) have it too.

## No built-in India checks (`0041_no_builtin_india_checks`)

A-081. Data only, no schema change. Clears `kyb_document_types.value_pattern`
for India's `gstin` and `pan` and sets the seeded India
`country_document_rules` row (GSTIN 3–12 = PAN) to `active = false`, in
each case only while the row still holds the seeded value, so an admin's
own pattern or rule is kept. Downgrade restores the seeded values on the
same rows. Fresh databases (`seed.py`) start without them.

## LOIs and contracts (`0042_deal_documents`)

M4 · S9, CX-104 … CX-108 (A-081). Corridor One X is the counterparty to both
sides, so each deal has a buyer's and a seller's document of each kind; each
names only Corridor One X and that one party.

### `contract_templates`

| Column | Notes |
|---|---|
| `code`, `version` | Unique together. `loi_buy`, `loi_sell` now; `sales`, `purchase` with CX-105. Version 1 is read from `app/modules/contracts/templates/<code>.txt` on first use |
| `status` | `draft` → `approved` (super admin, `templates.approve`) → `retired` when a newer version is approved. Check: approved needs `approved_by`, `approved_at` and `approval_note` (the lawyer and where the written approval is kept) |
| `body` | Plain-text Jinja, rendered in a sandbox with strict variables |

### `deal_documents`

| Column | Notes |
|---|---|
| `deal_id`, `kind`, `side` | `loi` / `contract`; `buyer` / `seller`. Partial unique index `uq_deal_documents_live`: one non-void document per deal, kind and side |
| `term_sheet_id`, `template_id` | What it was rendered from |
| `status` | `issued` → `party_signed` → `signed` (Corridor One X countersigned) → `effective` (contracts only, check: both contracts at one `effective_at`, in the transaction that moves the deal to CONTRACTED); `void` with `void_reason` (check; an effective contract can't be voided) |
| `body`, `content_sha256` | The rendered text the party reads and signs, and its SHA-256 |
| `terms` | JSON: the structured terms it states (shared terms and this side's own price and payment terms). A contract adds its own: `tolerance_pct`, `shipment_from`, `shipment_to`, `inspection_agency`, `inspection_point`, `late_penalty_pct`, `quality_penalty_pct`, `claim_window_days`, `governing_law`, `seat`, `force_majeure`. The mirror validator (`contracts/mirror.py`) compares the sales and purchase terms before either is stored |
| `value_minor`, `currency` | Price × quantity in this side's currency (check > 0) |
| `expires_at` | Sign by: five business days from issue |

Trigger `trg_deal_documents_frozen` refuses any change to the deal, kind,
side, term sheet, template, text, hash, terms or value; status, expiry and
the void reason can move. On Postgres `terms` is compared as text (json has
no equality operator).

### `document_signatures`

Insert only (`trg_document_signatures_insert_only`). One per document and
`signer_type` (`party`: a user; `corridor`: an admin; check). Stores the
signer's stated role, `authority_confirmed` (check: true), the
`content_sha256` signed, and the IP truncated to /24 or /48. The party
signer's name is not copied here: it stays in `user_identities`.

## Ranking and cost-line currencies (`0043_rank_and_line_currencies`)

CX-177, CX-185 (A-082).

| Table | Column | Notes |
|---|---|---|
| `rfq_matches` | `score` | smallint, 0–100 (check `ck_rfq_matches_score`), from `app/modules/rfq/ranking.py`. Null for desk-added matches and rows made before 0043. The desk's list is ordered by it |
| `rfq_matches` | `score_parts` | JSON `{specs|price|response: {points, of, detail}}` |
| `cost_sheets` | `line_entries` | JSON, not null, default `{}`. `{line: {amount_minor, currency, rate, as_of}}` for each cost line entered in a currency other than the quote's; `rate` is one unit of it in the purchase currency. The line's `<line>_minor` is the converted amount, rounded up |

## Trade ledger (`0044_trade_ledger`)

M5 · S10, CX-111 (A-083). Corridor One X's books for trades: double entry,
append only, integer minor units. Separate from the credit wallet.

### `ledger_transactions`

| Column | Notes |
|---|---|
| `deal_id` | The deal it belongs to, or null (a bank fee not tied to one) |
| `kind`, `memo` | What happened: `buyer_receipt`, `seller_payout`, `margin`, `reversal`, … |
| `idempotency_key` | Unique. A retry with the same key and the same lines returns the first posting; the same key with other lines is refused |
| `reverses_id` | The posting this one reverses. Unique: a posting is reversed at most once; a reversal is never reversed |
| `reference_type`, `reference_id` | What it came from: a milestone, a statement line, a payout |
| `created_by` | The admin, when a person posted it |

### `ledger_entries`

| Column | Notes |
|---|---|
| `transaction_id`, `deal_id` | `deal_id` copied from the transaction for per-deal reads |
| `account` | Check: `bank`, `buyer_receivable`, `buyer_escrow`, `seller_payable`, `retention`, `corridor_margin`, `fx_gain_loss`, `fees` |
| `leg` | `buyer` (Corridor One X ↔ buyer), `seller` (Corridor One X ↔ seller), `corridor`, or null |
| `amount_minor` | Signed: debit positive, credit negative; never zero (check) |
| `currency` | ISO code |

**Guards.** Triggers refuse UPDATE and DELETE on both tables (SQLite and
Postgres). The service refuses a transaction whose lines don't net to zero
per currency or that has fewer than two lines; on Postgres the deferred
constraint trigger `trg_ledger_entries_balanced` refuses it again at commit.
The test suite lifts the insert-only guard only to wipe tables between tests.

## Payment milestones (`0045_payment_milestones`)

M5 · S10, CX-110 (A-083). Generated in the transaction that makes a deal's
two contracts effective, from each contract's payment terms
(`app/modules/payments/terms.py`); the same transaction posts each leg's
opening entry to the ledger (`sales_contract`, `purchase_contract`).

| Column | Notes |
|---|---|
| `deal_id`, `contract_id` | The deal and the contract (sales for the buyer leg, purchase for the seller leg) |
| `leg`, `sequence` | `buyer`: the buyer pays Corridor One X; `seller`: Corridor One X pays the seller. Unique per deal, leg and sequence |
| `kind` | `advance`, `balance`, `cad`, `lc_payment`, `da_payment`, `open_account`, `escrow_funding`, `retention` |
| `amount_minor`, `currency` | Integer minor units in the contract's currency. A leg's amounts add up to its contract value exactly; the last part takes the rounding |
| `due_event`, `due_days`, `due_at` | Due `due_days` after `contract_effective`, `shipment`, `documents` or `acceptance`; `due_at` is set when the event happens |
| `gate` | What the milestone opens: `start_production`, `ship`, `release_documents`, `pay_seller`, `release_retention` |
| `status` | `open` → `cleared` (buyer money received, CX-112) or `paid` (seller payout, CX-121); `void`. Check: only the buyer leg clears, only the seller leg is paid |

The seller leg holds back `retention_pct` (a `trade_settings` placeholder,
10) of its value as a last `retention` milestone due at acceptance.

`trade_settings` gains `outlay_cap_months` (4, placeholder until CX-078) and
`retention_pct` (10, placeholder). A contract's payment parameters
(`advance_pct`, `tenor_days`, `credit_limit_minor`, `credit_insurance_ref`)
are part of its `deal_documents.terms` and are checked before it is sent.

## Bank accounts and statements (`0046_banking`)

M5 · S10, CX-020, CX-112 (A-083). Money moves at the AD bank; these tables
record which accounts money may move between, and the bank's statement.

### `bank_accounts`

| Column | Notes |
|---|---|
| `business_id`, `currency` | Partial unique index `uq_bank_accounts_live`: one `pending` or `verified` account per business and currency; adding one retires the old |
| `country`, `bank_name`, `routing_code` | IFSC in India (checked), SWIFT/BIC elsewhere (checked) |
| `account_encrypted`, `holder_encrypted`, `key_version` | AES-256-GCM, KYB keys; re-encrypted by `scripts/rotate_keys.py` |
| `account_hash` | Keyed hash of the normalised number (scope `bank_account`): how a statement's payer is matched; moved by the rotation script |
| `account_last4` | Display: `••••6789` |
| `status` | `pending` → `verified` (finance manager, with a note; check: verifier, time and `cooling_off_until` set) / `rejected` (check: reason); `retired` when replaced |
| `cooling_off_until` | Verified time + `payout_cooling_off_hours` (72, placeholder); no payout before it (CX-121) |

### `bank_statement_maps`, `bank_statements`, `bank_statement_lines`

| Table | Notes |
|---|---|
| `bank_statement_maps` | One per bank export: header names for `date`, `amount`, `reference`, `payer_account` (and `currency`), the date format, a default currency |
| `bank_statements` | One per uploaded file; `content_sha256` unique, so the same file is never imported twice |
| `bank_statement_lines` | Credits only (`amount_minor > 0`); `fingerprint` (date, amount, currency, reference, payer hash) unique, so overlapping exports keep a line once; `payer_account_hash` and last four; `status` `unmatched` → `matched` (check: with `milestone_id`) or `ignored` (check: with a note); a milestone is cleared by one line only (partial unique index) |

Matching a line clears the buyer milestone and posts `buyer_receipt` to
the ledger (Dr `bank`, Cr `buyer_receivable`), idempotent on the line.

## Escrow and merchanting clocks (`0047_escrow_and_clocks`)

M5 · S10, CX-113, CX-114 (A-084).

### `escrow_releases`, `release_approvals`

| Table | Notes |
|---|---|
| `escrow_releases` | `stage` 1 (at shipment) or 2 (the retention share, at acceptance); `amount_minor` fixed when asked for (`ck_escrow_releases_amount` > 0); `status` `requested` → `released` (check: `released_at`) or `rejected` (check: reason); partial unique index `uq_escrow_releases_live`: one request per deal and stage that isn't rejected; `requested_by` the finance asker |
| `release_approvals` | One per side (`finance`, `logistics`; `uq_release_approvals_side`) and one per person (`uq_release_approvals_person`), so the two approvals are always two people; the service also refuses the asker. A note says what was checked |

An escrow deposit's receipt posts `escrow_receipt` (Dr `bank`, Cr
`buyer_escrow`); the second approval posts `escrow_release` (Dr
`buyer_escrow`, Cr `buyer_receivable`), idempotent on `release:{id}`.

### `merchanting_clocks`, `finance_alerts`

| Table | Notes |
|---|---|
| `merchanting_clocks` | One `completion` and one `outlay` clock per deal (`uq_merchanting_clocks_deal_kind`); `deadline_at` > `started_at`; `warned_at` set once 30 days before; `defaulted_at` set once when the deadline passes unfinished; `completed_at` when the deal finishes (completion) or the buyer has paid everything (outlay) |
| `finance_alerts` | `deadline_near`, `deadline_missed`, `second_default` (defaults in the last 365 days reach two or more); `acknowledged_at`/`by` when finance has seen it |

`trade_settings` gains `merchanting_completion_months` (9, placeholder).

## Security log and alerts (`0048_security_log`)

Ops lane of M5 · S10, CX-056, CX-046 (A-085).

| Table | Notes |
|---|---|
| `security_events` | `kind` `access_denied` (403), `rate_limited` (429), `download`; `actor_type` `user`/`admin`/`anonymous` and `actor_id`; `method`; `route` (the path with parameters replaced by their names, no query string); `status`; `ip_prefix`; `request_id`; `details` (for a download, the document kind and id). Triggers: no UPDATE; no DELETE of a row younger than 180 days |
| `security_alerts` | `check_name` (`failed_logins`, `failed_logins_account`, `refusals`, `reveals`, `downloads`), `subject` (`all`, `anonymous`, `user:<id>`, `admin:<id>`), `window_start` (the hour), `count`, `threshold`, `message`, `emailed`; unique per check, subject and hour; `acknowledged_at`/`by` |

`security_events` and `auth_events` are purged after `SECURITY_LOG_RETENTION_DAYS`
(365, never under 180); `admin_actions` is kept. Each day of the three is
archived to `security-logs/YYYY/MM/DD/` with a SHA-256 manifest.

## Production and shipment risk (`0049_production`)

M5 · S11, CX-115 (A-086).

| Table | Notes |
|---|---|
| `production_updates` | The seller's `ready_date` and `note` (leak-filtered; `flags` non-empty means held for the desk); `author_user_id` |
| `shipment_risks` | Opened when a `ready_date` is after the purchase contract's `shipment_to` (`ck_shipment_risks_late`); one open per deal (partial unique index); `notice_due_at` = flagged + `force_majeure_notice_days` (7, placeholder); `notice_filed_at` and `notice_reason` together; `notice_missed_at` set once by the hourly job (evidence, also a `fm_notice_absent` deal event); `cleared_at` when a later date is back inside the window |

Deal moves: CONTRACTED → ADVANCE_PAID by the system once no buyer milestone
gated `start_production` is open (at once for terms without one);
ADVANCE_PAID → IN_PRODUCTION by logistics. Non-status facts
(`shipment_at_risk`, `force_majeure_notice`, `fm_notice_absent`) are deal
events with the same from and to status.

## Inspections (`0050_inspections`)

M5 · S11, CX-116 (A-086).

| Column | Notes |
|---|---|
| `deal_id`, `attempt` | Unique together; `attempt` 1 or 2 (a re-inspection only after a failure) |
| `agency`, `inspection_point` | Copied from the purchase contract when booked |
| `scheduled_for`, `ready_date` | Attempt 1 is booked at least 7 days before the seller's latest ready date |
| `status` | `booked` → `passed` / `failed` (worked out by the server) → `confirmed` (a pass with loading numbers); checks: a result has a certificate and results; confirmed has containers, seals and the retained seal |
| `reinspection_fee_minor`, `_currency` | Attempt 2 only (check): the seller's cost, recorded, not charged |
| `certificate_key`, `_sha256`, `_filename` | The uploaded certificate (PDF or image, 10 MB) |
| `results` | `[{parameter_id, name, value, limit, operator, meets}]` against the buyer's RFQ limits |
| `container_nos`, `seal_nos`, `retained_seal_no` | Entered at confirmation; the retained seal must equal a hub sample's `retained_seal_no`; part 3's B/L check compares against the containers and seals |

Confirming moves the deal IN_PRODUCTION → INSPECTED. After two failures the
desk may cancel: a new edge IN_PRODUCTION → CANCELLED (`inspection_failed`).

## Shipments and shipping documents (`0051_shipments`)

M5 · S11, CX-117 (A-086).

| Table | Notes |
|---|---|
| `shipments` | One per deal; `booked_in_name_of` is always Corridor One X's legal name; carrier, booking reference, vessel, voyage, ports, ETD and ETA (check ETA ≥ ETD); `shipped_at` when the deal moves to SHIPPED |
| `shipping_documents` | `kind` (commercial invoice, packing list, bill of lading, insurance) × `leg` (buyer, seller), unique; `source` `generated` (text `body`) or `uploaded` (`storage_key`, file name), checked by constraint; `number`; `content_sha256`; `fields` (what logistics read off an upload); `checks` and `passed` from the validator |

Invoices and packing lists are generated per leg from that leg's contract
and the confirmed inspection (`<deal>-INV-S`/`-P`, `-PL-S`/`-P`), with the
identity lint against the other side. Validator: the buyer's B/L names
Corridor One X as shipper and notify party; every B/L carries exactly the
inspection's containers and seals and an on-board date inside the sales
window; insurance on the buyer's leg covers ≥ 110 % of the sales invoice in
its currency. INSPECTED → SHIPPED only with all six documents present and
passing. A party lists and opens only its own leg.

## Document releases (`0052_document_releases`)

M5 · S12, CX-120 (A-087).

| Table | Notes |
|---|---|
| `document_releases` | One live (not rejected) per deal; `status` `requested` → `sent` (check: `sent_at`) or `rejected` (check: reason); `requested_by` |
| `document_release_approvals` | One per side (`finance`, `logistics`) and one per person; the service also refuses the requester |

Sent only when no buyer milestone gated `start_production`, `ship` or
`release_documents` is open, checked at the request and at the last
approval. Until a release is `sent`, the buyer's B/L and insurance are left
out of its document list, its file route answers 404, and its timeline
carries no B/L number.

## Seller payouts (`0053_seller_payouts`)

M5 · S12, CX-121 (A-087).

| Table | Notes |
|---|---|
| `seller_payouts` | One live (not rejected) per seller milestone; `amount_minor`, `currency` from the milestone; `bank_account_id` fixed at the request; `status` `requested` → `approved` (second approval) → `paid` (check: `paid_at` and `bank_reference`) or `rejected` (check: reason); `requested_by` the maker; `paid_by` |
| `payout_approvals` | One per person per payout; the service refuses the maker and needs two |

Blockers, checked at the request and at the second approval: every buyer
milestone due at or before the payout's due event cleared; for shipment,
documents and acceptance payouts the seller's document pack complete; the
retention only once ACCEPTED; no open claim (DISPUTED); a verified seller
account in the currency, past cooling-off and the one fixed at the request.
Recording it paid posts `seller_payout` (Dr `seller_payable`, Cr `bank`,
`payout:{id}`), marks the milestone `paid` and starts the outlay clock.

## Acceptance and settlement (`0054_acceptance`)

M5 · S12, CX-122 (A-087).

| Change | Notes |
|---|---|
| `shipments.arrived_at`, `delivered_at`, `claim_window_ends_at` | Arrival (discharge) sets the window: arrival + the sales contract's `claim_window_days` |
| `deal_claims` | The buyer's claim: `reason` (leak-filtered), `raised_by_user_id`, `status` `open` → `settled` (check: `settled_at` and `settlement_note`); one open per deal |
| `finance_alerts.kind` | Widened to 20 characters; adds `settlement_blocked` |

Moves: SHIPPED → ARRIVED → DELIVERED (logistics); DELIVERED → ACCEPTED (the
buyer's user, or the hourly job when the window has ended); ARRIVED or
DELIVERED → DISPUTED (a claim) → ACCEPTED (the desk settles it); ACCEPTED →
SETTLED only when no milestone is open and `buyer_receivable`,
`buyer_escrow` and `seller_payable` net to zero per currency, otherwise a
`settlement_blocked` alert; SETTLED → CLOSED.

## The claims ladder (`0055_claims_ladder`)

M6 · S13, CX-124 (A-088).

| Change | Notes |
|---|---|
| `deal_claims.status` | `raised` → `review` → `survey` → `offer` → `settled`, or `escalated` (arbitration) → `settled`, or `withdrawn` by the buyer from any open rung; existing `open` rows become `raised`; one open claim per deal (partial unique index on the open rungs) |
| `deal_claims` new columns | `amount_minor`, `currency` (the sales contract's; null only on claims from before 0055); `offer_minor`, `offer_note` (check: an `offer` has an amount); `shortfall_limit_minor`, `shortfall_reason`, `shortfall_approved_by` (a finance manager's approval to settle above what will be recovered); `settled_minor` |
| `claim_evidence` | Files on a claim: `kind` `photo`, `survey` or `other`; `storage_key`, `content_sha256`, `filename`; uploaded by the buyer's user or by an admin, exactly one (check). The buyer sees only its own uploads |
| `child_claims` | What Corridor One X will recover: `against` `seller` or `insurer`, `recoverable_minor`, `currency`, `status` `open` → `applied` (seller, taken off its payments; `applied_minor`) or `recovered` (insurer, with `bank_reference`) or `rejected` |
| `claim_refunds`, `refund_approvals` | Paying a settled claim back to the buyer, the same shape as seller payouts: one live refund per claim, the buyer's verified account fixed at the request, maker plus two approvers |
| `payment_milestones.deducted_minor` | Taken off a seller milestone by a settled claim's recovery (check: 0 to `amount_minor`); a payout is for the rest, and a milestone deducted in full becomes `void` |
| `ledger_entries.account` | Adds `claim_reserve` |

Postings: raising a claim reserves the amount (Dr `corridor_margin`, Cr
`claim_reserve`, `claim:{id}:reserve`); settling or withdrawing releases it
(`claim:{id}:release`). Settling at S books what is owed to the buyer (Dr
`corridor_margin`, Cr `buyer_receivable`, `claim:{id}:settle`) and takes each
seller child claim off the seller's unpaid milestones, retention first (Dr
`seller_payable`, Cr `corridor_margin`, `child:{id}:offset`); live payouts on
a changed milestone are refused so they are asked for again at the new
amount. The refund paid posts Dr `buyer_receivable`, Cr `bank`
(`refund:{id}`); an insurer's payment posts Dr `bank`, Cr `corridor_margin`
(`child:{id}:insurer`). A deal settles only when `claim_reserve` nets to zero
too.

The downgrade refuses while any `claim_reserve` line exists, since the
ledger is insert-only.

## Close, ratings and the retained sample (`0056_close_and_ratings`)

M6 · S13, CX-126 (A-088).

| Change | Notes |
|---|---|
| `deal_ratings` | One per deal and rating company (`uq_deal_ratings_rater`): `rater_side`, `rater_business_id`, `rated_business_id` (never the same, check), `score` 1–5 (check), optional `comment` (leak-filtered), `rated_by_user_id`, `locks_at` = the close + 30 days. Editable until `locks_at`; a company's average counts only locked ratings and is shown from three |
| `samples.retained_disposition`, `retained_disposed_at`, `retained_disposed_by`, `retained_note` | What became of the hub's retained half: `return` or `destroy` (check), once, only with a seal number and a time (check); allowed when the deal is CLOSED or CANCELLED and no claim is open |
| `finance_alerts.kind` | Adds `close_blocked` |

The hourly job (`scripts/expire_rfqs.py`) moves SETTLED deals to CLOSED as
the system. A deal with an open claim, an unpaid claim refund, an open
milestone or an account that doesn't net stays SETTLED, and finance gets one
`close_blocked` alert until it is acknowledged. Finance's manual close runs
the same checks.

## Pair watch and the compliance calendar (`0057_pair_watch_and_calendar`)

M6 · S14, CX-127, CX-128 (A-088, A-089).

| Change | Notes |
|---|---|
| `pair_watches` | A buyer and seller whose last CLOSED deal is older than `reorder_cycle_days` with no deal created since: `deals_closed`, `last_closed_at`, `status` `open` → `contacted` or `dismissed` (check: `resolved_at` and `note`); one open per pair. The sweep never adds a second watch for the same quiet spell |
| `approach_reports` | A party's report that the other side of `deal_id` approached it directly: `description` (to the desk only), `status` `open` → `confirmed` or `rejected` (check: `decided_at` and `decision_note`), `credited` |
| `businesses.circumvention_flagged_at`, `circumvention_note` | Set when a report against it is confirmed; while set, issuing a term sheet needs escrow or LC (`escrow`, `lc_sight`, `lc_usance`) on its side. A desk manager can lift it with a reason |
| `obligations` | The compliance calendar: `kind`, `subject`, `due_on`, `owner_role`, `recurrence` (`none`, `monthly`, `quarterly`, `yearly`), `status` `open` → `done` or `cancelled`, `alerted_at` (first due within 7 days). Generated ones carry `source_type` and `source_id` (`merchanting_clock`, `business_document`, `business_rescreen`), unique with `due_on` |
| `business_documents.expires_on` | Set by a reviewer on an approved document |
| `trade_settings` | `reorder_cycle_days` (90) and `report_credit` (5), placeholders |

The hourly job flags quiet pairs and sweeps the calendar: an obligation per
running merchanting clock (cancelled when it completes), per approved
document with an expiry (cancelled if the date is removed or moved), and a
yearly sanctions re-screen per verified company from its verification date.
Marking a recurring obligation done adds the next one. A confirmed report
credits the reporter with an `ADJUSTMENT` line (`approach_report:{id}`).

## Approved price (`0059_approved_price`)

CX-225 (A-071).

| Column on `products` | Notes |
|---|---|
| `approved_price_min`, `approved_price_max` | numeric(12,2), null. The price range a reviewer last approved, set when a listing is published and when an edit that changes the price is approved. A live price edit of more than 20% from it goes to review. Backfill: published and paused listings take their current price |

## Data retention (`0058_retention`)

M6 · S14, CX-057, CX-015 (A-088, A-090).

| Change | Notes |
|---|---|
| `retention_runs` | One row per clean-up run: `started_at`, `finished_at`, the `kyb_retention_years` in force, and how many KYB documents, listing certificates, branding images, product photo sets and orphaned files it removed, plus `file_errors` |
| `trade_settings.kyb_retention_years` | 5, placeholder: to confirm with counsel |
| `business_documents.value_unique` | Backfill: false for documents of businesses already closed |

Closing an account (`DELETE /me`, last active user) no longer deletes its KYB
documents: they are kept with `value_unique` false, so the same number can
register again, until `deleted_at` + `kyb_retention_years`, when the daily
clean-up deletes the rows and their files with the company's listing
certificates. Branding and product photos of a closed account go at the
first run. Orphaned files (no row points at them) older than a day are
deleted, only under `verification/`, `listing-certificates/`, `products/`,
`branding/`, `claim-evidence/`, `shipping-documents/` and
`inspection-certificates/`; the security-log archive is never touched. Trade
records (contracts, shipping documents, inspection certificates, claim
evidence) are not deleted by this job.
