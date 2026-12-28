# Corridor Materials — frontend design rules

Source of truth: the product style guide at
https://portal-web-production-01fd.up.railway.app/styleguide (v0.1).
This file is the short version for anyone writing UI in this repo.

## Surfaces

| Surface | Where | How |
|---|---|---|
| **Daybreak or Night Passage · trader** | `/dashboard/*`, `/products/*` | `TraderShell` (glass top cluster + bottom dock) |
| **Daybreak or Night Passage · Control Tower** | `/admin/*` | `TowerShell` (adaptive sidebar, mobile dock, staff lighting preference) |
| **Trader authentication** | `/login`, `/signup`, `/forgot-password` | Daybreak or Night Passage, with inline mobile controls and a laptop port panel (A-091 to A-093) |
| **Staff authentication** | `/admin/login` | Bridge B (A-094), dark instrument glass in both lighting conditions |
| **Public · Daybreak or Night Passage** | `/`, `/privacy`, `/terms`, 404 and route errors | `PublicShell` with the trader theme, brand and sign-in controls |

Every colour class (`bg-surface`, `text-fg-2`, `text-accent`, `bg-amber-soft`, …)
resolves per surface through CSS variables, so components work on both.

### Shared accessibility checks · Corridor Materials 2.0

- Give each task a browser title. Lead with the task or portal and keep private identifiers out of the title. Use the active staff or trader theme for the browser colour.
- Include the visible label in a control’s accessible name. For a switcher, identify the current selection and the destination or action. Keep mobile page headings available to assistive technology when the visible title is hidden.
- Keep normal text, including examples in fields, at 4.5:1 against the rendered surface. Use a darker olive for Daybreak focus indicators and luminous lime for Night Passage. Check focus against both the control and its surroundings.
- Aim for a 44 × 44 CSS px touch area. Test adjacent actions individually. Keep essential captions readable in dense layouts. At enlarged type sizes, allow a list to scroll inside its region so every action remains reachable.
- With reduced transparency enabled, use an opaque background under text in the trader verification badge and Control Tower dock.

### Public pages · Corridor Materials 2.0

Use the original transparent X, wordmark and trader theme preference. Place the landing headline and actions against a soft gradient over the port photograph. Keep the five photographic commodity links visible. The route opens the guide with a labelled map. Respect reduced motion for the ship, guide and map. Show a live count or a browse link when the catalogue does not provide a count.

Keep legal navigation outside the reading pane. Use a section index on laptop and a native contents menu on mobile. Long clauses scroll within the reader. Print the entire document in order. Keep legal wording, effective dates and contacts under policy-owner review. A failed page offers a retry and a safe reference. An unknown URL offers routes back to the market, home and dashboard.

### Trader authentication · Corridor Materials 2.0

Use the original transparent X and wordmark artwork. Nunito Sans sets the headings and DM Sans sets the controls. Keep the theme choice in the browser and carry it into the trader shell. On mobile, lime marks the selected theme, trading mode and destination. The password control exposes the current visibility state.

Start loading the destination as soon as authentication succeeds. Show a checkmark and fade into that page over two seconds, or 850 ms with reduced motion. Press feedback uses a damped spring, and checkboxes animate both ways in 200 ms. Keep the button label visible during a press.

Use `TraderAuth` for the shared layout, password field, submit button and help. On registration, the step indicator stays above the form and the ship advances on the laptop route. Keep the six verification digits in one input for paste and autofill. The password meter measures length only.

Registration and recovery share `VerificationCode` and `PasswordMeter`. In recovery, move focus to New password on the sixth digit. Keep the sign-out warning above the reset action. Show the lock opening only after success. Reduced motion uses the open lock without movement.

### Staff workspace (CX-218)

Use Soft Material B with the original brand artwork, DM Sans controls and Nunito Sans headings. Carry the staff lighting choice from the bridge to the workspace. The adaptive sidebar contains the port image and India and UAE clocks. Use the labelled bottom dock on phones.

Keep application filters and pagination visible. Size the queue from the available height. At 980 × 536 or larger, show the selected case beside the queue. At narrower or shorter sizes, open a sheet with the same summary. Keep protected account details behind Open review. Respect reduced motion.

### Staff tools and tables (CX-217)

Use one compact heading and a segmented switcher. When the available width shrinks, show the active tool in a picker. Keep the main work surface available for the records or the selected case. Place list filters, the result range and previous and next controls together under the rows. Recalculate capacity when the viewport or rail changes. Make the active filter easy to clear.

Use the same controls in Daybreak and Night Passage. Long evidence and history stay accessible inside their reading area. Keep irreversible decisions explicit, show retries for failed requests and respect reduced motion.

### Staff authentication

Use the Bridge display for both staff sign-in and first password setup. Keep the original brand and authentication typography. Store the staff lighting choice separately from the trader theme. The decorative radar belongs beside the form on laptops and in the corner on phones. Pause the sweep during input and disable it for reduced motion. Use the ink confirmation while the Control Tower loads.

## Contextual tools and decisions

- Put a recoverable input error beside the form. Keep the entered values and the retry action available.
- Use a drawer for filters, menus, detail readers and editors. Use a bottom sheet below 900 px and a right drawer on wider screens. Preserve the current page and selection. Long document-rule forms keep their actions visible and scroll inside the drawer.
- Reserve focused dialogs for short decisions such as discard, verification submission, access reasons and signing. Keep hold controls stable while pressing. Only the browser can intercept a hard refresh or tab close.
- A picker handles Escape before its parent. Closing a panel restores focus to its opener when still present. Render portal content with the originating theme. Respect reduced motion.
- Use `drawer` on the shared `Sheet` and `data-placement="drawer"` on native dialogs. Use `data-placement="decision"` for short native confirmations. Close native dialogs in layout cleanup before React removes them.

## Materials (one effect each)

- **Glass** (`.glass`, `.glass-night`) — *floating controls only*: dock, top cluster,
  menus, sheets, toasts. Never content.
- **Relief** (`.relief`, `.relief-sm`, `Card`) — content you can touch. Raised when
  actionable; **well** (`.well`) is the sunk version for inputs, tracks, quiet panels.
- **Solid** (`.solid`, `SolidPanel`, `Button variant="primary"`) — certain things:
  signed, verified, approved. **Lime lives only here** (`commit` buttons, rail
  current step, progress fill, verified identity).
- **Frost** (`.frost`) — means one thing: the API is masking who this is.

## Colors

Ground `#F4F1EC`, ink `#0A0A0A`, ink 70/60% for secondary text. Lime `#C4D82E` is a
fill, never text on cream — use `text-accent` (olive `#55620E`) for lime-as-text.
Amber = *your move*. Danger = rejected / blocked.

## Typography

The redesigned screens use Nunito Sans for headings and DM Sans for controls and body copy.
Their variable faces are registered once in `app/globals.css`. Keep the brand artwork and
portal switch lettering intact. Shared legacy primitives retain Switzer and codes use Fragment Mono.

Use 44 CSS px for touch targets where space permits. Reserve room for the whole control,
including the active segment, when labels grow. Check keyboard focus, neighbouring controls
and the safe area above a floating dock on narrow screens.

For lot photography in the seller workspace, `--lot-shade` protects bottom-aligned
captions. Verify the text on the composite image in each theme. Use a solid surface
for information that has to remain readable without the photo.

### Legacy type utilities

`t-hero` · `t-large` · `t-title1` · `t-title2` · `t-title3` · `t-headline` · `t-body` ·
`t-callout` · `t-sub` · `t-foot` · `t-label` (mono, uppercase eyebrow) · `t-code` (IDs).

Pattern for a page: `PageHeader` with a mono eyebrow, a large title, a one-line
body subtitle.

## Primitives (`components/ui`)

- `Button` / `LinkButton` / `IconButton` — variants `primary` (solid), `secondary`
  (relief), `commit` (lime), `quiet`, `danger`, `night`, `night-quiet`.
  `IconButton` variants `quiet` · `secondary` · `primary` · `night` (on night
  glass) · `glass` (over photography); sizes `sm` · `md` · `lg`.
  `LinkButton` passes anchor props through (`target`, `rel`, `prefetch`…).
- `buttonClass(variant, size, className)` / `iconButtonClass(…)` — from
  `components/ui/buttonStyles.ts`, **server-safe**: style a `<Link>` or `<a>` like a button in
  a server component. (`Button.tsx` re-exports `buttonClass` for old imports.)
- `HoldButton` — **hold to commit**; replaces every "are you sure?" for
  irreversible moves (submit for verification, approve, reject, delete).
  `size` `sm` · `md` · `lg` (default, 52px), `block` for full width.
- `Chip` tones `verified` · `move` · `frozen` · `neutral` · `solid` · `quiet`;
  `size` `sm` (tables, dense rows) · `md`. `CountPill`, `CountBadge`.
- `Input` / `Textarea` / `Select` / `ReadField` (wells, mono labels, inline errors;
  `night` prop for night glass).
- `PasswordInput` — `Input` + show/hide toggle (`aria-pressed`); `night` works.
- `Combobox` — searchable single select: `options {value,label,hint?}[]`, `value`,
  `onChange`, `placeholder`, `label`, `allowCustom`, `clearable`, `night`. Glass
  listbox, ↑/↓ · Enter · Esc, flips upward when cramped.
- `Dropzone` — well you drop files into or press to browse: `onFiles`, `accept`,
  `maxBytes`, `multiple`/`maxFiles`, `busy`, `onReject`. Explains refusals inline.
- `RadioCards` — a few big choices as relief cards; the chosen one turns solid
  with a lime icon disc. Real radiogroup (arrows, Home/End). Rows on phones.
- `Segmented` (well track + sliding relief thumb), `ChoiceChips`, `Checkbox`,
  `Progress`, `Rail` (corridor rail: done = solid, current = lime, todo = well).
- `Card`, `SolidPanel`, `PageHeader`, `SectionTitle`, `Notice` (tones `info` ·
  `move` · `frozen` · `verified` · `night`; `className` styles the band,
  `actionClassName` the action), `EmptyState`, `Skeleton`, `Stat`, `CommodityTile`
  (drawn grain until photography lands).
- `components/ui/Data.tsx` — `KeyValueList` + `KeyValue` (`<dl>`, mono keys; `layout`
  `rows` | `grid`), `StatBlock` (`<dl>` stat; value may be any node, `loading`
  shows a skeleton), `DataTable` (columns `{key, header, cell, align, hideBelow}`;
  scrolls sideways, rows lift on hover, `onRowClick` adds keyboard support,
  `maxHeight` gives a sticky header).
- `Kbd` — mono key cap: `<Kbd>⌘</Kbd><Kbd>K</Kbd>`.
- `CreditButton` (`components/ui/CreditButton.tsx`) — the one button for anything that spends credits. Prints the
  price and the balance before the click ("Unlock offer · 2 credits · you have 18"); turns into a link
  to the wallet when the balance is short. `creditCost(wallet, action)` and `costLine(cost)` for other layouts.
- `components/trade/parts.tsx` — `RequestSheet` (a request exactly as a seller reads it; the buyer's
  preview, the seller's view and the desk all render it) and `TrackingChip`. `lib/trade.ts` has the RFQ,
  quote and offer calls, and `money()` / `toMinor()` for minor-unit prices.
- `Sheet` (contextual drawer or decision dialog), `ToastProvider` + `useToast()`.
- `Icon` — drawn set, 24 grid, 1.5 stroke. Product glyphs: corridor, grain, match,
  relay, vault, passport, radar, shield, lock, pen, sack, ship, plane, truck,
  doc-check, stamp, hold, route, chart… UI glyphs include arrows, chevrons
  (all four), check, plus, close, search, copy, refresh, download, upload,
  calendar, grid, list, sort, file, link, more, external, eye / eye-off.

## Layout tokens

`max-w-page` 1180px (default measure) · `max-w-page-wide` 1320px (tables, market
grids) · screen `3xl` = 1920px for large displays.

## Motion

One curve for everything that arrives: `ease-expo` = `cubic-bezier(0.16, 1, 0.3, 1)`
(`EASE` in `components/motion/tokens.ts`). Springs for things you move (dock,
segmented thumb — `SPRING`). **No scale or rotation on reveals**: opacity and a
short rise only. Reduced Motion removes travel and loops (arrivals keep a short
dissolve); Reduced Transparency makes glass opaque; Increased Contrast hardens
edges — all handled in `globals.css` and by `MotionProvider`.

Components (`components/motion`, client):

- `<Reveal>` — fade + 14px rise once the element enters the viewport (0.7s).
  `as`, `delay`, `y`, `amount`, `once`. `<Reveal as="section" delay={0.1}>…</Reveal>`
- `<Stagger>` + `<StaggerItem>` — reveal children 60ms apart with the same motion.
  `<Stagger as="ul" className="grid …">{rows.map(r => <StaggerItem as="li" …/>)}</Stagger>`
- `<RouteTransition>` — opacity + 8px rise (0.5s) on each navigation. Already
  wired through `app/{dashboard,products,admin}/template.tsx`; shells stay in
  `layout.tsx` so the dock, rail and top cluster never move. Server-rendered
  content is never hidden on first paint.
- `MotionProvider` (`components/providers`) — mounted in `app/layout.tsx`;
  `MotionConfig reducedMotion="user"`.

Reveals start hidden until hydration, so keep the first screen of a server-
rendered page on CSS (`animate-rise`) and use `<Reveal>` below the fold.

CSS helpers (`globals.css`):

- `animate-rise` — the CSS arrival (fade + 10px rise); `animate-fade` — opacity only.
- `animate-drift` / `animate-drift-reverse` — ambient light blobs (26s / 32s).
- `animate-draw` — SVG strokes drawing in; add `pathLength="1"` to the path
  (tune `--draw-duration`, `--draw-delay`).
- `animate-travel` — dashes marching along a live route (`--travel-dash`).
- `animate-beacon` — the ring around a live point. `no-scrollbar` — hide the bar
  on horizontal scrollers.

## Seller Home · Soft Material B (CX-193)

- Keep the original X and wordmark. Use Nunito Sans for headings and DM Sans for interface copy. The portal switch uses the style-guide Switzer face, a 90° X rotation and separate springs for the thumb and mark.
- Use the company banner above a graduated frosted layer. Reserve lime for active states, amber for upcoming deadlines and red for missed ones. Label each status in text.
- Fit the overview to the dynamic viewport. Phones share one panel between Shipments and Performance. Laptops show actions, shipments and charts side by side. Keep long lists paginated.
- Respect reduced motion. Use the route for elapsed time only. A seller must be able to see the actual ETA and open the trade.

## Buyer Home · Soft Material B (CX-212)

- Reuse the business identity, role switch, theme, top navigation and mobile dock. Centre B’s decision workspace between the queue and the shipment and spending panels. Use Queue, Compare or Details, and Insights on small screens.
- Keep five requests and three offers per page. Show company codes, lead times and visible unit prices. Keep the cost of opening an offer distinct from its price. A comparison never spends credits.
- Use A’s six bars for effective sales contracts from the buyer’s side. Keep currencies separate. Use C’s vessel loop only for shipped deals and fall back to the theme poster for reduced motion. A time bar measures elapsed scheduled time.

## Business profile · Soft Material B (CX-194)

- Share the portal navigation and company banner. On mobile, the banner opens the checklist and a segmented control switches between Company, Documents and Branding. On a laptop, keep the section list and verification progress in view.
- Let the saved verification report drive the dial. Label a different country’s requirements as a preview until saved. Paginate longer lists. Pair colour with an icon and text for every flagged item.
- Show the company code only when verified. Keep document numbers masked until requested. Reserve hold-to-confirm for submission, removal and changes that reopen review.

## Account & Passport · Soft Material B (CX-195)

- On laptops, align the section list, active editor and reversible credential under the business banner. On phones, place the credential above the list and open one editor at a time. Keep the dock clear of save controls.
- Use the original Corridor One X mark on the engraved card. Tilt the surface gently under a pointer. A tap or keyboard activation turns the card over in 890 ms. Crossfade the adjacent content in 250 ms. Reduced motion skips both effects and the tilt.
- Buyer view shows the seller identity a buyer sees on the public catalogue. Hide the private contact, logo, company name and avatar initials. Leave the separate Buying portal switch available to dual-role traders.
- Keep verification and legal records in Business profile. Ask before discarding edits. Keep unsaved values visible when a request fails.

## Credit Wallet · Soft Material B (CX-196)

- Keep the balance visible on brushed champagne metal in Daybreak and dark titanium in Night Passage. Use the separate compass dial, needle and glass layers. Follow a pointer gently and skip movement when reduced motion is requested.
- Place credit costs beside the balance on laptops. On phones share the lower section between Activity and Credit costs. Size the ledger page to its available height. Show two offers per page in the purchase sheet.
- Review credits, duration, currency and the amount due before opening the hosted checkout. The payment provider handles payment details. Only animate confirmation when the posted purchase matches and the refreshed balance is available.

## Settings · Soft Material B (CX-197)

- Use one navigation rail and one task area on laptops. On phones the overview doubles as the section list. Keep Back within reach above the task and preserve the portal dock.
- Show a brass lock in Daybreak and brushed steel in Night Passage. Pair device illustrations with text labels. Show the bank currency, masked number and verification state together.
- Page devices, sign-ins and bank history to fit the available height. Keep forms short enough for the software keyboard. Respect reduced motion when changing sections, opening sheets and switching themes.
- Keep account closure separate. Explain the consequences, offer Keep account and let users release the button early to cancel.

## My Listings · Soft Material B (CX-198)

- Pair a paged catalogue with a selected product on laptops. Phones keep the floating dock and open a product sheet from a row. Fit complete rows to the available height.
- Use the uploaded product image and the existing commodity fallback. Keep text labels beside status colours. Separate a live listing from its proposed edits.
- Keep the original currency and unit beside the price. Give immediate feedback on review thresholds. Use a deliberate hold for deletion and discarding edits.
- Animate the selected filter, product, sheets and theme. Respect reduced motion.

## Create & Edit Listing · Approach C (CX-199)

- Place listing steps, the active form and buyer preview alongside each other on laptops. On phones, expand the photo strip for the preview and replace the dock with step navigation.
- Keep Back and the next action visible. Page long lists and compact forms. Use a moving selection indicator and support reduced motion.
- Label draft saves separately from publication. Show approved and proposed values together, including which changes need review. Keep verification and reviewer feedback actionable.

## RFQ Matches · Approach B (CX-200)

- Pair the seller inbox with the selected free preview on laptops. On phones open the same preview in a sheet above the dock. Page by the available height.
- Use Approach C’s deadline bar to show time remaining in the last 24 hours. Show the actual time beside it. Amber means 12 hours or less. Closed requests carry the date instead of a bar.
- Show the opening cost and the projected balance before a hold. Never spend credits when selecting a row, returning from the wallet or following a link to an unopened request.
- Use the shared category photographs and a neutral warehouse image for missed requests without a category. Respect reduced motion when switching filters, previews and sheets.

## Seller quotations · Approaches B and C (CX-201)

- Keep the request, working values and live total in view. Use a photo strip and a compact total on mobile. Page the quality rows by available height.
- Carry the same values into the review document. Flag partial supply and deviations in words. Each line returns to its section before submission. Use Details for long text.
- Use the shared press-and-hold control for submission and revisions. Keep the saved document accessible after the desk locks it.
- Animate the selection, fulfilment meter, total and document entrance. Respect reduced motion and preserve the user’s values when switching themes.

## Seller negotiation · Commercial workspace (CX-202)

- Use B’s product, price and comparison view with A’s conversation alongside it. On compact screens keep the offer in view and open Messages from the product strip. Keep the negotiated price in the seller’s currency per quoted unit.
- Offer and History share a spring selector. C’s timeline pages four entries at a time. Separate the selected past round from the offer the seller can answer. Keep the photo behind the banner text and controls.
- Page long text and conversation history. A sheet holds one task at a time. Use the shared hold control for acceptance and counter submission, a confirmation for decline and reduced-motion equivalents throughout.
- Keep the fixed workspace in both Daybreak and Night Passage. Trade tools retain their existing dedicated layout.

## Seller sample dispatch · Sample Journey (CX-203)

- Pair B’s parcel studio and four milestones with A’s pending request queue and C’s receipt history. The rendered parcel illustrates the process. The API supplies the product, destination and events.
- Use the two Blender renders in `public/media/samples` for Daybreak and Night Passage. Keep the product thumbnail separate from the parcel. Animate progress only when a milestone changes. Respect reduced motion.
- Keep one dispatch task visible. On compact screens, put the queue and receipt in separate sheets. Page long text and history, keep the tracking number fully visible for confirmation and use the shared hold control.

### Seller term sheets (A-106)

- Use the B comparison workspace, A commercial summary and C version timeline. On compact displays, keep the decision controls visible below the section switcher. Use pages for long terms and history.
- Identify each side of a comparison by version and status. Keep earlier versions read-only. Explain replacement before the shared hold action and show confirmation only after a server response.

### Seller letter of intent (A-107)

- Combine the guided review, ruled paper and seal. Keep the commercial summary and signature beside the reader on laptop. On compact screens, put the summary in a sheet and keep the action below the letter or beside it in landscape.
- Reserve the realistic folder and pen for confirmation. Keep the role, deal reference and amount visible. Use the shared hold control and show the seal only after the server confirms signing. Respect reduced motion.

### Seller purchase contract (A-108)

- Frame A’s ruled paper and seal with B’s commercial summary and review progress. Keep C’s risk figures next to the document and let each one open its clause.
- On mobile, use sheets for the summary, risk links and progress. Keep the action below the pages in portrait and beside them in compact landscape.
- Use the shared page turn, spring selector and signing desk. Mark each signature and activation from its server timestamp. Respect reduced motion throughout.

### Seller production and shipment readiness (A-109)

- Use B’s production note and date comparison in the centre, with the lot and purchase contract at left. Pair A’s shipment journey with paged history at right. On phones, switch between Update, History and Journey without losing the draft.
- Use C’s calendar to mark the proposed date, first inspection booking cutoff and purchase deadline. Show the difference in days as text and move the marker as the date changes. Reserve red for days after the deadline.
- Review the draft before sending. Require a one-second hold for a force majeure notice. Keep the action next to the form in compact landscape. Respect reduced motion and keep feedback clear of the controls.

### Seller shipping documents and tracking (A-110)

- Keep B’s cargo, route and files alongside each other on laptops. Switch between Tracking, Files and History on mobile. Keep the action beside the page in short landscape windows.
- Open A’s maritime animation from the route during transit. Clearly mark the illustration and provide pause and reduced motion. Reserve arrived and delivered states for confirmed milestones.
- Use C’s folder and restrained page turn for the issued copy. Reflow generated text on resize or text enlargement and fit one PDF page or image at a time. Preserve the original download.

### Seller payment schedule (A-111)

- Keep the purchase contract, B’s payment journey and the selected record together. Stack them on phones and place the record alongside the journey in compact landscape.
- Use A’s amount emphasis and C’s proportional breakdown. Keep values steady while the selection moves. Respect reduced motion.
- Show original terms, paid records, void entries and dispute holds separately. Link to bank verification in Settings. Reserve receipt confirmation for the bank.

### Seller disputes and claims (A-112)

- Use B’s resolution workspace, A’s payment gauge and C’s animated folder. On laptop keep the trade and payment impact beside the overview or documents. Switch between Overview, Payments and Documents on compact screens.
- Use amber for a temporary hold. Give paid, void and retained instalments separate labels. Keep the contract amounts visible before adjustments and explain the next step without inferring an investigation stage or deadline.
- Use the original X on the folder. Open the recognised claim clause and link to the full contract. Keep trade files in the shared paged reader. Respect reduced motion.

### Seller trade review (A-113)

- Use B’s Overview, Rating and Reports views. Keep contract and deadline details alongside them on laptops. Use a compact contract link on mobile.
- Reserve A’s gold seal for closure. Animate star selection and C’s shield on private reports. Respect reduced motion.
- Keep the masked buyer code, editing deadline and individual feedback private. Review the report before sending. Page long text and keep actions accessible above the keyboard.

### Buyer Market (A-115)

- Keep the 40/60 result and inspection split on laptops. On phones, expand the tapped photograph into the lot view and keep the buyer dock in reach. Respect reduced motion.
- Use the lot’s photos first and commodity photography as a fallback. Show minimum and listed stock separately. Page results, specifications, certificates and comparison choices within the viewport.
- Keep comparison temporary and the supplier masked. Review quantity before creating a draft.

### Buyer requests and deals (A-116)

Use Soft Material B for the buying workspace. Start with the product photograph, a plain question and a persistent next action. Laptop layouts keep the six steps and an editable summary beside the form. Phones use the section control and product strip for the same choices. Keep the request’s private price separate from the seller preview. Use the server’s missing requirements to return buyers to the relevant step.

Give each deal task one surface. On laptops, keep the product, quantity and section menu in view. On phones, show the section name, position and previous and next actions. Measure the remaining height for rows and text pages. Keep the signing action outside the paper and use the original X seal. Use the moving vessel only for shipped trades. Pause offscreen or in a hidden tab and show the still for reduced motion.

Use a hold for paid or binding actions. State the cost or remaining free allowance before the hold, recheck it on commitment and require another hold after a price change. Only show the completion tick after a confirmed submission. Keep navigation and recovery inside the trader portal.

## Voice

Short, certain, plain. "Your move", "In review", "Verified". Phase-1 matching is
rule-based, so it says **Fit**, never "AI".
