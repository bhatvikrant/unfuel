# States: loading, empty, status, offline

Source: `src/components/ui/skeleton.tsx`,
`src/components/shell/PageHeader.tsx` (`Empty`, `Chip`),
`src/components/shell/SyncStatus.tsx`, `src/components/shell/Gate.tsx`.
Which one to use is decided by the tree in [feedback.md](feedback.md).

## Skeleton

Use while a screen waits for its first data. Give it the height of what it
stands for, so nothing jumps when the data lands. The alternative for the
whole app waiting to know who is signed in is `FullPageLoader`; for one row
or button waiting, a changed label ("Reading…", "Saving…").

```tsx
// Correct — src/pages/Home.tsx:88
if (f.loading) return <Page className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></Page>;

// Incorrect — a centred spinner: the page jumps when content replaces it
if (f.loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="animate-spin" /></div>;
```

A spinning icon exists in two places only, both `size-3.5` inline with
`text-xs`: a row that is being read (`Loader2`, `src/components/fill/FillRow.tsx:13`)
and the sync line (`RefreshCw`). Never a spinner larger than that.

One more waiting mark exists: a `size-3.5` pie that fills and empties
(`.pie-fill`), at the right edge of the pressed choice in the add-a-vehicle
steps while its 3D model is on its way (`Choice`, `src/pages/VehicleFlow.tsx`).
The label stays as it is. Never use it anywhere else.

## Empty

Use when a screen or a card has nothing to show yet. Props: `title`,
`children`, `action`. Nothing else exists; there is no icon or illustration.

- `title` states the fact: "No fill-ups yet", "Nothing logged yet".
- `children` says what will appear here and how, in one or two sentences.
- `action` is one default `Button` when the rider can fix the emptiness from
  here. Omit it when they cannot (`src/pages/Stations.tsx:67`).

```tsx
// Correct — src/pages/History.tsx:82
<Empty title="Nothing logged yet" action={<Button asChild><Link to="/add">Add fill-up</Link></Button>}>Each fill-up and upkeep entry you add shows here, by month.</Empty>

// Incorrect — an illustration, and no way forward
<div className="py-20 text-center"><InboxIcon className="size-16 text-gray-300" /><p>No data</p></div>
```

"Not found" is an `Empty` under a `PageHeader` with a back button
(`src/pages/FillPage.tsx:26`).

## Chip and Tone

A `Chip` is an icon in a 32px square tinted with the icon's own colour. Use
it at the left of a notice card or a navigation row. Props: `icon`, `tone`,
`className`.

Tones: `good`, `warn`, `bad`. Nothing else exists. No `tone` is grey, and is
the default: most icons say nothing.

```
Is it a problem now (overdue, mileage down)?        → tone="bad"
Is it something to watch (due soon, price up)?      → tone="warn"
Is it good news (recovered, price down)?            → tone="good"
Default → no tone
```

```tsx
// Correct — src/pages/Home.tsx:158
<Chip icon={CalendarClock} tone={due.date < today ? "bad" : "warn"} />

// Incorrect — a tone that does not exist, and colour used as decoration
<Chip icon={Truck} tone="info" />
```

A notice is a `Card` holding a `Chip` and two lines: `font-medium` for the
fact, `text-muted-foreground` for what to do about it
(`src/pages/Home.tsx:165`). A failure the rider must act on is a `Card` with
`border border-destructive/30` (`src/pages/Home.tsx:65`).

## Offline and sync

`SyncStrip` sits in the fixed chrome (the tab bar on a phone, the sidebar on
desktop) and says "Offline · 2 waiting" or "Syncing 2…". It is mounted by
`AppShell`. A page never renders its own offline banner and never disables a
form because the device is offline: writes queue on the device.

An action that needs the network calls `requireOnline()` and lets the thrown
error reach `toast.error(errorText(e))` (`src/pages/More.tsx:121`).

## Not in use

`Badge` (variants `default`, `secondary`, `destructive`, `outline`, `ghost`,
`link`) and `Progress` have zero call sites. Do not use them. A row's state
is an icon and `text-xs` text; a count on a tab is built into `AppShell`.
