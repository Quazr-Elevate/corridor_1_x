# UI knowledge base — screens, layouts and the design system

The reference for any model or person working on Cor1x's frontend
(`frontend/`). It lists every page, the shell each one uses, what is on it,
which API calls it makes, the design tokens, and the component library.

> **Built from the code at commit `cd7f395` (Dec 2026, after M6).** Every
> route, component, token and class named here exists at the path given.
> The design rules themselves are in [`frontend/DESIGN.md`](../frontend/DESIGN.md);
> this file links to them rather than repeating them.

---

## 0. Rules for using this file (read first)

1. **If it isn't listed here, don't assume it exists.** Before using a
   component, route, class, token or icon this file doesn't name, search for it:
   - `grep -rn "export function <Name>" frontend/components`
   - `find frontend/app -name page.tsx`
   - `grep -n "<token>" frontend/tailwind.config.ts frontend/app/globals.css`

   If it isn't there, it doesn't exist: build it or ask; don't invent it.
2. **Use the design tokens in §5.** The A-091 to A-093 authentication screens share scoped tokens and fonts in `components/auth/TraderAuth.module.css`. For other pages follow the existing rules. No hex colours, no arbitrary Tailwind
   colours (`bg-blue-500`), no new fonts. Every colour is a semantic class
   backed by a CSS variable.
3. **Use the primitives in §6.1** instead of raw HTML controls, for example
   `Select`, not `<select>`, and `HoldButton`, not `confirm()`.
4. **Keep identities masked in the UI.** Traders see company codes only
   (`p.seller.companyCode`). Never render a legal name, email, phone or address
   on a trader page; the backend never sends them, so if you think you need
   one, you're on the wrong screen.
5. **When this file and the code disagree, the code wins.** Note the
   disagreement and update this file. §9 lists the inconsistencies already known.
6. **Next.js 16 has breaking changes.** For framework-level work (routing,
   proxy, config), read `frontend/node_modules/next/dist/docs/` first.
   Middleware is now `frontend/proxy.ts`, exporting `proxy()`.

---

## 1. Surfaces and shells

Trader sign-in, registration and recovery use the Daybreak and Night Passage themes introduced in A-091. The trader portal also reads this preference. Shared shells resolve their colours through CSS variables
(`[data-surface="trader"]` or `[data-surface="tower"]` in
`frontend/app/globals.css`), so one component renders correctly on any surface.

| Surface | Shell (file) | Mounted by | Routes | Look and chrome |
|---|---|---|---|---|
| **Trader authentication** | `TraderAuth` | `app/login/page.tsx`, `app/signup/page.tsx`, `app/forgot-password/page.tsx` | `/login`, `/signup`, `/forgot-password` | A responsive panel with the original wordmark, theme control and form |
| **Daybreak or Night Passage · trader** | `TraderShell` (`components/shell/TraderShell.tsx`) | `app/dashboard/layout.tsx` (auth required) · `app/products/layout.tsx` (`requireAuth={false}`) | `/dashboard/*`, `/products/*` | Seller Home, Business profile, Account & Passport and Credit Wallet share the portal frame (§4.11–4.14). Elsewhere the selected theme sets the portal colours and port photo. A **top cluster**, inline on mobile and sticky on laptops, shows the logo, a glass pill "Search or jump to… ⌘K" (`components/trader/CommandPalette.tsx`), the verification state and the avatar. A glass **bottom dock** with five places (§2.1) |
| **Control Tower** | `TowerShell` (`components/shell/TowerShell.tsx`) | `app/admin/layout.tsx` (with `AccessReasonProvider`) | `/admin/*` except `/admin/login` | Daybreak and Night Passage via `useStaffTheme`. Adaptive sidebar, mobile dock, role-aware groups and staff account controls. |
| **Staff authentication** | `Bridge` | `app/admin/login/Bridge.tsx` | `/admin/login` | Dark navigation display with independent Daybreak and Night Passage lighting |
| **Public** | `components/landing/PublicShell.tsx` | Landing, legal and recovery routes | `/`, `/privacy`, `/terms`, 404 and application error | Daybreak or Night Passage, trader theme preference, original brand artwork and no private account fetch |

The **landing page** uses the anonymous catalogue facets with a 1.5-second timeout. Commodity links go to the filtered market. The How it works dialog also opens from `/#how`. The policies derive navigation from the section titles and accept `#section-1` links. Only long clauses need an internal reading scroll.

**Root layout** (`app/layout.tsx`):
- loads `globals.css` and the local Fragment Mono font;
- mounts `MotionProvider` (`components/providers/MotionProvider.tsx`) and `ServiceWorkerRegister` (`components/pwa/`).

**Route transitions:** `app/{dashboard,products,admin}/template.tsx` wrap pages in `RouteTransition`, so the shell stays put while the content fades in.

**Auth gating:**
- `frontend/proxy.ts` redirects requests without the `cor1x_session` cookie from `/dashboard/*` to `/login?next=…`.
- `/admin` checks its own `cor1x_admin` session inside `TowerShell`.
- Public pages: `/`, `/login`, `/signup`, `/forgot-password`, `/products`, `/privacy`, `/terms`.

---

## 2. Navigation

### 2.1 Trader dock (`TraderShell.tsx`, `DOCK`)

| Label | Route | Icon | Active when the path… |
|---|---|---|---|
| Corridor | `/dashboard` | `corridor` | is `/dashboard` or `/dashboard/buying` |
| Market | `/products` | `grain` | starts with `/products` |
| Listings | `/dashboard/products` | `sack` | starts with `/dashboard/products` |
| Requests | `/dashboard/requests` | `match` | starts with `/dashboard/requests` |
| Business | `/dashboard/business` | `building` | starts with `/dashboard/business` or `/dashboard/account` |

Wallet (`/dashboard/wallet`) and Settings (`/dashboard/settings`) are reached
from the top cluster, the avatar and the command palette, not the dock.

### 2.2 Control Tower workspace (`TowerShell.tsx`, CX-218 and CX-217)

The shell checks the staff session, honours password setup and prompts before leaving unsaved changes. Navigation groups hide links outside the permissions supplied by `adminApi.me()`. The API enforces permissions independently.

| Group | Route | Permission |
|---|---|---|
| Overview | `/admin` | `dashboard.view` |
| Reviews | `/admin/verify`, `/admin/listings` | `kyb.review`, `listings.review` |
| Trade desk | `/admin/rfqs`, `/admin/execution` | `rfqs.triage`, `execution.view` |
| Finance | `/admin/finance` | `releases.view` |
| Directory | `/admin/users` | `users.view` |
| Settings | `/admin/credits`, `/admin/trade-controls`, `/admin/kyb-types`, `/admin/listing-templates`, `/admin/admins` | `credits.manage`, `rfqs.triage` (writes require `trade.configure`), `catalog.view` for both catalogues, `admins.manage` for staff |

On the applications page, Review queues opens listing reviews, decisions from this session and refresh. The review count there includes pending document updates. If a business resubmits after a decision, refreshing the queue keeps the new application separate from that decision. Other pages use the pending verification count in dashboard stats.

`ApplicationQueue` filters the existing verification response by country, trade role, review type, deadline, required fields and elapsed time. The 24-hour target uses the submission time or the oldest pending update supplied by the API. The two-hour filter is a display shortcut. Ctrl/Cmd+K searches the queue. Use the arrows or J/K to move between cases. Open review requests a reason scoped to that business before retrieving the full account. See `docs/testing/admin_workspace.py`.

`/admin/docs` redirects to `/admin/verify` (the old Docs lane merged into the single business review).

---

## 3. Route map

Columns:
- **R:** `S` is a server component, `C` a client component.
- **API:** the client methods the page itself calls. Cards inside the page make their own calls, listed in §4.

### 3.1 Public and arrival

| Route | File | R | Shell | Purpose | Key components | API |
|---|---|---|---|---|---|---|
| `/` | `app/page.tsx` | S | `PublicShell` | Market entry, registration, guide and port map | `Landing`, `CorridorMap` | `publicApi.facets` |
| Unknown URL or page failure | `app/not-found.tsx`, `app/error.tsx` | S / C | `PublicShell` | Return to a known route or retry the failed segment | `Recovery` | Next retry and optional error digest |
| `/login` | `app/login/page.tsx` | C | Daybreak or Night Passage | Trader sign-in | `Credentials`, `Input`, `PressButton`, `SignInTransition` | `api.login` |
| `/signup` | `app/signup/page.tsx` | C | Daybreak or Night Passage | Company details → verify work email → password and consent | `SignupSteps`, `AuthPassword`, `Checkbox`, `Select` | `api.signupCode`, `api.signupVerify`, `api.signupComplete` |
| `/forgot-password` | `app/forgot-password/page.tsx` | C | Daybreak or Night Passage | Work email → code and new password → sign-in | `TraderAuth`, `VerificationCode`, `AuthPassword`, `PasswordMeter` | `api.forgotPassword`, `api.resetPassword` |
| `/products` | `app/products/page.tsx` | S | Trader (public) | Buyer Market (§4.30) | `BuyerMarket`, `Filters`, `Inspection`, `Comparison` | `publicApi.listProducts`, `publicApi.facets` |
| `/products/[id]` | `app/products/[id]/page.tsx` | S | Trader (public) | Shared lot (§4.30) | `Inspection`, `Request` | `publicApi.getProduct`, `trade.createRfq` |
| `/privacy`, `/terms` | `app/privacy/page.tsx`, `app/terms/page.tsx` | S | `PolicyShell` | December 2026 edition (CX-006) | `PolicyShell`, `PolicyReader` | none |
| `/gallery`, `/gallery/photos` | `app/gallery/…` | S | none | Internal showcase of illustrations and photo treatments | `CommodityArt`, `CorridorMap`, `Iso*` art, `Photo`, `AmbientPhoto` | none |
| `/interactor` | `app/interactor/page.tsx` | C | none | Component interactor: try sizes, colours and spacing on any page. Off on `main` (`frontend/DESIGN.md`) | `components/interactor/` | sample data in `public/interactor/` |

### 3.2 Trader portal (`/dashboard`, `TraderShell`, sign-in required)

| Route | File | Purpose | Key components | API |
|---|---|---|---|---|
| `/dashboard` | `app/dashboard/page.tsx` | Seller Home for sellers and dual-role accounts, Buyer Home for buyers (§4.29) | `BuyerHome`, `SellerHome`, `QuickTour`, `BusinessBanner`, `ActionList`, `Shipments`, `Performance`, `SellerPanel` | `me`, `wallet`, `me/seller-home`, `me/seller-home/items` |
| `/dashboard/buying` | `app/dashboard/buying/page.tsx` | Buyer Home, opened in a separate tab (§4.29) | `BuyerHome`, `CompanyBanner`, `Queue`, `Decision`, `Incoming`, `Spend` | `me`, `wallet`, `rfqs`, offers and buyer deal reads |
| `/dashboard/requests/matched` | `app/dashboard/requests/matched/page.tsx` | Seller RFQ Matches (§4.18) | `Matches`, `Deadline`, `Preview`, `HoldButton` | `trade.listMatched`, `sellerApi.items`, `api.getWallet`, `trade.openMatched` |
| `/dashboard/business` | `app/dashboard/business/page.tsx` | Company profile, KYB documents and branding; send for verification | `BusinessProfile`, `CompanyForm`, `KybSection`, `BrandingSection`, `Progress`, `ReviewConfirmProvider` | `me`, `wallet`, `kyb/countries`, `kyb/document-types`, `me/verification-docs`, `me/business-profile`, `me/business/{slot}`, `me/submit-verification` |
| `/dashboard/account` | `app/dashboard/account/page.tsx` | Account & Passport (§4.13) | `Passport`, `AccountEditor`, `DigitalPassport`, `BuyerPreview` | `useMe`, `api.getWallet`, `api.saveBusinessProfile`, `api.saveCompanyInfo`, `api.savePrimaryContact`, `api.listProducts`, `publicApi.getProduct` |
| `/dashboard/products` | `app/dashboard/products/page.tsx` | My Listings, six seller views | `Listings`, `Details`, `ProductSheet`, `QuickEdit`, `Revision` | `api.listProducts` and actions in §4.16 |
| `/dashboard/products/new` | `…/products/new/page.tsx` | New listing (submit only after verification) | `ListingForm` | See §4.17 |
| `/dashboard/products/[id]` | `…/products/[id]/page.tsx` | Edit a listing | `ListingForm` | See §4.17 |
| `/dashboard/requests` | `app/dashboard/requests/page.tsx` | Buyer directory with search, status tabs and paging | `Requests`, `Bar`, `Hero` | `purchases` |
| `/dashboard/requests/new` | `…/requests/new/page.tsx` | Start an open or listing request | `Start`, `Steps` | `publicApi.getProduct`, `trade.createRfq` |
| `/dashboard/requests/[id]` | `…/requests/[id]/page.tsx` | Buyer draft, confirmation and deal workspace (§4.1) | `RfqForm`, `Workspace` | `trade.getRfq`, buyer operations below |
| `/dashboard/requests/matched/[id]` | `app/dashboard/requests/matched/[id]/page.tsx` | Seller quotation (§4.19) | `Quotation`, `Review`, `HoldButton` | `trade.listMatched`, `trade.openMatched`, `trade.getQuote`, `trade.saveQuote`, `publicApi.categoryTemplate` |
| `/dashboard/requests/matched/[id]/trade` | `app/dashboard/requests/matched/[id]/trade/page.tsx` | Seller negotiation (§4.20) | `Negotiation`, `Market`, `Conversation`, `History` | `trade.dealChat`, `trade.listCounters`, `trade.sendDealMessage`, `trade.proposeCounter`, `trade.answerCounter` |
| `/dashboard/requests/matched/[id]/trade/samples` | `app/dashboard/requests/matched/[id]/trade/samples/page.tsx` | Seller sample requests and dispatch (§4.21) | `Samples`, `RequestQueue`, `Journey`, `Receipt`, `Dispatch` | `sellerApi.items`, `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listSamples`, `trade.dispatchSample` |
| `/dashboard/requests/matched/[id]/trade/terms` | `app/dashboard/requests/matched/[id]/trade/terms/page.tsx` | Seller term sheet (§4.22) | `Terms`, `Workspace`, `History` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listTermSheets`, `trade.acceptTermSheet`, `trade.declineTermSheet` |
| `/dashboard/requests/matched/[id]/trade/loi` | `app/dashboard/requests/matched/[id]/trade/loi/page.tsx` | Seller letter of intent (§4.23) | `SellerLetter`, `Reader`, `SignatureRecord` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listDocuments`, `trade.listTermSheets`, `trade.signDocument` |
| `/dashboard/requests/matched/[id]/trade/contract` | `app/dashboard/requests/matched/[id]/trade/contract/page.tsx` | Seller purchase contract (§4.24) | `SellerContract`, `Review`, `Reader`, `Record` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listDocuments`, `trade.listTermSheets`, `trade.signDocument` |
| `/dashboard/requests/matched/[id]/trade/production` | `app/dashboard/requests/matched/[id]/trade/production/page.tsx` | Seller shipment readiness (§4.25) | `SellerProduction`, `Journey`, `History`, `Calendar` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listDocuments`, `trade.listTermSheets`, `trade.production`, `trade.postProductionUpdate`, `trade.forceMajeureNotice` |
| `/dashboard/requests/matched/[id]/trade/shipping` | `app/dashboard/requests/matched/[id]/trade/shipping/page.tsx` | Seller shipping documents and tracking (§4.26) | `SellerShipping`, `Voyage`, `Marine`, `History`, `Reader`, `Schedule` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listDocuments`, `trade.listTermSheets`, `trade.production`, `trade.timeline`, `trade.shippingDocuments`, `trade.shippingDocumentUrl`, `trade.listMilestones` |
| `/dashboard/requests/matched/[id]/trade/payments` | `app/dashboard/requests/matched/[id]/trade/payments/page.tsx` | Seller payment schedule (§4.27) | `SellerPayments`, `Journey`, `Bank` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.listMilestones`, `trade.timeline`, `trade.listDocuments`, `trade.listTermSheets`, `api.listBankAccounts` |
| `/dashboard/requests/matched/[id]/trade/disputes` | `app/dashboard/requests/matched/[id]/trade/disputes/page.tsx` | Seller disputes and claims (§4.28) | `SellerDisputes`, `Gauge`, `Documents`, `Reader` | `trade.listMatched`, `trade.openMatched`, `trade.dealChat`, `trade.timeline`, `trade.listMilestones`, `trade.listDocuments`, `trade.listTermSheets`, `trade.shippingDocuments`, `trade.shippingDocumentUrl` |
| `/dashboard/requests/matched/[id]/trade/tools` | `app/dashboard/requests/matched/[id]/trade/tools/page.tsx` | Seller trade review and tools (§4.2) | `SellerReview` | Seller chat, timeline, contract, payment schedule, own rating and direct-approach reports |
| `/dashboard/wallet` | `app/dashboard/wallet/page.tsx` | Credit balance, costs, plans, purchases and ledger | `CreditWallet`, `CreditSurface`, `Activity`, `Purchase` | `api.getWallet`, `api.listPlans`, `api.createPurchase`, `api.getLedger` |
| `/dashboard/settings` | `app/dashboard/settings/page.tsx` | Overview, Security & access, Bank accounts, Preferences, Account closure | `Settings`, `Security`, `BankAccounts`, `Preferences`, `Closure` | `useMe`, `api.security`, `api.listBankAccounts`, `api.updateMe`, `api.deleteMe` and actions in §4.15 |

### 3.3 Control Tower (`/admin`, `TowerShell`)

| Route | File | Purpose | Main sections and components | API (page level) |
|---|---|---|---|---|
| `/admin/login` | `app/admin/login/page.tsx` | Staff sign-in and first password change | `Bridge`, `AuthPassword`, `SignInTransition` | `adminApi.me`, `login`, `changePassword`, `logout` |
| `/admin` | `app/admin/page.tsx` | **Tower home**: work queues, sign-up chart, business statuses, attention list, calendar, security and retention | `SecurityAlerts` (in file), `CompliancePanel`, `RetentionHistory`, `SignupChart`, `AttentionRow` | `adminApi.stats`, `timeline`, `stuck`, `verifyQueue`, `pendingDocs`, `securityAlerts`, `acknowledgeSecurityAlert` |
| `/admin/verify` | `app/admin/verify/page.tsx` | **KYB review**: queue, the business "paper", each document opened then approved or rejected, KYB expiry date, verify or reject the company. Open review requests a business-specific access reason | `ApplicationQueue`, `Paper`, `PaperRows`, `DocPaper`, `RejectSheet`, `HoldButton`, `TwinFlags` | `adminApi.verifyQueue`, `user`, `approveDoc`, `rejectDoc`, `setDocExpiry`, `verifyUser`, `rejectUser` |
| `/admin/users` | `app/admin/users/page.tsx` | Account search and status with server pagination | `Find`, `Floor`, `Sheet` | `adminApi.users` |
| `/admin/users/[id]` | `app/admin/users/[id]/page.tsx` | One account: profile, documents, onboarding timeline, review trail, unlock and sign-out | `OnboardingTimeline`, `ReviewTrail`, `DocCard`, `KeyValue`, `RejectSheet`, `HoldButton`, `Progress` | `adminApi.user`, `patchUser`, `approveDoc`, `rejectDoc`, `removeDoc`, `verifyUser`, `rejectUser`, `unlockUser`, `signOutUser` |
| `/admin/listings` | `app/admin/listings/page.tsx` | Listing review: approve or reject, certificate visibility | `RejectSheet`, `HoldButton`, `Sheet`, `Segmented` | `adminApi.listings`, `listing`, `approveListing`, `rejectListing`, `setCertificateVisibility` |
| `/admin/rfqs` | `app/admin/rfqs/page.tsx` | **Trade desk** (§4.3) | Queue panels, RFQ detail, cost sheet, offer; per-deal desk panels | `adminApi.listRfqs`, `getRfq`, `confirmRfq`, `rejectRfq`, `releaseRfq`, `rematchRfq`, `addRfqMatch`, `removeRfqMatch`, `closeRfqUnmatched`, `listRfqQuotes`, `saveCostSheet`, `approveCostSheet`, `publishOffer`, `withdrawOffer` |
| `/admin/execution` | `app/admin/execution/page.tsx` | **Execution**: open a deal by code (§4.4) | `DeskTimelinePanel`, `DeskProductionPanel`, `DeskInspectionPanel`, `DeskShipmentPanel`, `DeskAcceptancePanel`, `DeskClaimPanel` | `adminApi.me` |
| `/admin/finance` | `app/admin/finance/page.tsx` | **Finance console** (§4.5) | Twelve sections | `adminApi.financeAlerts`, `waitingReleases`, `requestRelease`, `decideRelease`, `merchantingClocks`, `pendingBankAccounts`, `verifyBankAccount`, `rejectBankAccount`, `revealBankAccount`, `statementMaps`, `createStatementMap`, `importStatement`, `unmatchedLines`, `matchLine`, `setAsideLine`, `dealMilestones`, `dealEscrow`, `acknowledgeAlert`, `me` |
| `/admin/kyb-types` | `app/admin/kyb-types/page.tsx` | Countries, document types, number checks and document links | `Sheet`, `Segmented`, `Checkbox` | `adminApi.kybCountries`, `kybTypes`, `createKybCountry`, `updateKybCountry`, `createKybType`, `updateKybType` |
| `/admin/listing-templates` | `app/admin/listing-templates/page.tsx` | Per-category specifications, certificate types and requirements | `Checkbox`, `Select` | `adminApi.specParameters`, `createSpecParameter`, `updateSpecParameter`, `certificateTypes`, `createCertificateType`, `updateCertificateType` |
| `/admin/admins` | `app/admin/admins/page.tsx` | Staff accounts (super admin only): create, change role, reset password, unlock, sign out | `Sheet`, `Select` | `adminApi.admins`, `createAdmin`, `updateAdmin`, `resetAdminPassword`, `unlockAdmin`, `signOutAdmin` |
| `/admin/credits` | `app/admin/credits/page.tsx` | Credit pricing and availability | `CreditSettings` | `adminApi.prices`, `setPrice`, `plans`, `setPlan` |
| `/admin/trade-controls` | `app/admin/trade-controls/page.tsx` | Trade settings and held countries | `TradeControls` | `adminApi.tradeSettings`, `setTradeSetting`, country holds |

`components/admin/Work.tsx` provides the compact page heading, tool switcher, queues and table footer. The switcher keeps the active tool visible when the other tools move into a menu. The directory queries the server. Queue filters apply to returned records. Long forms, files and histories have their own reading area. The application queue retains its dedicated preview and access-reason flow. When the queue is clear, reviewers with the relevant permissions can open document requirements and verified accounts. The badge on the rail and dock counts submissions. Document updates contribute to the full application queue.

The directory shows the USR reference alongside the company code when one exists. Narrow layouts place the last review, join date and email confirmation below the business identity. The country picker counts active document types. Staff rows and the account sheet show lock type, disabled status and temporary password independently.

---

## 4. Composite screens: what is on them, in order

### 4.1 Buyer request and deal workspace (CX-214)

If verification lapses, the buyer keeps access to unlocked offers. The action area links to Business Profile until the company can unlock or choose offers again.

1. Category examples are placeholders only. The new request screen creates a draft only on confirmation. Quality fields and read-only details scroll as complete rows. `RfqForm` restores saved values and loads the category template. Continue saves changed fields. The six stages are product, quality, quantity, delivery, terms and review. Review uses `trade.sellerPreview`. A private target sits outside that preview. Submission requires verification, no missing fields and a fresh wallet check. The seventh state confirms a successful submission.
2. `Workspace` loads the buyer’s request and offers. A chat 404 before selection leaves offers and the request accessible. Other errors provide retry. The chosen deal must return the buyer side and matching deal code. Direct links support `#offer-<id>` and the sections below. The page uses the deal stage when a section is unspecified.
3. Each section in `components/procurement/` reads its own data. Desktop uses a paged menu beside the task. Phone uses a section picker. Both show previous and next controls. The shared kit sizes pages to the available space and exposes long values through the paged reader.

| Section | Component | Existing API operations |
|---|---|---|
| Offers, request | `Offers`, `Facts` | Read RFQ and offers, company rating, unlock and choose |
| Messages, counters, samples | `Negotiation.tsx` | Read and send chat, propose or answer counters, request and review samples |
| Terms, LOI, contract | `Agreements` | Read versions, accept the displayed hash or decline with a reason, sign the reviewed body with role and authority |
| Journey, shipping, payments | `Fulfilment.tsx` | Timeline, released shipping files and buyer milestones |
| Delivery, claims | `Delivery.tsx` | Acceptance window, accept goods, raise claim, evidence, withdrawal and settlement decisions |
| Rating, private report | `Feedback.tsx` | Own rating, rating update, private submission and own reports |

Dashboard-only errors allow retry or a return to the active portal. Run `docs/testing/buyer_workspace.py` against a local production build with `LISTINGS_TEST_ORIGIN` set. The browser intercepts API calls and blocks external requests.

### 4.2 Seller trade review and tools (`/dashboard/requests/matched/[id]/trade/tools`, CX-211)

Open **Review** from a closed quotation or **Review trade** in negotiation. For an active trade, use **Open trade tools** in the negotiation menu. The tools button keeps negotiation, samples, terms, letter of intent, purchase contract, production, shipping, payments and disputes within reach.

- **Overview** checks the opened match and seller chat before requesting feedback. It shows the trade status, available milestones and contract value. The closure seal appears only for a closed trade.
- **Rating** uses `trade.ownRating` and `trade.rateDeal`. The seller can choose one to five stars and add an optional comment up to 500 characters while the server permits edits. The saved rating becomes read-only when the window ends.
- **Reports** filters `trade.ownApproachReports` to this trade. The seller reviews 20 to 2,000 characters before sending via `trade.reportApproach`. An open report prevents another submission. Show only the seller’s own history and credits returned by the API.
- Long text is paged for reading and editing. See `docs/testing/seller_review.py` for viewport checks, access, rating edits, retries, locked trades and reporting.

### Admin browser checks (CX-218 and CX-217)

Start a local production build, then run both scripts in `docs/testing` with the same `ORIGIN` pointing to its loopback address. The scripts require Python Playwright and Chromium. They intercept API calls and use simulated records. Set `SCREENSHOTS` to an existing directory to retain the review images.

```sh
ORIGIN=http://127.0.0.1:3177 python docs/testing/admin_workspace.py
ORIGIN=http://127.0.0.1:3177 python docs/testing/admin_portal.py
```

### 4.3 Trade desk (`/admin/rfqs`)

RFQ matching is the first tool. The other seven queues open independently through the switcher. Matching keeps the current filter, page, request and reason in memory while switching tools. Offers also retains unsaved inputs while reviewing the same request. Leaving the route clears that page state.

| Panel | File | What |
|---|---|---|
| `TemplateApprovals` | `components/admin/DeskDocuments.tsx` | LOI and contract templates waiting for a lawyer's approval |
| `PendingCounters` | `components/admin/DeskChat.tsx` | Counter-offers waiting for the desk |
| `HeldMessages` | `DeskChat.tsx` | Chat messages the leak filter held |
| `OpenSamples` | `DeskChat.tsx` | Samples in progress (hub hops) |
| `RetainedSamples` | `DeskChat.tsx` | Retained halves to return or destroy (after the deal ends) |
| `ApproachReportsPanel` | `components/admin/Compliance.tsx` | Direct-approach reports; a desk manager confirms or rejects them |
| `PairWatchPanel` | `Compliance.tsx` | Pairs gone quiet past the reorder cycle |

Inside RFQ matching, a preview follows the first visible request until a request is opened.
- **The RFQ queue and detail:** matches, quotes, cost sheet, offer.
- **Desk panels for an open deal:**
  - `DeskDealChatPanel`;
  - `DeskTermSheetPanel` (`DeskTermSheet.tsx`);
  - `DeskDocumentsPanel` (`DeskDocuments.tsx`);
  - `DeskProductionPanel`;
  - `DeskInspectionPanel`.

### 4.4 Execution (`/admin/execution`)

A deal-code search opens a switcher for the six stages of the deal. All six share `ExecutionLoad`. The desk can correct an unknown or early code without losing the input. A production conflict means the purchase contract is not in effect. Cancelled deals show a delivery explanation. Only access denials show role guidance, and temporary failures offer a retry.

1. `DeskTimelinePanel`
2. `DeskProductionPanel`
3. `DeskInspectionPanel`
4. `DeskShipmentPanel`
5. `DeskAcceptancePanel` (arrival, delivery, settle and close)
6. `DeskClaimPanel` (`components/admin/DeskClaim.tsx`): the claims ladder for the desk, child claims, shortfall approval, desk evidence, refund request

Buttons appear only for the permissions the admin holds.

### 4.5 Finance console (`/admin/finance`)

The finance overview links totals to their queues. The switcher opens one permitted section at a time. Logistics has the two release views. Import statement loads on first use and preserves its bank format draft while other finance tools are open. Drafts stay in memory until the page closes.

| # | Section | File | Permission |
|---|---|---|---|
| 1 | `FinanceToday`: what's waiting, payouts due, deals to settle | `components/admin/FinanceConsole.tsx` | `finance.view` |
| 2 | `Alerts` (merchanting, settlement and close alerts) | in page | `finance.view` |
| 3 | `Releases` (escrow) | in page | `releases.view` and the sides held |
| 4 | `Payouts` | `components/admin/Payouts.tsx` | `finance.view` |
| 5 | `Refunds` (claim refunds) | `components/admin/Refunds.tsx` | `finance.view` |
| 6 | `DocumentReleases` | `components/admin/DocumentReleases.tsx` | release permissions |
| 7 | `Clocks` (merchanting deadlines) | in page | `finance.view` |
| 8 | `BankPackSection` | `components/admin/BankPack.tsx` | `finance.view` |
| 9 | `DealBooks` (ledger per deal) | `FinanceConsole.tsx` | `finance.view` |
| 10 | `AccountsToVerify` (bank accounts) | in page | `finance.view` |
| 11 | `ImportStatement` (CSV) | in page | `statements.work` |
| 12 | `UnmatchedPayments` | in page | `statements.work` |

### 4.6 Tower home (`/admin`)

1. Overview shows the permitted queues, sign-up trend and business stages. Totals opens account, listing, RFQ, stalled signup, submission and document counts. Products and listings share a single database count. The review workload counts submissions and documents separately.
2. Attention lists overdue applications, overdue documents and up to ten stalled accounts, with totals above the list.
3. Calendar shows compliance obligations. Calendar managers can add, complete and cancel them.
4. Security and Retention require `security.view`.

For local verification, set `ORIGIN` to the loopback production build and run `docs/testing/admin_portal.py`, `docs/testing/admin_workspace.py` and `docs/testing/admin_parity.py` with Python and Playwright. They intercept staff API requests and use synthetic data.

---

### 4.7 Trader sign-in (`/login`, CX-189)

1. Laptop shows the brand, market link and sun and moon switch beside the port route. The form has no panel of its own, so the page dots run behind it. Below 900 px, the logo and appearance control sit on the form surface. Compact phones omit the photo when the screen is short.
2. Welcome, reset or verification confirmation, labelled email and password fields, password visibility (a plain eye icon, lime while the password shows) and recovery, then Sign in. The market link follows on mobile. Registration and help remain separate from submission. Sign-in help is a glass panel over the left 35% of the page from 900 px, with the page edge showing round it, and a bottom sheet below that width (CX-234, replaces A-125). Its title is top left, a red cross closes it from the top right, a divider runs the full width, and each answer is indented under its question. Escape or Close restores focus to the help button without clearing the form.
3. A successful `api.login` starts navigation to a local return path or `/dashboard`. The root layout keeps the confirmation visible for two seconds while the destination fetches its own data. Slow navigation shows a loading state and a continuation link.
4. Run `python docs/testing/trader_login.py` with a local production build on port 3000 for the browser checks.

### 4.8 Trader registration (`/signup`, CX-190)

1. Registration help follows the sign-in layout on all three steps (A-126). Collect name, company, country of registration and work email. Fetch the open countries from `publicApi.countries`, preselect a single option and allow retry if the list fails.
2. Show the address with a Change action. Keep existing details in memory. A single input displays six positions, supports paste and verifies the sixth digit automatically. Resending and expiry use the server’s timing.
3. Show the confirmed email and company, two password fields, a minimum-length indicator and consent. A successful `api.signupComplete` starts the confirmation and immediately navigates to `/dashboard/business?welcome=1`.
4. Run `python docs/testing/trader_signup.py` against a local production build on port 3000. The browser check intercepts all API requests.

### 4.9 Trader password recovery (`/forgot-password`, CX-191)

1. Recovery help follows the sign-in layout on both steps (A-126). Request a code with `api.forgotPassword`. Use the same conditional wording for any address. Keep Change email separate from Resend code.
2. Count from the server's expiry duration, with a one-minute resend cooldown. The last digit moves focus to New password. Submit the code and password together with `api.resetPassword`.
3. On success, clear the fields and open the lock over the transition to `/login?reset=1`. Only the email passes to sign-in, in memory. The trader signs in again.
4. Run `python docs/testing/trader_recovery.py` with a local production build on port 3000. The test intercepts API traffic and covers error recovery, expiry, resend, reduced motion and sign-in.

### 4.10 Control Tower sign-in (`/admin/login`, CX-192)

1. Check the existing staff session. Go to the Control Tower if ready, or resume password setup without retaining a temporary password across reloads.
2. `bridge.module.css` keeps the instrument dark. The exterior follows the staff lighting choice. The radar is decorative and pauses during text entry.
3. When login requires a password change, carry the temporary password in memory. Check length (12 to 72 characters), difference and confirmation. Switching accounts calls staff logout first.
4. After success, start navigation to `/admin` under the shared sign-in confirmation. The existing tower shell checks permissions.
5. Run `python docs/testing/admin_login.py` against a production build on port 3000. The browser test intercepts API requests.

### 4.11 Seller Home (`/dashboard`, CX-193)

1. Seller and dual-role accounts land on Selling. The Buying link opens `/dashboard/buying` with an independent tab preference. Authentication still uses the same session. Buyer Home uses the same navigation and business banner.
2. Home, Listings, Requests and Trades sit in the top control on laptops and the floating dock on phones. The business logo and verification badge open the business profile. The bell groups current status and work requiring attention. Its count tracks groups, without a stored read history.
3. The six action rows open paginated lists. The first RFQ opening requires a confirmation with the wallet price. Reviewing lists and deadlines never calls the paid action. The missed list is historical.
4. The map uses scheduled time from shipment to ETA. Mundra to Jebel Ali uses the Gulf relief map. Other port pairs use a schematic. Mobile switches between shipments and performance. Laptop shows both.
5. The date ranges are UTC calendar days or months including the current day or month. Seven days use daily bars, thirty days use five-day bars, and twelve months use monthly bars. Sales sum effective seller contracts in minor units by currency. Select Sales value to cycle available currencies. Upcoming payment is the next open seller milestone after deductions.
6. The response dial divides on-time quotations by on-time quotations plus missed matches during the period. Due in 24h looks forward independently. Pipeline tracks the cohort of confirmed matches during the period through quotation, selection and contract.
7. `GET /v1/me/seller-home?period=30d` and `GET /v1/me/seller-home/items?group=due&period=30d&limit=4&offset=0` require a trader session. Responses are private and scoped to the current business. Deploy the backend first. If unavailable, Home keeps the link to matched requests and offers a retry.
8. Run `python docs/testing/seller_home.py` against a local production build. Set `SELLER_TEST_ORIGIN` for another local port. Playwright intercepts all data requests and checks for unintended writes.

### 4.12 Business profile and verification (`/dashboard/business`, CX-194)

Daybreak uses a sharp cover with shading behind the business name. The active section has a pale green fill. The central form sits above quieter side panels. The Daybreak ring uses the same verification counts as the segmented Night Passage dial.

1. New accounts can finish setup later. Verified businesses see their company code and review date. Rejected businesses see the review note and links to the flagged company fields or documents. For field-only rejections, saving each flagged field clears its pending correction. Case and whitespace changes alone do not count. Missing required documents take priority over optional corrections. Contact details and trade preferences live in Account & Passport at `/dashboard/account`.
2. The laptop layout keeps sections, the active panel and a checklist alongside one another. Phones put the sections below the banner. Tapping the badge or progress opens the checklist. The shared navigation respects the current tab’s buying or selling mode.
3. `me.verification` supplies the status, progress total, missing keys, labels and review feedback. The backend checks company name, registered address, country and active mandatory document types. Country selection previews the requirements from `kyb/document-types`. Save the country before changing its documents. The server can reject a country change if an existing document belongs to the old country.
4. Verification documents share one scrollable list. Document type flags specify number, file, both or either. The server validates formats and cross-document rules. Values remain masked until an explicit reveal. Changing a verified company field or required document requires confirmation. Branding is independent of verification.
5. Run `PROFILE_TEST_ORIGIN=http://127.0.0.1:3194 python docs/testing/business_profile.py` against a local production build. The browser intercepts all API calls and uses synthetic accounts. Set `PROFILE_SCREENSHOTS` to an existing output directory to capture screenshots.

### 4.13 Account & Passport (`/dashboard/account`, CX-195)

1. Enter from Business profile or search for Passport. Phones show one editor at a time. Laptop users can change sections beside the digital Passport. Verify or correct the company name, registered address, country and documents in Business profile.
2. Start with `/me`. Personal details use `/onboarding/contact`. Operations and web links share `/onboarding/company`, which requires the saved legal name. Trading preferences, target markets and introduction use `/onboarding/business`. This last endpoint replaces the full group, so preserve untouched fields, including temporarily hidden seller preferences. Refresh the account after a successful save.
3. Flip or enlarge the card. Buyer view is a preview inside the seller’s session. The Buying portal switch opens a separate tab. For a verified seller with a code, choose the first published product ID and load the public product. Check the seller code and verification before rendering. Keep personal details, pending revisions, private branding and review notes off the listing.
4. `?view=buyer` opens the public preview. Earlier `?tab=`, `?focus=`, `?doc=` and field hashes open their editor or redirect to Business profile.
5. Run `PASSPORT_TEST_ORIGIN=http://127.0.0.1:3217 python docs/testing/passport.py` against a local production build. Requests use isolated fixtures. Set `PASSPORT_SCREENSHOTS` to an existing directory for captures.

### 4.14 Credit Wallet (`/dashboard/wallet`, CX-196)

1. The credit pill opens one authenticated company wallet. Selling shows matched RFQ costs. Buying shows free requests and offer costs. All costs includes every action returned by the API. Asterisks identify provisional prices.
2. Read the wallet, offers and first ledger batch concurrently. Use the API balance and plan expiry, including free and grace states. The activity controls filter credits added or spent and paginate older movements by offset. Open a row for its date, reference and before/after balances.
3. Add credits and Manage plan open the same sheet. Show a bottom sheet on phones and a side panel on laptops. Review one offer at a time and select the payment method in Razorpay. Unverified accounts go to Business profile. Unavailable checkout never submits an order.
4. Send only the plan code with an idempotency key per purchase attempt. A dismissed checkout can reuse its order. Validate the price, currency and credit quantity before presenting it. The callback starts a check for a matching purchase ledger entry. After that entry posts, reload the wallet before confirming. The pending purchase ID can survive a reload in the same tab.
5. A shortfall from a matched RFQ preserves the request ID. Return to the original row after confirmation. Spending to open it still requires an explicit action. Run `docs/testing/wallet.py` with `WALLET_TEST_ORIGIN` set to a local production build. The test intercepts API and Razorpay requests.

### 4.15 Settings (`/dashboard/settings`, CX-197)

1. **Overview** uses the signed-in identity and the current portal. Device, bank and wallet requests load independently and refresh when the tab becomes visible. A failed request leaves the other sections usable.
2. **Security & access** shows active devices and recent sign-ins from `api.security`. Use `api.signOutDevice` for a remote device, `api.logout` for this one or `api.logoutAll` for every session. Changing a password through `api.changePassword` requires the current password and ends other sessions.
3. **Bank accounts** reads `api.listBankAccounts`. A verified business can add or replace an INR, AED or USD account. Mask the review, check the current record again before `api.addBankAccount` and refresh the list after submission. Show rejection reasons and replaced accounts in history.
4. **Preferences** stores Daybreak or Night Passage in the browser. Save display currency with `api.updateMe` and refresh the identity. The sample uses published exchange rates when available. Trade currency stays unchanged.
5. **Account closure** explains the effect on the user and business. A continuous 1.2-second hold calls `api.deleteMe`. Only leave the portal after the server confirms closure.

Existing links to `#password`, `#session`, `#bank-accounts`, `#currency` and `#delete-account` still open the relevant controls. Run `docs/testing/settings.py` with `SETTINGS_TEST_ORIGIN` pointing at a local production build. It intercepts API requests, including every account change.

### 4.16 My Listings (`/dashboard/products`, CX-198)

1. **Empty warehouse** appears only after a successful empty response. New listing opens the existing draft editor. The business verification link stays visible until verification succeeds.
2. **All listings** uses `api.listProducts` for the signed-in business. Search name, grade, location or listing code. Use one filter sheet for category and status. Page products according to measured row space. Selecting a product keeps it visible across resizes.
3. **Needs attention** groups drafts, paused listings, rejections, rejected edits and published listings whose price date has passed. The expiry indicator leaves the server status unchanged.
4. **Details** appear beside the laptop catalogue. Expand them or tap a phone row for the complete summary. Use `api.pauseProduct`, `resumeProduct`, `withdrawProduct` or `deleteProduct` after confirmation. Hold to delete. Full edits use the existing product route.
5. **Price & stock** uses `api.updateProduct` with changed fields. Preserve both bounds of a range and the original currency. The catalogue API accepts decimal amounts. The interface checks the review threshold in integer minor units and displays the server result.
6. **Changes in review** compares the approved product with `pendingRevision`. Page longer changes and hold to discard with `api.discardProductRevision`.

Run `docs/testing/listings.py` with `LISTINGS_TEST_ORIGIN` set to the local production build. All API calls use isolated fixtures.

### 4.17 Create & Edit Listing (`/dashboard/products/new` and `/dashboard/products/[id]`, CX-199)

Both pages use `ListingForm` and `components/editor`. The desktop rail and phone step buttons share the same position. The buyer preview uses local form values and uploaded photos. Sample imagery never counts as a cover. Quality and attachment lists scroll inside their steps. Jumping to a validation issue reveals its row.

1. **Product** collects the name, category, variety, grade and packaging. Origin and details include the country list from `api.kybCountries`, region, HS code and description. Confirm a category switch before clearing specifications.
2. **Quality** loads `publicApi.categoryTemplate` for the selected category. Each parameter has an operator, value and optional test method. A failed load offers a retry and blocks submission.
3. **Supply & pricing** separates stock, pricing and delivery terms. A fixed price sends equal bounds. A range keeps both values. Use the original currency and units.
4. **Photos & documents** uses `uploadProductPhoto` and the certificate upload and deletion APIs. Photo order sets the cover. Attaching a document requires a saved listing and can save a new draft first. A replacement is internal until approved.
5. **Review** links missing requirements to their fields. Create with `api.createProduct` and send changed fields with `api.updateProduct`. Valid edits to saved drafts autosave. Hold to submit with `api.submitProduct`.
6. **Published or paused** starts from approved fields plus any pending revision. Compare changes, then hold to save or discard the proposed edits. The server decides what takes effect immediately.
7. **Status** shows reviewer feedback, directs unverified sellers to Business Profile and makes submissions read-only until withdrawn through `api.withdrawProduct`.

Run `docs/testing/listing_editor.py` with `LISTINGS_TEST_ORIGIN` set to a local production build. The test intercepts all API calls.

### 4.18 RFQ Matches (`/dashboard/requests/matched`, CX-200)

The seller navigation opens the paged inbox. Phones use a sheet and laptops show the preview beside the list. New and Ready to quote use free matched rows and the opened flag. The sent queue identifies Quoted rows. Missed shows the last 30 days of the seller’s missed queue. It is read-only. The deadline filter selects the next 24 hours.

Selecting a row is free. When verification lapses, unopened matches link to Business Profile. Sellers can still read paid requests and submitted quotes. Resuming verification restores eligible opening, submission and revision actions. The first opening shows the server price and wallet balance, requires a hold, checks the current match again and posts through `trade.openMatched`. The server owns the debit. Already opened requests lead to the quotation workspace (§4.19). A link to an unopened request returns to the preview. The wallet and Seller Home use `#match-<id>` to select the request without paying.

Run `docs/testing/rfq_matches.py` against a local build with `LISTINGS_TEST_ORIGIN` set. All API responses are intercepted.

### 4.19 Seller quotation (`/dashboard/requests/matched/[id]`, CX-201)

Check the free match list before reopening a request. An unopened match returns to its inbox preview. Load the masked request and existing quote together. Only a 404 from the quote lookup means there is no quote. A missing category template blocks editing when the RFQ contains limits.

Approach B keeps the buyer brief, current input and computed total visible together. Pricing uses the requested unit, caps partial supply at the requested amount and offers the buyer’s Incoterms. Quality asks for the intersection of the buyer limits and required template parameters. Show deviations and let the server judge the submitted values. Terms accepts one to five payment methods. Empty validity uses the platform setting.

Approach C shows the document with editable lines and a scrollable detail sheet. All quality inputs share one scrollable list. Drafts live in memory. Only the shared hold control sends a PUT. Show the returned document, including the actual validity date and quality results. Use the server’s editable flag for revisions. A concurrent lock refreshes the saved document.

Run `docs/testing/quotations.py` with `LISTINGS_TEST_ORIGIN` pointing to a local Next build. The fixture intercepts API traffic, including all submissions.

### 4.20 Seller negotiation (`/dashboard/requests/matched/[id]/trade`, CX-202)

Trade on the quotation opens this workspace. Check the match list first so an unopened request returns to the inbox without spending credits. Load the masked request, seller quote and deal code. Require a seller-side chat for that code. Fetch chat and counters together on entry, on return to the tab, after writes and every 15 seconds while visible. A failed refresh blocks writes. Never replay a failed submission automatically.

Offer compares the original quotation with the outstanding buyer proposal, or the latest entry when none is actionable. A seller counter awaiting desk review can coexist with an open buyer offer. The chart shows up to four recent prices in the same currency. Selecting a point changes the chart readout only. An omitted quantity leaves the total and difference blank. History pages through all rounds and exposes full details, dates and notes.

Messages use the existing relay, company codes and delivery statuses. Page through earlier messages or open a bubble for its full text. Drafts live in memory. Hold to submit a reviewed counter or accept an incoming offer. Decline requires confirmation. Check the current offer and write permissions before submitting. The server decides whether a trade remains open. Trade menu → Open trade tools leads to §4.2.

Run `docs/testing/negotiations.py` against a local production build using `LISTINGS_TEST_ORIGIN`. The browser fixture intercepts API traffic and simulates all writes.

### 4.21 Seller sample requests and dispatch (CX-203)

Seller Home → Sample requests opens the first pending request when available. The seller panel links to each trade directly. For past samples use the quotation’s Trade menu → Samples, or the link in Trade tools. A link to an unopened match goes back to its inbox preview without spending credits. Check the seller side and deal code before displaying sample data.

The queue pages four pending requests at a time. It appears alongside the parcel on laptops and under Requests on compact screens. The seller stays on the selected sample after dispatch. History lists the deal’s samples newest first, including the seller’s tracking reference, the four seller-visible milestones and the buyer’s verdict and note. Group all onward stages under At the hub. Never show onward identifiers or invent an ETA.

Require a writable trade, a requested sample and an actual hub address. The server’s default address notice cannot be used for dispatch. Keep drafts in memory, normalize whitespace, review the courier reference and hold to confirm. Send only the courier reference. On an uncertain response, reload the sample before another attempt. Refresh the queue and status on return to the tab and every 15 seconds while visible.

Run `docs/testing/samples.py` with `LISTINGS_TEST_ORIGIN` set to a local production build. All sample data and dispatches are simulated in the browser fixture.

### 4.22 Seller term sheet review and acceptance (CX-204)

From Negotiation → Trade menu → Review term sheet, reopen an already unlocked seller match. The buyer keeps the existing request card. The first issue opens Commercial. For revisions, compare the seller-visible terms against the earlier agreed version or the last visible predecessor. The reference identifies the exact document and is excluded from the count of changed fields.

The product summary, review sections and decision panel share one viewport. Tap a value to read the full text. Changes page in pairs and History lists three versions at a time. Selecting an earlier version opens it read-only. Return to Latest for decisions.

Only a writable seller can answer an issued version they have yet to accept. Recheck access, version, reference and buyer acceptance before submitting. Hold to send the full reference or decline with a reason of 10–500 characters. Reconcile from the API after a decision, including conflicts or lost responses. Never retry a decision automatically. Mutual acceptance replaces the prior agreement and voids its issued documents.

Run `docs/testing/term_sheets.py` with `LISTINGS_TEST_ORIGIN` set to a local Next production build. The browser fixture simulates all API traffic.

### 4.23 Seller letter of intent (CX-205)

Negotiation → Trade menu → Letter of intent reopens a paid seller match. Seller trade tools link to the letter and purchase contract routes. Buyers keep their own document card.

Page the issued text at the selected reading size. The standard template has shortcuts for Goods, Payment and Obligations. Other templates keep sequential paging. The value and expiry come from the letter. Supplementary terms require the quoted version, reference prefix and currency to match. History includes void letters and signature times.

Only the current issued, unexpired letter on a writable seller trade can be signed. After reviewing every page, enter a role and confirm authority. A one-second hold rechecks access and the exact document before sending the signature once. Reconcile uncertain responses from the documents API. Keep countersigning separate.

Run `docs/testing/seller_loi.py` against a local Next production build with `LISTINGS_TEST_ORIGIN` set. The fixture intercepts all API requests.

### 4.24 Seller purchase contract (CX-206)

Open Purchase contract from the negotiation menu or seller trade tools. Reopen only a previously opened match. The seller document feed filters for contracts and keeps the buyer document card separate. Until issuance, link to the letter of intent.

The shared reader pages the issued body at its measured size and tracks visited text across rotations. The purchase v1 template has five groups. Only recognised clauses supply shortcuts for late delivery, quality shortfall, claim timing and quantity tolerance. Unknown templates use sequential pages. Supplementary commercial terms require a matching version, reference prefix and currency.

The chat API returns `canWrite: false` at `LOI_SIGNED`. That flag controls negotiation. Only the latest issued, unexpired contract for an unsuspended seller at this stage offers signing. After the review, require role and authority, then recheck the exact contract and seller access before the hold submits one signature. Refresh the record on an uncertain result. A seller signature waits for Corridor One X. A countersigned copy may still await activation. Only `effective` opens production. A void copy has a separate reason and stays readable.

Run `docs/testing/seller_contract.py` and `docs/testing/seller_loi.py` with `LISTINGS_TEST_ORIGIN` set to the local Next production build. Their fixtures intercept API traffic.

### 4.25 Seller production updates and shipment readiness (CX-207)

Open the workspace from an active purchase contract, negotiation or seller trade tools. Resolve an already opened match and check the seller side. Only show commercial details from a term sheet linked to the effective contract. The production response supplies the shipment deadline, update history and open risk.

The seller can post a date and note during CONTRACTED, ADVANCE_PAID and IN_PRODUCTION. A planned date during CONTRACTED does not clear production to start. Logistics owns inspection and shipment. Calendar days use date-only arithmetic. Notice timestamps display in IST. The seven-day first inspection booking lead follows execution/inspection.py. The server provides the separate notice deadline.

Review before sending and recheck the deal and risk before either write. A date after the latest shipment date flags risk. A further delay retains the original deadline. A date on or before the deadline clears the risk. Keep held notes visible to the author. A notice requires a one-second hold and late filing preserves any recorded miss.

Run `docs/testing/seller_production.py` with `LISTINGS_TEST_ORIGIN` set to the local Next build. All browser fixture calls are intercepted.

### 4.26 Seller shipping documents and shipment tracking (CX-208)

Open from the shipment on Seller Home, seller trade tools, negotiation or shipment readiness. Resolve an already opened match and confirm seller access before requesting the party timeline and shipping files. The effective purchase contract identifies the agreed term sheet for the cargo and port labels. Other routes use a schematic when the Mundra to Jebel Ali map does not apply.

The timeline controls progress, actual dates and the next step. The vessel view is available during SHIPPED. A passed ETA leaves arrival unconfirmed. Hide the estimated marker when the estimate has passed or timing is unavailable. Preserve the last recorded step on cancelled and disputed deals. The payment sheet pages through the seller’s contract schedule. Scheduled amounts may differ from payouts after claim offsets.

Show every issued file in a scrollable list. Fetch a file only on selection. Display the server’s original generated text in measured pages, images at fit size and uploaded PDFs one page at a time using a locally bundled PDF.js worker. Download the same bytes and release the object URL and worker on exit. Distinguish an empty file list from a failed request. The seller’s bill of lading may be absent. Logistics retains control of issuance, shipping and arrival.

Run `docs/testing/seller_shipping.py` against a local Next build with `LISTINGS_TEST_ORIGIN` set. Browser fixtures intercept all APIs.

### 4.27 Seller payment schedule and payout tracking (CX-209)

Open the schedule from Home, an effective purchase contract, shipping’s quick schedule or trade tools. Check the previously opened match and seller role before requesting payment data. The timeline must match the deal. The first open instalment is selected on entry. Use the original amounts in minor units to display contract shares. Keep the due condition and any day offset when there is no fixed date.

Home shows the next open amount after claim offsets. The seller milestone feed only supplies original contractual amounts. A paid entry records the finance team's action. Bank receipt, references, staff approvals and individual adjustments are unavailable. Show the current masked account for the currency separately. Open Settings for verification issues. Keep paid records readable during disputes and cancellations. A void milestone alone does not establish cancellation.

Run `docs/testing/seller_payments.py` with `LISTINGS_TEST_ORIGIN` set to the local production build. Browser fixtures intercept all APIs.

### 4.28 Seller disputes and claims (CX-210)

Open the workspace from Trade tools. A disputed trade also links here from Active trades on Seller Home, the negotiation action, shipment tracking and an unpaid instalment on the payment schedule. Resolve only previously opened matches, verify the seller side and check the timeline’s deal code.

The seller timeline determines the hold. Show the latest three confirmed milestones and use the seller’s next step. Only open instalments contribute to the open or held amount. Select a row to inspect its original contract amount and payment condition. A return to accepted status does not reveal the outcome of any previous claim. The seller never requests the buyer’s claim or acceptance data, evidence, internal recoveries or bank records.

Show the exact claims clause when the effective purchase contract matches the recognised template. Otherwise link to the contract reader. Load the seller file list on the Documents tab, three entries at a time. Fetch the original file on selection and reuse the paged shipping reader.

Run `docs/testing/seller_disputes.py` with `LISTINGS_TEST_ORIGIN` set to the local production build. Browser fixtures intercept all APIs.

### 4.29 Buyer Home (CX-212)

The shared dashboard loads as Home until the account is known. The buying route and buyer-only dashboard use Buyer Home.

1. Buyers land at `/dashboard`. Dual-role accounts open `/dashboard/buying` in a new tab. The buyer navigation contains Home, Market, Requests and Trades. New RFQ links to the editor. The company banner links to verification and the account’s next open milestone.
2. The queue, selected decision and insights share one viewport. Mobile and short windows switch panels. Page through five requests, three offers or one shipment at a time. Open an offer by its fragment on the existing request page. Only that page offers the buyer the option to spend credits or commit to a seller.
3. Page through the buyer’s own RFQs. A quoted RFQ can be at any later trade stage. The timeline is unavailable before selection, so a timeline 404 leads to the RFQ’s offers. Use live published offers only. Compare prices only when visible and in matching currencies, units and Incoterms. Use the offered quantity for order totals.
4. Read counters and samples in negotiation. Active trades use open buyer milestones. Shipped deals use the timeline vessel, shipment date and ETA. The vessel is illustrative. Pause it offscreen, on hidden tabs and under reduced motion.
5. Sum effective buyer contract values by currency and UTC effective date in six five-day or six calendar-month buckets. This is committed purchasing value. Paid amounts and credit transactions are separate. Incomplete reads show a retry and suppress aggregate totals.

Run `docs/testing/buyer_home.py` with `LISTINGS_TEST_ORIGIN` set to a local production build. All API calls are intercepted.

### 4.30 Buyer Market and product details (CX-213)

1. Both public routes server-render with the viewer’s cookie. The market has its own fitted header for guests and buyer navigation for signed-in traders. Seller identities stay masked. Pricing follows the public API. Only verified viewers can open approved certificates.
2. A laptop shows results and inspection together. Phones replace the results with the selected lot above the dock. Search, filters and offset stay in the URL. One filter panel contains the facet choices. Specifications and certificates have separate scrollable lists with complete values. The quantity filter checks the minimum in each lot’s unit. It does not reserve stock.
3. Compare two lots by price in the original currency and unit, origin, listed quantity, minimum, packaging, trade terms and grade. Change the second lot by searching the catalogue. Closing Compare retains the current lot and its chosen comparison partner for this viewer in memory. Applying a new search clears the pair. Comparing creates no saved shortlist or trade record.
4. Start RFQ opens a quantity review. Only Create draft posts a listing request and opens the existing editor. A seller’s own listing is excluded. New RFQ opens the existing open-request form.

Run `docs/testing/buyer_market.py` with Next configured for its loopback catalogue fixture. The test intercepts the browser API calls.

## 5. Design tokens (exact values)

Source: `frontend/tailwind.config.ts` (class names) and `frontend/app/globals.css` (values).

A-127 adds `frontend/app/materials.css` for workspace stock, sheet, subtext, divider, control, selection and edge tokens. A-128 defines [four levels of contrast](../frontend/DESIGN.md#work-surfaces-a-127) for Daybreak. Its surface edges are independent of field outlines. A-130 uses a stationary 24px microdot pattern and paper grain on warm stone (`#E8E4DA`) or charcoal across the workspace, including the backdrop behind Wallet and Passport. Both retain their card artwork. Increased contrast and forced colours disable the texture. `frontend/app/controls.css` defines shared raised buttons, inset tracks, pressed feedback and contrasting active states.

### 5.1 Colours (semantic classes, values per surface)

| Class (Tailwind) | CSS variable | Trader (cream) | Tower (ink) | Use for |
|---|---|---|---|---|
| `bg-ground` | `--c-ground` | `#f4f1ec` | `#0a0a0a` | Page ground |
| `bg-surface` | `--c-surface` | `#f4f1ec` | `#131313` | Base surface |
| `bg-surface-2` | `--c-surface-2` | `#ebe7df` | `#0d0d0d` | Sunk areas |
| `bg-surface-3` | `--c-surface-3` | `#faf8f4` | `#1b1b1b` | Raised areas |
| `text-fg` | `--c-fg` | `#0a0a0a` | `#edefea` | Primary text |
| `text-fg-2` | `--c-fg-2` | ink 70 % | `#c1c8be` | Secondary text |
| `text-fg-3` | `--c-fg-3` | ink 60 % | `#8a9285` | Tertiary text, hints |
| `border-line` / `border-line-2` | `--c-line` / `--c-line-2` | ink 8 % / 15 % | light 8 % / 15 % | Hairlines |
| `text-accent` | `--c-accent` | `#55620e` (olive) | `#c4d82e` (lime) | Lime-as-text (never lime text on cream) |
| `bg-lime-soft` | `--c-lime-soft` | `#e5ecb2` | lime 12 % | Soft positive fill |
| `text-amber` / `bg-amber-soft` | `--c-amber`, `--c-amber-soft` | `#8a5a00` / `#f4e3bc` | `#f2b84b` / 13 % | "Your move" |
| `text-danger` / `bg-danger-soft` | `--c-danger`, `--c-danger-soft` | `#b3261e` / `#f3d4cd` | `#ff7a6b` / 13 % | Rejected, blocked, errors |
| `bg-lime`, `hover:bg-lime-hover` | fixed | `#C4D82E` / `#D6E85A` | same | **Fills only**: commit buttons, progress, the current step, verified |
| `ink`, `cream`, `paper` | fixed | `#0A0A0A`, `#F4F1EC`, `#FAF8F4` | same | Brand constants |

The Increased Contrast media query hardens `fg-2`, `fg-3` and `line` (`globals.css`).

### 5.2 Type, radius, layout, motion

| Token | Values |
|---|---|
| Fonts | `--font-text` (DM Sans), `--font-heading` (Nunito Sans), `--font-code` (Fragment Mono), `--font-sans` (Switzer) in `app/type.css`. Tailwind: `font-sans`, `font-mono` |
| Shared palette | `--color-*` in `app/colors.css`, day and night. `npm run lint` rejects colours and fonts written by hand |
| Type scale and control height | `--text-*` and `--control-h` in `app/type.css`; values and uses in `frontend/DESIGN.md`. `npm run lint` rejects other font sizes |
| Type classes (in `globals.css`, same scale) | `t-hero`, `t-large`, `t-title1`, `t-title2`, `t-title3`, `t-headline`, `t-body`, `t-callout`, `t-sub`, `t-foot`, `t-label` (mono uppercase eyebrow), `t-code` (IDs, amounts) |
| Corners | `--radius-*` in `app/shape.css`; values and uses in `frontend/DESIGN.md`. Tailwind: `rounded-tag`, `-tile`, `-control`, `-field`, `-card`, `-sheet`. `npm run lint` rejects corners written by hand |
| Page edge, logo, theme switch | `--page-pad`, `--logo`, `--switch-w`, `--switch-h` in `app/frame.css`; values in `frontend/DESIGN.md` |
| Page width | `max-w-page` 1180px (default) · `max-w-page-wide` 1320px (tables, grids) · screen `3xl` = 1920px |
| Easing | `ease-expo` `cubic-bezier(0.16,1,0.3,1)` for arrivals; `ease-calm` `cubic-bezier(0.45,0,0.55,1)` |
| Animations | `animate-rise` (0.7s fade and rise), `animate-shimmer`, plus the `globals.css` helpers `animate-fade`, `animate-drift`, `animate-draw`, `animate-travel`, `animate-beacon`, `no-scrollbar` |

### 5.3 Materials (CSS classes in `globals.css`)

| Class | Meaning (see `DESIGN.md` → Materials) |
|---|---|
| `.glass`, `.glass-night` | Floating controls only: dock, top cluster, menus, sheets, toasts. Never content |
| `.relief`, `.relief-sm` | Touchable content cards (the `Card` component) |
| `.well` | Sunk version: inputs, tracks, quiet inner panels |
| `.solid` | Certain states: signed, verified, approved; the only home of lime |
| `.frost` | The API is masking who this is |

Typical console section: `<section className="relief rounded-[26px] p-5">`
with an inner list of `well rounded-[18px] p-4` rows. That's the pattern
across `Payouts`, `Refunds`, `DeskClaim` and the other panels.

---

## 6. Component library

Full prop details for the primitives are in `frontend/DESIGN.md` →
"Primitives". This is the inventory: if a name isn't here, search before using it.

### 6.1 `components/ui/`: primitives (use these, not raw HTML)

| File | Exports |
|---|---|
| `Button.tsx` | `Button` (variants `primary`, `secondary`, `commit`, `quiet`, `danger`, `night`, `night-quiet`; sizes `sm`, `md`, `lg`), `LinkButton`, `IconButton` |
| `buttonStyles.ts` | `buttonClass(variant, size, className)`, `iconButtonClass(…)`: server-safe styling for `<Link>` |
| `Controls.tsx` | `HoldButton` (hold to commit, `holdMs` default 1200), `Segmented`, `Progress`, `Rail`, `Checkbox`, `ChoiceChips` |
| `Field.tsx` | `Input`, `Textarea`, `Select` (custom listbox; works in dark mode), `FieldShell`, `ReadField` (props include `label`, `hint`, `error`, `optional`, `night`, `inputClassName`) |
| `Chip.tsx` | `Chip` (tones `verified`, `move`, `frozen`, `neutral`, `solid`, `quiet`; sizes `sm`, `md`), `CountPill`, `CountBadge`; type `ChipTone` |
| `Surface.tsx` | `Card`, `SolidPanel`, `PageHeader`, `SectionTitle`, `Notice` (tones `info`, `move`, `frozen`, `verified`, `night`), `EmptyState`, `Skeleton`, `Stat`, `CommodityTile` |
| `Data.tsx` | `KeyValueList`, `KeyValue`, `StatBlock`, `DataTable` |
| `Sheet.tsx` | `Sheet` (right drawer for tools on wide screens, bottom sheet on phones, focused dialog for decisions) |
| `Toast.tsx` | `ToastProvider`, `useToast()`: call `toast(message, tone?)` with tone `default`, `verified` or `frozen` |
| `Combobox.tsx` | `Combobox` (searchable single select) |
| `Dropzone.tsx` | `Dropzone` (file drop with size and type refusals) |
| `RadioCards.tsx` | `RadioCards` |
| `PasswordInput.tsx` | `PasswordInput` (a second copy is in `components/auth/PasswordInput.tsx`, used by auth pages) |
| `CreditButton.tsx` | `CreditButton`, `creditCost`, `costLine`: the only way to show an action that spends credits |
| `Icon.tsx` | `Icon`, type `IconName` (product and UI glyphs; the list is in `DESIGN.md`) |
| `Kbd.tsx` | `Kbd` |
| `Logo.tsx` | Wordmark |

### 6.2 `components/trade/`: trader deal cards

| File | What |
|---|---|
| `SellerContract`, `Review`, `Record` | Seller purchase contract and signature record (§4.24). The document reader is shared with the seller letter. |
| `SellerShipping`, `Voyage`, `Marine`, `Reader`, `Schedule` | Seller shipment tracking and file review (§4.26). |
| `SellerPayments`, `Journey`, `Bank` | Contract payment milestones, status and account verification (§4.27). |
| `SellerProduction`, `Meter`, `Week`, `Calendar`, `Journey`, `History` | Seller readiness workspace (§4.25). |
| `DealChat`, `DealCounters`, `DealSamples`, `DealTermSheet`, `DealDocuments`, `DealPayments`, `DealShippingDocuments`, `DealTimeline`, `DealAcceptance`, `DealClaim`, `DealRating` (also `CompanyRatingBadge`), `ReportApproach` | One card each (§4.1, §4.2) |
| `RfqForm.tsx` | The RFQ editor |
| `parts.tsx` | `RequestSheet` (a request as a seller reads it; also used by the desk), `TrackingChip` |

### 6.3 `components/admin/`: Control Tower

| File | Exports and what |
|---|---|
| `tower.tsx` | `LaneHeader`, `QueueTile`, `AttentionRow`, `StationChart` |
| `parts.tsx` | `StatusChip`, `DocStatusChip`, `QueueList`, `PillTabs`, `Paper`, `PaperRows`, `PaperRow`, `DocPaper`, `DocCard`, `KeyValue`, `KeyValueGrid`, `RevealValue`, `OpenDocLink`, `TwinFlags`, `Kbd`, `KbdHints`, `useQueueKeys`, `useNow`, `useOpenedDocs`, `useUnopenedDocs` |
| `RejectSheet.tsx` | `RejectSheet`: **the** dialog for any staff action needing a written reason (textarea labelled "Reason", at least 10 characters, `HoldButton` to submit); also the reject-reason lists |
| `AccessReason.tsx` | `AccessReasonProvider`: asks why before sensitive KYB data opens |
| `Compliance.tsx` | `PairWatchPanel`, `ApproachReportsPanel`, `CompliancePanel` |
| `DeskChat.tsx` | `DeskDealChatPanel`, `HeldMessages`, `PendingCounters`, `OpenSamples`, `RetainedSamples` |
| `DeskDocuments.tsx` | `DeskDocumentsPanel`, `TemplateApprovals` |
| `DeskTermSheet.tsx`, `DeskProduction.tsx`, `DeskInspection.tsx`, `DeskShipment.tsx`, `DeskTimeline.tsx`, `DeskAcceptance.tsx`, `DeskClaim.tsx` | One desk or logistics panel each |
| `FinanceConsole.tsx`, `Payouts.tsx`, `Refunds.tsx`, `DocumentReleases.tsx`, `BankPack.tsx` | Finance sections (§4.5) |
| `OnboardingTimeline.tsx`, `ReviewTrail.tsx`, `ClearQueue.tsx`, `SignupChart.tsx`, `TowerBackdrop.tsx` | Account history, review trail, empty-queue state, chart, backdrop |
| `format.ts` | `fmtAgo` and formatting helpers |

### 6.4 Business, account, market, products

| Folder | Components |
|---|---|
| `components/buyer/` | `BuyerHome`, `Queue`, `Decision`, `Incoming`, `Spend`, `model.ts`, `buyer.css` |
| `components/business/` | `BusinessHero`, `KybSection`, `BrandingSection`, `QuickTour`, `ReviewConfirm` (`ReviewConfirmProvider`) |
| `components/wallet/` | `CreditWallet`, `CreditSurface`, `Activity`, `Purchase`, `Controls`, `useWallet`, `useCheckout`, `wallet.ts`, `wallet.css` |
| `components/account/` | `Passport`, `AccountEditor`, `DigitalPassport`, `BuyerPreview`, `account.ts`, `countries.ts`, `passport.css` |
| `components/market/` | `MarketHero`, `CategoryTiles`, `ListingCard`, `LotPhoto`, `MarketAmbient`, `SellerFrost` (frosted seller identity), `completeness.ts` |
| `components/products/` | `ListingForm`, `ProductFilters`, `PublicProductCard`, `MarketPagination`, `PhotoCarousel`, `CertificateLinks`, `ContactGate`, `RevealCard` (see §9) |
| `components/trader/` | `CommandPalette` (⌘K) and `commands.tsx`, `BankAccounts`, `Beacon`, `LotThumb`, `lens.tsx` (Selling/Buying lens), `format.ts` |

### 6.5 Motion (`components/motion/`)

`Reveal`, `Stagger`, `StaggerItem`, `RouteTransition`, `useEnterView`, and
`tokens.ts` (`EASE`, `SPRING`). Rules: opacity and a short rise only, no
scale or rotation. Use CSS `animate-rise` for the first screen of
server-rendered pages. Details are in `DESIGN.md` → Motion.

### 6.6 Art, landing, legal, auth, other

| Folder | Components |
|---|---|
| `components/art/` | `CommodityArt`, `CorridorMap`, `Photo`, `AmbientPhoto`, `ArtSvg`, isometric art (`IsoShip`, `IsoCrane`, `IsoWarehouse`, `IsoContainerStack`, `IsoGrainHeap`, `IsoRiceSack`), `tone.ts` |
| `components/landing/` | `PublicShell`, `Landing`, `Recovery` |
| `components/legal/` | `PolicyShell`, `PolicyReader` |
| `components/auth/` | `TraderAuth`, `AuthPassword`, `AuthSubmit`, `VerificationCode`, `PasswordMeter`, `SignupSteps`, `PasswordInput`, `SignInTransition` |
| `components/fx/` | `FxContext` (display currency) |
| `components/providers/`, `components/pwa/` | `MotionProvider`, `ServiceWorkerRegister` |

---

## 7. Patterns every screen follows

| Concern | The pattern (copy it) | Example |
|---|---|---|
| **Data loading** | `const load = useCallback(async () => { try { setData(await api.x()) } catch { setData(null) } }, [deps]); useEffect(() => { void load() }, [load]);` Render `null` (or `Skeleton`) until loaded; cards return `null` when they don't apply | `components/trade/DealClaim.tsx` |
| **States** | Loading → `Skeleton`; empty → `EmptyState`; error or blocked → `Notice tone="frozen"`; your move → `Notice tone="move"` or `Chip tone="move"` | `app/dashboard/requests/page.tsx` |
| **Actions** | `act(fn, doneMessage)`: run, then `toast(done, "verified")`, reload; on error `toast(errorMessage(e, "Couldn’t …"), "frozen")` (`ApiError.message` on trader pages) | `components/admin/DeskClaim.tsx` |
| **Panels** | Inline form feedback, contextual drawers for navigation, filters and editing. A nested picker closes before the parent. See `frontend/DESIGN.md`. | `Sheet.tsx`, `ProfileDialog.tsx` |
| **Confirmation** | Irreversible or consequential → `HoldButton`. Staff action with a reason → `RejectSheet`. Never `window.confirm` | `Payouts.tsx`, `DealAcceptance.tsx` |
| **Permissions (console)** | Hide what the role can't do: `const { can } = useTower()` or `perms.includes("x.y")` from `adminApi.me()`. The server enforces it anyway; the UI only hides | `app/admin/finance/page.tsx`, `components/admin/Compliance.tsx` |
| **Money** | Amounts are integer minor units plus a currency. Display with `money(minor, currency)`; parse input with `toMinor(text)` (both in `lib/trade.ts`). Never float maths | `DeskClaim.tsx` |
| **Dates** | `formatDay()` from `lib/verification.ts`; `fmtAgo()` from `components/admin/format.ts` | — |
| **Identity masking** | Show `companyCode`; frosted placeholders (`SellerFrost`, `.frost`) where a name would be | `app/products/[id]/page.tsx` |
| **File upload** | `FormData` with `file` (and `kind`). Trader: `trade.addClaimEvidence`; admin: `adminApi.addClaimEvidence`. Hidden `<input type="file">` behind a `Button`, or `Dropzone` | `DealClaim.tsx` |
| **Forms with unsaved changes** | `useUnsavedGuard` (`lib/useUnsavedGuard.ts`); the dock asks before navigating away | `TraderShell.tsx` |
| **Page header** | Trader: `PageHeader` (eyebrow, title, subtitle). Console: `LaneHeader` | — |
| **Credits** | Any action that spends credits uses `CreditButton` (shows the price and balance first) | `app/dashboard/requests/page.tsx` |

### Resilient controls

Use the visible value in the accessible name for wallet balances and sorting controls.
Large credit balances use compact notation in navigation. The exact value stays available
through the accessible label, title and wallet. Review counts refer to submissions.

The Control Tower overview handles totals, registration history and stalled accounts
independently. A failed registration request leaves the review queues available. Refresh
retries the request. An unavailable number must stay distinct from zero.

Shared sheets link their description to the dialog and skip disabled, hidden or inert
controls when moving focus. Only the topmost sheet handles Tab and Escape.

### Browser titles and lighting

`components/providers/BrowserAppearance.tsx` maps the current staff or trader theme to the browser colour and provides `usePageTitle`. Authentication routes use the entry titles there. `TraderShell` maps dashboard tasks, `TowerShell` uses the current permitted navigation entry, and recovery screens supply their own title. Keep the existing public page metadata, including the market listing title. When adding a route, verify both a direct visit and navigation from another task.

### 7.1 API clients (`frontend/lib/`)

| File | Who | Base and auth |
|---|---|---|
| `api.ts` | Trader account, KYB, listings, wallet, settings (`api.*`, `ApiError`, `API_BASE`) | `/api/v1`, cookie `cor1x_session` |
| `trade.ts` | Trader trading: RFQs, offers, deals, claims, ratings, reports (`trade.*`, `money`, `toMinor`, types) | Same; a file upload omits the JSON content type |
| `publicApi.ts` | Public market (`publicApi.*`) | No auth |
| `adminApi.ts` | Every console call (`adminApi.*`, `AdminPermission`, types, `errorMessage`) | `/api/v1`, cookie `cor1x_admin` |
| `apiBase.ts`, `useMe.ts`, `verification.ts`, `productFilters.ts`, `certifications.ts`, `media.ts`, `indiaStates.ts`, `cn.ts`, `useFocusField.ts`, `useUnsavedGuard.ts` | Helpers | — |

`/api/*` is proxied to the backend by `next.config.mjs` (`API_PROXY_TARGET`,
default `http://localhost:8000`). To add a call, add a typed method to the
right client. Don't call `fetch` from a component.

---

## 8. Adding or changing a screen (checklist)

1. **Find the backend route first** (`python .claude/skills/cor1x-backend/scripts/route_inventory.py`). Don't design a UI for an endpoint that doesn't exist.
2. **Add a typed method** in the right `lib/*` client, with types mirroring the backend's camelCase response.
3. **Pick the surface:** trader card in `components/trade/`, console panel in `components/admin/`. Follow the data-loading, states and actions patterns in §7.
4. **Use the primitives (§6.1) and tokens (§5) only.** Lime is a fill, `text-accent` is lime-as-text, and glass is never content.
5. **Mount it** in the page at the right place in the order (§4). Console: gate it by permission.
6. **Run** `npx tsc --noEmit -p .` and `npm run lint`. Lint warnings for `setState` in effects are the existing pattern.
7. **Check it in the browser** with one Playwright page at a time (hold buttons need animation frames). Verify the result in the database, not just the page text.
8. **Update this file:** the route map, the component inventory and the composite-screen order.

---

## 9. Known inconsistencies (don't copy these, and don't "fix" them silently)

| Where | What | Truth |
|---|---|---|
| `app/products/page.tsx` subtitle; `components/products/ContactGate.tsx`, `RevealCard.tsx`; `api.revealContact`; `POST /products/{id}/contact-reveal` | Copy and components from the old **contact reveal**, where a verified business could see a seller's contact | Retired: A-026 and A-030 (CX-083). The backend setting turns it off (`contactRevealEnabled: false`) and the reveal UI hides itself. The code was meant to be removed one sprint later and hasn't been. Never build on it; removing it is a separate task |
| `app/privacy/page.tsx` and `app/terms/page.tsx` | Terms §§1, 4–7 and Privacy §§1, 4 revised on 27 December 2026. Other sections still include legacy references to phone-based accounts and Aadhaar. | Legal review remains open under CX-006. Signup uses the December edition at `/terms` and `/privacy` and sends `consentVersion` from `lib/signupPolicies.ts`. The old UI still uses August. Dated August pages remain available for existing links. Deploy the version-aware API first. Do not retry a failed signup without the version. |
| `components/ui/PasswordInput.tsx` and `components/auth/PasswordInput.tsx` | Two password inputs | Trader sign-in, registration and recovery use `AuthPassword` from `TraderAuth`. Check imports on other pages |
| `/dashboard/account` vs `/dashboard/business` | Contact and trade preferences vs company verification | Business profile links to Passport. Legacy document and registered address links under Account redirect to Business profile. |
| `docs/03_admin_design_system.md` | The old admin design system | Superseded by Corridor Materials; the file only points to `DESIGN.md` |
