// Keeps the painted signs: made once, ahead of time, at the size this screen needs. A sign takes a tenth of a
// second to paint, which is fine while loading and not fine in the middle of a corner.
import { PAINT_FONT, paintSign } from './paint.js';
import { COUNT, DIRT, NEW_BEST, TITLE, VERDICTS, verdict } from './signs.js';

/** Every sign and how wide it is shown, in rem (style.css sizes them the same way). */
const SIGNS = {
  title: { sign: TITLE, rem: 36 },
  dirt: { sign: DIRT, rem: 17 },
  tree: { sign: VERDICTS.tree, rem: 72 },
  roll: { sign: VERDICTS.roll, rem: 72 },
  lost: { sign: VERDICTS.lost, rem: 58 },
  fall: { sign: VERDICTS.fall, rem: 76 },
  3: { sign: COUNT[3], rem: 15 },
  2: { sign: COUNT[2], rem: 15.8 },
  1: { sign: COUNT[1], rem: 13.4 },
  0: { sign: COUNT[0], rem: 34 },
  best: { sign: NEW_BEST, rem: 27 },
};
const MAX_WIDTH = 1300; // px. Brush marks do not get better beyond this, only slower.

export function createPaintShop() {
  /** @type {Map<string, HTMLCanvasElement>} */
  const shelf = new Map();
  let fontIn = false;
  const font = Promise.resolve(document.fonts?.load(`80px "${PAINT_FONT}"`, "NO! TREE'D.")).catch(() => {}).then(() => { fontIn = true; });

  /** A word that is not in stock: CACTUS'D. @param {string} text */
  function order(text) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `400px "${PAINT_FONT}"`;
    const wide = Math.round(ctx.measureText(text).width + text.length * 14) + 90;
    return { sign: verdict(text, wide, 7), rem: Math.min(76, wide * 0.0503) };
  }

  /** @param {keyof typeof SIGNS | number | string} name one of the above, or any word in capitals @returns {HTMLCanvasElement} */
  function sign(name) {
    const { sign: spec, rem } = SIGNS[name] || order(String(name));
    const width = Math.min(MAX_WIDTH, Math.ceil(rem * parseFloat(getComputedStyle(document.documentElement).fontSize) * (window.devicePixelRatio || 1)));
    const ready = shelf.get(String(name));
    // good enough unless the window has grown a lot since
    if (ready && ready.width > width * 0.65) return ready;
    const canvas = paintSign(spec, width);
    canvas.className = 'paint';
    canvas.setAttribute('aria-hidden', 'true');
    if (fontIn) shelf.set(String(name), canvas);
    return canvas;
  }

  return {
    sign,
    /** Resolves when lettering can be painted. */
    font,
    /** Paint them all, one per breath, so the loading screen keeps moving. */
    async stock() {
      await font;
      for (const name of /** @type {(keyof typeof SIGNS)[]} */ (Object.keys(SIGNS))) {
        await new Promise((r) => setTimeout(r, 30));
        sign(name);
      }
    },
  };
}
