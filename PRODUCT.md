# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Buyers and sellers are the primary users. When priorities compete, design for their ability to complete a trade safely. Give Corridor One X staff dedicated guidance for Control Tower work.

- Buyers source agricultural commodities, specify their requirements, compare offers, negotiate and track delivery and payments.
- Sellers publish lots, respond to requests for quotation (RFQs), negotiate terms and manage production, dispatch, documents and payouts.
- Control Tower staff verify businesses, review listings, manage matches and oversee trade execution, finance and disputes. Each staff member works within assigned permissions.
- Visitors can browse published lots before registering. Keep the public view distinct from a verified trader's view.

## Product Purpose

Corridor One X (Cor1x) supports business-to-business commodity trade, starting with India and the United Arab Emirates. Success means each party can tell what is due, who needs to act, what it costs and what happens after they act. A trader should be able to resume a draft or resolve a review issue without repeating completed work.

## Positioning

Corridor One X is the contractual counterparty to both businesses. It purchases from the seller and sells to the buyer under separate contracts. Each side sees its own documents and uses company codes for the other trader. Messages pass through the platform for screening. Describe the actual disclosure rules accurately. Public photos and product details can still identify a business.

## Operating Context

Traders work across phones and laptops. Keep the current role, trade reference, status, deadline and next action clear. Dual-role traders start in Selling and open Buying in a separate tab with its own navigation. Both tabs share the authenticated session.

Buyers can start from a listing or an open RFQ. Sellers can preview a match before deciding to open it. Later stages can include samples, term sheets, letters of intent, contracts, inspection, shipping documents, settlement, claims and review. Use the current trade state to decide which stages and actions apply.

Staff move between queues, case summaries and evidence. Preserve filters and selection when returning to a queue. Require the appropriate permission and reason for protected access. Keep review history and document versions distinguishable.

## Capabilities and Constraints

- Let traders defer business setup, browse and save eligible drafts. Explain the exact missing requirement when verification blocks submission, spending or another commitment. A completed profile still needs review.
- Read document requirements, profile status, deadlines, prices, free allowances and balances from the API. Show what needs correction and provide a direct way back to the relevant field or document.
- Keep personal contact details, legal identity and private evidence out of the counterparty view. Public listings can show company code, state and verification status. Prices are available to the owner and signed-in verified businesses. Follow the current policy for approved certificate access.
- Distinguish opening a request, unlocking an offer and accepting terms. Show the credit cost before commitment. If terms or cost change, obtain fresh confirmation. Preserve previously purchased access when verification lapses and pause ineligible new actions.
- Keep successful outcomes tied to confirmed server state. If the response is lost, check the saved state before repeating a charge, submission or signature.

## Brand Commitments

Preserve the Corridor One X wordmark and original line X artwork, including their proportions and strokes. Use the existing transparent assets. Keep Daybreak and Night Passage available across phone and laptop, with separate trader and staff preferences. Follow the approved Corridor Materials 2.0 and Soft Material B guidance in [frontend/DESIGN.md](frontend/DESIGN.md).

Use short, direct language. Name the status, consequence and next step. Call rule-based matching “Fit”. Use realistic trade imagery and motion that explains state or progress.

## Evidence on Hand

- [Project guide](PROJECT_GUIDE.md) and [trade lifecycle](docs/01_how_it_works.md) describe the commercial model and roles.
- [Feature catalogue](docs/06_feature_catalogue.md) and [UI knowledge base](docs/08_ui_knowledge_base.md) map workflows, routes and API dependencies. Check the current implementation when older descriptions differ.
- [Terms](frontend/app/terms/page.tsx) and [Privacy Policy](frontend/app/privacy/page.tsx) describe disclosure, consent and access.
- [Brand assets](frontend/public/brand/), [photography](frontend/public/media/) and [browser checks](docs/testing/) support design and validation. Treat test companies, figures and sample transactions as simulations.

## Product Principles

1. Lead with the decision due now. Make the relevant trade or correction one step away.
2. Preserve work across interruptions, verification and role changes.
3. Show the consequences before asking someone to spend credits, sign or approve.
4. Reveal only what the current role and trade stage permit.
5. Keep the normal workspace within the viewport. Preserve access to long evidence, legal text and enlarged content through appropriate reading and navigation controls.

## Accessibility & Inclusion

Support touch, keyboard, zoom and reduced motion in both themes. Keep focus visible, return it after closing a panel and preserve typed values on recoverable errors. Pair status colours with text. Keep actions reachable at compact heights and when a phone keyboard is open. Make the result of each transition understandable without movement.
