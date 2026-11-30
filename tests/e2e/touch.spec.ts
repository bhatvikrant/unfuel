import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test.use({ hasTouch: true });

test("on a touch screen a tap outside an open menu only closes it: what is under the finger is not pressed", async ({ page }) => {
  await signUp(page);
  // a second vehicle turns the name on Home into a menu
  await page.goto("/vehicles/new");
  await page.getByRole("button", { name: /Four-wheeler/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.goto("/");

  // measured before the menu opens: an open menu hides the rest of the page from role lookups
  const tab = (await page.getByRole("link", { name: "History" }).boundingBox())!;
  const tapHistory = () => page.touchscreen.tap(tab.x + tab.width / 2, tab.y + tab.height / 2);
  await page.getByRole("button", { name: "My hatchback" }).tap();
  await expect(page.getByRole("menu")).toBeVisible();

  await tapHistory();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page).toHaveURL("/");
  // the tap after it is an ordinary one
  await tapHistory();
  await expect(page).toHaveURL("/history");
});
