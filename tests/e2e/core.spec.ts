import { expect, test, type Locator } from "@playwright/test";
import { addTyped, PNG, signUp } from "./helpers";

test("two fill-ups give a mileage and a cost per km; a fill-up can be edited, deleted and brought back", async ({ page }) => {
  await signUp(page);
  await expect(page.getByText("Add your first fill-up")).toBeVisible();

  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await expect(page.getByText("One more fill-up with an odometer reading")).toBeVisible();
  await addTyped(page, { date: "2026-01-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  // 410 km on the 9.43 L of the fill-up before: an estimate, since neither was a full tank
  await expect(page.getByText("≈ 43.5 km/l").first()).toBeVisible();
  await expect(page.getByText("₹2.44/km").first()).toBeVisible();

  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "January 2026" })).toBeVisible();
  await page.getByRole("link", { name: /10 Jan/ }).click();
  await expect(page.getByText("410 km on 9.43 L")).toBeVisible();
  // the price per litre follows the other two numbers
  await page.getByLabel("Amount paid").fill("950");
  await expect(page.getByLabel("Price per L")).toHaveValue("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("link", { name: /10 Jan/ })).toContainText("₹950");

  await page.getByRole("link", { name: /10 Jan/ }).click();
  await page.getByRole("button", { name: "Delete fill-up" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("link", { name: /10 Jan/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("link", { name: /10 Jan/ })).toBeVisible();
});

test("an odometer that goes backwards is refused with the reason", async ({ page }) => {
  await signUp(page);
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill("2026-01-10");
  await page.getByLabel("Amount paid").fill("500");
  await page.getByLabel("Fuel in L").fill("5");
  await page.getByLabel("Odometer in km").fill("11000");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page.getByText("The odometer was already at 12000 km")).toBeVisible();
  await expect(page).toHaveURL("/add");
});

test("a save that is refused gives keyboard focus back to the button that was pressed: Add, a fill-up, an Upkeep entry and a vehicle", async ({ page }) => {
  // the save named by `hold` waits on the socket, as a slow connection would hold it, until `land` sends it on: as it is, or with arguments the server refuses
  let hold = "";
  let land = (_garbled = false) => {};
  await page.routeWebSocket(/\/sync$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((frame) => {
      const m = hold && typeof frame === "string" && frame.includes('"Mutation"') ? JSON.parse(frame) : null;
      if (m?.udfPath !== hold) return server.send(frame);
      hold = "";
      land = (garbled = false) => server.send(garbled ? JSON.stringify({ ...m, args: [{}] }) : frame);
    });
    server.onMessage((frame) => ws.send(frame));
  });
  await signUp(page);
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addTyped(page, { date: "2026-01-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  /**
   * Enter on the button. Its save waits on the socket until the button has been drawn disabled, which is when the
   * browser takes focus off it. Then the answer, a refusal: the app says why, and focus is on the button again.
   */
  const refused = async (button: Locator, path: string, why: string, garbled = false) => {
    hold = path;
    await button.press("Enter");
    await expect.poll(() => hold).toBe("");
    await expect(button).toBeDisabled();
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    land(garbled);
    await expect(page.getByText(why)).toBeVisible();
    await expect(button).toBeFocused();
  };
  const submit = page.locator('form button[type="submit"]');

  // Add, and then a fill-up's own page: an odometer that goes backwards
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill("2026-01-20");
  await page.getByLabel("Amount paid").fill("500");
  await page.getByLabel("Fuel in L").fill("5");
  await page.getByLabel("Odometer in km").fill("11000");
  await refused(submit, "fillUps:createManual", "The odometer was already at 12410 km");
  await page.goto("/history");
  await page.getByRole("link", { name: /10 Jan/ }).click();
  await page.getByLabel("Odometer in km").fill("11000");
  await refused(submit, "fillUps:update", "The odometer was already at 12000 km");

  // an Upkeep entry and a vehicle: the server has no reason to refuse these, so each is sent on with arguments it refuses
  await page.goto("/upkeep");
  await page.locator("header").getByRole("button", { name: "Add entry" }).click();
  await refused(submit, "upkeep:create", "Something went wrong", true);
  await page.goto("/vehicles");
  await page.getByRole("button", { name: "More for My bike" }).click();
  await page.getByRole("menuitem", { name: "Change" }).click();
  await refused(page.getByRole("button", { name: "Save", exact: true }), "vehicles:update", "Something went wrong", true);
});

test("a photo added with a typed fill-up is kept and shown; AI is off for a new account", async ({ page }) => {
  await signUp(page);
  await page.goto("/add");
  await expect(page.getByText("AI reading is not on for this account")).toBeVisible();
  await addTyped(page, { date: "2026-01-01", amount: "800", fuel: "7.6", photo: true });
  await page.getByRole("link", { name: /1 Jan/ }).first().click();
  await expect(page.getByRole("button", { name: "Photo 1, open full size" })).toBeVisible();
});

test("signed out, every address leads to the landing page; the dashboard is closed to everyone else", async ({ page }) => {
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "Know what your vehicle really costs to run." })).toBeVisible();
  await expect(page).toHaveURL("/");
  await signUp(page);
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
  await page.goto("/more");
  await expect(page.getByText("Superadmin")).toHaveCount(0);
});

test("with two vehicles the name on Home picks between them; a vehicle can be deleted", async ({ page }) => {
  await signUp(page);
  await page.goto("/vehicles/new");
  await page.getByRole("button", { name: /Four-wheeler/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Done" }).click();

  // the vehicle just added is the current one, and its name opens the picker
  await page.goto("/");
  await page.getByRole("button", { name: "My hatchback" }).click();
  await page.getByRole("menuitemradio", { name: "My bike" }).click();
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  // the choice is kept with the account
  await page.reload();
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();

  await page.goto("/vehicles");
  await page.getByRole("button", { name: "More for My hatchback" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  // deleting is held back until the vehicle's name has been typed
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
  await page.getByRole("textbox", { name: /Type My hatchback/ }).fill("my hatchback");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("My hatchback")).toHaveCount(0);
  // one vehicle left: its name is just a name again
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My bike" })).toHaveCount(0);

  // the only vehicle can be archived too: the app then asks for one, and offers this one back
  await page.goto("/vehicles");
  await page.getByRole("button", { name: "More for My bike" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await page.getByRole("button", { name: "My bike" }).click();
  await expect(page.getByRole("button", { name: "More for My bike" })).toBeVisible();
});

test("a dialog that closes gives keyboard focus back to what opened it, or to the row beside it once that one is deleted", async ({ page }) => {
  await signUp(page);
  const dialog = page.getByRole("dialog");
  // opened by keyboard; closed by `leave`
  const through = async (opener: Locator, leave: () => Promise<void>) => {
    await opener.press("Enter");
    await expect(dialog).toBeVisible();
    await leave();
  };
  const escape = () => page.keyboard.press("Escape");
  const name = (text: string) => async () => {
    await dialog.getByLabel("Name", { exact: true }).fill(text);
    await page.keyboard.press("Enter");
  };

  await page.goto("/upkeep");
  const add = page.locator("header").getByRole("button", { name: "Add entry" });
  const row = (text: string) => page.locator("section", { has: page.getByRole("heading", { name: "Log" }) }).getByRole("button", { name: text });
  await through(add, escape);
  await expect(add).toBeFocused();
  await through(add, name("Chain"));
  await expect(add).toBeFocused();
  await through(add, name("Tyre"));
  await through(row("Tyre"), escape);
  await expect(row("Tyre")).toBeFocused();
  await through(row("Tyre"), name("Rear tyre"));
  await expect(row("Rear tyre")).toBeFocused();
  await through(row("Rear tyre"), async () => {
    await dialog.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  });
  await expect(row("Chain")).toBeFocused();

  // the budget on Stats: its button reads "Change" once there is one
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addTyped(page, { date: "2026-01-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  await page.goto("/stats");
  await page.getByRole("radio", { name: "All" }).click();
  const budget = page.getByRole("button", { name: "Set a monthly budget" });
  await through(budget, escape);
  await expect(budget).toBeFocused();
  await through(budget, async () => {
    await dialog.getByRole("textbox").fill("600");
    await page.keyboard.press("Enter");
  });
  await expect(page.getByRole("button", { name: "Change" })).toBeFocused();
});

test("an Upkeep entry's dialog closes when the entry is deleted from elsewhere: by a delete that was still on its way when the dialog was opened, or on another device", async ({ page, browser, baseURL }) => {
  // this page's delete waits on the socket, as a slow connection would hold it, until `land` lets it through
  const sent: string[] = [];
  let land = () => {};
  await page.routeWebSocket(/\/sync$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((frame) => {
      const path: unknown = typeof frame === "string" && frame.includes('"Mutation"') ? JSON.parse(frame).udfPath : null;
      if (path !== "upkeep:remove") return server.send(frame);
      sent.push(path);
      land = () => server.send(frame);
    });
    server.onMessage((frame) => ws.send(frame));
  });
  const email = await signUp(page);
  const dialog = page.getByRole("dialog");
  const confirm = page.getByRole("alertdialog");
  const add = page.locator("header").getByRole("button", { name: "Add entry" });
  const row = (text: string) => page.locator("section", { has: page.getByRole("heading", { name: "Log" }) }).getByRole("button", { name: text });
  await page.goto("/upkeep");
  for (const name of ["Chain", "Tyre"]) {
    await add.click();
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await page.keyboard.press("Enter");
    await expect(row(name)).toBeVisible();
  }

  // Chain's delete is on its way; its dialog is closed, Upkeep left and opened again, and Chain opened there
  await row("Chain").click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => sent).toEqual(["upkeep:remove"]);
  // once the question has gone: while it fades out, Escape is still its own
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Back" }).click();
  await page.locator("main").getByRole("link", { name: /Upkeep/ }).click();
  await row("Chain").press("Enter");
  await expect(dialog).toBeVisible();
  land();
  // landed: the entry leaves the log, and the dialog open on it goes too. It would show an entry that is not there, and its buttons would answer "Not found"
  await expect(dialog).toHaveCount(0);
  await expect(row("Tyre")).toBeFocused();

  // Tyre is deleted on another device of the same account, while its dialog is open here with "Delete this entry?" up
  const other = await browser.newPage({ baseURL });
  await other.goto("/");
  await other.waitForFunction(() => typeof window.__e2eSignIn === "function");
  await other.evaluate((e) => window.__e2eSignIn!({ email: e, password: "e2e-password-1", flow: "signIn" }), email);
  await expect(other.getByRole("heading", { name: "My bike" })).toBeVisible();
  await other.goto("/upkeep");
  await row("Tyre").press("Enter");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(confirm).toBeVisible();
  await other.getByRole("button", { name: /Tyre/ }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await other.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  // heard here: the log behind is empty. The dialog waits under its question, which would otherwise be left over nothing
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
  await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(1);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  // answered: the dialog goes, and with no row left to take focus it goes to the + in the header
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(sent).toEqual(["upkeep:remove"]);
  await other.close();
});

test("the photo viewer, the station drawer, Rename station and the confirm give keyboard focus back to what opened them, or to the page shown once that is gone; the drawer takes it when a key opens it", async ({ page }) => {
  await signUp(page);
  const dialog = page.getByRole("dialog");
  const confirm = page.getByRole("alertdialog");

  // the photo viewer and the station drawer, on a fill-up being added
  await page.goto("/add");
  await page.getByTestId("gallery-input").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
  const photo = page.getByRole("button", { name: "Photo 1, open full size" });
  await photo.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(photo).toBeFocused();
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill("2026-01-01");
  await page.getByLabel("Amount paid").fill("1000");
  await page.getByLabel("Fuel in L").fill("9.43");
  // by keyboard all the way: Enter opens the drawer with focus in its search box, and Enter picks
  await page.getByRole("button", { name: "Choose the fuel station" }).press("Enter");
  await expect(page.getByRole("combobox", { name: "Fuel station" })).toBeFocused();
  await page.keyboard.type("Corner Pump");
  await expect(page.getByRole("option", { name: "Use “Corner Pump”" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Corner Pump" })).toBeFocused();
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");

  // a vehicle's menu: the item that asked is gone with its menu, so the menu's button stands in for it
  await page.goto("/vehicles");
  const more = page.getByRole("button", { name: "More for My bike" });
  await more.press("Enter");
  await page.getByRole("menuitem", { name: "Delete…" }).press("Enter");
  await confirm.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(more).toBeFocused();

  // Rename station and the confirm, on the station's page
  await page.goto("/stations");
  await page.getByRole("link", { name: /Corner Pump/ }).click();
  const rename = page.getByRole("button", { name: "Rename station" });
  const del = page.getByRole("button", { name: "Delete station" });
  await rename.press("Enter");
  await dialog.getByLabel("Station name").fill("Corner");
  await page.keyboard.press("Enter");
  await expect(rename).toBeFocused();
  await del.press("Enter");
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(del).toBeFocused();
  // deleted: its page is left with the button that asked, and focus is on the content of the page shown
  await del.press("Enter");
  await confirm.getByRole("button", { name: "Delete" }).press("Enter");
  await expect(page).toHaveURL("/stations");
  await expect(page.locator("main")).toBeFocused();
});

test("Delete station and Delete account do nothing when pressed again while their delete is still on its way to the server", async ({ page }) => {
  // the two deletes wait on the socket, as a slow connection would hold them, until `land` lets the one held through
  const sent: string[] = [];
  let land = () => {};
  await page.routeWebSocket(/\/sync$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((frame) => {
      const path: unknown = typeof frame === "string" && frame.includes('"Mutation"') ? JSON.parse(frame).udfPath : null;
      if (path !== "stations:remove" && path !== "account:remove") return server.send(frame);
      sent.push(path);
      land = () => server.send(frame);
    });
    server.onMessage((frame) => ws.send(frame));
  });
  await signUp(page);
  const confirm = page.getByRole("alertdialog");
  /** Confirmed by keyboard. Then, with its request held and focus back on the button: Enter again, and a click. */
  const twice = async (button: Locator, action: string) => {
    const before = sent.length;
    await button.press("Enter");
    await confirm.getByRole("button", { name: action }).press("Enter");
    await expect.poll(() => sent.length).toBe(before + 1);
    await expect(button).toBeFocused();
    const box = (await button.boundingBox())!;
    await page.keyboard.press("Enter");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    land();
  };

  // a station, from a fill-up that names it
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill("2026-01-01");
  await page.getByLabel("Amount paid").fill("1000");
  await page.getByLabel("Fuel in L").fill("9.43");
  await page.getByRole("button", { name: "Choose the fuel station" }).click();
  await page.getByRole("combobox", { name: "Fuel station" }).fill("Corner Pump");
  await page.getByRole("option", { name: "Use “Corner Pump”" }).click();
  await expect(page.getByRole("button", { name: "Corner Pump" })).toBeVisible();
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/stations");
  await page.getByRole("link", { name: /Corner Pump/ }).click();
  await twice(page.getByRole("button", { name: "Delete station" }), "Delete");
  // asked a second time, its confirm would still be open, over the page shown once the first has landed
  await expect(page).toHaveURL("/stations");
  await expect(confirm).toHaveCount(0);

  await page.goto("/more");
  const account = page.getByRole("button", { name: "Delete", exact: true });
  await twice(account, "Delete everything");
  await expect(account).toHaveCount(0);
  await expect(confirm).toHaveCount(0);
  expect(sent).toEqual(["stations:remove", "account:remove"]);
});

test("Delete fill-up does nothing when pressed again while this device is still keeping the delete", async ({ page }) => {
  // as iOS does to a connection it lost in the background (src/offline/db.ts): with `hang` set, the next write to the outbox never completes, and the app gives it up after 2.5 s
  await page.addInitScript(() => {
    const real = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, stores: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
      if (!sessionStorage.getItem("hang") || mode !== "readwrite" || ![stores].flat().includes("outbox")) return real.call(this, stores, mode, options);
      sessionStorage.removeItem("hang");
      return { objectStore: () => ({ put: () => ({}) }) } as unknown as IDBTransaction;
    };
  });
  const sent: string[] = [];
  page.on("websocket", (ws) => ws.on("framesent", ({ payload }) => { if (typeof payload === "string" && payload.includes('"fillUps:remove"')) sent.push(payload); }));
  await signUp(page);
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43" });
  await page.goto("/history");
  await page.getByRole("link", { name: /1 Jan/ }).click();
  const del = page.getByRole("button", { name: "Delete fill-up" });
  const confirm = page.getByRole("alertdialog");
  const box = (await del.boundingBox())!;
  await page.evaluate(() => sessionStorage.setItem("hang", "1"));
  await del.press("Enter");
  await confirm.getByRole("button", { name: "Delete" }).press("Enter");
  // the confirm has gone, and the button is still there with focus back on it: Enter again, and a click
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press("Enter");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // asked a second time, its confirm would still be open once the delete is through
  await expect(page).toHaveURL("/history");
  await expect(confirm).toHaveCount(0);
  await expect(page.getByText("Fill-up deleted")).toHaveCount(1);
  expect(sent).toHaveLength(1);
});

test("a delete that lands after its page was left moves the rider nowhere, and a station opened again while its delete is on its way does not ask again", async ({ page }) => {
  // the two deletes wait on the socket, as a slow connection would hold them, until `land` lets the one held through
  const sent: string[] = [];
  let land = () => {};
  await page.routeWebSocket(/\/sync$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((frame) => {
      const path: unknown = typeof frame === "string" && frame.includes('"Mutation"') ? JSON.parse(frame).udfPath : null;
      if (path !== "stations:remove" && path !== "fillUps:remove") return server.send(frame);
      sent.push(path);
      land = () => server.send(frame);
    });
    server.onMessage((frame) => ws.send(frame));
  });
  await signUp(page);
  const confirm = page.getByRole("alertdialog");
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  const back = page.getByRole("button", { name: "Back" });

  // a station, from a fill-up that names it
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill("2026-01-01");
  await page.getByLabel("Amount paid").fill("1000");
  await page.getByLabel("Fuel in L").fill("9.43");
  await page.getByRole("button", { name: "Choose the fuel station" }).click();
  await page.getByRole("combobox", { name: "Fuel station" }).fill("Corner Pump");
  await page.getByRole("option", { name: "Use “Corner Pump”" }).click();
  await expect(page.getByRole("button", { name: "Corner Pump" })).toBeVisible();
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");

  // the station's delete is on its way; its page is left and opened again, and Delete station pressed there
  await page.goto("/stations");
  await page.getByRole("link", { name: /Corner Pump/ }).click();
  await page.getByRole("button", { name: "Delete station" }).click();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => sent).toEqual(["stations:remove"]);
  await back.click();
  await page.getByRole("link", { name: /Corner Pump/ }).click();
  await page.getByRole("button", { name: "Delete station" }).click();
  land();
  // landed: the page opened again has no station left to show. Asked a second time, its confirm would be open over it
  await expect(page.getByText("This station is not here")).toBeVisible();
  await expect(confirm).toHaveCount(0);
  // and the answer took the rider nowhere: Back from here is still Stations
  await back.click();
  await expect(page).toHaveURL("/stations");
  await expect(page.getByText("No stations yet")).toBeVisible();

  // the fill-up's delete is on its way; the rider goes back to History and on to Home
  await tabs.getByRole("link", { name: "History" }).click();
  await page.getByRole("link", { name: /1 Jan/ }).click();
  await page.getByRole("button", { name: "Delete fill-up" }).click();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => sent).toEqual(["stations:remove", "fillUps:remove"]);
  await back.click();
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL("/");
  land();
  // it is said where the rider is, and can be taken back from there
  await expect(page.getByText("Fill-up deleted")).toBeVisible();
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Undo" }).click();
  await tabs.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("link", { name: /1 Jan/ })).toBeVisible();
});

test("a style chosen on the Style page shows at once, is kept after a reload, and is gone after signing out", async ({ page }) => {
  await signUp(page);
  const html = page.locator("html");
  const look = () => page.evaluate(() => ({ ...document.documentElement.dataset, primary: document.documentElement.style.getPropertyValue("--primary") }));
  await page.goto("/more");
  await page.getByRole("link", { name: /^Style/ }).click();
  await expect(page).toHaveURL("/more/style");
  expect(await look()).toMatchObject({ pattern: "none", corners: "soft", primary: "" });

  await page.getByRole("radiogroup", { name: "Accent colour" }).getByRole("radio", { name: "Sky" }).click();
  await page.getByRole("radiogroup", { name: "Background" }).getByRole("radio", { name: "Sage" }).click();
  await page.getByRole("radiogroup", { name: "Pattern" }).getByRole("radio", { name: "Dots" }).click();
  await page.getByRole("combobox", { name: "Corners" }).click();
  await page.getByRole("option", { name: "Round" }).click();
  await page.getByRole("combobox", { name: "Mode" }).click();
  await page.getByRole("option", { name: "Dark" }).click();
  await page.getByRole("switch", { name: "True black" }).click();
  await expect(html).toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-black", "");
  expect(await look()).toMatchObject({ tint: "", pattern: "dots", corners: "round", primary: "oklch(0.64 0.19 255)" });
  await expect(page.getByRole("radio", { name: "Sky" })).toBeChecked();

  // kept with the account: the same after a reload, on another screen
  await page.goto("/stats");
  await expect(html).toHaveAttribute("data-pattern", "dots");
  expect(await look()).toMatchObject({ tint: "", black: "", corners: "round", primary: "oklch(0.64 0.19 255)" });

  // Light has no dark page for True black to change, so the switch goes
  await page.goto("/more/style");
  await page.getByRole("combobox", { name: "Mode" }).click();
  await page.getByRole("option", { name: "Light" }).click();
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("switch", { name: "True black" })).toHaveCount(0);

  // signed out, the landing page is in the stock look
  await page.goto("/more");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "What you get" })).toBeVisible();
  expect(await look()).toMatchObject({ pattern: "none", corners: "soft", primary: "" });
  await expect(html).not.toHaveAttribute("data-tint");
});
