# Surfaces: radius, shadow, borders, spacing

Source: `src/index.css:40` (radius scale), `src/index.css:102` (`--radius`,
shadows), `src/index.css:173` (corner choices).

## Radius

Every radius is a multiple of `--radius`, which is `0.625rem` (10px) and
which the rider can set to `0.2rem` (Sharp) or `1rem` (Round) on the Style
page. Use the scale so a surface follows that choice.

| Class | Multiple | Use |
| --- | --- | --- |
| `rounded-md` | 0.8 | a `chip`, a menu item, a step icon, an image inside a dialog |
| `rounded-lg` | 1 | controls: Button, Input, Select, a photo thumbnail, an inset group in a form |
| `rounded-xl` | 1.4 | `Card`, `DialogContent`, the top of a drawer |
| `rounded-full` | fixed | avatars, `PaintDot`, colour swatches, the round add button, a count badge |

`rounded-sm`, `rounded-2xl`, `rounded-3xl` and `rounded-4xl` exist in the
scale. Where one is used at all, it is inside a primitive or on the landing
page; do not use them on an app screen. Never
write a pixel radius (`rounded-[10px]`) on a card, button or input: it stops
following the rider's corner setting.

A row that fills a card edge to edge takes the card's corner, or its hover
fill pokes out of the rounded card:

```tsx
// Correct — src/components/fill/FillRow.tsx:24, the last row in a Card className="p-0"
<Link to={`/fill/${fill._id}`} className="flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 last:rounded-b-xl hover:bg-muted/60 active:bg-muted">

// Incorrect — overflow-hidden on the card clips the focus ring of every row
<Card className="overflow-hidden p-0">
```

## Shadow

Two tokens. Nothing else exists.

- `shadow-card` — a raised surface on the page. A 1px hairline ring plus a
  short soft drop in light; the ring alone in dark, because a drop shadow
  cannot be seen on a dark page. `Card` sets it. Use it on a hand-built
  surface only when `Card` cannot be the element
  (`src/pages/Home.tsx:138`, a three-column grid).
- `shadow-pop` — a surface lifted well above the page. Used once, on the
  landing page's example figure.

Never write `shadow-sm`, `shadow-md`, `shadow-lg` or `shadow-xl` in a screen.
They appear inside primitives (menus, the sheet, chart tooltips) and have no
dark-mode version of their own.

## Border or shadow?

```
Is it a raised block on the page (a card)?
 ├── Yes → shadow-card, no border   (<Card> does this)
 └── No
      ├── Does it float (dialog, menu, popover)? → the primitive's ring; add nothing
      ├── Is it a form control?                  → border border-input (the primitive)
      ├── Is it a group set inside a card or form? → rounded-lg border p-3
      ├── Is it a line between rows in a card?   → divide-y on the parent
      ├── Is it a bar fixed to an edge?          → border-b or border-t
      └── Default → no border
```

Never put `border` and `shadow-card` on the same element for decoration: the
ring in `shadow-card` is already the hairline, and a second line doubles it.
The one allowed pair is a status border, which replaces the neutral edge with
a tinted one (`<Card className="border border-destructive/30">`,
`src/pages/Home.tsx:65`).

`border` with no colour class is `--border`: the base layer sets
`border-border` on every element. Never write `border-gray-200`.

The admin page has its own bordered card
(`src/pages/admin/charts.tsx:16`, `rounded-lg border bg-card`). It is for
that page's dense grid only. Every other screen uses the shell `Card`.

## Spacing

| Where | Class |
| --- | --- |
| page column padding | `px-4 py-4` (set by `Page`) |
| between cards on a content screen | `space-y-4` on `Page` |
| between titled groups on a settings screen | `space-y-5` on `Page` |
| card padding | `p-4` (set by `Card`) |
| a list card | `Card className="p-0"`, rows `px-4 py-3`, heading `px-4 pt-3` |
| between fields in a form | `space-y-4` |
| two fields side by side | `grid grid-cols-2 gap-3` |
| label to its control | `space-y-1.5` (set by `Field`) |
| icon or chip to the text beside it | `gap-3` in a row, `gap-1.5` inline with text |
| text outside a card, aligned with card content | `px-1` |

Use Tailwind's spacing scale only. An arbitrary value (`mt-[13px]`) is
allowed in one case: trimming a touch target, which
[buttons.md](buttons.md) covers.

## Icons

- Lucide only (`lucide-react`). Never an emoji, never another icon set.
- `size-4` is the default and what `Button` gives an icon with no size class.
- `size-5` in a header icon button and in the tab bar.
- `size-3.5` beside `text-xs`.
- An icon that says something goes in a `Chip` with a `tone`
  ([states.md](states.md)). An icon that says nothing is
  `text-muted-foreground`.
- A decorative icon takes `aria-hidden="true"`. An icon-only button takes
  `aria-label`.

## Layers

| z-index | What |
| --- | --- |
| `z-30` | `PageHeader` (sticky) |
| `z-40` | the phone tab bar |
| `z-50` | every overlay primitive, the skip link, a full-screen step |

Never write a z-index above 50 or an arbitrary one (`z-[999]`). An overlay
that must sit above another is rendered later in a portal, which the
primitives already do.

## Sticky bars and safe areas

- A bar over scrolling content is `bg-background/85 backdrop-blur-md` plus one
  border on the content side (`src/components/shell/PageHeader.tsx:35`).
- `safe-bottom` pads the home-indicator area; `safe-x` pads the notch on a
  phone held sideways. Any element fixed to the bottom edge takes
  `safe-bottom`; any full-width fixed element takes `safe-x`.
- `--tabbar-h` is the tab bar's full height. Content that must clear it uses
  `pb-[calc(var(--tabbar-h)+1.5rem)]`, which `AppShell` already applies to
  `main`.
- Full height is `min-h-dvh` or `h-dvh`, never `h-screen` or `100vh`: on a
  phone `100vh` is taller than the visible screen.

## Focus

Keyboard focus is always visible and always grey (`--ring`), never the accent.

- Anything focusable with no ring of its own gets a 2px outline from the base
  layer. Do nothing.
- A hand-built button or row that removes the outline must add
  `outline-none focus-visible:ring-3 focus-visible:ring-ring/50`
  (`src/components/shell/AppShell.tsx:113`).
- Never write `outline-none` without a `focus-visible:` replacement on the
  same element.
