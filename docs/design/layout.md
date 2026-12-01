# Layout: shell, header, page, cards

Source: `src/components/shell/AppShell.tsx`,
`src/components/shell/PageHeader.tsx` (`PageHeader`, `Page`, `Card`).
Settings rows and tappable rows are in [rows.md](rows.md).

## A screen

Every signed-in screen is a header, then one column, then cards.

```tsx
// Correct — src/pages/Preferences.tsx:58
<>
  <PageHeader title="Preferences" back="/more" />
  <Page className="space-y-5">
    <Group title="How figures are shown">
      <Row label="Mileage as">…</Row>
    </Group>
  </Page>
</>

// Incorrect — own wrapper, own width, own title: no sticky header, no tab title, wrong column on desktop
<div className="container mx-auto max-w-2xl p-6"><h1 className="text-3xl font-bold">Preferences</h1>…</div>
```

`AppShell` wraps every route and supplies the sidebar (from `md`, 48rem), the
phone tab bar, the sync line and the bottom padding that clears the tab bar.
A page never renders navigation, never sets its own bottom padding, and
never sets a background.

`md` is the one breakpoint between phone and desktop layout. Design for the
phone first: one column. Widths under 360px are supported
(`src/pages/Home.tsx:43`), so check a new screen at 320px.

## PageHeader

Use at the top of every screen except Home. Props: `title`, `back`, `right`,
`className`. Nothing else exists.

- `title` — also becomes the tab title ("Preferences · Unfuel"). Never render
  an `h1` yourself on a screen that has a `PageHeader`.
- `back` — pass the parent path (`back="/more"`) on every screen reached from
  another. It goes back in history when there is history and to that path
  when the screen was opened by a link. Pass bare `back` only when the screen
  has no fixed parent (`src/pages/Add.tsx:207`). The four tab screens have
  no `back`.
- `right` — at most 2 `Button variant="ghost" size="icon"`. The slot is 80px
  wide; a third button or a text button pushes the title off centre. More
  actions go in a `DropdownMenu`.

```tsx
// Correct — src/pages/FillPage.tsx:130
<PageHeader title={day(fill.date)} back="/history" right={<Button variant="ghost" size="icon" aria-label="Delete fill-up" onClick={() => void del()}><Trash2 className="size-4" /></Button>} />

// Incorrect — a labelled default button in the header: the primary action belongs in the page
<PageHeader title="Fill-up" right={<Button>Save changes</Button>} />
```

## Page

The column all content sits in: `max-w-3xl`, `px-4 py-4`. Pass spacing
between children: `space-y-4` on a content screen, `space-y-5` on a settings
screen made of titled `Group`s. Never nest a second max-width inside it.

## Card

Use for every block of content on the page. It is a `section` with
`rounded-xl bg-card p-4 shadow-card`. No variant or prop exists beyond
`className`. The alternative for a list of settings is `Group`, which wraps
a `Card` for you.

```
Is it a list of settings or links, each a row?  → <Group title="…"> with <Row> children
Is it a list of records (fill-ups, entries)?    → <Card className="p-0">, heading px-4 pt-3, rows in divide-y
Is it one block of text, a form or a chart?     → <Card>
Is it a notice?                                 → <Card className="flex gap-3"> with a Chip (states.md)
```

```tsx
// Correct — src/pages/History.tsx:24, a list card
<Card key={month} className="p-0">
  <div className="flex min-w-0 items-baseline justify-between gap-3 px-4 pt-3">
    <h2 className="truncate text-sm font-medium">{monthName(month)}</h2>
    <span className="max-w-[70%] shrink-0 text-right text-xs tabular text-muted-foreground">{total}</span>
  </div>
  <div className="divide-y">{list.map((x) => <FillRow key={x._id} fill={x} />)}</div>
</Card>

// Incorrect — a hand-built card: border instead of the shadow token, radius off the scale
<div className="rounded-2xl border bg-white p-6 shadow-md">…</div>
```

- Never put a `Card` inside a `Card`. A group inside a card is
  `rounded-lg border p-3` ([surfaces.md](surfaces.md)).
- A card's heading is an `h2`, `text-sm font-medium`. A figure for the whole
  card sits at the right of the heading in `text-xs tabular
  text-muted-foreground`.
- A whole card that navigates is wrapped in a `Link`
  (`src/pages/Home.tsx:156`), not given an `onClick`.

The admin page imports a different `Card` from `./charts` (title, hint,
info, right). Both are named `Card`; check the import before copying a call
site from `src/pages/admin/`.

## Adding a screen to the navigation

The tab bar has four tabs (Home, History, Stats, More) and a centre add
button. Never add a fifth tab. A new screen is reached from More:

1. Add a `Nav` row to a `Group` in `src/pages/More.tsx`.
2. Add its path to the `/more` line of `isActive`
   (`src/components/shell/AppShell.tsx:35`), so the More tab stays lit.
3. If it is part of the rider's log (as Stations, Vehicles and Upkeep are)
   and not a setting, add it to `shortcuts`
   (`src/components/shell/AppShell.tsx:27`) for the desktop sidebar.

## Full-screen steps

A question the app cannot go on without (the first vehicle, the currency) is
not a dialog. It covers the screen: `fixed inset-0 z-50 flex flex-col
bg-background safe-x`, content in a `max-w-md` column, and one
`h-11 w-full text-base` button at the foot with
`pb-[calc(1.25rem+env(safe-area-inset-bottom))]`
(`src/components/CurrencyAsk.tsx:72`). On a phone the button stays under the
thumb; from `md` it follows the content.
