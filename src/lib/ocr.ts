/**
 * Reads text off a photo, on the device, with no AI: for accounts whose photos Claude does not
 * read, and as the fallback when it cannot (UnMoney's reader, which reads a receipt's amount, with
 * the fuel rules of fuelText.ts on top, and a reader for the segmented digits of an LCD odometer).
 * Tesseract (WebAssembly) and its models load from the jsDelivr CDN the first time one is needed,
 * and each model is kept in IndexedDB after that;
 * the photo itself never leaves the device for this. Nothing here throws: when the engine can't
 * load (offline on first use) or nothing is clear, the answer is empty.
 */
// The whole module is loaded only once a photo is added (src/lib/deviceRead.ts imports it lazily),
// so Tesseract is imported here directly. Importing it lazily from here as well put Vite's preload helper,
// which the whole app uses, in this chunk, and every page load then fetched it.
import { createWorker, PSM, type Bbox, type RecognizeOptions, type Worker, type Word } from "tesseract.js";
import { findReading, labelTiles, odoLabel, readingRegion, type Found } from "./odometerDisplay";
import { cropForOcr, greyOf, prepareForOcr, type Box } from "./receiptImage";
import { MIN_WORD_CONFIDENCE, parseAmount, type OcrLine, type OcrWord } from "./receiptAmount";

let worker: Promise<Worker> | null = null;
/** An idle worker holds tens of MB: let it go a while after the last photo. */
const IDLE_MS = 60_000;
let idle: ReturnType<typeof setTimeout> | undefined;
/** Second reads are a fraction of a second each; a long receipt doesn't get more than this many. */
const MAX_REREADS = 10;

/**
 * A second model, for the segmented digits of an LCD, which the English one cannot read: trained on
 * seven-segment fonts (github.com/Shreeshrii/tessdata_ssd, Apache-2.0), 1.4 MB, from jsDelivr at a
 * pinned commit the first time a cluster with an "ODO" label is photographed, kept in IndexedDB after.
 * It knows nothing but digits and reads everything as one, so it is only ever shown the reading.
 */
const SEGMENTS = { lang: "ssd_int", langPath: "https://cdn.jsdelivr.net/gh/Shreeshrii/tessdata_ssd@e493a10a4bf81632506cf24ba99d83854afff9f6" };
let segments: Promise<Worker> | null = null;
function getSegments(): Promise<Worker> {
  segments ??= createWorker(SEGMENTS.lang, 1, { langPath: SEGMENTS.langPath, gzip: false }).catch((e) => {
    segments = null;
    throw e;
  });
  return segments;
}

function getWorker(): Promise<Worker> {
  worker ??= createWorker("eng").catch((e) => {
    worker = null;
    throw e;
  });
  return worker;
}

const width = (b: Bbox) => b.x1 - b.x0;
/**
 * A number as it may have been meant: without the sign in front that OCR made something else of, and with a
 * decimal point that thermal print turned into a dash ("500-00"). Only good for picking what to read again:
 * the second read, digits only, has to come out the same.
 */
const loosely = (text: string) => text.replace(/^\D+/, "").replace(/(\d)[-~](\d{2})$/, "$1.$2");
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/**
 * Where a number's digits start inside its word. The ₹ sign isn't in the English model: it comes out as
 * another sign (¥, %) or fused with the first digit into one glyph twice as wide as the rest. Either
 * way it is left out, and reported as a sign of money when it is one of those.
 */
function digitsStart(w: Word): { left: number; sign: boolean } | null {
  const digits = w.symbols.filter((s) => /\d/.test(s.text));
  if (!digits.length) return null;
  const first = digits[0];
  const typical = digits.length > 1 ? median(digits.slice(1).map((s) => width(s.bbox))) : (w.bbox.y1 - w.bbox.y0) * 0.6;
  // Only a single sign the ₹ is known to come out as, or a real currency sign, means money: "§=5.000" was "Q=5.000"
  const before = w.symbols.slice(0, w.symbols.indexOf(first)).map((s) => s.text).join("");
  const sign = /^[¥%₹$€£]$/.test(before);
  if (width(first.bbox) > typical * 1.6) return { left: Math.round(first.bbox.x1 - typical * 1.15), sign: true };
  return { left: first.bbox.x0, sign };
}

/**
 * A number OCR was unsure of is read a second time, digits only, from just its digits. Only when both reads
 * agree does the number count, at the better of the two confidences; pickAmount decides whether that's enough.
 */
async function reread(w: Worker, image: Blob, word: Word, rotateRadians: number): Promise<OcrWord | null> {
  const start = digitsStart(word);
  const firstRead = parseAmount(loosely(word.text));
  if (!start || firstRead === null) return null;
  const pad = Math.round((word.bbox.y1 - word.bbox.y0) * 0.25);
  // Settings given with the call apply to this read only: Tesseract.js puts the worker's own back after it.
  // The photo is turned by the same angle as the first read, so the word's box lands on the word.
  const { data } = await w.recognize(image, {
    rectangle: { left: Math.max(0, start.left - 2), top: Math.max(0, word.bbox.y0 - pad), width: word.bbox.x1 - start.left + pad, height: word.bbox.y1 - word.bbox.y0 + 2 * pad },
    rotateRadians,
    ...tess({ tessedit_char_whitelist: "0123456789.,", tessedit_pageseg_mode: PSM.SINGLE_LINE }),
  });
  const text = data.text.trim();
  if (parseAmount(text) !== firstRead) return null;
  // two reads that agree are worth the better of the two
  return { text, confidence: Math.max(word.confidence, data.confidence), money: start.sign };
}

/** Tesseract parameters given with a single call (Tesseract.js's types only list its own options there). */
const tess = (params: Record<string, string>) => params as unknown as Partial<RecognizeOptions>;

/** One photo at a time: Tesseract has one worker and would queue them anyway, and a photo's reads stay together. */
let queue: Promise<unknown> = Promise.resolve();
function queued<T>(work: (w: Worker) => Promise<T>, empty: T): Promise<T> {
  const run = queue.then(async () => {
    clearTimeout(idle);
    try {
      return await work(await getWorker());
    } catch {
      return empty;
    } finally {
      idle = setTimeout(() => {
        for (const w of [worker, segments]) void w?.then((x) => x.terminate()).catch(() => {});
        worker = segments = null;
      }, IDLE_MS);
    }
  });
  queue = run;
  return run;
}

/**
 * The page layouts a photo is read with, in turn, until one gives `use` something. A bill reads best as
 * one block of text; a pump display or a screenshot, with its numbers set apart in big type, reads best
 * with the layout found automatically.
 */
const LAYOUTS = [PSM.SINGLE_BLOCK, PSM.AUTO];

/** The lines of text on a photo, handed to `use` layout by layout until it finds what it wants; its last answer otherwise. */
export function readText<T>(photo: Blob, use: (lines: OcrLine[]) => { found: boolean; value: T }, empty: T): Promise<T> {
  return queued(async (w) => {
    const image = await prepareForOcr(photo).catch(() => photo);
    let value = empty;
    for (const layout of LAYOUTS) {
      const r = use(await linesWith(w, image, layout));
      value = r.value;
      if (r.found) break;
    }
    return value;
  }, empty);
}

async function linesWith(w: Worker, image: Blob, layout: PSM): Promise<OcrLine[]> {
  // a photo taken a little tilted is turned straight first
  const { data } = await w.recognize(image, { rotateAuto: true, ...tess({ tessedit_pageseg_mode: layout }) }, { blocks: true, text: false });
  const rotateRadians = data.rotateRadians ?? 0;
  const read = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  // the tallest unsure numbers first: on a pump display the amount is the biggest text
  const unsure = read.flatMap((l) => l.words).filter((x) => x.confidence < MIN_WORD_CONFIDENCE && parseAmount(loosely(x.text)) !== null)
    .sort((a, b) => (b.bbox.y1 - b.bbox.y0) - (a.bbox.y1 - a.bbox.y0)).slice(0, MAX_REREADS);
  const fixed = new Map<Word, OcrWord>();
  for (const x of unsure) {
    const again = await reread(w, image, x, rotateRadians);
    if (again) fixed.set(x, again);
  }
  return read.map((l) => ({
    words: l.words.map((x) => fixed.get(x) ?? { text: x.text, confidence: x.confidence }),
    height: l.bbox.y1 - l.bbox.y0,
  }));
}

/**
 * Every run of digits on a photo, read with digits only and the text taken as scattered: for an
 * odometer, which is one long number on a dashboard full of other things.
 */
export function readDigits(photo: Blob): Promise<OcrWord[]> {
  return queued(async (w) => {
    const { data } = await w.recognize(photo, { rotateAuto: true, ...tess({ tessedit_char_whitelist: "0123456789.", tessedit_pageseg_mode: PSM.SPARSE_TEXT }) }, { blocks: true, text: false });
    return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((x) => ({ text: x.text, confidence: x.confidence })))));
  }, []);
}

/** A photo is searched for its "ODO" label for this long at most: a slow phone gives up, it does not hang. */
const LOOK_MS = 8000;
/** A piece of the photo is read for labels at this length along its longer side: an "ODO" is then some 25 px tall or more. */
const TILE_EDGE = 1800;
/** The reading is read twice, prepared two ways, and must come out the same: at this height sharp, and at this one softened. */
const READS = [{ height: 150, blur: 0 }, { height: 90, blur: 1.5 }];
const DIGITS = { tessedit_char_whitelist: "0123456789." };

/** The words of a read of a piece of the photo, each with its box in the photo's own pixels. */
const found = (data: { blocks: { paragraphs: { lines: { words: Word[] }[] }[] }[] | null }, at: Box, zoom: number): Found[] =>
  (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((word) => ({
    text: word.text, confidence: word.confidence,
    box: { x: at.x + word.bbox.x0 / zoom, y: at.y + word.bbox.y0 / zoom, w: width(word.bbox) / zoom, h: (word.bbox.y1 - word.bbox.y0) / zoom },
  })))));

/**
 * The odometer of a digital cluster, as the one word pickOdometer is given, or nothing. Three steps,
 * because no single read gets it. The English model looks for the "ODO" label, on the photo piece
 * by piece (labelTiles). The digits beside or under the label are found by their shape
 * (findReading), not by Tesseract. Then the segment model reads that row alone, twice, prepared
 * two ways. It counts only when both reads are the same and have as many digits as there are
 * digit shapes, at the less sure of the two: anything else is no answer, never a guess.
 */
export function readDisplay(photo: Blob): Promise<OcrWord[]> {
  return queued(async (w) => {
    const bitmap = await createImageBitmap(photo);
    try {
      const frame = { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
      const until = performance.now() + LOOK_MS;
      for (const { box, zoom: more, local } of labelTiles(frame)) {
        if (performance.now() > until) break;
        const fit = Math.min(3, TILE_EDGE / Math.max(box.w, box.h)) * more;
        const labels = await w.recognize(await cropForOcr(bitmap, box, fit), tess({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, thresholding_method: local ? "2" : "0" }), { blocks: true, text: false });
        const label = odoLabel(found(labels.data, box, fit))?.box;
        if (!label) continue;

        // the label at 24 px: enough to tell a digit's segments from the gaps between digits
        const region = readingRegion(label, frame), zoom = 24 / label.h;
        const grey = greyOf(bitmap, region, zoom);
        const reading = findReading(grey.lum, grey.w, grey.h, { x: (label.x - region.x) * zoom, y: (label.y - region.y) * zoom, w: label.w * zoom, h: label.h * zoom });
        if (!reading) return [];
        // cut close, so the unit beside the last digit stays out; the room a line needs is added as plain white
        const crop = { x: region.x + (reading.box.x - 2) / zoom, y: region.y + (reading.box.y - 2) / zoom, w: (reading.box.w + 4) / zoom, h: (reading.box.h + 4) / zoom };

        const s = await getSegments();
        const reads: { text: string; confidence: number }[] = [];
        for (const { height, blur } of READS) {
          const { data } = await s.recognize(await cropForOcr(bitmap, crop, height / crop.h, blur, Math.round(height * 0.3)), tess({ ...DIGITS, tessedit_pageseg_mode: PSM.SINGLE_LINE }), { blocks: true, text: true });
          const text = data.text.trim().replace(",", ".");
          // as many digits as there are digit shapes, and the same both times
          if (!/^\d+(\.\d)?$/.test(text) || text.replace(".", "").length !== reading.digits || (reads.length && text !== reads[0].text)) return [];
          reads.push({ text, confidence: data.confidence });
        }
        return [{ text: reads[0].text, confidence: Math.min(...reads.map((r) => r.confidence)) }];
      }
      return [];
    } finally {
      bitmap.close();
    }
  }, []);
}
