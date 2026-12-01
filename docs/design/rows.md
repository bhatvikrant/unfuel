# Rows: Group, Row, tappable rows

Source: `src/pages/More.tsx` (`Row`, `Group`, `Nav`),
`src/components/fill/FillRow.tsx`. The card a row sits in is in
[layout.md](layout.md).

## Group and Row

`Group` is a titled card of rows. `Row` is a label, an optional sub line and
one control at the right. Use them for every settings screen. The
alternative for a form with a Save button is `Field` ([forms.md](forms.md)):
a `Row`'s control saves the moment it changes.

`Group` props: `title`, `children`. `Row` props: `label`, `sub`, `children`.
Nothing else exists. Import both from `./More`.

```tsx
// Correct — src/pages/More.tsx:182
<Row label="Export as a spreadsheet" sub="Every fill-up, as a CSV file."><Button variant="outline" size="sm" onClick={() => void exportCsv()}><Download />Export</Button></Row>

// Incorrect — two controls in one row, and a sub line used as a second label
<Row label="Export" sub="CSV"><Button size="sm">CSV</Button><Button size="sm">PDF</Button></Row>
```

- One control per `Row`: a `Switch`, a `Select`, or one `Button size="sm"`.
- `label` is the setting's name; `sub` is one sentence on what it does.
- The first `Group` on a screen may have no `title`. Every later one has one.
- A row that navigates is `Nav` (`src/pages/More.tsx:32`): a `Chip`, two
  lines, an optional value, a chevron. `Nav` is not exported. To use it on
  another page, export it; never write a second copy.

## Tappable rows

A row that opens something is a `Link` (navigation) or a
`button type="button"` (opens a dialog), never a `Button` and never a `div`
with `onClick`. It fills the card's width and tints on hover and press:

```tsx
// Correct — src/pages/Upkeep.tsx:141
<button key={x.entry._id} type="button" onClick={(e) => edit(draftOf(x.entry), e.currentTarget)} className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors duration-150 last:rounded-b-xl hover:bg-muted/60 active:bg-muted">

// Incorrect — not focusable, no role, no pressed state
<div onClick={() => edit(entry)} className="flex px-4 py-3 cursor-pointer">
```

A row that navigates ends in `<ChevronRight className="size-4 shrink-0
text-muted-foreground" />`. A row that opens a dialog has no chevron. A row
of fill-ups is always `FillRow` ([app-components.md](app-components.md)).

