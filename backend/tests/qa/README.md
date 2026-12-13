# QA flow suite

Ported from Pegan's `backend/tests/qa` (branch `work/pegan-2026-10-21`,
commit `02c19c8`) and adapted to main's API. Test IDs (`QA-NNN.x`) follow
his `flows.md`.

| Flow | File | On main |
|---|---|---|
| FLOW-100 country | `test_qa_country.py` | Country is chosen on the business profile (not at sign-up), from countries Corridor ops has set up; ISO validation + lower-case / alpha-3 normalisation kept |
| FLOW-200 admin document list | `test_qa_doc_types.py` | `/admin/kyb/document-types` (country, code, name, input kind, pattern, help text). No `help_url`; Aadhaar and invalid patterns refused instead. Capitals in codes are lower-cased |
| FLOW-300/400/500 trader documents + submit gate | `test_qa_trader_docs.py` | `GET /kyb/document-types`; one entry per type — a second add is 409, the file is replaced via PATCH. `mandatoryTotal` = 4 profile fields + required documents |
| FLOW-600/700 single review + trader rejection view | `test_qa_single_review.py` | Keys `kyb:<code>` / `doc:<entry id>`; `rejectedItemLabels` is a list aligned with `rejectedItems`. Unknown keys → 400 (not silently dropped) |
| FLOW-800 auto re-review | `test_qa_auto_unverify.py` | Triggered by company name, address, city, country, required documents — not contact person or trade position |
| M4 journey (S8 + S9) | `test_qa_m4_journey.py` | One deal from a chosen offer to two effective contracts: chat (relayed, blocked, held and released), counter-offer, sample, term sheet, LOIs, contracts (a pair that doesn't mirror is refused). Checks neither trader is ever sent the other's identity or price |
| M5 finance journey (S10–S12) | `test_qa_m5_finance_journey.py` | One shipped deal taken to CLOSED by finance through the console's API alone: statement match and set-aside, document release, LC and retention payouts (maker + two approvers), arrival, delivery, acceptance, settlement; every queue empty at the end (CX-123) |
| M6 aftercare journey (S13) | `test_qa_m6_aftercare_journey.py` | A shipped deal claimed with evidence, worked up the claims ladder (review, seller recovery, offer turned down, offer accepted), the retention reduced by the recovery, the refund approved by two and paid, settled and closed by the hourly job with the books at zero; both sides rate; a direct approach confirmed with credits; the retained sample destroyed; a recurring calendar item done and rolled on |
| FLOW-900 per-document review | existing `tests/test_docs.py`, `tests/test_review.py` | — |

Run: `python -m pytest tests/qa -q`
