# Colours

Source: `src/index.css:65` (light), `src/index.css:108` (dark),
`src/index.css:8` (`@theme inline`, which turns each token into a utility).

Use the utility (`bg-card`). Use `var(--token)` only where a class cannot
reach: an SVG `fill`, a Recharts prop, an inline `style`. Never a raw value,
never a Tailwind palette class. The reason is in [DESIGN.md](../../DESIGN.md).

## The tokens

Nothing else exists. A utility built on a name not in this table
(`bg-success`, `text-destructive-foreground`, `bg-sidebar`) compiles to
nothing and is a bug.

| Token | Utility | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| `--background` | `bg-background` | `oklch(0.985 0.002 85)` | `oklch(0.165 0.004 85)` | the page, the sidebar, sticky bars |
| `--foreground` | `text-foreground` | `oklch(0.205 0.006 85)` | `oklch(0.955 0.004 85)` | body text, titles, figures |
| `--card` | `bg-card` | `oklch(1 0 0)` | `oklch(0.205 0.004 85)` | a raised surface on the page |
| `--popover` | `bg-popover` | `oklch(1 0 0)` | `oklch(0.225 0.004 85)` | anything over the page: dialog, drawer, menu |
| `--primary` | `bg-primary` | `var(--foreground)` | `var(--foreground)` | the main button, a checked switch, a count badge |
| `--primary-foreground` | `text-primary-foreground` | `var(--background)` | `var(--background)` | text and icons on `bg-primary` |
| `--secondary` | `bg-secondary` | `oklch(0.955 0.004 85)` | `oklch(0.255 0.004 85)` | the stage behind the 3D vehicle |
| `--muted` | `bg-muted` | `var(--secondary)` | `var(--secondary)` | quiet fills: hover, pressed row, avatar, skeleton |
| `--muted-foreground` | `text-muted-foreground` | `oklch(0.49 0.008 85)` | `oklch(0.71 0.006 85)` | secondary text, hints, plain icons |
| `--accent` | `bg-accent` | `var(--secondary)` | `var(--secondary)` | the focused item inside a menu or select. Primitives only |
| `--destructive` | `text-destructive` | `oklch(0.56 0.2 27)` | `oklch(0.7 0.19 22)` | delete, error, overdue |
| `--border` | `border-border` | `oklch(0.915 0.004 85)` | `oklch(1 0 0 / 9%)` | hairlines and dividers. Already the default border colour |
| `--input` | `border-input` | `oklch(0.885 0.004 85)` | `oklch(1 0 0 / 14%)` | the outline of a form control |
| `--ring` | `ring-ring` | `oklch(0.55 0.006 85)` | `oklch(0.62 0.006 85)` | keyboard focus. Grey, never the accent |
| `--brand` | `var(--brand)` | `oklch(0.65 0.17 50)` | `oklch(0.75 0.16 58)` | the rider's own figures in a chart |
| `--tank` | `.tank` only | `var(--brand)` | `var(--brand)` | what the add fill-up button fills with; ink (`--foreground`) once an accent is chosen |
| `--tank-foreground` | `.tank` only | `var(--foreground)` | `var(--background)` | the plus and label on that fill; `--background` once an accent is chosen |
| `--good` | `text-good` | `oklch(0.5 0.12 155)` | `oklch(0.78 0.14 158)` | good news: a recovery, a price drop, a rise in an admin tile |
| `--warn` | `text-warn` | `oklch(0.53 0.14 48)` | `oklch(0.8 0.14 62)` | needs a look: due soon, read from a photo, price up |
| `--chart-1` … `--chart-8` | `var(--chart-N)` | `#2a78d6` … | `#3987e5` … | categorical series on the admin page, through `SLOT(i)` |
| `--logo-tile` | none | `var(--foreground)` | `oklch(0.3 0.006 85)` | `Logo` only |

`--card-foreground`, `--popover-foreground`, `--secondary-foreground` and
`--accent-foreground` all equal `--foreground`; primitives use them, screens
write `text-foreground`. `--chart-rest` is defined and used nowhere: do not
build on it.

Three facts that change what you write:

- `--muted`, `--secondary` and `--accent` are the same grey. In a screen,
  write `bg-muted`. `bg-secondary` and `bg-accent` are for the two cases in
  the table.
- `--primary` is not always ink. The rider's accent (Coral, Amber, Mint, Sky,
  Iris) replaces `--primary` and `--brand`. Never write `bg-foreground` to
  get a black button, and never put body text in `text-primary`.
- There is no `--destructive-foreground`. Destructive is a tint:
  `bg-destructive/10 text-destructive`. A solid red fill does not exist.

## What background do I use?

```
Does it float over the page (dialog, drawer, sheet, menu, popover, toast)?
 ├── Yes → bg-popover   (the primitive already sets it)
 └── No
      ├── Is it a raised block of content on the page? → bg-card   (use <Card>)
      ├── Is it a hover, pressed or placeholder fill?  → bg-muted
      │     (hover:bg-muted/60 active:bg-muted on a row)
      ├── Is it the main action or a count badge?      → bg-primary
      └── Default → bg-background
```

## What text colour do I use?

```
Is it an error, a delete, or something overdue?
 ├── Yes → text-destructive
 └── No
      ├── Does it ask the rider to check something?    → text-warn
      ├── Is it good news stated as a change?          → text-good
      ├── Is it a label, hint, unit, date or a plain icon? → text-muted-foreground
      ├── Does it sit on bg-primary?                   → text-primary-foreground
      └── Default → text-foreground   (inherited, so write nothing)
```

Status colour goes on the icon or one line of text, never on a whole card's
background. A card that needs to stand out takes a tinted border:
`border border-destructive/30` (failed save) or `border border-warn/40`
(needs a look). Why: `--good` and `--warn` are tuned to 4.9:1 as text on
`--muted`; as fills behind text they have no checked pairing. The admin
page has one tinted notice (`bg-warn/10`, `src/pages/admin/UserSheet.tsx:62`);
it is not a pattern for rider screens.

```tsx
// Correct — src/pages/FillPage.tsx:143
<TriangleAlert className="size-4 shrink-0 text-warn" />Needs a look

// Incorrect — palette class, and a fill with no checked contrast
<div className="bg-amber-100 text-amber-800">Needs a look</div>
```

## Brand

`--brand` marks the rider's own data and nothing else: chart lines, bars and
dots (`stroke="var(--brand)"`, `src/pages/Stats.tsx:290`). Never use it for a
button, a link, a heading, an icon or a badge. Why: it reads as "this is your
number"; on a control it would read as a second primary. It is 3.4:1 on a
card, enough for a 2px line or a bar, too low for text.

One exception: the add fill-up button fills with it (`--tank`, the `.tank`
class in `src/index.css`, used in `src/components/shell/AppShell.tsx`). It is
the fuel going in, and the ink on it is dark in both themes
(`--tank-foreground`). Never use `--tank` anywhere else.

```tsx
// Correct — src/pages/Stats.tsx:41
const config: ChartConfig = { value: { label: "Value", color: "var(--brand)" } };

// Incorrect — brand as a text colour
<h2 className="text-brand">Mileage</h2>
```

## Chart colours

- A chart of the rider's fill-ups has one series and it is `var(--brand)`.
- An admin chart with several series takes `SLOT(i)`
  (`src/pages/admin/charts.tsx:14`), which returns `var(--chart-1)` to
  `var(--chart-8)` in fixed order. Never pick a slot by taste and never
  reorder them: the eight are validated colourblind-safe in that order.
- A reference line (a budget) is `var(--muted-foreground)` dashed
  (`src/pages/Stats.tsx:371`).

## Opacity steps in use

Only these, so two tints of one colour never sit 3% apart:

| Purpose | Class |
| --- | --- |
| row hover | `hover:bg-muted/60` |
| sticky bar over content | `bg-background/85 backdrop-blur-md` |
| dialog footer | `bg-muted/50` |
| destructive tint | `bg-destructive/10`, hover `/20` |
| status border on a card | `border-destructive/30`, `border-warn/40` |
| overlay scrim | `bg-black/10` (primitives only) |
| focus ring | `ring-ring/50` at 3px |
