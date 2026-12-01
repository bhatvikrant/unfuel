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
 * "12,50" typed on a keyboard whose decimal key is a comma means 12.50, not 1250: a lone comma
 * followed by one or two digits is the decimal mark. "1,250" (three digits) stays a thousands group.
 */
export function normalizeDecimal(text: string): string {
  const t = latinDigits(text).trim();
  return !t.includes(".") && /^[^,]*,\d{1,2}$/.test(t) ? t.replace(",", ".") : t;
}

/** "12.34" -> 1234 for a 2-decimal currency. Returns null on bad input. */
export function parseMoney(text: string, currency: string): number | null {
  const cleaned = normalizeDecimal(text).replace(/[,\s]/g, "").replace(/^[^\d.-]+/, "");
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
