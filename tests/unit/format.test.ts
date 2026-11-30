import { expect, test } from "vitest";
import { sinceText } from "@/lib/format";

test("since when an average runs: a month within the past year, a whole year as one, a longer record by its year", () => {
  const yearAgo = "2025-11-30"; // read on 30 Nov 2026
  expect(sinceText("2026-03-14", yearAgo)).toBe("since Mar");
  expect(sinceText("2025-12-03", yearAgo)).toBe("since Dec"); // last December: the month alone places it
  expect(sinceText("2026-11-03", yearAgo)).toBe("since Nov"); // this November
  expect(sinceText("2025-11-30", yearAgo)).toBe("past year"); // a year ago today: "since Nov" would read as this month
  expect(sinceText("2024-03-10", yearAgo)).toBe("since 2024"); // too little in the past year, so the whole record
  expect(sinceText("2025-11-29", yearAgo)).toBe("since 2025");
});
