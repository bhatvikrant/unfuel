# Overlays

Source: `src/components/ui/dialog.tsx`, `src/components/ui/alert-dialog.tsx`,
`src/lib/focus.ts`. Menus, popovers, the drawer and the sheet are in
[menus.md](menus.md).

## Which overlay do I use?

```
Is it asking before a delete, or before anything that cannot be undone?
 ├── Yes → useConfirm()   (feedback.md). Never a Dialog, never AlertDialog by hand.
 └── No
      ├── Does it explain a figure or a label in one or two sentences?
      │     → InfoHint
      ├── Is it 2–5 actions on one item, or a switch between the rider's vehicles?
      │     → DropdownMenu   (vehicles: VehicleMenu)
      ├── Is it one value picked from a list?
      │     ├── A fuel station → StationPicker (a Drawer)
      │     └── Anything else  → Select   (forms.md)
      ├── Is it a form, or an explanation with steps?
      │     → Dialog
      ├── Is it several steps, or a question the app cannot go on without?
      │     → a full-screen step, not an overlay (layout.md)
      └── Default → Dialog
```

`Sheet` and `Tooltip` are not in the tree on purpose; see their sections.

## Dialog

Use for a form of one screen (add or edit an entry, rename, set a budget), a
short how-to, or a photo at full size. The alternative for a yes/no question
is `useConfirm()`; for a flow of several steps, a full-screen route.

Parts: `Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`,
`DialogDescription`, `DialogFooter`. Props on `DialogContent`:
`showCloseButton` (default `true`). No size or variant prop exists. Width is
`sm:max-w-sm` (384px); the photo viewer overrides it and is the only one.

```tsx
// Correct — src/pages/Stations.tsx:170
<Dialog open={editing} onOpenChange={setEditing}>
  <DialogContent onCloseAutoFocus={back}>
    <DialogHeader>
      <DialogTitle>Rename station</DialogTitle>
      <DialogDescription>Your own name for it, on every fill-up here. …</DialogDescription>
    </DialogHeader>
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Input value={name} … aria-label="Station name" />
      <DialogFooter><Button type="submit">Save</Button></DialogFooter>
    </form>
  </DialogContent>
</Dialog>

// Incorrect — no title or description (screen readers announce nothing), Cancel button, footer outside the form
<DialogContent><Input /><div className="flex justify-end gap-2"><Button variant="outline">Cancel</Button><Button>Save</Button></div></DialogContent>
```

- Every dialog has a `DialogTitle` and a `DialogDescription`. When neither
  should show, both take `className="sr-only"`
  (`src/components/fill/Photos.tsx:34`). Never omit them.
- No Cancel button. The close cross, Escape and a tap outside all cancel. The
  footer holds the submit, and Delete at the left when editing
  (`src/pages/Upkeep.tsx:211`).
- `DialogFooter` goes inside the `<form>`, so its button submits.
- A dialog that can be taller than the screen takes
  `className="max-h-[90dvh] overflow-y-auto"` (`src/pages/Upkeep.tsx:178`).
- Open state is controlled (`open` / `onOpenChange`). `DialogTrigger` has
  zero call sites.
- Focus goes back to what opened it. A dialog opened from state has no
  trigger for Radix to return to, so pass
  `onCloseAutoFocus={back}` with `const back = useFocusBack(open)` from
  `src/lib/focus.ts`. Without it focus lands on `<body>` and Tab starts the
  page again.

## AlertDialog

Never use it directly. `useConfirm()` owns the app's one `AlertDialog`
(`src/components/ConfirmDialog.tsx`), and gives every confirm the same
buttons, focus return and sound. See [feedback.md](feedback.md).

`AlertDialogContent` sizes: `default`, `sm`. Nothing else exists, and
`useConfirm` uses `default`.

## Rules for every overlay

- Background is `bg-popover`, set by the primitive. Never override it.
- The scrim is `bg-black/10` with a slight blur, set by the primitive. Never
  darken it.
- Never stack a `Dialog`, `Drawer` or `Sheet` on another one. A `Select` and
  a confirm are the two things that open from inside a dialog.
- Never open an overlay on page load. The first-run questions are full-screen
  steps (`src/components/CurrencyAsk.tsx:72`), not dialogs.
