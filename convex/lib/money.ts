/**
 * Money helpers. Every amount in the system is an integer in the currency's
 * minor unit (cents for USD, yen for JPY, fils for BHD). Never a float.
 */

const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX",
  "VND", "VUV", "XAF", "XOF", "XPF",
]);
const THREE_DECIMAL = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

export function currencyDecimals(code: string): number {
  const c = code.toUpperCase();
  if (ZERO_DECIMAL.has(c)) return 0;
  if (THREE_DECIMAL.has(c)) return 3;
  return 2;
}

/** The decimal mark and the thousands mark that Arabic and Persian keyboards type, U+066B and U+066C. */
const ARABIC_MARKS = new RegExp(`[${String.fromCodePoint(0x66b, 0x66c)}]`, "g");

/**
 * A typed number in Latin digits. A keyboard set to Arabic, Persian, Bangla or Marathi may type the digits of its own
 * script where another types "1.200": each is read as the digit it is, whatever the script (Unicode keeps a script's ten
 * in a row, zero first), and the Arabic decimal mark as ".". The Arabic thousands mark is dropped: it sets off thousands
 * and nothing else, where a comma put in its place could be read as a decimal mark. Nothing else is changed.
 */
export function latinDigits(text: string): string {
  return text
    .replace(/[^\P{Nd}0-9]/gu, (digit) => {
      const at = digit.codePointAt(0)!;
      let zero = at;
      while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
      return String((at - zero) % 10);
    })
    .replace(ARABIC_MARKS, (mark) => (mark.codePointAt(0) === 0x66b ? "." : ""));
}

/**
 * Whether a lone comma in an amount of this currency is its decimal mark whatever follows it. With three decimals it is:
 * "101,000" is 101 dinars as Tunisia writes them, and read as a thousands group it was saved as 101,000 dinars.
 * Not the Iraqi dinar, which has its three decimals on paper only: a bill there is "25,000", in thousands.
 */
export const commaIsDecimal = (currency: string) => currencyDecimals(currency) === 3 && currency.toUpperCase() !== "IQD";

/**
 * A typed number with a point for its decimal mark. "12,50" typed on a keyboard whose decimal key is a comma means
 * 12.50, not 1250: a lone comma followed by one or two digits is the decimal mark. "1,250" (three digits) stays a
 * thousands group, unless there are no thousands for it to set off: nothing but a zero stands before it ("0,859"),
 * or `decimal`, when the caller knows the number is not in thousands (an amount in dinars, litres of fuel). Then a
 * lone comma is the decimal mark whatever follows. A comma after thousands set off by points is one too: "1.250,5"
 * is 1250.5.
 */
export function normalizeDecimal(text: string, decimal = false): string {
  const t = latinDigits(text).trim();
  if (/^[^\d,]*\d{1,3}(\.\d{3})+,\d*$/.test(t)) return t.replace(/\./g, "").replace(",", ".");
  const lone = decimal || !/[1-9]/.test(t.split(",")[0]) ? /^[^,]*,\d*$/ : /^[^,]*,\d{1,2}$/;
  return !t.includes(".") && lone.test(t) ? t.replace(",", ".") : t;
}

/** A typed amount down to its digits, a point and a leading minus: thousands commas, spaces and a symbol before it dropped. */
const plain = (text: string, currency: string) => normalizeDecimal(text, commaIsDecimal(currency)).replace(/[,\s]/g, "").replace(/^[^\d.-]+/, "");

/** "12.34" -> 1234 for a 2-decimal currency. Returns null on bad input. */
export function parseMoney(text: string, currency: string): number | null {
  const cleaned = plain(text, currency);
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  if (!/^-?\d*(\.\d*)?$/.test(cleaned)) return null;
  const decimals = currencyDecimals(currency);
  const negative = cleaned.startsWith("-");
  const [wholeRaw, fracRaw = ""] = cleaned.replace("-", "").split(".");
  if (fracRaw.length > decimals) return null;
  const whole = wholeRaw === "" ? 0 : Number(wholeRaw);
  const frac = Number((fracRaw + "0".repeat(decimals)).slice(0, decimals) || "0");
  const minor = whole * 10 ** decimals + frac;
  if (!Number.isSafeInteger(minor)) return null;
  return negative ? -minor : minor;
}

/**
 * What to tell a rider whose typed amount `parseMoney` took nothing from because it has more decimals than its
 * currency: "1500.5" in yen, "1.200" in rupees. Null when that is not what is wrong with it.
 */
export function decimalsError(text: string, currency: string): string | null {
  const decimals = currencyDecimals(currency);
  const typed = /^-?\d*\.(\d+)$/.exec(plain(text, currency))?.[1].length ?? 0;
  if (typed <= decimals) return null;
  return `An amount in ${currency} has ${decimals ? `${decimals === 2 ? "two" : "three"} decimals at most` : "no decimals"}`;
}

/** 1234 -> "12.34" (no symbol). */
export function minorToDecimalString(minor: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  if (decimals === 0) return sign + String(abs);
  const whole = Math.floor(abs / 10 ** decimals);
  const frac = String(abs % 10 ** decimals).padStart(decimals, "0");
  return `${sign}${whole}.${frac}`;
}

// Building an Intl.NumberFormat costs far more than using one; a list of 50 expenses formats
// a few hundred amounts per render, so the formatters are kept per locale, currency and sign mode.
const formatters = new Map<string, Intl.NumberFormat | null>();

function formatterFor(locale: string, currency: string, signDisplay: string, decimals: number): Intl.NumberFormat | null {
  const key = `${locale}|${currency}|${signDisplay}`;
  let f = formatters.get(key);
  if (f === undefined) {
    try {
      f = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: signDisplay as Intl.NumberFormatOptions["signDisplay"] });
    } catch {
      f = null; // unknown currency code
    }
    formatters.set(key, f);
  }
  return f;
}

/** 1234 -> "$12.34" using Intl. Falls back to code when the symbol is unknown. */
export function formatMoney(
  minor: number,
  currency: string,
  opts: { locale?: string; signDisplay?: "auto" | "never" | "always" | "exceptZero" } = {},
): string {
  const decimals = currencyDecimals(currency);
  const f = formatterFor(opts.locale ?? "en-US", currency, opts.signDisplay ?? "auto", decimals);
  if (!f) return `${currency} ${minorToDecimalString(minor, currency)}`;
  return f.format(minor / 10 ** decimals);
}

/**
 * Split `total` across `weights` with largest-remainder rounding. Deterministic:
 * ties go to the earlier index. The result always sums to `total` exactly.
 * Zero or negative weights get 0. If all weights are 0, the total is split equally.
 */
export function allocate(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const safe = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  let sum = safe.reduce((a, b) => a + b, 0);
  let w = safe;
  if (sum === 0) {
    w = weights.map(() => 1);
    sum = n;
  }
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const exact = w.map((x) => (abs * x) / sum);
  const floors = exact.map(Math.floor);
  let remainder = abs - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (remainder <= 0) break;
    if (w[i] === 0) continue;
    floors[i] += 1;
    remainder -= 1;
  }
  // If remainder is still > 0 (all-zero weight edge), spread in order.
  let k = 0;
  while (remainder > 0) {
    floors[k % n] += 1;
    remainder -= 1;
    k++;
  }
  return floors.map((x) => sign * x);
}

export function sumMinor(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
