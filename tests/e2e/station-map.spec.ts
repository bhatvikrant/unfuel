/**
 * The stations on a map (src/components/StationsMapView.tsx). The map's own pictures come from tiles.openfreemap.org, stood in
 * for here by an empty style, so the test needs no network and asks nothing of that service.
 */
import { expect, test } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

test("a station with a location is a pin that opens it, and a map that cannot load says so and can be tried again", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  let up = false;
  await context.route("https://tiles.openfreemap.org/**", (r) => (up ? r.fulfill({ json: { version: 8, sources: {}, layers: [] } }) : r.abort()));
  await signUp(page);

  // one added with no photo has no location: it is in the list, and there is no map to offer yet
  await addTyped(page, { date: today, amount: "500", fuel: "4.8", station: "Corner Pump" });
  await page.goto("/stations");
  await expect(page.getByRole("link", { name: /Corner Pump/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Show on a map" })).toHaveCount(0);

  await context.setGeolocation({ latitude: 12.9352, longitude: 77.6245 });
  await addTyped(page, { date: today, amount: "1000", fuel: "9.43", station: "Ring Road", photo: true });
  await page.goto("/stations");
  await page.getByRole("link", { name: "Show on a map" }).click();
  await expect(page.getByText("The map could not be loaded")).toBeVisible();

  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  const pin = page.getByRole("link", { name: "Ring Road, 1 visit, ₹106.04/L on average" });
  await expect(pin).toHaveText("₹106.04");
  await expect(page.getByText("1 station has no location yet.")).toBeVisible();
  await pin.click();
  await expect(page.getByRole("heading", { name: "Ring Road" })).toBeVisible();
});
