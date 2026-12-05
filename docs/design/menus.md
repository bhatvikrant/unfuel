# Menus, popovers, drawer, sheet

Source: `src/components/ui/` (`dropdown-menu`, `popover`, `drawer`, `sheet`,
`tooltip`, `command`), `src/components/shell/InfoHint.tsx`. Which overlay to
use is decided by the tree in [overlays.md](overlays.md).

## DropdownMenu

Use for actions on one item behind a "more" button, and for switching the
current vehicle. The alternative for choosing a form value is `Select`; a
menu is for doing, a select is for choosing.

`DropdownMenuItem` variants: `default`, `destructive`. Nothing else exists.

```tsx
// Correct — src/pages/Vehicles.tsx:67
<DropdownMenu>
  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`More for ${v.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
  <DropdownMenuContent align="end" className="w-40">
    <DropdownMenuItem asChild><Link to={`/vehicles/${v._id}`}><Pencil />Change</Link></DropdownMenuItem>
    <DropdownMenuItem onSelect={() => void archive(v)}><Archive />Archive</DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem variant="destructive" onSelect={() => void destroy(v)}><Trash2 />Delete…</DropdownMenuItem>
  </DropdownMenuContent>
</DropdownMenu>

// Incorrect — onClick instead of onSelect (keyboard Enter is missed), delete not last, no separator
<DropdownMenuItem onClick={() => destroy(v)}>Delete</DropdownMenuItem>
<DropdownMenuItem onClick={() => archive(v)}>Archive</DropdownMenuItem>
```

- The destructive item is last, below a `DropdownMenuSeparator`, and is the
  only `variant="destructive"` item.
- An item that opens a confirm ends in an ellipsis: "Delete…". An item that
  acts at once has none.
- An item that navigates is `asChild` around a `Link`.
- With one or two actions, show them as icon buttons in the row instead
  (`src/pages/Stations.tsx:155`). A menu hides them one tap deeper.
- The content takes a width: `w-40` for actions, `w-64` for the vehicle list.
- Wherever the current vehicle is switched, use `VehicleMenu`
  ([app-components.md](app-components.md)). Never rebuild its list.

## InfoHint

Use to explain what a figure means, in one or two sentences, from a small
"i" beside its label. The alternative for a longer explanation is a `Dialog`.
It is a `Popover`, so it opens on tap and works on touch.

Props: `children`, `label` (default `"What is this?"`). Nothing else exists.

```tsx
// Correct — src/pages/admin/charts.tsx:21
<h2 className="flex items-center gap-1.5 text-sm font-medium">{title}{info ? <InfoHint>{info}</InfoHint> : null}</h2>

// Incorrect — a hover tooltip: a phone has no hover, so the text can never be read
<Tooltip><TooltipTrigger><Info /></TooltipTrigger><TooltipContent>{info}</TooltipContent></Tooltip>
```

`Popover` itself has one call site, `InfoHint`. Do not use `Popover` for a
menu (use `DropdownMenu`) or a form (use `Dialog`).

## Drawer

Use only for `StationPicker`: a searchable list that must stay above the
phone's keyboard and under the thumb. It rises from the bottom edge. The
alternative for every other list is `Select`; for a form, `Dialog`.

Never put a form with a Save button in a `Drawer`: a drag that dismisses it
loses what was typed. A new drawer needs the same three things the existing
one has (`src/components/fill/StationPicker.tsx:157`): a `DrawerTitle`, a
`DrawerDescription` (`sr-only` is fine), and `onCloseAutoFocus={back}`.

## Sheet

Use only on the admin page, for a detail panel that slides in beside a table
(`src/pages/admin/UserSheet.tsx:23`). No rider-facing screen uses a `Sheet`:
a detail screen there is a route with a `PageHeader` and a back button, so
the phone's back gesture works.

`side`: `top`, `right`, `bottom`, `left`. Nothing else exists. Default and
only one in use: `right`.

## Tooltip

Do not use it. `TooltipProvider` is mounted in `src/main.tsx` and
`Tooltip` has zero call sites. Why: most riders are on a phone, where
nothing hovers. An icon button is named by `aria-label`; an explanation goes
in an `InfoHint`.

## Command

`Command`, `CommandInput`, `CommandList`, `CommandGroup`, `CommandItem` and
`CommandEmpty` build the list inside `StationPicker`. `CommandDialog` has
zero call sites: there is no command palette. For a searchable list of fixed
options, `Select` already searches at 6 items or more.

