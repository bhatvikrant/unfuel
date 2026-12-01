/**
 * What the fill form holds apart from its fields on screen (FillForm.tsx): its state, and the sum of amount,
 * fuel and price per litre. Nothing here imports a component, so the unit tests, which run with no page, can
 * load it (tests/unit/fillSum.test.ts).
 */
import { commaIsDecimal, currencyDecimals, minorToDecimalString, normalizeDecimal } from "@convex/lib/money";
import type { Fill } from "@/lib/fuel";

export type Sum = "amount" | "quantity" | "price";
export type FormState = {
  vehicleId: string;
  date: string;
  time: string;
  odometer: string;
  amount: string;
  quantity: string;
  price: string;
  /** Which of the three was worked out from the other two, and so follows them. */
  derived: Sum | null;
  fullTank: boolean;
  missedBefore: boolean;
  note: string;
  stationId: string | null;
};

/**
 * A number as it was typed ("1,250.5", "12,5"), or null when it is none or not above zero. `decimal`: a lone comma in it is its
 * decimal mark whatever follows (normalizeDecimal). Fuel always is: no fill-up is a thousand litres, so "39,604" is 39.604.
 * An amount or a price is when its currency says so (commaIsDecimal), an odometer reading never: "12,410" is 12410 km.
 */
export const num = (text: string, decimal = false) => { const n = Number(normalizeDecimal(text, decimal).replace(/[,\s]/g, "")); return text.trim() && Number.isFinite(n) && n > 0 ? n : null; };
export const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
/** A worked-out price keeps two decimals, and three in a currency that has three: a dinar's 0.105 read "0.1". */
export const priceDigits = (currency: string) => Math.max(2, currencyDecimals(currency));

export function blankForm(vehicleId: string, date: string, time: string, fullTank: boolean): FormState {
  return { vehicleId, date, time, odometer: "", amount: "", quantity: "", price: "", derived: "price", fullTank, missedBefore: false, note: "", stationId: null };
}

export function formOf(f: Fill): FormState {
  const amount = f.amountMinor ? minorToDecimalString(f.amountMinor, f.currency) : "";
  const quantity = f.quantityMilli ? trim(f.quantityMilli / 1000, 3) : "";
  return {
    vehicleId: f.vehicleId, date: f.date, time: f.time ?? "", odometer: f.odometerM === undefined ? "" : trim(f.odometerM / 1000, 1),
    amount, quantity, price: amount && quantity ? trim(Number(amount) / Number(quantity), priceDigits(f.currency)) : "", derived: "price",
    fullTank: f.fullTank, missedBefore: f.missedBefore, note: f.note ?? "", stationId: f.stationId ?? null,
  };
}

/**
 * One of the three numbers typed: the one that was worked out (or, failing that, the emptiest) follows the other two.
 * A worked-out amount is rounded to the nearest unit `currency` has, the currency `readForm` (FillForm.tsx) reads it in: with two
 * decimals for every currency, yen's "1499.37" was refused and a dinar's 3.696 read "3.7".
 */
export function withSum(s: FormState, field: Sum, text: string, currency: string): FormState {
  const next = { ...s, [field]: text };
  const others = (["amount", "quantity", "price"] as const).filter((k) => k !== field);
  const target = s.derived && s.derived !== field ? s.derived : others.find((k) => !next[k].trim()) ?? null;
  if (!target) return { ...next, derived: s.derived === field ? null : s.derived };
  // the amount is read as `parseMoney` will read it when it is saved, and a price is money too
  const money = commaIsDecimal(currency);
  const a = num(next.amount, money), q = num(next.quantity, true), p = num(next.price, money);
  const value = target === "price" ? (a && q ? trim(a / q, priceDigits(currency)) : "") : target === "quantity" ? (a && p ? trim(a / p, 3) : "") : q && p ? trim(q * p, currencyDecimals(currency)) : "";
  return { ...next, [target]: value, derived: target };
}
