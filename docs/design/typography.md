# Typography

Source: `src/index.css:9` (fonts), `src/index.css:209` (base layer),
`src/index.css:270` (`tabular`).

## Font

One family: Geist Variable (`--font-sans`, applied to `html`). `--font-heading`
points at the same family, so `font-heading` changes nothing. Never add a
second family.

`font-mono` is for machine strings on the admin page only: a model name, a
screen path, a storage key (`src/pages/admin/AdminPage.tsx:337`). Never for
figures; figures use `tabular`.

`font-synthesis: none` is set on `html`. A weight or italic the font file does
not carry is not faked, so `italic` renders upright. Never use `italic`.

## Sizes

These are the steps in use. Nothing else exists on an app screen.

| Class | px | Use |
| --- | --- | --- |
| `text-xs` | 12 | sub line of a row, hint, unit, group title, footnote |
| `text-sm` | 14 | default for everything in a card: row title, body, button label, card heading |
| `text-[15px]` | 15 | `PageHeader` title and the `Logo` wordmark only |
| `text-base` | 16 | text inside an input on touch, a full-width 44px or 48px button, `DialogTitle` |
| `text-xl` | 20 | a figure in a small stat card (`src/pages/Stations.tsx:166`) |
| `text-2xl` | 24 | the one title on a screen with no `PageHeader`: the vehicle name on Home, the currency question |
| `text-3xl` | 30 | the closing line of the add-a-vehicle flow |

Never go below 12px for anything the rider reads. Two smaller sizes exist and
both are fixed chrome in `src/components/shell/AppShell.tsx`: the tab label
(`text-[11px]`, line 185) and the count on a tab (`text-[10px]`, line 188).
Do not copy either into a page.

The three headline figures on Home step from `text-lg` to `text-[28px]` by
screen width (`src/pages/Home.tsx:43`). That ladder belongs to that component;
reuse `Stat`'s pattern only by moving it, never by copying the classes.

One of those figures can be smaller than its step: a number too long for its
tile even without its currency's sign is set a pixel smaller at a time until
it is whole, and never under 12px (`fit` in `src/pages/Home.tsx`). It is the
one size in the app that a script sets, and it belongs to `Stat` as the ladder
does. Never measure a text to size it anywhere else: give it room, or let what
matters least in it give way.

Inputs are `text-base` on touch and `text-sm` with a mouse
(`pointer-fine:text-sm`, `src/components/ui/input.tsx`). Never set a smaller
size on an input: under 16px, iOS Safari zooms the page when the field is
tapped.

## Weights

| Class | Use |
| --- | --- |
| none (400) | body text, sub lines, descriptions |
| `font-medium` | row title, card heading, label, button, the first clause of a notice |
| `font-semibold` | a page title and a figure |

`font-bold` does not exist in this app. A selected state never changes
weight: the label would shift by a pixel. Colour and a tint say which item is
selected (`src/components/shell/AppShell.tsx:85`).

## Which text style do I use?

```
Is it a number the rider came for (mileage, cost, a count)?
 ├── Yes → font-semibold tabular tracking-tight, text-xl or larger
 └── No
      ├── Is it the screen's title?
      │    ├── In a PageHeader → pass `title`; never style it yourself
      │    └── No header (Home) → h1, text-2xl font-semibold tracking-tight
      ├── Is it the heading of a card?  → h2, text-sm font-medium
      ├── Is it the title above a group of settings? → pass `title` to <Group>
      │      (text-xs font-medium text-muted-foreground)
      ├── Is it the first line of a row? → text-sm font-medium
      ├── Is it the second line, a hint, a unit, a date? → text-xs text-muted-foreground
      └── Default → text-sm
```

```tsx
// Correct — src/pages/More.tsx:27, the two lines of every row
<div className="truncate text-sm font-medium">{label}</div>
{sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}

// Incorrect — a size and a weight that are not in the tables
<div className="text-[13px] font-bold">{label}</div>
```

## Numbers

Every number that changes, or sits above or below another number, takes the
`tabular` class (`font-variant-numeric: tabular-nums`). Why: with
proportional digits a column of amounts has a ragged right edge and a
changing figure jitters.

Write `tabular`, not Tailwind's `tabular-nums`. Both produce the same CSS;
`tabular` is the name the app's screens use (31 uses against 20; the 20 are
on the admin page, the version line and one chart primitive).

```tsx
// Correct — src/components/fill/FillRow.tsx:36
<div className="text-sm font-medium tabular">{fill.amountMinor ? moneyShort(fill.amountMinor, fill.currency) : "–"}</div>

// Incorrect — proportional digits in a right-aligned column
<div className="text-sm font-medium">{amount}</div>
```

A missing figure is an en dash, `"–"`, never `0`, `N/A` or an empty cell. An
estimate is prefixed `≈ `.

## Wrapping and truncation

- `h1`, `h2`, `h3` are `text-wrap: balance` and `p` is `text-wrap: pretty`
  already. Do not add `text-balance` to a heading.
- One-line text inside a flex row needs both `min-w-0` on the flex child and
  `truncate` on the text. Without `min-w-0` the row grows wider than the
  screen instead of cutting the text.
- A name that tells one item from another in a list (a vehicle, a station,
  an upkeep entry) wraps to two lines, `line-clamp-2 break-words`, instead
  of `truncate`: "Indian Oil - COCO Ou…" looks like every other Indian Oil.
  The line under it (address, details) still truncates.
- A value that must stay whole beside text that may be cut (a year, a
  distance, an amount) takes `shrink-0`
  (`src/components/CurrencyAsk.tsx:28`).
- Titles and large figures take `tracking-tight`. Nothing else changes
  tracking. `uppercase` is for a number plate
  (`src/pages/VehicleFlow.tsx:344`) and nothing else on an app screen.

## Copy

- Sentence case everywhere: "Add fill-up", "Save changes", never "Add
  Fill-Up".
- Typographic apostrophe and ellipsis: `’` and `…` ("You’re offline",
  "Saving…"), never `'` or `...`.
- A button in progress keeps its place and changes its label: "Saving…".
  Never swap the button for a spinner; the width would jump.
