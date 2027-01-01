# UnFuel

Know what your vehicle really costs to run. Photograph the fuel bill and the odometer; UnFuel works out the mileage, the cost per kilometre and where the money goes. A web rebuild of the fuel-log core of [Fuelio](https://fuel.io/), photos first. Installable as a PWA, works offline, syncs through Convex.

The product and engineering write-ups are in [docs/prd.md](docs/prd.md) and [docs/erd.md](docs/erd.md).

## Stack

The same as [UnMoney](https://github.com/bhatvikrant/unmoney) and [UnSplit](https://github.com/bhatvikrant/unsplit), with bun as the package manager:

- Vite + React 19 + TypeScript, React Router, Tailwind 4, shadcn/ui, Framer Motion, Recharts
- Convex: database, functions, file storage for photos, scheduler, cron
- Convex Auth: Google sign-in only
- Claude (`@anthropic-ai/sdk`) reads photos for accounts that have AI switched on; Tesseract reads them on the device for everyone else
- Google Places API (New) for fuel stations, called from the server
- bun, oxlint, Vitest, convex-test, Playwright; Vercel + Convex Cloud

## Run it locally

```bash
bun install
bun run auth:setup        # once: generates JWT keys and sets SITE_URL on the dev deployment
bun run dev:all           # Convex local backend + Vite on http://localhost:5173
```

`bun run dev:all` uses an anonymous local Convex deployment: no account needed, and `.env.local` stays pointed at it.

Google sign-in needs an OAuth client, which a local deployment does not have. To get in locally, turn on the test-only sign-in (it exists only on a local deployment, see `convex/auth.ts`):

```bash
bunx convex env set E2E_AUTH 1
```

then, in the browser console on the landing page:

```js
await __e2eSignIn({ email: "you@example.com", password: "any-8-chars", flow: "signUp", name: "You" })
```

Sign up as `vik.bhat223@gmail.com` this way to see the superadmin dashboard at `/admin`.

### Keys (all optional locally)

Set on the Convex deployment, never in the client:

```bash
bunx convex env set ANTHROPIC_API_KEY sk-ant-...      # photo reading by AI
bunx convex env set ANTHROPIC_MODEL claude-haiku-5-5  # optional: the default
bunx convex env set GOOGLE_MAPS_API_KEY ...           # station search; enable "Places API (New)" on the key's project
bunx convex env set UNMONEY_HOSTS <host>.convex.site  # optional: where an UnMoney link may point
                                                      # (a local UnMoney: 127.0.0.1:<its site port>; http is taken for this machine only)
```

Without the Anthropic key nobody has AI reading: photos are kept and read on the device. Without the Google key stations are named from the bill or typed.

## How it works

- **Fill-ups are the only truth.** Mileage, cost per km, charts, insights and station figures are never stored: `convex/lib/mileage.ts` works them out from the fill-ups, on the device, so they show offline too.
- **Money keeps its currency.** Every amount is stored with the currency it was saved in. The rider can change theirs under More, and a bill can be in another, so one account can hold more than one. Amounts in different currencies are never added: a sum prints a figure for each ("₹1,000 · ¥1,500"), and a rate or an average (cost per km, cost per month, the price chart, the usual fill-up, a station's price) counts only what was paid in the rider's current currency, with a line on Home, Stats and Stations saying what was left out. A vehicle's monthly budget is kept with the currency it was set in, and is compared with nothing while the rider is in another. A typed amount goes to the server with the currency it was typed in, because a fill-up typed offline can arrive after the account's currency has changed on another device. When the rider changes their currency and the account holds amounts in the old one, the app asks what becomes of them: kept as they are (the rider moved), or changed to the same figures in the new one (they were never in the old: an account from before the app asked its currency was handed rupees, so a rider elsewhere typed under ₹ until they found the setting, and the answer a new account is offered is a guess from its device). Nothing is converted, and an amount the new currency cannot hold (₹1,500.50 in yen) stays and is named in the question (`convex/currency.ts`, `convex/lib/restate.ts`).
- **Photos.** Every photo is optimised on the device before it goes anywhere (`src/lib/image.ts`: longest edge 1,568 px, WebP, metadata stripped). The server refuses anything else (`convex/files.ts`).
- **Reading with AI** (`convex/ai.ts`, rules in `convex/lib/fuelRead.ts`): one Claude call per fill-up with every photo, structured output, then checks (amount, litres and rate agree; the odometer fits between the fill-ups around the bill's date; the fuel is the vehicle's; the bill is not already a fill-up). The bill gives the date, the time and the station; a vehicle number printed on it picks the vehicle. A clean read is saved without asking; anything else waits as "Needs a look". So does a bill in a currency other than the rider's, kept in the bill's own (only the first bill of an account that was never asked its currency sets the account's instead). Off for every account until the superadmin turns it on; 60 reads a month each.
- **Reading without AI** (`src/lib/deviceRead.ts`, `ocr.ts`, `fuelText.ts`): the photo's own date and place, then Tesseract on the device for the bill's numbers, date and time, fuel, station name and address, then the odometer (an LCD's segmented digits too, found by their "ODO" label and read with a second model). Fills the form for the rider to check; never saves on its own.
- **Offline** (`src/offline/`, UnSplit's layer plus a photo queue): the last result of every query is kept in IndexedDB, every write goes through a durable outbox, and photos taken with no signal wait on the device until the fill-up they belong to has reached the server. A new fill-up the server refuses is kept, with its photos, under "Could not sync" on Home.
- **Stations** (`convex/places.ts`, `convex/lib/stations.ts`): a fill-up's station is found after it is saved: one of the rider's own within 150 m, else Google's nearby fuel stations matched against the name on the bill. Google's place ID is kept; its name is a copy refetched after 30 days; coordinates are always the rider's own.
- **UnMoney** (`convex/unMoney.ts`): the server posts a fill-up to the rider's private UnMoney link (made in UnMoney under More › UnFuel), on a button or for every fill-up. UnMoney adds it as an expense, once; when it refuses (another currency, a link turned off), its own sentence is shown on the fill-up.
- **Superadmin** (`/admin`, `convex/admin.ts`, `convex/usage.ts`): usage, devices, features, storage, AI cost and read quality, Google Places calls, and the AI switch per account. One address only (`convex/lib/admin.ts`); the page's code is a chunk nobody else downloads.
- **A new account's currency** (`src/lib/firstCurrency.ts`, `src/components/CurrencyAsk.tsx`): the last step of adding a first vehicle asks "Which currency do you pay in?", already answered from where the device says it is: the country of its time zone, or of its language when the clock names none (UTC). The time zone comes first because the language only says how the rider reads (English (US) in India, in Kuwait, in Japan). The two tables behind the guess are generated, from the tz database and CLDR. With nothing to go by (a country whose currency the app does not offer, or no country at all) nothing is chosen and the rider has to pick. An account from before the question that holds no amount yet is asked once, as a screen of its own, on a device that points to another currency than the rupees it was handed. The answer counts once, and only while the account holds no amount (`settings.chooseCurrency`): one that arrives late from a device that was offline changes nothing.
- **The currency list** (`convex/lib/currencies.ts`): ISO 4217 codes and names, held to ISO's own list by `tests/unit/currencies.test.ts` (every code has ISO's decimals; the test names what ISO has withdrawn and what the app leaves out). A withdrawn currency is never taken out, since amounts already stored are in it: the Bulgarian lev, the Netherlands Antillean guilder and the Zimbabwean dollar stay, last in the list, with the year they ended after the name ("BGN · Bulgarian Lev (until 2026)"). In a box too narrow for both, the name is cut short and the year is not. The list under More is as wide as its rows need whatever its box holds: it had the width of the box, which under "INR · Indian Rupee" cut 138 of the 152 names. Six currencies ISO has in use are not offered (XCG, ZWG, SSP, KPW, VED, SVC): the owner's choice on 2026-12-01, in `docs/prd.md`.

## Test

```bash
bun run test          # unit (mileage, read checks, bill text, stations, offline overlay, metrics) and Convex functions
bun run typecheck     # the app, the Convex functions, the tests and the config files
bun run lint
bun run test:e2e      # Playwright, with `bun run dev:all` running and E2E_AUTH=1 set (above)
bun run test:e2e:offline  # the offline test against the built app (below)
```

The e2e suite signs up accounts of its own through the test-only sign-in. It covers the core flow, a fill-up and photo made offline arriving once, access to the dashboard, that no screen scrolls sideways from 320 px to 1440 px, that on a touch screen a tap outside an open menu only closes it, and that on a 320 px phone a form label leaves out a unit it has no room for and is never cut.

It also holds that an Upkeep entry is edited in the currency it was saved in once the rider's currency has changed, that a new entry takes the rider's, the one its dialog asked the cost in even when the server does not have that change of currency yet, and that the page's total is one figure per currency (`tests/e2e/upkeep.spec.ts`).

And that with fill-ups in two currencies each sum gives a figure per currency, the cost figures count the rider's own and the screens say what they left out, and that a monthly budget keeps the currency it was set in (`tests/e2e/currencies.spec.ts`).

And that a fill-up typed offline is stored in the currency it was typed in when the account's currency is changed on a second device before it arrives, and that "Fix it" on a fill-up the server refused shows and saves its amount in that currency (`tests/e2e/typed-currency.spec.ts`).

And that changing the currency asks what becomes of the earlier amounts, keeps them or changes them as answered, there and back, and names the amount the new currency cannot hold (`tests/e2e/currency-change.spec.ts`).

And that the 3D models cost a rider nothing they do not see: a screen with no vehicle on it fetches no model and no 3D engine, a screen with one fetches that shape's file only, once, and asks for it while the engine is still coming, the add-a-vehicle steps fetch the shapes they offer (those with as many wheels) before one is picked, each once, so a pick has no download to wait for, a model that is slow to arrive holds nothing up, and with the processor slowed four times a model's arrival leaves no task on the page longer than 200 ms (`tests/e2e/models.spec.ts`; drawn on the machine's own graphics chip, so it is a guard, not a measure of a phone). The files themselves are held to a size and a count of triangles (`tests/unit/models.test.ts`).

And that once one device has added an account's first vehicle the rider's other devices show the app with it: a device that had kept "no vehicle" opens on the vehicle and at no moment on the steps of adding one, steps left open on a second device are let go while the device that saved keeps its last screen, and with the server out of reach a device opens on what it kept, where a vehicle added from the steps is the account's second (`tests/e2e/first-vehicle.spec.ts`).

`bun run test:e2e:offline` runs the offline test against the production build, which has the service worker the dev server lacks, and there the test also reloads with no network: the app has to open again with the waiting fill-up still on it. The model tests run there too, with two more: a model that has been shown opens with no connection; and the site's security policy refuses nothing a model needs. `bun run preview` serves the built app under the Content-Security-Policy in `vercel.json` (with the backend on this machine let through), so what the policy refuses on the site is refused there first: a model's pictures are read from `blob:` addresses, and without those every tyre, seat and lamp is drawn white. It needs `VITE_E2E_AUTH=1 bun run build`, then `bun run dev:backend` (with E2E_AUTH=1 set, as above) and `bun run preview` running on port 4173 (Vite moves to 4174, and says so, when another project's preview holds 4173; the script only looks at 4173).

The e2e suite also holds that a form's label names its currency the way the amounts beside it are written, "Amount (MOP)" beside "MOP 105.26/L" (`tests/e2e/symbols.spec.ts`).

And that a withdrawn currency ends the list with its year, that on a 320 px phone its name gives way in both currency boxes and the year does not, and that an amount in it is typed, kept and printed (`tests/e2e/labels.spec.ts`).

And that a rider with stations reads them whole on a narrow phone: where the currency is written as a word a station's average price has its number first, whole at 320, 360 and 390 px ("0.085 KWD/L", which read "KWD 0.0…"), the stations list's sentence under a name and Home's line under the vehicle's name take a second line where one has no room for them, and in rupees the price is drawn as it was (`tests/e2e/stations.spec.ts`).

And that a station with a location is a pin on the station map that opens it, that one without is counted under the map, and that a map that cannot load says so and can be tried again (`tests/e2e/station-map.spec.ts`; the map's pictures are stood in for, so it needs no network).

And that an amount the fill form works out from fuel and price is one its currency can hold, whole yen or a dinar's three decimals, and is saved as the box shows it: on Add, on a fill-up's own page and on "Fix it" (`tests/e2e/worked-out.spec.ts`).

And that a rider who pays a round amount at one price is not told that the price changed, on Home or over Stats' chart of the price, and is told when it does; and that a figure of litres with its end cut off, by a pump that shows 0.4899 L as 0.48 or by a rider who types 3.18 as 3.1, is not a change of price either (`tests/e2e/price.spec.ts`). The rule is in `tests/unit/mileage.test.ts`: a change is half a percent or more that is left after what the figures of both bills allow, ₹100 for 0.97 L and ₹200 for 1.93 L being one price. And that a bill read from a photo counts to the pump's two decimals, so a rise that its 1.90 L proves and a typed 1.9 does not is told, while litres the rider types over a read, before saving or on the fill-up's page, are the rider's again (the same spec, with the device's reader stood in for).

And that a number typed with a comma is read as it was meant: in dinars an amount, a price, an Upkeep cost and a budget typed the way Tunisia writes them ("75,750") are dinars and millimes, not thousands of dinars, a comma in the Fuel box is a decimal mark, a comma before three digits is still a thousands separator in rupees and yen, and an amount with more decimals than its currency has is refused in words that say so (`tests/e2e/comma.spec.ts`).

And that a rider in dinars reads figures and not their beginnings: Home's three figures and the notes under them are whole at 320, 360 and 390 px (the currency's code stands behind its number as a unit, "0.0026 KWD/km"), a cost per km under ten of the smallest unit has its tenth of it on Home, over its chart and in what the chart says when pointed at ("KWD 0.0026/km", "$0.026/km"), an average keeps its fils ("KWD 1.276" a month, "about KWD 0.006 more"), a budget reads as typed, the charts' axes tell their gridlines apart ("0.0022 · 0.0024 · 0.0026"), and a chart's title gives up its tail whole where its figure leaves no room ("Fuel cost" at 320 px, not "Fuel cost per mo…"), at rest and while a bar is read; that a dollar account says the cents of a change under one dollar; and that a sign's letters give way on a narrow phone, and the unit after a sign that stands behind its number, so that a cost per km is whole there too: "$0.026" at 320, 360 and 390 px where a browser in English (UK) writes "US$0.026", which read "US$0.0…", and "0,053 €" in German, which read "0,053 €…"; that a month's sign gives way the same way ("$3,992" for "US$3,992") and a number too long by itself stands in smaller type ("1,071,174", which read "$1,071,…"); and that a sign keeps the letters that are its own ("R$ 1.244" in Portuguese, which read "$ 1.244") and every letter where Home shows a fill-up in a second currency ("CA$0.027" over "at $0.89/L", which read "$0.027"); and that the note under a figure gives way as its figure does, so that it is whole at 320 px in any currency: "at HK$23.00" and "of $10,000" for a van in Hong Kong, which read "at HK$23.00…" and "of HK$10,00…", "at 990 F CFA" and "of 200 000" for a car in Dakar in French, which read "at 990 F CFA/…" and, up to 393 px, "of 200 000 F C…", and "₩300,000" for a budget of six figures in Seoul, which read "of ₩300,00…"; and that a month too long for its third of a phone is whole: its sign gives way, all of it ("289,914" in Seoul at 320, 360 and 390 px, which read "₩289,…", and "1.244" in São Paulo, which read "R$ 1.2…"), a number too long by itself stands in smaller type, never under 12 px ("2.172.619" in Jakarta, which read "2.172.…"), the figures beside it keep their type, the page's text, a screen reader and a copy still have the whole figure, once, and only a month of ten figures still ends in an ellipsis; and that a note is one text as its figure is, so a copy of the tiles has "at HK$23.00/L" on one line, which it had on four, "at", "HK", "$23.00" and "/L", and that a script's scroll to any text of a tile leaves each line showing what it showed, where in Safari's engine a search of the page had scrolled one to what is under it, and that without the rule Safari 16.4 to 16.6 do not know every line hides, as it does there, since those versions draw no ellipsis on a line that clips (`tests/e2e/figures.spec.ts`).

Not covered by any test: a real AI read (needs a key and sample photos; `convex/lib/fuelRead.ts` has the request, and the checks on its answer are tested), and Google Places against the real API (the picking rules are tested).

The suite's browser is in India's time zone whatever the machine's is (`playwright.config.ts`): a new account's currency starts from where its device is, and the tests type and read rupees. `tests/e2e/first-currency.spec.ts` sets devices of its own: a new rider in Japan and in Kuwait is shown yen and dinars as the last step of the first vehicle and types the first bill in them, a wrong guess is changed at the step, a device with nothing to go by has to choose, and an account from before the question is asked once, and only while it holds no amount.

`tests/e2e/digits.spec.ts` sets devices by language: under a browser set to Arabic a dinar account reads "KWD 1.200" on every screen, with no digit of another script, no right-to-left sign and no direction mark, and its boxes take a number typed in Arabic-Indic digits; a rupee account on a phone set to Marathi reads its litres and mileage in the digits its rupees are in; and a German browser keeps "72,50 €".

## Deploy

Production is <https://unfuel.vikrantbhat.com>: the Vercel project `unfuel`, connected to this repository, and the Convex project `bhatvikrant/unfuel` (production deployment `usable-coyote-630`). Nothing is deployed by hand:

- **A push to `main` is the release.** Vercel builds it, and the build command in `vercel.json` (`bunx convex deploy -y --cmd 'bun run build'`) pushes `convex/` to production first, then builds the frontend against it. It uses the production deploy key in Vercel's Production env (`CONVEX_DEPLOY_KEY`).
- **Every other branch gets a preview**: its own Vercel URL and its own Convex deployment (`preview/<branch>`), made with the preview deploy key in Vercel's Preview env (also `CONVEX_DEPLOY_KEY`). `scripts/convex-preview-env.mjs` then gives that backend its sign-in keys and `SITE_URL`.
- **A merged pull request's Convex preview is deleted** by `.github/workflows/delete-convex-preview.yml`, with the `CONVEX_ACCESS_TOKEN` repository secret (a Convex team access token). By hand: `node scripts/delete-convex-preview.mjs <branch> [--dry-run]`.
- **CI** (`.github/workflows/ci.yml`) runs typecheck, lint, tests and a build on every push and pull request.

Production settings live on the Convex deployment: `bun run env:prod -- list --names-only`, `bun run env:prod -- set NAME value`. Set so far: the sign-in keys and `SITE_URL`. Still to set:

- **Google sign-in**: an OAuth client (Web application) with the redirect URI `https://usable-coyote-630.convex.site/api/auth/callback/google`, then `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Nobody can sign in to production until this is done. Add the same two to Vercel's Preview env for previews to have sign-in.
- **Keys**: `ANTHROPIC_API_KEY` and `GOOGLE_MAPS_API_KEY`.

DNS: `unfuel.vikrantbhat.com` is a DNS-only `CNAME unfuel → 60ada9d388810d78.vercel-dns-017.com` in Cloudflare (`vercel domains verify unfuel.vikrantbhat.com` prints it).

To build all this again from nothing: `bunx convex project create unfuel`, `bunx convex deployment create <team>:unfuel:production --type prod --default`, `./scripts/setup-auth-env.sh --prod` with `SITE_URL` set, `vercel link` and `vercel git connect`, `bunx convex deployment token create vercel-production --deployment <team>:unfuel:prod | vercel env add CONVEX_DEPLOY_KEY production`, a preview deploy key from the Convex dashboard (Project settings › Preview Deploy Keys) into Vercel's Preview env, and a team access token (Team settings › Access Tokens) into `gh secret set CONVEX_ACCESS_TOKEN`.

`vercel.json` also sets the security headers, including a Content-Security-Policy that names the one inline script in `index.html` by its hash: `tests/unit/csp.test.ts` fails when that script is edited without updating it.

## Layout

```
convex/            schema, auth, every query, mutation and action, cron
convex/lib/        pure modules shared with the app: mileage, read checks, stations, money, admin
src/               pages/, components/, lib/, offline/
tests/unit         Vitest
tests/e2e          Playwright
scripts/           auth keys, deploy, preview env
docs/              product and engineering requirements
```
