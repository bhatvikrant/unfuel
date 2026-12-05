# Motion and sound

Source: `src/index.css:49` (easing, exit), `src/index.css:303` (the rule and
the classes), `src/lib/sound.ts`.

## The rule

The app moves only in answer to a touch. A button gives under the finger, a
menu grows from what opened it, a figure rolls to the point being read on a
chart, a photo just picked lands in its strip.

A screen, a card or a list that is simply there when a page opens never plays
an entrance. No fade-in on mount, no stagger on a list, no slide on route
change, no animation on scroll. Why: the rider opens the app at a pump to
type four numbers; anything that plays before they can tap is a delay.

The landing page is the one exception. It is seen once, so its parts arrive
in reading order.

## Tokens and classes

Nothing else exists. A new keyframe is added to `src/index.css` beside these,
never inline in a component.

| Name | What it is | Where it is used |
| --- | --- | --- |
| `ease-out-quint` | `cubic-bezier(0.23, 1, 0.32, 1)`: a fast start and a long settle | everything that enters or responds |
| `animate-out` | the exit of a dialog, menu or sheet, redefined with no blur so it stays on the compositor | overlay primitives |
| `.pop-in` | 200ms, scale from 0.9 and fade | a photo just added (`src/components/fill/Photos.tsx:23`) |
| `.step-in` | 260ms, 14px slide from the side given by `--from` (1 or -1) | a step of the add-a-vehicle flow (`src/pages/VehicleFlow.tsx:282`) |
| `.pie-fill` | 1600ms, linear, looping: a pie fills clockwise from the top, then empties the same way round | the pressed choice of the add-a-vehicle flow while its 3D model is on its way (`Choice`, `src/pages/VehicleFlow.tsx`) |
| `.enter` | 700ms, 10px rise and fade, delayed 70ms × `--i` | the landing page, and the last screen of the vehicle flow |
| `.tank` + `.tank-fill` | 260ms, a fill rising from the bottom of the button's shape, kept full while its page is open | the add fill-up button only (`src/components/shell/AppShell.tsx`) |
| `.odo-digit` | 1400ms odometer roll | the landing page's example only |
| `.no-transitions` | turns every transition off for one frame | set by `src/lib/theme.ts` on a theme switch. Never set it yourself |

## Durations

| What | Duration | Easing |
| --- | --- | --- |
| colour change on hover or press, a button's press scale | 150ms | `ease-out-quint` |
| a dialog, menu, popover or select opening | 150ms | `ease-out-quint` |
| the same closing: the answer to the rider's tap, so it goes quicker than it came | 100ms | `ease-out-quint` |
| a photo landing | 200ms | `ease-out-quint` |
| the add fill-up button filling | 260ms | `ease-out-quint` |
| a step arriving | 260ms | `ease-out-quint` |
| a digit rolling in `RollingNumber` | 400ms, 18ms later per digit, capped at 6 digits | `ease-out-quint` |

Anything the rider triggers finishes within 260ms. Longer durations exist
only for the rolling figure (it is being read, not waited on) and the landing
page. Never use `ease-in` on something that enters: it starts slow, which
reads as lag.

## Which motion do I use?

```
Did the rider's own tap or drag cause it?
 ├── No → no motion. Render it in place.
 └── Yes
      ├── Is it a control's hover or pressed state?
      │     → transition-colors duration-150   (Button already has it)
      ├── Is it an overlay opening or closing?
      │     → nothing to add; the primitive animates itself
      ├── Is it one new item the rider just added to a set? → pop-in
      ├── Is it the next or previous step of a flow? → step-in with --from
      ├── Is it a figure changing while it is being read? → <RollingNumber>
      └── Default → no motion
```

```tsx
// Correct — src/components/fill/Photos.tsx:23, only a photo the rider just picked animates
<li key={url} className={cn("relative", onRemove && "pop-in")}>

// Incorrect — an entrance on a list that was simply there when the page opened
{fills.map((f, i) => <li className="enter" style={{ "--i": i }}>…</li>)}
```

## Writing a transition

- Name the properties: `transition-colors`, `transition-[scale]`,
  `transition-[color,background-color,border-color,box-shadow,scale]`. Never
  `transition-all`: it animates layout properties when a class changes and
  drops frames.
- Animate `transform`, `scale`, `opacity` and colours only. Never `width`,
  `height`, `top`, `left`, `margin` or `padding`.
- A pressed button scales to `0.97` (`active:scale-[0.97]`). Never lower: a
  bigger dip reads as a toy. A button that opens a menu does not scale
  (`active:not-aria-[haspopup]:scale-[0.97]`), because the menu is its
  answer.
- A tappable row has no scale. It tints:
  `transition-colors duration-150 hover:bg-muted/60 active:bg-muted`.

## Reduced motion

Handled once, in `src/index.css:321`. With `prefers-reduced-motion: reduce`:
`.enter`, `.step-in` and `.pop-in` become a 200ms fade; the waiting pie
(`.pie-fill`) stands still, three-quarters full; the add fill-up
button's fill fades in place; rolling digits jump;
every overlay keeps its fade and loses its zoom and slide; the station drawer
fades instead of travelling.

A new animation follows the same shape: define the moving version inside
`@media (prefers-reduced-motion: no-preference)` and add the class to the
fade list in the `reduce` block. Never ship a keyframe animation outside
those two blocks. A Tailwind animation in a component takes `motion-safe:`
(`motion-safe:animate-pulse`, `src/components/shell/Gate.tsx:21`).

## Sound

`play(name)` from `src/lib/sound.ts`. The names are `tick`, `pop`, `tock`,
`thunk`, `flutter`, `ding`, `bell`. Nothing else exists.

A sound follows something the person just did, never a page load, a sync or
a timer. One switch under More turns all of it off; `play` checks it, so a
caller never does.

These components already play their own sound. Adding `play` at the call site
doubles it:

| Component | Sound |
| --- | --- |
| `Switch` | `pop` on, `tock` off |
| `Select`, `DropdownMenu` | `tock` on open |
| `useConfirm()` | `thunk` when a destructive action is confirmed |

Sounds added at call sites today: `tick` when a chart point or a period is
picked (`src/pages/Stats.tsx:276`), `pop` when a photo is added, `tock` when
one is removed or the station picker opens, `ding` when a fill-up is saved.
A new sound needs the same justification: the rider did something, and no
primitive already answers it.
