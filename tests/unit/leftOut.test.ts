import { expect, test, vi } from "vitest";
import { restatePlan } from "@convex/lib/restate";
import { leftOutText, restateAsk } from "@/lib/format";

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

test("a sentence names a currency the way a label does: by its code where the browser's symbol cannot be seen", () => {
  // In Cape Verde the escudo's symbol is a zero-width space: these read "1 fill-up in  is not in the cost figures." and "1 fill-up is in ."
  vi.stubGlobal("navigator", { language: "pt-CV" });
  const escudo = { amountMinor: 123_450, currency: "CVE" };
  expect(leftOutText("INR", [escudo])).toBe("1 fill-up in CVE is not in the cost figures.");
  expect(restateAsk("CVE", "INR", restatePlan("CVE", "INR", [escudo], [], []))).toMatchObject({ title: "Change earlier amounts to ₹ too?", action: "Change it to ₹", alternative: "Keep it in CVE" });
  expect(restateAsk("INR", "CVE", restatePlan("INR", "CVE", [{ amountMinor: 123_450, currency: "INR" }], [], []))).toMatchObject({ title: "Change earlier amounts to CVE too?", action: "Change it to CVE", alternative: "Keep it in ₹" });
  vi.unstubAllGlobals();
});
