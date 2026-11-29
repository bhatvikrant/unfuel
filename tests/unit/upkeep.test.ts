import { expect, test } from "vitest";
import { dues, entryName, type Reminder } from "@convex/lib/upkeep";

const none = () => null;
const list = (entries: Reminder[], reaches: (m: number) => string | null = none) => dues(entries, reaches).map((d) => [entryName(d.entry), d.date, d.by]);

test("the newest entry of a kind is the one whose reminder stands, soonest first", () => {
  expect(list([
    { kind: "service", date: "2026-03-05", nextDate: "2026-09-05" },
    { kind: "service", date: "2026-09-01", nextDate: "2027-03-01" },
    { kind: "insurance", date: "2026-01-12", nextDate: "2027-01-12" },
  ])).toEqual([["Insurance", "2027-01-12", "date"], ["Service", "2027-03-01", "date"]]);
});

test("a later entry of the kind with no reminder answers the one before", () => {
  expect(list([{ kind: "service", date: "2026-03-05", nextDate: "2026-09-05" }, { kind: "service", date: "2026-09-01" }])).toEqual([]);
});

test("\"other\" entries are told apart by their titles", () => {
  expect(list([
    { kind: "other", title: "Road tax", date: "2026-01-01", nextDate: "2027-01-01" },
    { kind: "other", title: "Helmet", date: "2026-02-01", nextDate: "2029-02-01" },
    { kind: "other", title: "road tax", date: "2026-06-01", nextDate: "2027-06-01" },
  ])).toEqual([["road tax", "2027-06-01", "date"], ["Helmet", "2029-02-01", "date"]]);
});

test("a reading is turned into a day at the rider's pace; with a day as well, the earlier counts", () => {
  const reaches = (m: number) => (m === 10_000_000 ? "2026-08-01" : null);
  const service = { kind: "service" as const, date: "2026-03-05" };
  expect(list([{ ...service, nextOdometerM: 10_000_000, nextDate: "2026-09-05" }], reaches)).toEqual([["Service", "2026-08-01", "distance"]]);
  expect(list([{ ...service, nextOdometerM: 10_000_000, nextDate: "2026-07-01" }], reaches)).toEqual([["Service", "2026-07-01", "date"]]);
  // no pace to go by yet: the day stands, and a reading alone says nothing
  expect(list([{ ...service, nextOdometerM: 10_000_000, nextDate: "2026-09-05" }])).toEqual([["Service", "2026-09-05", "date"]]);
  expect(list([{ ...service, nextOdometerM: 10_000_000 }])).toEqual([]);
});
