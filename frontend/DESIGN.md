# Corridor Materials — frontend design rules

<!-- impeccable:design-map -->

See the [complete Corridor Materials guide](.impeccable/design-full.md) for screen rules,
accessibility checks, motion and component usage.

## Colors

Use surface tokens for Daybreak and Night Passage. Daybreak pairs a warm stone
page `#E8E4DA` with near-white cards `#FFFEFC` and ink `#0A0A0A`. Pages use
`--stock`; small fills on cards use `--inlay`. Use lime `#C4D82E` for fills and
olive `#55620E` for accent text on cream. Use olive focus indicators in Daybreak
and lime in Night Passage.

## Type and control sizes

`app/type.css` holds the one type scale and the control height. Use a
`--text-*` variable for every font size and `--control-h` for buttons and
inputs. `npm run lint` rejects any other font size.

| Variable | Desktop | Phone and touch | Use |
|---|---|---|---|
| `--text-micro` | 11px | 11px | Badges, map labels, codes |
| `--text-caption` | 12px | 12px | Hints, timestamps, table headings |
| `--text-sub` | 13px | 13px | Secondary text, buttons, chips |
| `--text-body` | 14px | 14px | Normal text, table cells |
| `--text-card` | 15px | 15px | Card and row titles |
| `--text-section` | 18px | 17px | Panel headings |
| `--text-heading` | 22px | 20px | The product, lot or person a page is about |
| `--text-title` | 26px | 24px | Page titles |
| `--text-figure` | 30px | 28px | Balances and totals |
| `--text-display` | 40px | 32px | Sign-in and policy headlines, wallet balance |
| `--text-hero` | 44 to 64px | 36 to 48px | Landing headline only |
| `--text-field` | 14px | 16px | Inputs; iOS zooms in below 16px |
| `--control-h` | 38px | 44px | Buttons and inputs |

Phones up to 400px wide go one step smaller: title 22px, figure 26px, display
29px. Text under 16px never shrinks.

Laptop sizes in this table are multiplied by `--ui-scale` in `app/type.css`,
now 0.93. Change that one number to make text, buttons and inputs smaller or
larger everywhere. Text never goes below 11px. Phones and touch screens always
use 1, so buttons stay easy to tap. A button or input with its own height
writes it as `calc(36px * var(--ui-scale))`.

Don't size text, padding or controls from the window (`vw`, `vh`, `dvh`) on a
desktop: that makes a page look zoomed in on a larger screen. Text drawn
inside artwork (gauges, maps, the passport card) uses container units so it
scales with the picture.

## Page edge, logo and theme switch

`app/frame.css` holds these for laptops. Every page reads them, so don't write a
page padding or a logo size in a page stylesheet.

| Variable | Laptop | What it sets |
| --- | --- | --- |
| `--page-pad` | 10px | Window edge to the logo, panels and footer |
| `--logo` | 20px | Height of the mark; with the word mark the logo is about 125px wide |
| `--switch-w`, `--switch-h` | 30 × 26px | One side of the sun and moon switch; 44 × 44px on touch |

On the sign-in, sign-up and forgot password pages, `--form-side`, `--photo-gap`
and `--header-gap` in `TraderAuth.module.css` keep the room beside the form, and
the space on each side of the theme switch.

On phones these three pages step the shared sizes down in the same file: 26px
titles, 14px labels and buttons, 12–13px links, an 18px logo and a 34 × 28px
switch that still takes a 44px tap. Inputs stay 44px high with 16px text. All
three pages and every step share one height, `--sheet`, set by the longest sign-up
step. A shorter form sits just under the middle: spare height is
shared 6 above to 4 below, and at least `--form-end` stays above the footer.
Their inputs use `--radius-input` (9px) and main button `--radius-button` (11px).

Links underline and turn lime under the pointer: `--link-hover` in `app/colors.css`.

Phones and tablets keep their own 10–20px padding, clear of rounded screen
corners and the notch.

## Corners

`app/shape.css` holds every corner size. Choose by what the element is, not by
how round it should look. `npm run lint` rejects a corner written by hand; mark
one that belongs to a drawing with `/* art */`.

| Variable | Desktop | 900px and below | Use |
|---|---|---|---|
| `--radius-tag` | 4px | 3px | Codes, keys, bars, tiny marks |
| `--radius-tile` | 6px | 5px | Icon tiles, small chips, thumbnails |
| `--radius-control` | 8px | 7px | Inputs, buttons, rows and panels inside a card |
| `--radius-card` | 12px | 10px | Cards and page panels |
| `--radius-sheet` | 16px | 14px | Dialogs, drawers, large photos |
| `--radius-pill` | 999px | 999px | Switches, tabs, badges, round buttons |

The sizes follow published design systems: Shopify Polaris uses 8px for inputs
and buttons and 16px for dialogs, GitHub Primer 6px and 12px, and Atlassian
6px, 8px and 12px.

## Colours and fonts

`app/colors.css` holds the shared palette with its day and night values. Point
a page's own variable at it (`--mint: var(--color-positive-soft)`) instead of
writing the colour again; the value changes with the theme by itself. Page
surfaces and text are in `globals.css`, paper in `materials.css` and controls
in `controls.css`. In Tailwind, use `bg-lime`, `text-ink/60` and so on.

| Font variable | Use |
|---|---|
| `--font-text` | Reading text, labels and buttons (DM Sans) |
| `--font-heading` | Headings and large figures (Nunito Sans) |
| `--font-code` | Codes and IDs (Fragment Mono) |
| `--font-sans` | Shared components and admin pages that don't set a font (Switzer) |
| `--font-toggle` | The Selling and Buying switch (self-hosted Switzer) |

`npm run lint` (`scripts/check-design.mjs`) rejects a font or colour written by
hand. Gradients, shadows, pure white and pure black are allowed. Mark a colour
that belongs to one drawing with `/* art */`.

## Work surfaces (A-127)

Use the paper edges, inset controls and clear type hierarchy of Wallet and
Passport as references. Preserve the lighting inside their artwork. Use
stationary microdots on a 24px grid with fine paper grain behind the panels,
including Wallet and Passport. Pair warm stone with olive dots in Daybreak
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

## Component interactor

`/interactor` opens every page beside a set of controls, so a size, colour or
space can be tried before anyone edits code. The page takes 80% of the width.
The controls and the list of changes share the other 20%.

- Click an element to change it. **Only this** edits one element on one page.
  **All like this** edits every copy, on every page.
- **Shared values** edits the CSS variables in `app/type.css`, `app/shape.css`
  and the other shared files. Prefer it: one edit there keeps pages consistent.
- **Columns** and **Grid lines** are rulers down and across the page. Set the
  count, gutter, row height and row gap with nothing selected. **Page blocks**
  shows the real CSS grids.
- Web and Mobile keep separate changes. Colours also belong to a theme.
- **Copy changes** gives text with the page, selector, old value and new value.
  Changes stay in the browser. Nothing reaches the code until someone makes the edit.

Pages run on sample data from the browser tests, so no sign-in is needed and
nothing real is read or changed. The market and landing page also read public
lots on the server. Record the data again when a page needs new fields:
`docs/testing/interactor_samples.py`.

It is a design tool and never ships to the live site. `next.config.mjs` turns it
on for `next dev`, for any Railway branch except `main`, and when
`COMPONENT_INTERACTOR=1` is set at build time.
