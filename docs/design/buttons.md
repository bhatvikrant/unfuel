# Buttons and toggles

Source: `src/components/ui/button.tsx`, `src/components/ui/toggle.tsx`,
`src/components/ui/toggle-group.tsx`.

## Button

Use for an action. Navigation that looks like a button is still a `Button`,
wrapping a link with `asChild`. A whole row that navigates is a `Link`, not a
`Button` ([rows.md](rows.md), "Tappable rows"). A choice among 2 to 5
fixed options is a `ToggleGroup`. An on/off setting is a `Switch`
([inputs.md](inputs.md)).

Variants: `default`, `outline`, `ghost`, `destructive`, `secondary`, `link`.
Nothing else exists. `secondary` and `link` are in the union and have zero
call sites: do not use them. Three weights are enough, and `secondary` is the
same grey as a hovered `outline`.

- `default` — the single most important action on a screen or in a dialog:
  Save, Continue, Add fill-up. One per view; the shell's own Add fill-up
  button (sidebar and tab bar) does not count. It is what you get with no
  `variant` prop, so every other button must name its variant.
- `outline` — a visible action that is not the main one: a row's action
  (Export, Sign out, Disconnect), the second of a pair (From gallery).
- `ghost` — every icon button in a header or row, and the lesser of two
  text actions: "Type it instead", "Not now", Discard.
- `destructive` — a red tint, not a red fill. Only for an action that deletes
  for good and is the row's whole purpose. It has one call site: Delete
  account.

```
Does it delete something for good?
 ├── Yes
 │    ├── Is it the row's only action, with a text label? → variant="destructive"
 │    ├── Is it an icon in a header or row?  → variant="ghost" size="icon", a Trash2 icon
 │    └── Is it beside Save in a dialog footer? → variant="ghost" className="text-destructive sm:mr-auto"
 │    All three then ask through useConfirm(). The confirm dialog carries the red button.
 └── No
      ├── Is it the single most important action in this view? → default (write no variant)
      ├── Is it icon-only, or the way out beside a main action? → variant="ghost"
      └── Default → variant="outline"
```

Sizes: `default` (32px), `sm` (28px), `lg` (36px), `xs` (24px), `icon`
(32px square), `icon-sm` (28px), `icon-lg` (36px), `icon-xs` (24px). Nothing
else exists. `xs` and `icon-xs` have zero call sites: do not use them; 24px
cannot reach 44px on touch.

| Where | Size |
| --- | --- |
| in a dialog footer, an empty state, beside an input | none (`default`) |
| the action at the right of a `Row` or a list row | `size="sm"` |
| an icon button in `PageHeader` or a row | `size="icon"`, icon `size-4` or `size-5` |
| the one full-width submit at the foot of a form page | `size="lg" className="h-12 w-full text-base"` |
| a full-width button in a full-screen step | `className="h-11 w-full text-base"` |

The last two rows are the only height overrides. 44px and 48px are thumb
sizes for the action a phone screen ends on; never set `h-11` or `h-12` on a
button inside a card row, a dialog or a header.

```tsx
// Correct — src/pages/More.tsx:182, a row action
<Button variant="outline" size="sm" onClick={() => void exportCsv()}><Download />Export</Button>

// Correct — src/pages/Add.tsx:262, the form's one submit
<Button type="submit" size="lg" className="h-12 w-full text-base" disabled={saving || adding}>{saving ? "Saving…" : "Save fill-up"}</Button>

// Incorrect — two filled buttons in one view, and a solid red that does not exist
<Button>Save</Button> <Button className="bg-red-600 text-white">Delete</Button>
```

Rules the component enforces or expects:

- `type` is `"button"` unless you pass one. A form's submit must say
  `type="submit"`, or the button does nothing.
- A link styled as a button uses `asChild`:
  `<Button asChild><Link to="/add">Add fill-up</Link></Button>`
  (`src/pages/History.tsx:19`). Never `onClick={() => navigate(...)}` for
  plain navigation: it loses open-in-new-tab and the link role.
- An icon inside a button needs no size class (it gets `size-4`) and no
  margin (the button's `gap` spaces it).
- An icon-only button always has `aria-label`.
- Busy is `disabled` plus a changed label ("Saving…"). Never a spinner in
  place of the label.
- Never override a variant's colours with `className`. The one blessed colour
  override is `text-destructive` on a `ghost` button in a dialog footer
  (`src/pages/Upkeep.tsx:211`).

### Touch area

On a touch screen every `Button` answers taps 7px beyond its edge through an
unseen `::after`, so a 32px button is 46px to a finger. Nothing to add for a
button that stands alone.

Two buttons closer than 16px would overlap each other's area. Each then gives
up the side that faces the other, with a `pointer-coarse:after:` inset. An
inset of `-N` reaches `N − 1` px past the edge, and the two facing reaches
must add up to the gap minus 1px:

```tsx
// Correct — src/pages/Home.tsx:76, two buttons 4px apart (gap-1): reaches of 2px and 1px
<Button size="sm" variant="outline" className="pointer-coarse:after:-right-[3px]" asChild><Link to={`/add?fix=${f.op.id}`}>Fix it</Link></Button>
<Button size="sm" variant="ghost" className="pointer-coarse:after:-left-[2px]" …>Discard</Button>

// Incorrect — adjacent buttons with untrimmed areas: a tap between them hits whichever is later in the DOM
<Button size="sm" variant="outline">Fix it</Button><Button size="sm" variant="ghost">Discard</Button>
```

`DialogFooter` and `AlertDialogFooter` trim their own children. Do nothing
there.

A hand-built small target (an "i", a text link in a footer) adds its own
area: `relative after:absolute after:-inset-3`
(`src/components/shell/InfoHint.tsx:10`).

## ToggleGroup

Use for one choice among 2 to 5 short, fixed options that changes what the
screen shows at once: the period on Stats. For a setting that is saved, use
`Select` in a `Row`. For on/off, use `Switch`. `Tabs` exists in
`src/components/ui/tabs.tsx` and has zero call sites: do not use it; a
`ToggleGroup` is the app's segmented control.

Variants: `default`, `outline`. Nothing else exists. Use `outline`: the one
call site does, and `default` has no visible edge until an item is pressed.

Sizes: `default`, `sm`, `lg`. Nothing else exists. Use `default`.

The pressed item is a tint of `--primary` with a `--primary` border and ink
text. Never restyle it with the accent as text: an accent on its own tint is
under 4.5:1.

```tsx
// Correct — src/pages/Stats.tsx:276
<ToggleGroup type="single" value={period} onValueChange={(v) => { if (v) { play("tick"); setPeriod(v as PeriodKey); } }} variant="outline" className="w-full" aria-label="Period">

// Incorrect — a row of Buttons faking a segmented control, with no pressed state for screen readers
{PERIODS.map((p) => <Button variant={p.key === period ? "default" : "outline"}>{p.label}</Button>)}
```

`type="single"` hands back `""` when the pressed item is tapped again. Guard
it (`if (v)`) so one option always stays chosen. Always pass `aria-label`.

`Toggle` on its own (one pressed/unpressed button) has zero call sites. Use
`Switch` for a setting.
