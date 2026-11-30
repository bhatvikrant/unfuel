import { expect, test, vi } from "vitest";
import { leftOutText } from "@/lib/format";

test("what the cost figures left out is said in one sentence; nothing is said when nothing was", () => {
  // currencies other than the rupee are written the browser's way
  vi.stubGlobal("navigator", { language: "en-US" });
  const inr = { currency: "INR" }, jpy = { currency: "JPY" }, kwd = { currency: "KWD" };
  expect(leftOutText("INR", [inr, inr], [inr])).toBe("");
  expect(leftOutText("INR", [inr, jpy])).toBe("1 fill-up in ¥ is not in the cost figures.");
  expect(leftOutText("JPY", [inr, inr, jpy])).toBe("2 fill-ups in ₹ are not in the cost figures.");
  expect(leftOutText("INR", [jpy], [jpy, inr])).toBe("1 fill-up and 1 upkeep entry in ¥ are not in the cost figures.");
  expect(leftOutText("INR", [], [jpy, jpy])).toBe("2 upkeep entries in ¥ are not in the cost figures.");
  // a dinar amount is written with its code, so the sentence names it the same way
  expect(leftOutText("INR", [kwd])).toBe("1 fill-up in KWD is not in the cost figures.");
  expect(leftOutText("INR", [jpy, kwd])).toBe("2 fill-ups in other currencies are not in the cost figures.");
  vi.unstubAllGlobals();
});
