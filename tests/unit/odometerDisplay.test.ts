import { describe, expect, test } from "vitest";
import { findReading, labelTiles, odoLabel, readingRegion } from "@/lib/odometerDisplay";

const GROUND = 180, INK = 110;
/** Which of a seven-segment digit's segments are lit: a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle. */
const SEGMENTS: Record<string, string> = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abfgcd" };

/** A display as the reader sees its crop: a lit ground, a dark bezel round the edge, and whatever is painted on it. */
function display(w: number, h: number) {
  const lum = new Uint8Array(w * h).fill(GROUND);
  const rect = (x: number, y: number, rw: number, rh: number, v = INK) => { for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) lum[yy * w + xx] = v; };
  for (const [x, y, rw, rh] of [[0, 0, w, 6], [0, h - 6, w, 6], [0, 0, 6, h], [w - 6, 0, 6, h]]) rect(x, y, rw, rh, 40);
  /** One digit, 28 wide and 56 tall, its segments 5 thick and a pixel short of touching (or `gap` short, top half from bottom). */
  const digit = (d: string, x: number, y: number, v = INK, gap = 1) => {
    const on = SEGMENTS[d];
    if (on.includes("a")) rect(x + 6, y, 16, 5, v);
    if (on.includes("g")) rect(x + 6, y + 26, 16, 5, v);
    if (on.includes("d")) rect(x + 6, y + 51, 16, 5, v);
    if (on.includes("f")) rect(x, y + 1, 5, 27, v);
    if (on.includes("e")) rect(x, y + 28 + gap, 5, 27 - gap, v);
    if (on.includes("b")) rect(x + 23, y + 1, 5, 27, v);
    if (on.includes("c")) rect(x + 23, y + 28 + gap, 5, 27 - gap, v);
  };
  /** A number from `x`, a point taking the room of a narrow digit. */
  const number = (text: string, x: number, y: number) => {
    for (const ch of text) {
      if (ch === ".") { rect(x, y + 51, 5, 5); x += 12; } else { digit(ch, x, y); x += 36; }
    }
    return x;
  };
  return { lum, rect, digit, number };
}
const LABEL = { x: 30, y: 12, w: 70, h: 24 };
/** "ODO" as three blocks of lettering inside the label's box. */
const letters = (d: ReturnType<typeof display>, label = LABEL) => { for (let i = 0; i < 3; i++) d.rect(label.x + 2 + i * 24, label.y + 2, 18, label.h - 4); };

describe("findReading", () => {
  test("the reading under its label, with a point, tenths, a unit beside it and the bezel round it", () => {
    const d = display(420, 130);
    letters(d);
    const end = d.number("3804.4", 60, 50);
    // "km": half the height, standing at the top of the line
    d.rect(end + 4, 52, 12, 28); d.rect(end + 20, 60, 18, 20);
    const r = findReading(d.lum, 420, 130, LABEL)!;
    expect(r.digits).toBe(5);
    // a "3" has no segments on its left: its ink starts 6 in
    expect(r.box.x).toBeGreaterThan(54); expect(r.box.x).toBeLessThanOrEqual(66);
    expect(r.box.x + r.box.w).toBeGreaterThanOrEqual(end - 8); expect(r.box.x + r.box.w).toBeLessThan(end + 4);
    expect(r.box.y).toBeLessThanOrEqual(50); expect(r.box.y + r.box.h).toBeGreaterThanOrEqual(106);
  });

  test("the reading beside its label, on one line", () => {
    const d = display(460, 90);
    const label = { x: 20, y: 32, w: 70, h: 24 };
    letters(d, label);
    d.number("12345", 120, 16);
    expect(findReading(d.lum, 460, 90, label)).toMatchObject({ digits: 5 });
  });

  test("a display lit unevenly: the ground falls away to one side and faint segments are still ink", () => {
    const d = display(420, 130);
    for (let y = 6; y < 124; y++) for (let x = 6; x < 414; x++) d.lum[y * 420 + x] = GROUND - Math.round((x / 420) * 30);
    letters(d);
    let x = 60;
    // each digit fainter than the last, as an LCD seen at an angle
    for (const [i, ch] of [..."38044"].entries()) { d.digit(ch, x, 50, INK + i * 6); x += 36; }
    expect(findReading(d.lum, 420, 130, LABEL)).toMatchObject({ digits: 5 });
  });

  test("a number only partly made out is no answer: a stray shape of its own height at its end", () => {
    const d = display(420, 130);
    letters(d);
    const end = d.number("380", 60, 50);
    // what is left of a fourth digit
    d.rect(end + 23, 50, 5, 40);
    expect(findReading(d.lum, 420, 130, LABEL)).toBeNull();
  });

  test("a digit that came out in two pieces, in the middle of the number, is no answer either", () => {
    const d = display(420, 130);
    letters(d);
    d.number("38", 60, 50);
    d.digit("0", 132, 50, INK, 6);
    d.number("44", 168, 50);
    expect(findReading(d.lum, 420, 130, LABEL)).toBeNull();
  });

  test("a gap wide enough for a digit ends the number: what stands past it is something else", () => {
    const d = display(460, 130);
    letters(d);
    d.number("380", 60, 50);
    d.number("12", 60 + 4 * 36, 50);
    expect(findReading(d.lum, 460, 130, LABEL)).toBeNull();
  });

  test("fewer than three digits in a row are not a reading; nor is a blank display", () => {
    const d = display(420, 130);
    letters(d);
    d.number("12", 60, 50);
    expect(findReading(d.lum, 420, 130, LABEL)).toBeNull();
    const blank = display(420, 130);
    letters(blank);
    expect(findReading(blank.lum, 420, 130, LABEL)).toBeNull();
  });

  test("the label's own letters are never the reading, however many of them line up", () => {
    const d = display(420, 130);
    letters(d);
    expect(findReading(d.lum, 420, 130, LABEL)).toBeNull();
  });
});

describe("odoLabel", () => {
  const w = (text: string, confidence = 90) => ({ text, confidence, box: { x: 0, y: 0, w: 50, h: 18 } });
  test.each(["ODO", "odo", "0D0", "ODO:", "ODOMETER"])("%s is the label", (t) => expect(odoLabel([w("GEAR"), w(t)])?.text).toBe(t));
  test.each(["TRIP", "MODE", "km", "000", "DO"])("%s is not", (t) => expect(odoLabel([w(t)])).toBeUndefined());
  test("a label read unsurely is not trusted", () => expect(odoLabel([w("ODO", 40)])).toBeUndefined());
});

test("the pieces a photo is searched in leave no part of it out, and start with the middle", () => {
  const frame = { w: 1500, h: 2000 };
  const tiles = labelTiles(frame);
  expect(tiles[0].box).toEqual({ x: 300, y: 400, w: 900, h: 1200 });
  for (let x = 0; x < frame.w; x += 50) for (let y = 0; y < frame.h; y += 50) {
    expect(tiles.some(({ box }) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)).toBe(true);
  }
});

test("the reading is looked for beside and under its label, never above it, and not past the photo's edge", () => {
  const label = { x: 573, y: 1093, w: 53, h: 18 };
  const r = readingRegion(label, { x: 0, y: 0, w: 1500, h: 2000 });
  expect(r.y).toBeGreaterThan(label.y - label.h);
  expect(r.y + r.h).toBeGreaterThan(label.y + 4 * label.h);
  expect(r.x + r.w).toBeGreaterThan(label.x + label.w + 10 * label.h);
  const edge = readingRegion({ x: 1460, y: 1980, w: 30, h: 12 }, { x: 0, y: 0, w: 1500, h: 2000 });
  expect(edge.x + edge.w).toBe(1500);
  expect(edge.y + edge.h).toBe(2000);
});
