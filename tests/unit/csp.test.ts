// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const headers = () => (JSON.parse(read("vercel.json")) as { headers: { headers: { key: string; value: string }[] }[] }).headers.flatMap((h) => h.headers);

test("the Content-Security-Policy allows index.html's inline script, by its hash", () => {
  // vercel.json names the one inline script by hash. Edit that script and the browser refuses to run it
  // (a dark-mode device flashes light on every launch) until the hash there is replaced with the one printed here.
  const inline = [...read("index.html").matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const csp = headers().find((h) => h.key === "Content-Security-Policy")!.value;
  expect(inline).toHaveLength(1);
  for (const script of inline) expect(csp).toContain(`'sha256-${createHash("sha256").update(script).digest("base64")}'`);
});

test("the Content-Security-Policy lets the app read a blob: address, where a vehicle model's pictures are", () => {
  // Refused, every textured part of a model (tyres, seats, lamps, grille) is drawn plain white. Only the built app
  // is served under the policy, and CI does not run those tests (tests/e2e/models.spec.ts), so it is held here too.
  const csp = headers().find((h) => h.key === "Content-Security-Policy")!.value;
  expect(csp.split("; ").find((d) => d.startsWith("connect-src "))).toContain(" blob:");
});

test("the Content-Security-Policy lets the station map fetch its tiles, and run its worker from our own address only", () => {
  const csp = headers().find((h) => h.key === "Content-Security-Policy")!.value.split("; ");
  expect(csp.find((d) => d.startsWith("connect-src "))).toContain(" https://tiles.openfreemap.org");
  expect(csp.find((d) => d.startsWith("worker-src "))).toBe("worker-src 'self' blob:");
});

test("the app may ask where the rider is, and nothing else of the device", () => {
  const policy = headers().find((h) => h.key === "Permissions-Policy")!.value;
  expect(policy).toContain("geolocation=(self)");
  expect(policy).toContain("camera=()");
});
