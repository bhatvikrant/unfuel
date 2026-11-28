import { expect, test } from "vitest";
import { cleanPlate, hasVehicle } from "@convex/lib/vehicles";

test("an account has a vehicle only once a live one has been set up", () => {
  expect(hasVehicle([])).toBe(false);
  // the "My vehicle" an account used to be handed, or one a fill-up made for itself
  expect(hasVehicle([{}])).toBe(false);
  expect(hasVehicle([{ body: "cruiser", deletedAt: 1 }, {}])).toBe(false);
  expect(hasVehicle([{}, { body: "sedan" }])).toBe(true);
});

test("a plate is kept in capitals, without stray characters or spaces", () => {
  expect(cleanPlate("  mh 12   ab-1234! ")).toBe("MH 12 AB-1234");
  expect(cleanPlate("KA 01 MJ 12345678")).toBe("KA 01 MJ 12345");
});
