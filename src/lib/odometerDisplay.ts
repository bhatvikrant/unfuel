/**
 * Where the odometer is on a photo of a digital instrument cluster. Pure: the reading itself is
 * done in src/lib/ocr.ts (readDisplay). The reading is looked for only next to an "ODO" label,
 * which says it is the odometer and not a trip meter, the clock or the speed.
 */
import type { Box } from "./receiptImage";

export type Found = { text: string; confidence: number; box: Box };

/**
 * The parts of a photo its labels are looked for on, and how each is read. A label is small print:
 * on a whole photo it is too small to be read, so the photo is read in pieces six tenths of it
 * across, enlarged. The middle comes first and is read three ways (a label one way misses, another
 * finds): it is where what is being photographed is. Then the four corners, once each, which
 * between them leave no part out. `zoom` is a factor on the size a piece is read at; `local` is
 * whether its light and dark are told apart patch by patch or for the piece as a whole.
 */
export function labelTiles(frame: { w: number; h: number }): { box: Box; zoom: number; local: boolean }[] {
  const w = frame.w * 0.6, h = frame.h * 0.6;
  const at = (x: number, y: number) => ({ x: frame.w * x, y: frame.h * y, w, h });
  return [
    { box: at(0.2, 0.2), zoom: 1, local: true }, { box: at(0.2, 0.2), zoom: 1.3, local: true }, { box: at(0.2, 0.2), zoom: 1, local: false },
    ...[[0, 0], [0.4, 0], [0, 0.4], [0.4, 0.4]].map(([x, y]) => ({ box: at(x, y), zoom: 1, local: true })),
  ];
}

/** The "ODO" label among the words read off the cluster, however its letters were confused with zeros. */
export function odoLabel(words: Found[]): Found | undefined {
  return words.find((w) => w.confidence >= 60 && /^[o0]d[o0]/i.test(w.text.replace(/[^a-z0-9]/gi, "")));
}

/**
 * Where the reading can be, given its label: on the label's line to its right, or under it, in
 * digits up to a few times the label's height. Never above it: that is where clocks and gears are.
 */
export function readingRegion(label: Box, frame: Box): Box {
  const x = Math.max(frame.x, label.x - 2 * label.h), y = Math.max(frame.y, label.y - 0.5 * label.h);
  return { x, y, w: Math.min(frame.x + frame.w, label.x + label.w + 16 * label.h) - x, h: Math.min(frame.y + frame.h, label.y + 6 * label.h) - y };
}

type Shape = { x0: number; y0: number; x1: number; y1: number };
const tall = (s: Shape) => s.y1 - s.y0 + 1;

/**
 * The reading on a greyscale crop of the display (readingRegion, `label` in the crop's own pixels):
 * the box around its digits, and how many there are. Tesseract cannot be asked where the number
 * is: its segment model sees digits in everything, so it must be shown the digits and nothing
 * else, and they are found here by shape. Ink is what is clearly darker than the ground around it
 * (a display is not evenly lit, and its faintest segments are only a little darker). Each digit's
 * segments are joined into one shape; shapes that reach the edge of the crop are the bezel. The
 * reading is the longest row of shapes of one height standing on one line, at least as tall as the
 * label and at least three long: the unit beside it is shorter, the label is left out, and icons
 * do not line up three in a row. A row with a stray shape among its digits, or one of their height
 * at either end, is a number only partly made out, and is no answer.
 */
export function findReading(lum: ArrayLike<number>, w: number, h: number, label: Box): { box: Box; digits: number } | null {
  // the ground, block by block: what most of a block and its neighbours is as light as
  const size = Math.max(4, Math.round(label.h)), bw = Math.ceil(w / size), bh = Math.ceil(h / size);
  const light = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const cells: number[] = [];
    for (let y = by * size; y < Math.min(h, (by + 1) * size); y++) for (let x = bx * size; x < Math.min(w, (bx + 1) * size); x++) cells.push(lum[y * w + x]);
    light[by * bw + bx] = cells.sort((a, b) => a - b)[Math.floor(cells.length * 0.8)];
  }
  let ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bx = Math.floor(x / size), by = Math.floor(y / size);
    let ground = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (bx + dx >= 0 && bx + dx < bw && by + dy >= 0 && by + dy < bh) ground = Math.max(ground, light[(by + dy) * bw + bx + dx]);
    if (lum[y * w + x] < ground * INK) ink[y * w + x] = 1;
  }
  // a digit's segments do not touch: grow the ink until they do, by less than the gap between digits
  for (let k = Math.max(1, Math.round(label.h * 0.08)); k > 0; k--) {
    const grown = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (ink[y * w + x] || (x > 0 && ink[y * w + x - 1]) || (x < w - 1 && ink[y * w + x + 1]) || (y > 0 && ink[(y - 1) * w + x]) || (y < h - 1 && ink[(y + 1) * w + x])) grown[y * w + x] = 1;
    }
    ink = grown;
  }
  const shapes: Shape[] = [];
  const seen = new Uint8Array(w * h), stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!ink[s] || seen[s]) continue;
    const c = { x0: w, y0: h, x1: 0, y1: 0 };
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && ink[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    const edge = c.x0 === 0 || c.y0 === 0 || c.x1 === w - 1 || c.y1 === h - 1;
    // the label's own letters are left out by where their middle is: on a tilted photo its box reaches over the digits under it
    const mx = (c.x0 + c.x1) / 2, my = (c.y0 + c.y1) / 2;
    const lettering = mx > label.x && mx < label.x + label.w && my > label.y && my < label.y + label.h;
    if (!edge && !lettering && tall(c) >= label.h * 0.8) shapes.push(c);
  }
  shapes.sort((a, b) => a.x0 - b.x0);
  const level = (a: Shape, b: Shape) => Math.abs(a.y0 - b.y0) <= tall(a) * 0.25 && Math.abs(a.y1 - b.y1) <= tall(a) * 0.25;
  let best: Shape[] = [];
  for (const [i, first] of shapes.entries()) {
    const row = [first];
    for (const next of shapes.slice(i + 1)) {
      const last = row[row.length - 1];
      // a point and the gap either side of it fit between two digits; a missing digit does not
      if (level(last, next) && next.x0 > last.x1 && next.x0 - last.x1 <= tall(last) * 0.6) row.push(next);
    }
    if (row.length >= 3 && (row.length > best.length || (row.length === best.length && tall(row[0]) > tall(best[0])))) best = row;
  }
  if (!best.length) return null;
  const first = best[0], last = best[best.length - 1];
  // a shape in among the digits that is not one of them is a digit that came out broken; so is one of their height just past either end
  const stray = shapes.some((s) => !best.includes(s) && s.y0 < last.y1 && s.y1 > first.y0 && (
    (s.x1 > first.x0 && s.x0 < last.x1)
    || (tall(s) >= tall(first) * 0.6 && ((s.x1 <= first.x0 && first.x0 - s.x1 <= tall(first) * 1.5) || (s.x0 >= last.x1 && s.x0 - last.x1 <= tall(last) * 1.5)))
  ));
  if (stray) return null;
  const y0 = Math.min(...best.map((s) => s.y0)), y1 = Math.max(...best.map((s) => s.y1));
  return { box: { x: first.x0, y: y0, w: last.x1 - first.x0 + 1, h: y1 - y0 + 1 }, digits: best.length };
}
/** Ink is darker than the ground around it by at least this factor. */
const INK = 0.9;
