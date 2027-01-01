# Corridor Materials — frontend design rules

<!-- impeccable:design-map -->

See the [complete Corridor Materials guide](.impeccable/design-full.md) for screen rules,
accessibility checks, motion and component usage.

## Colors

Use surface tokens for Daybreak and Night Passage. Daybreak pairs warm ivory `#F8F6EF`
with ink `#0A0A0A`. Use lime `#C4D82E` for fills and olive `#55620E` for accent
text on cream. Use olive focus indicators in Daybreak and lime in Night Passage.

## Work surfaces (A-127)

Use the paper edges, inset controls and clear type hierarchy of Wallet and
Passport as references. Preserve the lighting inside their artwork. Use
stationary microdots on a 24px grid with fine paper grain behind the panels,
including Wallet and Passport. Pair warm ivory with olive dots in Daybreak
and charcoal with light dots in Night Passage. Keep reading surfaces solid. Daybreak uses four levels of contrast (A-128).

1. **Attention.** Reserve bright lime for primary actions. Use a distinct
   focus outline and keep errors visible with their message.
2. **Interaction.** Give fields a clear edge. Place a raised, contrasting
   selection in a recessed track. Keep secondary text readable.
3. **Content.** Separate warm paper panels with a faint edge and short
   shadow. Give the main form more depth than its supporting panels.
4. **Structure.** Keep separators fine and decorative. Use spacing to group
   related values. Keep the grain on the surrounding background.

The Daybreak profile banner uses directional shading behind the name and
a sharp lower edge. Night Passage retains its inverted active states and
original lighting. See `app/materials.css` for both themes.

Use `app/controls.css` for neumorphic controls (A-130). Light falls from
the upper left. Buttons rise above the surface and press inward on activation.
Use dark type on a white filter thumb in Daybreak and on a pale lime thumb
in Night Passage. Keep the inverted role and privacy switches. Give keyboard
focus its own outline. Remove decorative texture in increased contrast modes.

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
