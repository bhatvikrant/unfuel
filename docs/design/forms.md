# Forms

Source: `src/components/fill/FillForm.tsx:68` (`Field`),
`src/components/ui/label.tsx`. Each control is in [inputs.md](inputs.md).

## Which control do I use?

```
Is it on/off?
 ├── Yes → Switch   (Checkbox only for picking rows in a table)
 └── No
      ├── Is it one of a known list?
      │    ├── A fuel station        → StationPicker
      │    ├── A currency            → Select with <CurrencyItems />
      │    ├── 2–5 options that change the view right now → ToggleGroup (buttons.md)
      │    └── Anything else         → Select
      ├── Is it a date or a time?    → Input type="date" / type="time"
      ├── Is it a number?            → Input inputMode="decimal", className="tabular"
      ├── Is it more than one line?  → Textarea rows={2}
      └── Default → Input
```

There is no radio group, date picker, combobox, slider or number stepper
component. Do not build one: `Select` covers a list, the native picker covers
dates.

## Field

Use to give any control a label. It is the form row for the whole app, not
only for fill-ups. The alternative is `Row` ([rows.md](rows.md)), which
is for a setting that saves the moment it changes; `Field` is for a form with
a Save button.

Props: `label`, `hint`, `from`, `className`. Nothing else exists; there is no
`error` or `required` prop.

- `hint` — grey text at the right of the label. Use `"optional"` for an
  optional field. Required fields are unmarked: never add an asterisk.
- `from` — the value was read off a photo. Shows "from photo, check it" in
  `text-warn`. Only for values an OCR or AI read filled in.

```tsx
// Correct — src/components/fill/FillForm.tsx:121
<Field label="Date" from={filled.includes("date")}><Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>

// Incorrect — a hand-built label row: no hint slot, wrong gap, label not tied to the input
<div><label className="text-sm">Date</label><Input type="date" /></div>
```

`Field` renders a `Label`, and `Label` finds the control after it and wires
`htmlFor` and `id` itself. Never write `htmlFor`/`id` pairs or an
`aria-label` inside a `Field`: the label already names the control, and a
second name is what a screen reader reads instead of it.

`src/pages/VehicleFlow.tsx:66` has a second, local `Field` with an `error`
prop. It belongs to that flow's 44px inputs. Do not import or copy it.

## Form layout

```tsx
// Correct — src/pages/Stats.tsx:185, the whole shape of a form in a dialog
<form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
  <Field label={`Budget per month (${currencySymbol(f.currency)})`}>
    <Input value={text} inputMode="decimal" autoComplete="off" className="tabular" placeholder="600" … />
  </Field>
  <DialogFooter><Button type="submit">Save</Button></DialogFooter>
</form>
```

- Fields stack with `space-y-4`. Two short fields share a line with
  `grid grid-cols-2 gap-3`. Never three in a row: inside a card on a 360px
  phone each would be 90px wide.
- Related switches or sub-fields sit in an inset group:
  `space-y-3 rounded-lg border p-3` (`src/components/fill/FillForm.tsx:141`).
- A unit goes in the label in brackets: `Amount (₹)`, `Odometer (km)`. Never
  as a suffix inside the input.
- A placeholder is an example value (`"1000"`, `"9.43"`), never the label
  repeated and never an instruction.
- One submit button, `type="submit"`, last in the form. Always wrap fields
  in a `<form>` so Enter saves.

## Errors

```
Is the form submitted with something missing or wrong?
 ├── Yes → toast.error("<a sentence saying what to do>") and stop.
 │         "Type the amount paid", "Pick the date"   (src/pages/Add.tsx:169)
 └── Is one specific control known to be wrong while the rider is still on it?
      └── Yes → aria-invalid on the control, plus one line under it:
                <p className="text-sm text-destructive">…</p>
                (src/components/CurrencyAsk.tsx:44)
```

- `aria-invalid` is what turns a control's border red. Never add
  `border-red-500` or `border-destructive` by hand.
- An error says what to do, in one sentence, with no "Error:" prefix and no
  exclamation mark.
- A server error is shown with `toast.error(errorText(e))`. Never show a raw
  `e.message`.
- Never disable the submit button to signal an incomplete form. Let the
  rider tap it and tell them what is missing. `disabled` is for busy, and
  for an input that is empty when the form has exactly one input
  (`src/pages/UnMoney.tsx:37`).

