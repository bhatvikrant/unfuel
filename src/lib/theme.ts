/**
 * Light, dark or the system's, and the rider's choices on the Style page (pages/Style.tsx): attributes and
 * a few variables on <html>, which the rules in index.css answer to. index.html sets the dark class before
 * first paint; the rest arrives with the rider's settings (AppShell). The options are UnMoney's.
 */
export type Theme = "system" | "light" | "dark";
/** Each a key of the lists below; unset or unknown is the stock look. */
export type Look = { accent?: string; tint?: string; pattern?: string; corners?: string; trueBlack?: boolean };

/**
 * Each accent in two strengths, because it is used both ways round: as the fill under button text and as
 * a line or bar on a card. On paper it is the darker one with white text; on the dark page the brighter
 * one with dark text. Every pairing is at least 4.5:1. Ink is the stock look: ink buttons, amber figures.
 */
const WHITE = "oklch(0.99 0 0)";
const INK = "oklch(0.15 0 0)";
export const ACCENTS: Record<string, { label: string; primary: string; fg: string; dark?: { primary: string; fg: string } }> = {
  neutral: { label: "Ink", primary: "var(--foreground)", fg: "var(--background)" },
  red: { label: "Coral", primary: "oklch(0.58 0.2 25)", fg: WHITE, dark: { primary: "oklch(0.66 0.2 25)", fg: INK } },
  orange: { label: "Amber", primary: "oklch(0.57 0.17 60)", fg: WHITE, dark: { primary: "oklch(0.72 0.17 60)", fg: INK } },
  green: { label: "Mint", primary: "oklch(0.53 0.15 160)", fg: WHITE, dark: { primary: "oklch(0.64 0.15 160)", fg: INK } },
  blue: { label: "Sky", primary: "oklch(0.56 0.19 255)", fg: WHITE, dark: { primary: "oklch(0.64 0.19 255)", fg: INK } },
  purple: { label: "Iris", primary: "oklch(0.58 0.2 290)", fg: WHITE, dark: { primary: "oklch(0.66 0.2 290)", fg: INK } },
};
/** Page tints: a hue for the neutral surfaces (index.css, [data-tint]). No hue is the stock paper. */
export const TINTS: Record<string, { label: string; hue?: number }> = {
  plain: { label: "Plain" },
  sand: { label: "Sand", hue: 80 },
  sage: { label: "Sage", hue: 155 },
  mist: { label: "Mist", hue: 245 },
  rose: { label: "Rose", hue: 10 },
};
/** What is drawn behind the cards; each key is a [data-pattern] rule in index.css. */
export const PATTERNS: Record<string, string> = { none: "None", dots: "Dot grid", grid: "Graph paper", ruled: "Ruled", hatch: "Hatch", hatchrev: "Hatch reverse", grain: "Grain", waves: "Waves", plus: "Crosses", glow: "Glow" };
/** Corner roundness; each key but "soft" (the stock radius) is a [data-corners] rule in index.css. */
export const CORNERS: Record<string, string> = { sharp: "Sharp", soft: "Soft", round: "Round" };

const KEY = "unfuel:theme";
const scheme = window.matchMedia("(prefers-color-scheme: dark)");
/** The look last applied, so a change of the system's scheme redraws it. */
let current: Look = {};

/** A CSS colour as #rrggbb, for the theme-color tag (browsers differ on what they parse there). */
function hexOf(color: string, fallback: string) {
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return fallback;
  c.fillStyle = fallback;
  c.fillStyle = color; // a colour the canvas cannot read leaves the fallback in place
  c.fillRect(0, 0, 1, 1);
  return "#" + [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

export function applyTheme(theme: Theme, look: Look = current): void {
  current = look;
  const root = document.documentElement;
  // kept on the device so the next launch paints in the right theme before any data has loaded
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
  const dark = theme === "dark" || (theme === "system" && scheme.matches);
  if (root.classList.contains("dark") !== dark) {
    // light to dark snaps: the few elements with a colour transition would fade while the rest jump (index.css)
    root.classList.add("no-transitions");
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-transitions")));
  }
  root.classList.toggle("dark", dark);

  const hue = TINTS[look.tint ?? ""]?.hue;
  if (hue === undefined) delete root.dataset.tint;
  else {
    root.dataset.tint = "";
    root.style.setProperty("--tint-h", String(hue));
  }
  root.dataset.pattern = look.pattern ?? "none";
  root.dataset.corners = look.corners ?? "soft";
  // only the dark page has rules for it, so it can stay on while the page is light
  if (look.trueBlack) root.dataset.black = "";
  else delete root.dataset.black;

  // The accent takes the main button and the rider's figures (--brand) together, so the app still has one
  // colour. The focus ring stays grey whatever is chosen. Amber on an accent button would not show, so the add
  // fill-up button then fills with ink (--tank, index.css).
  const chosen = ACCENTS[look.accent ?? ""];
  const a = chosen && look.accent !== "neutral" ? (dark && chosen.dark) || chosen : undefined;
  for (const [name, value] of [["--primary", a?.primary], ["--primary-foreground", a?.fg], ["--brand", a?.primary], ["--tank", a && "var(--foreground)"], ["--tank-foreground", a && "var(--background)"]] as const) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }

  const stock = dark ? "#0f0e0c" : "#fbfaf9";
  // a tinted or black page: the browser's bar takes the page colour as painted, so no seam shows above the header
  const bar = hue === undefined && !(dark && look.trueBlack) ? stock : hexOf(getComputedStyle(root).getPropertyValue("--background"), stock);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bar));
}

export function storedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

/** Follow the system while the setting says so. */
scheme.addEventListener("change", () => applyTheme(storedTheme()));
