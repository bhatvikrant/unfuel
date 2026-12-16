# App components: fill-ups, photos, vehicles, logo

Source: `src/components/fill/`, `src/components/vehicle/`,
`src/components/shell/Logo.tsx`. Figures and charts are in
[figures.md](figures.md).

Each of these exists once. Before building a row, a photo grid or a vehicle
picker, find it here.

## FillRow

Use wherever a fill-up appears in a list: Home, History, a station's page.
Props: `fill`. Nothing else exists. It links to the fill-up, shows date,
station or state, amount, quantity and mileage, and handles the unsynced,
reading and needs-a-look states itself.

```tsx
// Correct — src/pages/History.tsx:117
<div className="divide-y">{list.map((x) => <FillRow key={x._id} fill={x} />)}</div>

// Incorrect — a second row for the same record: it will miss the offline and review states
<Link to={`/fill/${x._id}`} className="flex justify-between px-4 py-3"><span>{x.date}</span><span>{x.amountMinor / 100}</span></Link>
```

Always inside `<Card className="p-0">` and a `divide-y` wrapper: the row
rounds its own bottom corners to match the card.

## FillFields

The fields of a fill-up: vehicle, date, time, amount, fuel, price, odometer,
station, full tank, missed one, note. Use it on every screen that adds or
edits a fill-up, with `useFillForm` for state and `readForm` to validate.
Never rebuild a subset of these fields: amount, quantity and price are three
views of two numbers and the form keeps them in step.

## PhotoStrip and PhotoButtons

`PhotoStrip` shows 80px thumbnails that open full size. Props: `urls`,
`count`, `onRemove`, `downloadName`, `className`. `downloadName` puts a
Download under the full-size photo; `downloadPhotos(urls, name)` saves several
at once. Pass `onRemove` only for photos not saved yet; it
adds the cross and the `pop-in`. Pass `count` (how many photos there are) while
the urls are still loading: each gets an empty box, so the strip never grows.

`PhotoButtons` is the pair "Take photo" and "From gallery". Props: `count`,
`onFiles`, `disabled`, `quiet`.

```
Is taking a photo the main thing to do on this screen?
 ├── Yes → <PhotoButtons … />          (camera is the default button)
 └── No, a form with its own Save is below → <PhotoButtons quiet … />   (both outline)
```

```tsx
// Correct — src/pages/Add.tsx:260, beside a form that has its own Save
<PhotoButtons quiet count={0} onFiles={(f) => void onFiles(f)} disabled={adding || saving} />

// Incorrect — a visible file input: asks for nothing the hidden inputs do not, and cannot be styled
<input type="file" accept="image/*" onChange={…} />
```

## VehicleMenu and PaintDot

`VehicleMenu` switches the vehicle the whole app shows. Use it wherever the
current vehicle's name is a control. Props: `children` (the trigger), `side`,
`align`. Render the trigger only when there are 2 or more vehicles; with one,
show the name as text or a link (`src/components/shell/AppShell.tsx:111`).

`PaintDot` is a vehicle's colour as a 10px dot. Props: `color`, `className`.
Use it beside a vehicle's name in any list or menu. It reads the colour from
data through `style`, which is the one place an inline colour is correct.

```tsx
// Correct — src/pages/Home.tsx:110
<VehicleMenu align="start">
  <button type="button" className="… text-2xl font-semibold tracking-tight …">
    <span className="truncate">{f.vehicle?.name}</span>
    <ChevronDown className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
</VehicleMenu>

// Incorrect — a Select of vehicles: it would not save the choice to the account
<Select value={vehicleId} onValueChange={setVehicleId}>…</Select>
```

Choosing which vehicle a fill-up belongs to is different: that is a form
value, and `FillFields` uses a `Select` for it.

## VehicleStage

The vehicle's 3D model. Props: `body`, `color`, `seat`, `plate`, `face`,
`spin`, `onBusy`, `className`. `face`: `front`, `rear`. `seat` is the colour of the
seats (default grey). `onBusy` is told `true` while the model for `body` is on
its way and `false` once it is shown or has failed. Nothing else exists.

It loads three.js on first use, and the one model file its `body` needs
(the add-a-vehicle flow fetches the other shapes it offers at its shape step, so a pick shows at once). Use it on the Vehicles page and in the
add-a-vehicle flow only; never in a list or a card that repeats. Give its
parent a fixed height (`h-56`) and `bg-secondary`
(`src/pages/Vehicles.tsx:50`). It shows the body's name as text when WebGL
is missing, so never wrap it in your own fallback.

## Logo

Props: `className`, `size` (default `24`), `wordmark` (default `true`). Use
it for the mark everywhere; never draw the drop or type "UnFuel" as a
heading beside an icon.

