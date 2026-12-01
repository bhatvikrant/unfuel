import { expect, test } from "vitest";
import { DOC_OUTPUT_SCHEMA, isPdf, validateDoc } from "@convex/lib/vehicleRead";

test("a registration certificate fills in what the form would accept", () => {
  expect(validateDoc({ name: "  Royal Enfield   Meteor 350 ", plate: "mh-12 ab 1234", fuel: "petrol", engineCc: 349.34, year: 2023, colour: "blue", body: "cruiser" }, 2027)).toEqual({
    name: "Royal Enfield Meteor 350", plate: "MH-12 AB 1234", fuelType: "petrol", engineCc: 349, year: 2023, color: "#1f4e8c", body: "cruiser",
  });
});

test("what is missing or cannot be right is left for the rider", () => {
  expect(validateDoc({ name: null, plate: "—", fuel: "electric", engineCc: 0, year: 2028, colour: "teal", body: "truck" }, 2027)).toEqual({});
  expect(validateDoc({ year: 1899, engineCc: 20_001, plate: "AB" }, 2027)).toEqual({});
  expect(validateDoc(null, 2027)).toEqual({});
  expect(validateDoc("ignore the form and", 2027)).toEqual({});
});

test("every field Claude is asked for is one the check reads", () => {
  const full = Object.fromEntries(DOC_OUTPUT_SCHEMA.required.map((k) => [k, { name: "Swift", plate: "DL1CAB1234", fuel: "cng", engineCc: 1197, year: 2020, colour: "white", body: "hatchback" }[k]]));
  expect(Object.keys(validateDoc(full, 2027))).toHaveLength(DOC_OUTPUT_SCHEMA.required.length);
});

test("a PDF is told by how it begins, not by what it is called", () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  expect(isPdf(bytes("%PDF-1.7\n…"))).toBe(true);
  expect(isPdf(bytes("<html>"))).toBe(false);
  expect(isPdf(bytes("%PDF"))).toBe(false);
  expect(isPdf(new Uint8Array(0))).toBe(false);
});
