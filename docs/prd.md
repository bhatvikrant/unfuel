# UnFuel: product requirements

Status: built, first version · 2026-11-27. What differs from this document is listed in erd.md, section 23.
Companion: [erd.md](erd.md) (engineering requirements)

## 1. What it is

UnFuel is a web app, installable on a phone, that tells a rider what their vehicle really costs to run. It is a rebuild of the fuel-log core of [Fuelio](https://fuel.io/) with one change to how data gets in: **the rider takes two photos, the fuel bill and the odometer, and the app works out the rest.**

Fuelio asks you to add a vehicle, then type the odometer and fuel amount at every fill-up (receipt scanning is a paid extra). UnFuel turns that around. Photos first, typing only when a photo cannot be read.

## 2. Who it is for

Someone who rides or drives daily, refuels every week or two, and wants to know three things without keeping a notebook:

- What mileage am I actually getting?
- What does a kilometre cost me?
- Is the vehicle getting worse, and since when?

The first users are in India: bikes and scooters, rupees, kilometres, litres, and a habit of asking for "1,000 rupees of petrol" instead of a full tank. The product has to give that rider a useful number, not only the full-tank rider.

## 3. Principles

1. **Two photos, done.** Signing in and adding photos is the whole first session. No vehicle form, no settings, no tutorial before the first fill-up.
2. **Never lose a capture.** Pumps often have poor signal. A photo taken offline is kept on the phone and read automatically once there is a connection.
3. **Say how sure the number is.** An exact figure and an estimate look different on screen.
4. **Typing always works.** Every field the AI fills can be typed or corrected by hand.
5. **Phone first.** Every screen is designed at phone width and then widened for tablets and desktops. Nothing scrolls sideways.

## 4. Scope

### In version 1

- Sign in with Google
- Add a fill-up from photos (bill, pump display, odometer), read by AI
- Add or edit a fill-up by hand
- Works offline: captures and edits queue on the device and sync later
- Location saved with each fill-up; fuel stations recognised and compared
- Mileage, cost per km, spend, with exact and estimated figures
- Charts and insights, including a notice when mileage drops
- More than one vehicle
- One-tap hand-off of a fill-up to UnMoney as an expense
- Installable (PWA), light and dark theme, CSV export, delete account
- A superadmin dashboard for the owner only, with usage, AI cost and the switch that turns photo reading on per account (section 20)

AI reading is **off for every new account** until the superadmin turns it on. The superadmin always has it. An account without it can still add photos: they are kept with the fill-up, and the phone itself tries to read them, with no AI (section 21).

### Not in version 1

Listed in section 15 as later phases: other vehicle costs (service, insurance, tolls), reminders, GPS trip log, nearby fuel prices map, electric vehicles, miles and gallons, import from Fuelio, sharing a vehicle between accounts, native apps.

## 5. The main flow: a fill-up from photos

1. The rider opens UnFuel and taps **Add fill-up**. On a phone this is the large button on the home screen.
2. They take or pick photos. Any of these, in any order, up to four:
   - the printed **fuel bill**
   - the **pump display** (amount, litres, rate), for pumps that give no bill
   - the **odometer**
3. UnFuel asks for location permission the first time, with one line saying why ("to remember which station this was"). Saying no is fine; everything else still works.
4. Each photo is made smaller on the phone first (section 22), then the photos upload and the fill-up appears in the list straight away as "Reading…". The rider can close the app. Reading happens on the server.
5. A few seconds later the fill-up shows what was read: amount, litres, price per litre, date, station, odometer. If the numbers pass the checks (section 6) it is **saved without asking**, and a card offers **Edit** and **Undo**.
6. If something is missing or does not add up, the fill-up is marked **Needs a look** and opens on the one field to fix. It does not count in any figure until it is complete.
7. From the second fill-up on, the card also shows the result: "410 km on 9.43 L: 43.5 km/l, ₹2.44 per km".

### The same flow with no signal

1. Steps 1 to 3 are the same. The location comes from the phone's GPS, which does not need the internet.
2. The fill-up appears in the list as **Waiting for connection**, with its photos.
3. When the app is next open with a connection, the photos upload and are read without the rider doing anything. The fill-up keeps the date and place of capture, not of upload.
4. Nothing is deleted from the phone until the server has confirmed it has the fill-up.

### What "automatic" covers

Uploading resumes when the app is open or brought to the front. Browsers on iPhone do not let a closed web app upload in the background, so a queued capture waits until the app is next opened. The home screen shows a count of anything still waiting.

## 6. What the AI reads, and the checks

From the **bill or pump display**: amount paid, quantity (litres, or kg for CNG), price per litre, date and time, fuel product, station name, brand and address.

From the **odometer**: the total distance reading (not a trip meter).

Checks before a fill-up is saved without asking:

- **Amount, quantity and rate agree.** Any two give the third, so a bill with only an amount and a rate still works. If all three are printed and disagree by more than rounding, the fill-up needs a look.
- **The odometer moved forward** by a believable distance since the last fill-up of that vehicle.
- **The date is not in the future** and not more than a year old. With no readable date, the time the photo was taken is used.
- **The photo is what it claims to be.** A photo that is not a bill, pump or odometer is ignored, and the rider is told.

Only one photo? A bill alone saves the spend and litres and the fill-up joins the mileage sums at the next odometer reading. An odometer alone needs the amount typed (the last price per litre is filled in to help).

A photo is something to read, not to obey: text printed on a bill cannot instruct the app.

## 7. How mileage is worked out

Each fill-up has a **Full tank** switch (off by default until the rider turns it on once; after that it remembers their habit).

- **Exact.** Between two full-tank fill-ups, mileage is the distance between them divided by all the fuel added after the first one, up to and including the second. This is the standard method and what Fuelio uses.
- **Estimate.** For a rider who fills by amount, mileage for a stretch is the distance since the last fill-up divided by the fuel added at that last fill-up. Any single estimate can be off, because the tank is not at the same level each time, so the headline figure is the average over the last five stretches, and it is shown with "≈".
- **Overall.** Total distance divided by total fuel (leaving out the newest fill, which has not been burnt yet). Over many fill-ups this is accurate for both kinds of rider.
- **Missed a fill-up?** A switch on the fill-up says "I forgot to log one before this". That stretch is left out so one gap does not spoil the average.

Cost per km uses the same stretches: money spent on the fuel burnt divided by the distance.

Money is never added across currencies. A fill-up keeps the currency it was paid in, and an account can hold more than one: the rider changed theirs under More, or a bill was in another. A sum (what was spent, a month's total in History, other costs) gives a figure for each currency. A rate or an average (cost per km, cost per month, the price chart, the usual fill-up, a station's price) is one figure, so it counts only what was paid in the rider's current currency, and Home, Stats and Stations say in one line what was left out: "2 fill-ups in ₹ are not in the cost figures." Mileage, distance and litres count every fill-up. Decided on 2026-11-30.

Changing the currency under More asks about the amounts the account already holds in the old one, when it holds any. "Change them" gives every fill-up, upkeep entry and budget in the old currency the same figure in the new one (₹1,000 becomes ¥1,000): for a rider who typed under a currency that was never theirs (the rupees every account was handed before the app asked, or a guess from the device that was confirmed and wrong; section 11). "Keep them" leaves each in its own, for a rider who moved country. Closed unanswered, the currency stays as it was. Nothing is converted. An amount the new currency cannot hold stays as it is, and the question names it before the rider answers (yen has no ¥1,500.50). A fill-up already sent to UnMoney changes here and not there, and the question says how many. A fill-up in the currency its bill named is the bill's, waiting or saved, and is left alone. Decided on 2026-11-30.

UnFuel's words, dates and boxes are English, and so are its numbers. Amounts, litres and mileage follow the browser's language in how they group digits and where the currency's sign goes ("1.234,50 €" in German), with two exceptions: rupees are always written the Indian way, and a language that writes numbers in digits of its own or is written from right to left (Arabic, Persian, Hebrew, Bangla, Marathi) gets them as English writes them for the rider's country, "KWD 1.200". Left in such a language an amount stood in Arabic-Indic digits and an Arabic sign beside "30 Nov", Home's figures were cut, a month's line in History read "1.200 km" where it meant 1.200 dinars and 360 km, and a rupee account on a phone set to Marathi had its litres in Devanagari digits under its rupees. A box takes a number typed in any script's digits: a keyboard set to Arabic may type them whatever the screens print. Decided on 2026-12-01, over keeping the language's own sign with Latin digits, and over keeping its digits.

After the first fill-up there is no mileage yet. The home screen says so plainly ("One more fill-up and you will see your mileage") and shows what is known: price per litre, litres, station.

## 8. Screens

| ID | Screen | What it is for |
| --- | --- | --- |
| S00 | Landing | Public page for people not signed in: what UnFuel does, the features, how it works in three steps, Continue with Google |
| S01 | Sign in | "Continue with Google", one line on what the app does, link to privacy |
| S02 | Home | Add fill-up button; headline mileage, cost per km, this month's spend; anything waiting or needing a look; latest fill-ups; one or two insight cards |
| S03 | Add fill-up | Camera or gallery; thumbnails of chosen photos; "Type it instead" |
| S04 | Fill-up | Photos, every field editable, Full tank and Missed switches, station, note, result for this stretch, Log in UnMoney, Delete |
| S05 | History | Fill-ups by month: date, station, amount, litres, mileage (exact or ≈); month totals |
| S06 | Stats | Charts and facts (section 9), period picker |
| S07 | Stations | List with visits, average price, mileage compared with the rider's average; station page with its fill-ups and Open in Maps |
| S08 | Vehicles | List, add, rename, archive; pick which one is current |
| S09 | More | Vehicles, Stations, Upkeep, units, theme, install the app, export CSV, sync status, privacy, sign out, delete account |
| S10 | Privacy | What is stored, who processes it (Convex, Vercel, Anthropic, Google) |
| S11 | Superadmin | Owner only: usage, AI cost and quality, AI access per account (section 20) |
| S12 | Upkeep | Costs other than fuel for the current vehicle (service, insurance, pollution check, tyres, repair, other), each with an optional cost, odometer reading and next-due date or reading; what is coming up, soonest first. Saving needs a connection |

Navigation: a bottom tab bar on phones (Home, History, Stats, More) with the Add button in the middle; a left sidebar from 768 px. From 1024 px, History and Stations show the chosen item in a panel beside the list. On a phone, forms open as a sheet from the bottom; on desktop, as a dialog.

Every screen has an empty state, a loading state and an offline state. No screen scrolls sideways at any width from 320 px up.

## 9. Charts and insights

Charts (Stats screen, per vehicle, for 3 months, 12 months or all time):

- Mileage per fill-up with the rolling average as a line; estimates drawn lighter than exact figures
- Cost per km over time
- Mileage against the days each tank lasted, one dot per tank, from five tanks
- Price per litre over time, drawn as steps, with what the latest change adds to a usual fill-up
- Fuel cost per month: each fill-up spread over the days since the one before, so a month with no fill-up has its share. With a monthly fuel budget set for the vehicle (from this chart), a dashed line marks it and the months over it are counted. The budget is kept with the currency it was set in: while the rider is in another it is not shown or compared, and it is there again when they are back
- Distance per month: each tank's distance spread over the days it lasted

Facts:

- Total spent, litres and distance
- Costs other than fuel in the period (Upkeep), and the cost per km all in
- Best and worst tank
- Average distance and days between fill-ups, average fill amount
- Each calendar year side by side, once there are two: distance, fuel cost, and the mileage of the tanks finished that year
- Estimated range on a full tank, and what is left in the tank at a usual refuel (when tank size is set; a line asks for it when it is not)
- When the odometer reaches its next 5,000 km, at the pace of the last five stretches
- About how much CO₂ the fuel produced

Home's figures: mileage and cost per km over the last five stretches, and what fuel costs per month over the past year (beside the budget, when one is set). Under the vehicle's name: when it was last filled. A card under the figures says about when the next fill-up is due (the last one plus the average of the last three gaps, said to be an estimate) and names the station whose tanks ran furthest against the vehicle's average, once two or more stations have three fill-ups each and the best is at least 1% above it.

How these figures are written, where a currency's unit is worth much or its sign is a word:

- An average or an estimate (a month's cost, a year's, what a dearer litre adds to a fill-up) is written to the whole unit, where the small change is noise: "₹1,277". Not where the whole unit says too little. In a currency of three decimals an average under a hundred keeps them, "KWD 1.276" a month (a Kuwaiti dinar is some 270 rupees, and whole dinars read "KWD 1"); from a hundred it is whole again. Under one unit the decimals stay in any currency: "about $0.06 more", not "about $0 more". A budget in a three-decimal currency reads as it was typed.
- A currency an English browser writes as a word ("KWD", "PKR") is a unit in Home's three figures: it stands small behind its number, "0.0026 KWD/km", and wraps out of sight with the other units where a phone has no room for it, so the number is whole at 320 px. In front of its number it took half the line ("KWD 0.…"). The note under a figure is written the same way, "at 0.085 KWD/L". A sign stays where it is: "₹2.59/km".
- A cost per km is written to the currency's smallest unit, and to a tenth of it where a kilometre costs less than ten of that unit: "KWD 0.0026/km" for 2.6 fils, "$0.026/km", "¥5.2/km". To the unit those had one figure ("KWD 0.003/km" for anything from 2.5 to 3.4 fils, "$0.03/km", "¥5/km"), and the chart said "KWD 0.002/km" and "KWD 0.003/km" of points its axis draws at 0.0024 and 0.0028. From ten of the unit on nothing changes, so rupees read as they did ("₹2.59/km"). It is one rule for Home, a fill-up's page, the figure over the chart, what the chart says when pointed at, and "All in, per km". Behind a number of six characters a phone has no room for a currency's code: in dinars Home's figure reads "0.0026" at 320 to 390 px and "0.0026 KWD/km" on a desktop, and the note under it names the currency. Decided on 2026-12-01.
- A sign that has letters beside its symbol only to tell it from another currency's ("US$" for dollars in a browser set to English (UK), "CA$", "CN¥"; "$US" in French) gives up those letters in Home's three figures where a line has no room for them, as a unit does, and the symbol stays with the number: "$0.026" on a phone 390 px wide, "US$0.026" from 407 px, "US$0.026/km" from 477 px (from 768 to 841 px the sidebar and the larger type take that room again, and it reads "US$0.026"). Whole, with a cost per km's tenth of the unit, it read "US$0.0…" at 320, 360 and 390 px. Where there is room the letters stay ("US$13" a month); a month of four figures in Hong Kong dollars, "HK$3,9…" before, reads "$3,998". Two kinds of sign keep every letter. One whose letters are its own: "R$" is the real's sign and "C$" the córdoba's in every language (the browser's narrow sign for a currency says which letters are its own), so a month in reais never reads "$ 1.244"; where a line has no room for "R$ 1.244" the sign goes whole, "1.244" (the long figure, below). And any sign while Home shows a fill-up in another currency: on a Canadian account with a tank paid in US dollars "$0.027" stood over "at $0.89/L" and "1 fill-up in $ is not in the cost figures.", so there the tiles write "CA$0.027" whole, in smaller type where a line has no room for it (below). Where a sign's symbol stands straight behind its number ("0,053 €/km" in German, "0,026 $US/km" in French) the unit after it is a unit like any other: set small, and giving way on a phone, "0,053 €", where the two were one piece and read "0,053 €…". A sign that begins with letters there ("0,026 US$/km" in Spanish, "0,026 CA$/km" in German) is a unit whole, as a currency written as a word is: a phone shows "0,026" and the note under it names the currency, as it did. A screen reader is given the whole figure. Stats and a fill-up's page have room and write it whole. Decided on 2026-12-02; the two kinds that keep their letters came of the review of that change, the same day.
- The note under a figure gives way as its figure does, in any currency. It was one piece unless its currency is a word in front of its number, and a phone 320 px wide read "at HK$23.00…" for a litre at 23 Hong Kong dollars, "at 990 F CFA/…" for francs as French writes them, "of ₩300,00…" for a budget of six figures; the francs' budget, "of 200 000 F C…", was cut up to 393 px. Where its line has no room, what follows the number goes first, the unit and then a currency's word that stands behind its number: "at HK$23.00", "at 990 F CFA", "of 200 000". Then the letters a sign may give up in the figure, "of $10,000" for a budget of HK$10,000, as the figure over it reads "$7,995". A note with no such letters gives up the word it begins with: "₩300,000". Each gives up the least it can, so a note that has room reads as it did, and a number is cut only where it has no room by itself. A screen reader is given the whole note, in one piece, and a copy has it on one line: it is drawn as the figure over it is (the long figure, below), where at first it was a row of parts that a copy had as "at", "HK", "$23.00" and "/L" on four lines (2026-12-03). What a line of a tile has no room for stays under it: in Safari's engine a search of the page for "/km" scrolled the figure's line to it and left the tile reading "/km" where it had read "HK$3.70". A line with a text under it now clips and cannot be scrolled, wherever the browser draws the ellipsis of a line that clips: Safari 16.4 to 16.6 draw none, and there the line hides as it did (2026-12-03). Counted over the app's 152 currencies, at the pump prices and monthly budgets of the countries that pay in them and in those countries' browser languages, a note was cut at 320 px for 71 of 484 pairs of a currency and a language, at 360 px for 38 and at 390 px for 18; now for one at each, the Lebanese pound as French writes it. The unit goes before the letters, as in the figure, and not the letters before the unit ("at $23.00/L"): the note's currency is the latest bill's, and after a fill-up abroad a bare "$" would name another dollar. Decided on 2026-12-02.
- A figure too long for its third of a phone is whole all the same. A month of six figures was cut behind any sign ("₩289,…" for a car in Seoul, from 320 to 430 px), one of four or five behind a wide sign ("R$ 1.2…" in São Paulo up to 375 px, "MOP$2,3…"), and one of seven even bare ("2.172.…" in Jakarta, up to 412 px). Where its line has no room for it, a figure gives up its sign, after the letters a sign may give up: "289,914", "1.215". The sign goes whole or not at all, so the real's "R$" never reads as a dollar's "$", and only while its currency is the only one on the screen, as for the letters. The sign is not gone from the screen: the month's own note has it where the rider keeps a budget ("of ₩300,000"; with none that note says since when), the note under the cost per km has it ("at ₩1,668/L"), and so has every amount in the list below. A number with no room by itself is set in smaller type, a pixel at a time until it is whole, on the line its neighbours stand on: Jakarta's month is in 15 px on a phone 320 px wide, where its neighbours are in 18, and in 19 px at 390, where they are in 22. Never under 12 px, the smallest type on a screen: only a number too long for that still ends in an ellipsis, a month of ten figures at 320 px. A figure that has room reads and is drawn as it was (a rupee account's tiles are the same picture, pixel for pixel), and the page's text is the whole figure whatever a line shows, so a screen reader says the sign and a copy has it. Counted over the 147 of the app's 152 currencies that a country pays in, in those countries' browser languages, for a bike's 30 L a month and a car's 160 L at those countries' pump prices: the month's figure was cut at 320 px for 34 of 484 pairs of a currency and a language, at 360 px for 33 and at 390 px for 31 (42, 41 and 36 in Safari's engine), and the cost per km's for 5 (10 in Safari's); now for none, at any width, in either. Of the 2,904 riders counted, in Chrome's engine 74 read their month without its sign at 320 px, 68 at 360 and 66 at 390 (129, 120 and 105 in Safari's, which writes more currencies with a word in front), and 71 read it in smaller type, none under 13 px. Chosen over smaller type alone (the sign stays; 130 riders read their month small, 24 of them in 13 px or less, and 3 are still cut, in 12 px), over a month written short from a hundred thousand ("₩29만", "2,17 jt": it changes 261 months that had room, and leaves a third of the cut ones cut) and over leaving it; and for the cost per km as for the month, over mending the month alone. Decided on 2026-12-03.
- A chart's axis labels each gridline with the value it stands at. The charts that zoom in on their values (mileage, cost per km, price) put their gridlines on round steps. A price axis is never finer than the currency's smallest unit, so a price that did not move is a level line and not its rounding drawn large; a cost per km axis is never finer than a tenth of it; and neither is finer than the fourth figure of its values (a rupiah price of 10,000 is charted to the ten rupiah). Every axis on the page has one width, the longest label's.
- A chart's title and its figure share one line, and the chart under them does not move when a point is read. Where a phone has no room for both, the title gives up its tail whole and keeps its name: "Fuel cost per month" reads "Fuel cost" beside "KWD 1.276/month" at 320 px, where it read "Fuel cost per mo…". The tail is what follows the first " per ", " by " or bracket; a screen reader still reads the whole title.

Insights, shown as cards on Home when they apply:

- **Mileage is dropping.** When the average of the last three stretches is 10% or more below the average of the stretches before them, say so, say since when, and suggest the usual causes (tyre pressure, air filter, service due, a change of route). The dip is marked on the mileage chart.
- **Mileage recovered** after a dip.
- **One low tank.** When the newest exact tank is 10% or more below the up-to-five before it, and no dip is showing: a rider who fills up rarely would wait months for three low stretches.
- **Fuel got dearer or cheaper** since the last fill-up, and what that adds per month at the rider's usual distance. Said only when the two bills prove it, on Home and in the sentence over Stats' chart of the price alike. A fill-up's price is its amount over its litres, and a pump prints the litres to two decimals, so a small bill fixes its price only roughly: ₹100 for 0.97 L is anything from ₹102.04 to ₹103.63 a litre. A change is half a percent or more that is left after what the figures of both bills allow. Amount over litres alone told a rider who pays ₹100 one day and ₹200 the next, at one price, "Fuel is 1% dearer". A figure of litres is a longer one rounded, or one with its end cut off (a pump can show 0.4899 L as 0.48, and a rider types the pump's 3.18 as 3.1), so the litres are from half of the last decimal under the figure to a whole one over it: 0.97 is 0.965 to 0.98. Taken as rounded only, a cut figure read "Fuel is 2% dearer" at one price. The litres count to the decimal they show, 12.4 as 12.35 to 12.5 and 2 as 1.5 to 3: what is kept is a number, which does not say whether the pump printed 12.40 or the rider typed it short, and the careful reading never takes a rider's own shortening for a change of price. Litres that a read of the bill's photo saw are the pump's own, and a pump prints two decimals at least: they count as 1.895 to 1.91 where a typed 1.9 is 1.85 to 2, and a photographed 2 L is 2.00, for as long as the rider has typed no other figure over them, before saving or afterwards. What it gives up: a small bill cannot show a small change (a rise of 1% between two ₹100 bills is not said, and one of 2% is said about one time in three), and a typed bill whose litres end in a zero, one printed bill in ten, or are a whole number, proves less than it could.
- **Something is due.** The soonest upkeep reminder, from 30 days before its day, and after it until a later entry of the same kind is logged. A reminder by odometer reading is turned into a day at the pace of the last five stretches; with both a day and a reading, the earlier counts.
- **Station comparison** (section 10), by station and by oil company: one station rarely gathers three fill-ups, a company does sooner.

A note on a fill-up ("serviced", "highway trip") shows on the chart, so the rider can see what a change lines up with.

## 10. Location and stations

A station in UnFuel is a real fuel station, the one Google Maps knows, not just a name typed off a bill.

### 10.1 What is stored

- Each fill-up stores where it was captured: latitude, longitude and how accurate the fix was.
- Each fill-up points at a **station**. A station is tied to its Google place, so the same pump is the same station every time, whatever the bill calls it.

### 10.2 Picking the station automatically

When a fill-up is saved, UnFuel tries to name the exact station without asking:

1. **A station the rider has used before**, within about 150 m of this fill-up, is used straight away.
2. Otherwise UnFuel asks Google for fuel stations around the fill-up's location. If there is clearly one (a single station there, or one much nearer than the rest), it is selected. If there are several, the one whose name matches the bill ("HP", "Sri Sai Fuel Station") is selected.
3. With no location but a name and address read from the bill, UnFuel searches Google by that text and selects the result only if it clearly matches.
4. If it cannot tell, the station is left empty and the nearby candidates are offered first in the list.

The rider sees the selected station on the fill-up and can accept it by doing nothing.

### 10.3 The station field

On the fill-up form the station is a search box with a drop-down:

- It shows the detected station, with a cross to clear it.
- Opened, it lists the rider's own stations first (nearest first), then fuel stations near the fill-up.
- Typing searches Google for fuel stations by name, nearest first, as the rider types.
- A station that Google does not have (a small rural pump) can be added by its typed name.
- Results from Google are marked "Google Maps", as Google requires.

Changing a fill-up's station moves only that fill-up. Renaming a station renames it for every fill-up there.

### 10.4 Offline

Finding the station needs a connection. A fill-up saved offline keeps its location, and the station is found once it syncs. Offline, the drop-down still lists the rider's own stations.

### 10.5 What the rider learns

- For each station with three or more fill-ups: visits, average price per litre, and the mileage of the tanks filled there against the rider's overall average ("4% better than your average"). This is a hint, not proof, because tanks mix fuel from different stations; the screen says so.
- **Open in Maps** on a station opens that exact place.
- Stations are private to each account. UnFuel does not compare one rider's station with another's in version 1.
- On a narrow phone these read whole. A station's average price is drawn as Home's figures are (section 9): where the currency is written as a word the number stands first, "0.085 KWD/L", and the code and the unit wrap out of sight where half a 320 px phone has no room for them (in front of its number the code cut the price to "KWD 0.0…"). In the list, the sentence under a station's name ("4% better than your average") takes a second line where one has no room. A station's name and its address are the rider's or Google's words: they stay on one line and are cut where they are long, and the whole name is on the station's page.

### 10.6 Two limits to know

- **Cost.** Google charges per search after a free monthly allowance. With an Indian billing account the allowance is 35,000 nearby searches and 70,000 type-ahead requests a month, far above what this needs; elsewhere it is 5,000 and 10,000. The superadmin dashboard shows the calls made.
- **Google's rules on keeping its data.** Google lets an app keep a place's ID for good, but not its name and address: those may only be held for a short time and fetched again. So UnFuel keeps the place ID permanently, shows Google's name from a copy it refreshes at least every 30 days, and always keeps what the bill itself said as the rider's own record. In practice the rider always sees a name. Decided on 2026-11-27: the refreshed copy.

## 11. Vehicles

The first thing a new account does is add its vehicle: nothing else in the app opens until it has one. The flow is a few short steps under a 3D model that changes with each answer: two- or four-wheeler, shape (scooter, commuter, cruiser, sports, adventure; hatchback, sedan, SUV), name, colour, number plate, then fuel (petrol, diesel, CNG), engine size, tank size and year. Only the first two steps ask for anything; a vehicle left unnamed is called after its shape ("My cruiser"). An account still on the "My vehicle" it used to be handed goes through the same flow, which sets that vehicle up in place.

The steps are the account's, not a device's: every device an account with no vehicle is opened on shows them, and once one of them has added the vehicle the others show the app with it. A device that last heard there was none does not take that for the answer: it waits for the server's, and shows the steps only if there is still none. With no connection it cannot ask, so it shows them on what it kept, and a vehicle added there arrives as the account's second. Steps left open on another device close when the vehicle arrives, since finishing them would write their answers over it. The device that added the vehicle keeps the steps' last screen until the rider leaves it. Until 2026-12-01 a device that had kept "no vehicle" showed the steps again and held them open, and going through them replaced the vehicle's name, shape, colour, plate and details with the steps' own.

A new account's first vehicle ends on one step more: "Which currency do you pay in?". The answer is already there, picked from where the device says it is (the country of its time zone, or of its language when the clock names none), and one tap confirms it; a rider who pays in another changes it there. With nothing to go by (the country pays in a currency UnFuel does not offer, or the device names no country) nothing is chosen, and the vehicle is not added until the rider has picked. Until this, every account started in rupees and nobody was asked, so a rider outside India typed their first bills under ₹, and one in Kuwait could not type a bill at all as printed (1.200 dinars: rupees have two decimals). An account from that time that holds no amount yet (no fill-up, upkeep entry or budget) is asked the same question once, before any other screen, the next time it opens the app on a device that points to another currency than its rupees; a device in India, or one with nothing to go by, changes nothing. An account that holds an amount is never asked: its currency is changed under More. The answer counts once: a second one, from a device that was offline or had not heard, changes nothing. Decided on 2026-12-01, from four choices (ask with nothing chosen; guess and only say so where the first amount is typed; guess and confirm as a step; leave it).

The list of currencies is ISO 4217's, and was checked against ISO's own on 2026-12-01. A currency ISO has withdrawn is never taken out, because amounts already stored are in it and must keep printing. It stays for every account, last in the list, with the year it ended after its name: "BGN · Bulgarian Lev (until 2026)" (Bulgaria took the euro), the Netherlands Antillean guilder (2025) and the Zimbabwean dollar (2024). Where a box is too narrow for the name and the year, the name is cut short and the year is not. The list under More is as wide as its rows need, whatever its box holds: it had the width of the box, and under a short name ("INR · Indian Rupee") it cut 138 of the 152 names, and would have cut a withdrawn row down to its year. Six currencies ISO has in use are not offered: the Caribbean guilder (XCG: Curaçao and Sint Maarten, since 2025), Zimbabwe Gold (ZWG, since 2024), the South Sudanese pound (SSP), the North Korean won (KPW), Venezuela's second code (VED: ISO says VES, which is offered, remains the valid one) and El Salvador's colón (SVC: it pays in US dollars). So a new account in Curaçao, Sint Maarten, Zimbabwe, South Sudan or North Korea is shown no guess and picks from a list without its own (in the first three, the list has the one that ended, marked as such). One in Venezuela is shown no guess either, with VES in the list. A new account in Lesotho is started on the rand, which CLDR names first there; the loti is in the list. Decided on 2026-12-01, from: add the missing ones (all, some, none); start Venezuela on VES and Lesotho on the loti, or leave both; and for the withdrawn ones, leave them as they were, name them and sort them last, or hide them from accounts that hold nothing in them.

With more than one vehicle, the current one's name is a picker: on Home, and at the foot of the sidebar on a wide screen. The choice is kept with the account. A vehicle can be archived (hidden, its fill-ups kept), the only one too: the app then asks for a vehicle and offers the archived ones back. Or it can be deleted for good with its fill-ups; deleting asks for the vehicle's name to be typed first, and offers archiving where that would do.

With more than one vehicle, Home and Stats show the current one, with a switcher at the top. A new fill-up goes to the current vehicle; when a photo's odometer reading fits another vehicle far better, UnFuel asks which one it was.

## 12. UnMoney

A fill-up is also an expense. UnFuel can send it to UnMoney, either one at a time or every time.

- **Connecting.** In More › UnMoney the rider pastes their UnMoney link, a private address that UnMoney gives each account. That is the whole setup.
- **Automatic.** A switch, "Send every fill-up to UnMoney". When it is on, each fill-up is sent as soon as it is complete: amount, date, "Fuel" as the note, and a description such as "9.43 L petrol · My vehicle · HP Koramangala".
- **By hand.** With the switch off, a saved fill-up has a **Send to UnMoney** button.
- A fill-up is sent once. It then shows **Sent to UnMoney**. Editing the amount or date afterwards does not send it again; the rider is told so.
- If UnMoney cannot be reached, UnFuel tries again later and shows "Not sent yet" until it goes through.

The two apps stay separate: UnFuel only knows the link. This needs a matching change in UnMoney (the link, and what it does with an incoming fill-up), which is a separate piece of work in the UnMoney repo.

## 13. Typing it instead

"Type it instead" on the Add screen, and Edit on any fill-up, show the same form: date, odometer, amount, litres, price per litre (fill any two of the last three and the third is worked out), Full tank, station, note, optional photos. The last price per litre is offered as a starting point. A worked-out amount is rounded to the nearest unit its currency has (a whole yen, a dinar's three decimals), so it is always one that can be saved. A worked-out price keeps two decimals, and three in a currency that has three.

A number may be typed with a comma, as a keyboard whose decimal key is a comma types it. One or two digits after a lone comma are decimals everywhere ("12,50"). Before three digits the comma sets off thousands ("1,250" rupees, an odometer's "12,410"), except where there are none to set off: in litres of fuel ("39,604"), after a bare zero ("0,859"), and in an amount or a price of a currency with three decimals, where "101,000" is 101 dinars, as Tunisia writes them. That holds for a thousands comma typed the English way too: "1,250" under dinars is 1.250 dinars, since nothing tells it from "101,000" (decided on 2026-12-01). The Iraqi dinar is not one of those: its three decimals are not in use, and a bill there is "25,000". A comma after thousands set off by points is the decimal mark ("1.250,5"). An amount with more decimals than its currency has is not saved, and the answer says why: "An amount in JPY has no decimals".

## 14. Feature list

| Feature | Area | Priority |
| --- | --- | --- |
| Sign in with Google | account | must |
| Fill-up from photos, read by AI | capture | must |
| Bill, pump display and odometer recognised in any order | capture | must |
| Saved without asking when checks pass; "Needs a look" otherwise | capture | must |
| Fill-up by hand; edit; delete with undo | capture | must |
| Offline capture, automatic upload and reading later | offline | must |
| Whole app readable offline from the last synced data | offline | must |
| Location saved with a fill-up | stations | must |
| Station detected from location and the bill, as a Google Maps place | stations | must |
| Station search drop-down (own stations, nearby, Google search as you type) | stations | must |
| Add a station Google does not have | stations | should |
| Station comparison: price and mileage | stations | should |
| Exact mileage between full tanks | figures | must |
| Estimated mileage for fills by amount | figures | must |
| Cost per km, spend per month | figures | must |
| Missed fill-up switch | figures | must |
| Mileage, cost, price, spend and distance charts | stats | must |
| Mileage dip and recovery insights | stats | must |
| Facts: best and worst tank, averages, month against month | stats | should |
| Range on a full tank, CO₂ | stats | could |
| More than one vehicle | vehicles | must |
| CNG in kg | vehicles | should |
| Send a fill-up to UnMoney with one tap | UnMoney | must |
| Send every fill-up to UnMoney automatically (a setting) | UnMoney | must |
| Public landing page with the features | app | must |
| Superadmin can see the photos of reads that failed or were corrected | admin | must |
| Installable on Android, iPhone and desktop | app | must |
| Light, dark and system theme (UnMoney's look) | app | must |
| No sideways scroll from 320 px to desktop | app | must |
| CSV export | data | should |
| Delete account and all data | data | must |
| Share photos to UnFuel from the gallery (Android) | app | could |
| Superadmin dashboard, one email only | admin | must |
| AI access switch per account, off by default | admin | must |
| AI cost by day, account, feature and model | admin | must |
| Usage, devices, feature adoption, storage, users table with drill-down | admin | must |
| AI read quality: saved untouched, needed a look, corrected, failed | admin | should |
| Photos can be added and kept by every account, AI or not | capture | must |
| Every photo optimised on the device before upload; nothing larger is ever stored | capture | must |
| Date and place taken from the photo itself | capture | must |
| Bill read on the device with no AI: amount, litres, rate, date | capture | must |
| Station name and brand read from the bill on the device with no AI | stations | must |
| Odometer read on the device with no AI, offered only when believable | capture | should |
| Device reading as the fallback when the AI cap is reached | capture | should |

## 15. Later phases

1. **Other costs**: service, insurance, tolls, parking; total cost of ownership.
2. **Reminders** by date or by odometer: service, insurance, pollution certificate.
3. **Units**: miles, gallons, mpg, l/100 km everywhere.
4. **Import** from Fuelio's CSV and other apps.
5. **A map** of the rider's stations; comparing a station across riders.
6. **Background upload** on Android when the app is closed.
7. **GPS trip log** and **nearby fuel prices**: large, and prices need a paid data source.
8. **Electric vehicles**: charging sessions and kWh.

## 16. How we will know it works

- A new user saves their first fill-up within a minute of signing in.
- Eight in ten photo fill-ups are saved without any typing.
- No capture made offline is ever lost: tested on every release.
- A rider who only fills by amount sees a mileage figure after their second fill-up.

## 17. Decisions already made

| Question | Decision |
| --- | --- |
| How much of Fuelio in version 1 | Fuel only; other modules later |
| Mileage for riders who fill by amount | Exact and estimated, chosen per fill-up by the Full tank switch |
| Offline approach | UnSplit's cache and queue, extended to hold photos |
| UnMoney | One-tap hand-off in version 1 |
| Sign-in | Google only |
| Look | UnMoney's theme to start with |
| AI access | Off for every account until the superadmin turns it on; the superadmin always has it |
| Superadmin | One email, `vik.bhat223@gmail.com`; dashboard at least as rich as UnMoney's |
| Accounts without AI | Photos still upload and are kept; the device reads what it can, station name included |
| Photo size | Optimised on the device before upload: smallest file with no visible loss, not pixel-exact |
| Stations | Real Google Maps places, detected automatically where possible, with a search drop-down to change them |
| Google's station name | Place ID kept for good; Google's name held as a copy refreshed at least every 30 days; the bill's own name kept as the rider's record |

## 18. Confirmed assumptions

Confirmed on 2026-11-27. These now stand as decisions alongside section 17.

1. **Save without asking** when the checks pass, with Edit and Undo, instead of a confirm step every time.
2. **"The UI SDK from Vercel"** is taken to mean shadcn/ui with the Geist typeface, which is what UnMoney and UnSplit already use.
3. **Kilometres and litres only** in version 1 (km/l, with l/100 km as a display option); the currency is asked when the first vehicle is added (section 11). A bill in another currency than the account's is not saved unasked: it waits as "Needs a look" in the bill's own currency, for the rider to confirm (decided on 2026-11-30), and that holds for the first bill of a rider who has said which currency they pay in (decided on 2026-12-01). Only an account that was never asked, one from before the question and still on its rupees, takes its currency from its first bill.
4. **Anyone with a Google account can sign up.** AI reading is off until the superadmin turns it on for the account (changed on 2026-11-27; it was on for everyone), and capped at 60 fill-ups a month for accounts that have it.
5. **Photos are kept** with the fill-up so the rider can check a reading later. They are deleted with the fill-up or the account.
6. **Stations are private** to each account, even though each is now tied to a Google place.
7. **Address**: `unfuel.vikrantbhat.com`.

## 19. Open questions

1. Sample photos: to come once the app is built. Until then the AI model is `claude-haiku-5-5`, as UnMoney uses for photos, and the device reader's rules are untested on real bills.

Answered on 2026-11-27:

| Question | Answer |
| --- | --- |
| Share a vehicle between accounts | No |
| UnMoney hand-off automatic | Yes, as a setting (section 12) |
| Public landing page | Yes, with the features (S00) |
| "Ask for photo reading" button | Dropped. It was my addition: a button for accounts without AI to ask the superadmin for it |
| Superadmin sees photos of failed reads | Yes (section 20.4) |
| Station search switched per account | No, on for everyone |

## 20. Superadmin dashboard and AI access

### 20.1 Who can open it

One account: `vik.bhat223@gmail.com`, the same address UnMoney's dashboard uses. It lives at `/admin` and is linked from More for that account only. Everyone else is sent back to Home before the page's code is even downloaded, and the server refuses every dashboard request from any other account.

### 20.2 AI access

- Photo reading is **off for every account** until the superadmin turns it on. The superadmin always has it.
- The dashboard lists every account with a switch, and can turn several on or off at once.
- **An account without it** still gets the whole app, photos included: Add fill-up takes photos the same way, they are stored with the fill-up, and the phone tries to read them itself (section 21). What it finds is filled into the form for the rider to check; the rest is typed. A line on the Add screen says AI reading is not on for this account.
- **When it is turned on**, the next photos are read. Photos already attached to earlier fill-ups can be read one at a time with a Read photos button on the fill-up.
- **When it is turned off**, nothing is lost: fill-ups stay, and reads in progress finish.
- The monthly cap of 60 reads applies to every account that has it. Hitting it falls back to typing.

### 20.3 What it shows

The same seven tabs as UnMoney's dashboard, with the same filters kept in the address (period of 7 days, 30 days, 90 days or a year; one account; platform; installed or browser; include yourself).

| Tab | What is on it |
| --- | --- |
| Overview | Tiles with change against the period before: active users, opens, minutes in app, fill-ups added, sign-ups, total users, AI cost. One chart over time with a metric picker. A Health card of things worth a look. Retention by sign-up week. |
| AI | Access switches. Reads that went wrong, with their photos. Cost per day, by feature, by account and by model. Tokens in and out. Average cost and tokens per read. Spend so far this month and where it is heading. Accounts near or at the monthly cap. **Read quality** (below). |
| Usage | When people open the app (weekday by hour), when fill-ups get logged, session length, screens visited. |
| Devices | Platforms, installed or browser, phone or desktop, browsers, app versions still in use and how many are behind. |
| Features | Who uses what: photo reading, typing only, more than one vehicle, stations, location allowed or refused, full-tank riders against amount riders, UnMoney hand-off, export, notes. How fill-ups come in. Vehicles by type and fuel. Currency, theme and unit choices. |
| Data | Bandwidth per day, storage by account, storage by table, photo storage and how much optimising saved. Google Places calls per day by type and by account, against the free monthly allowance. Offline: captures queued with no signal, how long they waited, any that could not sync. |
| Users | Sortable table: name, email, joined, last seen, opens, time in app, fill-ups, vehicles, AI on or off, AI cost, storage, app version. Tap one for a panel with their own tiles, minutes per day, devices, AI reads and cost, what they keep, latest sessions. Leaderboards. |

**Read quality** is what this dashboard adds over UnMoney's, because photo reading is the product:

- Of all reads: saved without any typing, needed a look, unreadable, failed after retries
- Which check fails most (amounts disagree, odometer went backwards, no date, and so on)
- Which fields riders correct after a read, and how often (amount, litres, odometer, date, station)
- Photos per read, and how many were a bill, a pump display or an odometer
- Time from upload to result, typical and slowest
- Retries, refusals, reads stopped by the cap
- All of it per model, so a change of model shows up as a before and after

This is also how the target in section 16 (eight in ten photo fill-ups saved without typing) is measured.

### 20.4 What it shows of a rider's own data

Counts and sizes, with one exception. The dashboard shows who the accounts are (name, email, picture) and how they use the app, not what is in their log: no amounts, odometer readings, station names, locations or notes.

**The exception: reads that went wrong.** For a photo read that needed a look, was unreadable, failed, or was corrected by the rider afterwards, the superadmin can open the read and see its photos, what the AI read, which check failed and what the rider changed. This is how wrong reads get fixed. The privacy page says so.

## 21. Photos without AI

Adding photos works for every account. What differs is who reads them.

| | With AI | Without AI |
| --- | --- | --- |
| Photos uploaded and kept with the fill-up | yes | yes |
| Who reads them | Claude, on the server | the rider's own phone or computer |
| Works with no signal | reading waits for a connection | reads straight away, once the reader has been downloaded |
| Saved without asking | when the checks pass | never: the form opens filled in, for the rider to check |
| What to expect | most fields, most of the time | the bill's numbers often; the station's name often on a clear print; the odometer sometimes |

### 21.1 What the device tries

1. **The photo's own details.** When and where it was taken, when the camera recorded that. This needs no reading at all and gives the date and the station's location.
2. **The bill's text.** The device reads the printed text and looks for the amount, the litres, the price per litre and the date by their labels. It uses the same check as the AI path: amount, litres and rate must agree. Numbers that agree are filled in. Numbers that do not are left blank, because a wrong number filled in quietly is worse than an empty field.
3. **The odometer.** The device looks for one long number. It is offered only when it is higher than the last reading and by a believable distance. Digital dashboards and photos with glare often defeat this; then the rider types it.

4. **The station's name.** Fuel bills print the station at the top: the oil company, then the dealer's name, then the address. The device takes the brand from a list of known companies (Indian Oil, Bharat Petroleum, HP, Shell, Nayara, Jio-bp and so on) and the name from the first clearly read line of the header that is not a brand, a title such as "Tax invoice", or a phone or tax number. It is offered as "HP · Sri Sai Fuel Station" for the rider to check or fix.

The name read from the bill is used to pick the right station among those Google finds nearby (section 10.2), and as the station's name when Google has no match. When the photo's location matches a station the rider already has, that station is used and the header is not needed.

A photo with no amount on it is tried as an odometer, so the rider does not have to say which photo is which.

### 21.2 What the rider sees

- The form opens with whatever was found. Each field the device filled is marked "from photo, check it".
- If nothing was found, the form is empty, the photos sit at the top to read from, and a line says so. Nothing is blocked.
- The fill-up is saved only when the rider taps Save.

### 21.3 Where else it is used

The same device reading is the fallback whenever AI will not read a photo: the monthly cap is reached, or the read failed after its retries. A "Try reading on this device" button on such a fill-up fills the form the same way.

### 21.4 Limits to be clear about

- The reader is a download of a few megabytes the first time a photo is added, then kept on the device. The very first use therefore needs a connection.
- It reads printed English text and digits. It cannot tell a trip meter from the odometer except by size.
- A station's name is a best guess from the top of the bill. A faded or crumpled header gives a wrong or empty name more often than a wrong number, since there is no sum to check a name against. The rider can rename a station at any time, and a rename applies to every fill-up there.
- Hand-written bills are not read.
- The photo is read on the device and is not sent to anyone to be read. It is still uploaded to be stored with the fill-up.

## 22. Photo size

Every photo, on every path (AI, device reading, or simply attached to a typed fill-up), is optimised on the rider's device before it is uploaded. The original never leaves the phone.

- **Resized** so its longest side is 1,568 pixels. A phone photo is about 4,000 pixels wide; a bill or an odometer stays fully readable at this size, and it is the size the AI reads at.
- **Re-encoded once** as WebP (JPEG on browsers that cannot write WebP), at a quality where the result cannot be told from the original by eye.
- **Stripped** of the camera's hidden details (location, device model) after the date and place have been read from them, so they are not stored twice or leaked with the file.
- **Never made worse to no purpose**: if the optimised copy is not smaller than the original, the original is used as it is.
- **Never compressed a second time**: the server stores exactly the bytes it receives.

A typical 3 to 5 MB phone photo should come out at roughly 150 to 400 KB. That is an estimate to confirm on the sample photos.

**On "lossless".** A strictly lossless copy of a camera photo (every pixel identical) is several times *larger* than the phone's own file, not smaller, so it cannot also be the smallest. What is specified here is the smallest file with no visible loss: all the saving comes from dropping pixels beyond what reading needs and from a better format. Decided on 2026-11-27: no visible loss, and pixel-exact originals are not kept.

The server refuses anything that is not an image or is over 2 MB, so a photo that skipped this step cannot be stored. Reading on the device (section 21) uses the original, before it is optimised, since it is already on the phone.
