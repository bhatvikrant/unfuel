# Feedback: confirm and toast

Source: `src/components/ConfirmDialog.tsx`, `src/components/ui/sonner.tsx`.
Loading, empty and status states are in [states.md](states.md).

## How do I tell the rider something?

```
Is the app about to delete something or do what cannot be undone?
 ├── Yes → useConfirm() first, then act
 └── No
      ├── Did an action the rider just took fail?      → toast.error(errorText(e))
      ├── Did it succeed with nothing visible changing? → toast.success("…")
      ├── Is it a fact about an action, neither good nor bad? → toast.message("…")
      ├── Is it a standing fact about the rider's data (overdue, dip, could not sync)?
      │     → a Card with a Chip, in the page
      ├── Is it one row's state (reading, needs a look)? → an icon and text-xs in that row
      ├── Is the screen waiting for its first data?    → Skeleton
      ├── Does the screen have nothing to show?        → Empty
      └── Is the device offline or syncing?            → nothing. SyncStrip already says it.
```

## useConfirm

Use before every delete and every action that cannot be taken back. It is the
only way to ask a yes/no question; never build an `AlertDialog` or use
`window.confirm`. An Undo toast does not replace it: a fill-up delete asks
first, then offers Undo for 6 seconds.

Options: `title`, `description`, `action`, `destructive`, `alternative`,
`typed`. Nothing else exists.

- `title` — a question that names the thing: "Delete this fill-up?".
- `description` — what goes with it, in one or two sentences.
- `action` — the confirm button's label. Default `"Delete"`. A verb, never
  "OK" or "Yes".
- `destructive` — default `true`: a red button and the `thunk` sound. Pass
  `false` for a milder yes such as Archive.
- `alternative` — a third, milder button ("Archive instead"). The promise
  then resolves `true`, `false` or `"alternative"`.
- `typed` — a word the rider must type before the button turns on. Only for
  what deletes much and for good: the account (`"DELETE"`), a vehicle (its
  name).

```
Does it delete an account, or a thing that owns other records (a vehicle)?
 ├── Yes → typed: the word or the thing's name
 └── No
      ├── Is there a milder choice that keeps the data? → alternative: "Archive instead"
      ├── Is the action itself mild (archive, restate)? → destructive: false, action: the verb
      └── Default → title + description, nothing else
```

```tsx
// Correct — src/pages/FillPage.tsx:91
if (deleting.current || !(await confirm({ title: "Delete this fill-up?", description: "Its photos go with it. You can undo this for a moment." }))) return;

// Incorrect — a hand-built dialog, a vague title, and "Yes"
<AlertDialog open={ask}><AlertDialogTitle>Are you sure?</AlertDialogTitle><AlertDialogAction>Yes</AlertDialogAction></AlertDialog>
```

`const confirm = useConfirm()` at the top of the component.
`ConfirmProvider` is mounted in `src/main.tsx`.

## Toast

`toast` from `sonner`. One `Toaster` is mounted in `src/main.tsx`:
bottom-centre, above the tab bar, with a close button. Never mount another
and never pass `position`.

Kinds in use: `toast.error`, `toast.success`, `toast.message`,
`toast.warning`, and plain `toast(…, { action })`. Nothing else is used;
`toast.info`, `toast.loading` and `toast.promise` have zero call sites.

| Kind | When | Example |
| --- | --- | --- |
| `toast.error` | an action failed, or a form is missing something | `toast.error(errorText(e))` |
| `toast.success` | an action worked and the screen does not already show it | `"Saved"`, `"UnMoney connected"` |
| `toast.message` | a neutral fact about what just happened | `"There is nothing to export yet"` |
| `toast(…, { action })` | the rider can act on it: Undo, Update | `src/pages/FillPage.tsx:96` |
| `toast.warning` | the offline queue could not keep a change | `src/offline/sync.ts:150`. Not for pages |

- A caught error always goes through `errorText(e)` from `@/lib/format`.
  It unwraps the server's sentence and replaces a long stack with
  "Something went wrong".
- No toast for a change the rider can see: a switch that flipped, a row that
  appeared, a navigation that happened.
- Text is a sentence with no full stop when it is one clause ("Saved"), and
  full stops when it is two.
- An Undo toast lasts 6000ms. Everything else keeps the default.

```tsx
// Correct — src/pages/Preferences.tsx:37, the shape every settings mutation uses
const run = (work: () => Promise<unknown>, ok?: string) => void work().then(() => ok && toast.success(ok)).catch((e) => toast.error(errorText(e)));

// Incorrect — raw message, and a success toast for a switch the rider just watched flip
update({ sounds: v }).then(() => toast.success("Updated!")).catch((e) => toast.error(e.message));
```

