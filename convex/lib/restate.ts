/**
 * Restating: the amounts an account holds in one currency given another's code, as the same figures. For a rider whose
 * amounts were in that currency all along: an account from before the app asked was handed rupees, and a rider elsewhere
 * typed under ₹ until they found the setting. Never a conversion: ₹1,500.00 becomes ¥1,500, not what 1,500 rupees buy in yen. Pure, so the server
 * changes exactly what the app counted for the question it asks first (convex/currency.ts, src/pages/More.tsx).
 */
import { currencyDecimals } from "./money";

/** The most an amount of each kind may be, in minor units, where it is typed and here: a restated amount past it could not be edited afterwards. */
export const MOST = { fill: 1_000_000_000, upkeep: 100_000_000_000, budget: 100_000_000_000 } as const;

/**
 * The same figure in another currency, in that currency's minor units: ₹1,500.00 (150000) is ¥1,500 (1500) and
 * KWD 1,500.000 (1500000). Null when `to` cannot hold it: yen has no ¥1,500.50, and nothing may pass `most`.
 */
export function restated(minor: number, from: string, to: string, most: number): number | null {
  const shift = currencyDecimals(to) - currencyDecimals(from);
  const unit = 10 ** Math.abs(shift);
  if (shift < 0 && minor % unit) return null;
  const next = shift < 0 ? minor / unit : minor * unit;
  return next <= most ? next : null;
}

type Money = { amountMinor?: number; currency: string };
type Part<T> = {
  /** Each with its figure in the new currency. None for a row that has no amount yet: only its currency changes, so its form asks in the new one. */
  change: { row: T; minor?: number }[];
  /** Those whose figure the new currency cannot hold: left exactly as they are. */
  stay: T[];
};
export type RestatePlan<F extends Money = Money, U extends Money = Money, B extends Money = Money> = { fills: Part<F>; upkeep: Part<U>; budgets: Part<B> };

/**
 * What changing the account's amounts from one currency to another does to its fill-ups, its upkeep entries and its vehicles'
 * budgets (each budget given as an amount with its currency). Only rows in `from` are in it. A fill-up in the currency its bill
 * named is not: the bill's currency is the bill's, while it waits as "Needs a look" for that reason and once the rider has
 * saved it (fillUps.writeRead leaves the reason "currency" on it).
 */
export function restatePlan<F extends Money & { read?: { issues: string[] } }, U extends Money, B extends Money>(from: string, to: string, fills: F[], upkeep: U[], budgets: B[]): RestatePlan<F, U, B> {
  const split = <T extends Money>(rows: T[], most: number): Part<T> => {
    const part: Part<T> = { change: [], stay: [] };
    for (const row of rows) {
      if (row.currency !== from) continue;
      const minor = row.amountMinor ? restated(row.amountMinor, from, to, most) : undefined;
      if (minor === null) part.stay.push(row);
      else part.change.push({ row, minor });
    }
    return part;
  };
  return {
    fills: split(fills.filter((f) => !f.read?.issues.includes("currency")), MOST.fill),
    upkeep: split(upkeep, MOST.upkeep),
    budgets: split(budgets, MOST.budget),
  };
}
