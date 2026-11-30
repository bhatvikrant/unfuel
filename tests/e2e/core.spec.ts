import { expect, test } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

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

test("Privacy opens at its top from the landing page and from More, each scrolled down, and Back returns them to where they were left", async ({ page }) => {
  const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
  const privacy = page.getByRole("heading", { name: "Privacy" });

  // signed out: the link at the foot of the landing page
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).scrollIntoViewIfNeeded();
  const foot = await scrolled();
  expect(foot).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(privacy).toBeVisible();
  expect(await scrolled()).toBe(0);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "What you get" })).toBeVisible();
  await expect.poll(scrolled).toBe(foot);

  // signed in: the row among the last on More, a page inside the shell while Privacy is outside it
  await signUp(page);
  await page.getByRole("navigation", { name: "Tabs" }).getByRole("link", { name: "More" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).scrollIntoViewIfNeeded();
  const left = await scrolled();
  expect(left).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(privacy).toBeVisible();
  expect(await scrolled()).toBe(0);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "More" })).toBeVisible();
  await expect.poll(scrolled).toBe(left);
});
