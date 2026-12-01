# Inputs: Input, Textarea, Select, Switch, StationPicker

Source: `src/components/ui/` (`input`, `textarea`, `select`, `switch`,
`checkbox`), `src/components/fill/StationPicker.tsx`,
`src/components/CurrencyAsk.tsx`. Which control to use, labels, layout and
errors are in [forms.md](forms.md).

## Input

Height is 32px. Three taller sizes exist and each has one home:

| Class | Where |
| --- | --- |
| none | every input in a card or dialog |
| `h-10` | the typed-confirmation box and the vehicle flow's detail fields |
| `h-11 text-base` | the main answer of a full-screen step |

A number: `inputMode="decimal" autoComplete="off" className="tabular"`
(`src/components/fill/FillForm.tsx:108`). Never `type="number"`: it adds
spinners, changes on scroll, and rejects a comma in currencies that write
decimals with one.

An input with no visible label (alone in a dialog, beside a button) takes
`aria-label` (`src/pages/Stations.tsx:193`).

## Textarea

Use for a note. Always `rows={2} maxLength={500}`; it grows with its content,
so never set a fixed height.

## Select

Use for one choice from a list of any length. It is the app's own component
(a popover holding a searchable list), with the shadcn Select API. Never use
a native `<select>` and never import Radix Select: its scroll arrows make the
list jump on iOS.

Trigger sizes: `default`, `sm`. Nothing else exists. Use `default`.

- A list of 6 or more items gets a search box by itself. Do not add one.
- The trigger is `w-fit`. In a `Field` pass `className="w-full"`. In a `Row`
  pass a fixed width, `className="w-32"`, so the row does not shift when the
  value changes.
- In a `Row` the trigger has no `Label`, so it takes `aria-label`.

```tsx
// Correct — src/pages/Preferences.tsx:62
<Select value={s?.efficiencyUnit ?? "km/l"} onValueChange={(v) => run(() => update({ efficiencyUnit: v as "km/l" | "l/100km" }))}>
  <SelectTrigger className="w-32" aria-label="Mileage as"><SelectValue /></SelectTrigger>
  <SelectContent><SelectItem value="km/l">km per litre</SelectItem><SelectItem value="l/100km">L per 100 km</SelectItem></SelectContent>
</Select>

// Incorrect — native select: unstyled, ignores the theme's popover colours
<select value={unit} onChange={…}><option>km per litre</option></select>
```

A currency list is always `<SelectContent><CurrencyItems /></SelectContent>`.
The first-run currency question is `CurrencyBox`. Never rebuild the list.

## Switch

Use for every on/off value. The alternative is `Checkbox`, which is only for
selecting rows to act on (`src/pages/admin/AdminPage.tsx:507`).

A switch has two homes. Nothing else exists.

- In a `Row` ([rows.md](rows.md)): a setting that takes effect the moment it
  flips. No Save button follows it.
- In a form with a Save button: the `Toggle` row described under the example.

Sizes: `default`, `sm`. Nothing else exists. Use `default`.

```tsx
// Correct — src/pages/Preferences.tsx:81, in a Row, named by aria-label
<Switch checked={s?.fullTankDefault ?? false} onCheckedChange={(v) => run(() => update({ fullTankDefault: v }))} aria-label="I usually fill the tank" />

// Incorrect — a checkbox for a setting, and a sound the Switch already plays
<Checkbox checked={on} onCheckedChange={(v) => { play("pop"); setOn(v); }} />
```

Inside a form (not a `Row`), the label and sub line sit in a
`<label htmlFor>` at the left and the switch at the right, so the whole label
is tappable. That row is the `Toggle` function at
`src/components/fill/FillForm.tsx:82`, with props `id`, `label`, `sub`,
`checked`, `onChange`. It is not exported. A second form that needs it
exports it from `FillForm.tsx` and imports it; never paste a copy into the
page. It is unrelated to `Toggle` in `src/components/ui/toggle.tsx`.

## StationPicker

Use wherever a fuel station is chosen. Props: `value`, `onChange`, `at`.
It opens a bottom `Drawer` with search. Never offer stations in a `Select`:
the list comes from a live search.

## Not in use

`InputGroup` (`src/components/ui/input-group.tsx`) is used only inside
`Command`'s search box. No screen uses it; a unit or icon inside an input is
not a pattern here.
