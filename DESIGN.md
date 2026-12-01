# Unfuel design system

Paper and ink. The page is a warm near-white, text and the main button are
near-black, and every grey between them carries the same faint warmth (hue 85).
One colour is added: the amber of a fuel lamp (`--brand`), which marks the
rider's own figures in charts and the logo, and nothing else. The app moves and
sounds only in answer to a touch.

Read this file before any UI work, then load the topic files the task needs.

## The token rule

Tokens live in one file: `src/index.css`. There is no primitive scale
(no `--gray-100`): each semantic token holds its value directly, once for light
and once for `.dark`.

- Colour in a component is a semantic token, always. As a Tailwind utility
  (`bg-card`, `text-muted-foreground`, `border-destructive/30`) or, inside an
  SVG, chart or inline style, as `var(--brand)`.
- Never write a raw colour (`#f3f0e8`, `oklch(...)`, `rgb(...)`) in a
  component. Never use a Tailwind palette class (`bg-zinc-100`,
  `text-red-500`, `bg-white`). Why: the Style page retints `--background`,
  `--card`, `--secondary`, `--border`, `--primary` and `--brand` at runtime
  (`src/lib/theme.ts`), and a raw colour stays put while the page around it
  changes.
- Radius is a token too. `rounded-md`, `rounded-lg`, `rounded-xl` all scale
  with `--radius`, which the Style page sets to 0.2rem, 0.625rem or 1rem.
  Never write `rounded-[10px]` for a surface.
- A new token is added to `:root` and `.dark` in `src/index.css` and mapped in
  `@theme inline`. Never define a colour variable anywhere else.

The exceptions that exist today, so nobody copies them: the landing page's
example bill and odometer (`src/pages/Landing.tsx:42`), the logo's amber drop
(`src/components/shell/Logo.tsx:12`), canvas drawing code, and the accent list
in `src/lib/theme.ts`. Each draws a fixed picture or defines a token. None is a
pattern for app screens.

## Where components live

| Folder | Holds | Rule |
| --- | --- | --- |
| `src/components/ui/` | shadcn primitives (Button, Dialog, Select…) | Use them. Change a primitive only to fix it for every caller. |
| `src/components/shell/` | AppShell, PageHeader, Page, Card, Chip, Empty, InfoHint, Logo, SyncStrip | Every screen is built from these. |
| `src/components/fill/` | Field, FillFields, FillRow, PhotoStrip, PhotoButtons, StationPicker | Fill-up forms and lists. `Field` is the form row for the whole app. |
| `src/components/vehicle/` | VehicleMenu, PaintDot, VehicleStage | Anything that shows or picks a vehicle. |
| `src/components/` | useConfirm, CurrencyBox, RollingNumber, ErrorBoundary | App-wide helpers. |
| `src/pages/More.tsx` | Group, Row | Settings lists. Exported from a page file; import them from `./More`. |

Before writing a new component, search these folders. A second card, row or
confirm dialog is a bug.

## Index

| File | Load it when |
| --- | --- |
| [docs/design/colors.md](docs/design/colors.md) | choosing any background, text, border or chart colour |
| [docs/design/typography.md](docs/design/typography.md) | setting a font size, weight, or showing a number |
| [docs/design/surfaces.md](docs/design/surfaces.md) | choosing radius, shadow, border or spacing |
| [docs/design/motion.md](docs/design/motion.md) | adding a transition, an animation or a sound |
| [docs/design/buttons.md](docs/design/buttons.md) | adding a Button or a ToggleGroup, or placing two buttons side by side |
| [docs/design/forms.md](docs/design/forms.md) | building a form: which control, labels, layout, errors |
| [docs/design/inputs.md](docs/design/inputs.md) | using Input, Textarea, Select, Switch or StationPicker |
| [docs/design/overlays.md](docs/design/overlays.md) | opening anything over the page; holds the which-overlay tree and Dialog |
| [docs/design/menus.md](docs/design/menus.md) | using DropdownMenu, InfoHint, Drawer, Sheet, Tooltip or Command |
| [docs/design/feedback.md](docs/design/feedback.md) | confirming a delete or showing a toast; holds the which-feedback tree |
| [docs/design/states.md](docs/design/states.md) | loading, empty, status chips, offline |
| [docs/design/layout.md](docs/design/layout.md) | building a screen: shell, header, page column, cards, full-screen steps |
| [docs/design/rows.md](docs/design/rows.md) | a settings list (Group, Row) or any row that can be tapped |
| [docs/design/app-components.md](docs/design/app-components.md) | fill-up rows and fields, photos, vehicle picker and 3D model, logo |
| [docs/design/figures.md](docs/design/figures.md) | formatting money, dates and mileage; RollingNumber; charts |

## Five rules that apply everywhere

1. One default `Button` per view. Everything else is `outline` or `ghost`.
   Two filled buttons means the screen has no first action.
2. Every delete goes through `useConfirm()`. Never build an `AlertDialog` by
   hand.
3. Every screen is `PageHeader` + `Page` + `Card`. Never a bare `div` with its
   own max width.
4. Every number that can change or sits in a column takes the `tabular` class.
5. A tap target is 44px on touch. `Button` already reaches that with an unseen
   `::after`; a hand-rolled button must add its own
   (see [buttons.md](docs/design/buttons.md)).
