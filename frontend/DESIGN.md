# Corridor Materials — frontend design rules

<!-- impeccable:design-map -->

See the [complete Corridor Materials guide](.impeccable/design-full.md) for screen rules,
accessibility checks, motion and component usage.

## Colors

Use surface tokens for Daybreak and Night Passage. Daybreak pairs cream `#F4F1EC`
with ink `#0A0A0A`. Use lime `#C4D82E` for fills and olive `#55620E` for accent
text on cream. Use olive focus indicators in Daybreak and lime in Night Passage.

## Work surfaces (A-127)

Use the paper edges, inset controls and clear type hierarchy of Wallet and
Passport as references. Keep their existing artwork and lighting. On the
other desks, use the stationary grain only on the surrounding stock. Keep
reading surfaces solid. Use a fine rule between records, an outline on
controls, a tinted fill with a distinct edge for selected records and an
inverted fill for the current navigation item. Reserve solid lime for the
primary action. See `app/materials.css` for both themes.

Keep full specification values together, put filters in one panel and let
long lists scroll inside the available space. Keep the action bar visible.
Paginate catalogue results and actual document pages where needed.

## Typography

Use Nunito Sans for headings, DM Sans for body text and controls, and Fragment Mono
for codes. Preserve the X artwork and portal switch lettering.

## Components

Reuse the shared controls in `components/ui`. Use `CreditButton` to show the cost
and balance before spending credits. Use `Sheet` for contextual drawers and decisions.

Components (15): Button, buttonClass(variant, size, className), HoldButton, Chip, Input, PasswordInput, Combobox, Dropzone, RadioCards, Segmented, Card, Kbd, CreditButton, Sheet, Icon
Map: app/globals.css
Map: components/ui
Map: components/ui/buttonStyles.ts
Map: components/ui/Data.tsx
Map: components/ui/CreditButton.tsx
Map: components/trade/parts.tsx
Map: lib/trade.ts
Map: components/motion/tokens.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
