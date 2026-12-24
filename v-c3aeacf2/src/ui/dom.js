// Tiny helpers for building the page by hand. Text always goes in as text, never as markup.

const SVG = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'text']);

/**
 * h('button', { class: 'go', onclick: fn }, 'START')
 * @param {string} tag
 * @param {Record<string, any> | null} [attrs] `on…` adds a listener. null, undefined and false are left out.
 * @param {...any} kids nodes, strings, arrays of those, or null
 * @returns {any}
 */
export function h(tag, attrs, ...kids) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  node.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false));
  return node;
}

/** Drawn, because the font has no arrows and other fonts draw them differently. */
const ARROWS = { left: 'M10 2 4 8l6 6z', right: 'M6 2l6 6-6 6z', up: 'M2 10l6-6 6 6z', down: 'M2 6l6 6 6-6z' };
/** @param {keyof typeof ARROWS} dir */
export const arrow = (dir) => h('svg', { class: 'ico', viewBox: '0 0 16 16', 'aria-hidden': 'true' }, h('path', { d: ARROWS[dir] }));

/**
 * A bend as a road sign would draw it, tighter with each level: 1 soft, 2 normal, 3 hard, 4 U-turn. Goes left.
 * @param {1|2|3|4} level
 */
export function bend(level) {
  const [path, x, y, dx, dy] = /** @type {[string, number, number, number, number][]} */ ([
    ['M14.5 22V15Q14.5 9 9.5 4', 9, 3.4, -0.64, -0.77],
    ['M16 22V14Q16 7.5 6 7.5', 4.6, 7.5, -1, 0],
    ['M17 22V6.5L6 14.5', 5, 15.2, -0.81, 0.59],
    ['M18 22V9.5A5.5 5.5 0 0 0 7 9.5V16', 7, 17.6, 0, 1],
  ])[level - 1];
  // two short strokes swept back from the tip
  const barb = (turn) => { const c = Math.cos(turn), s = Math.sin(turn); return `${(x + 6 * (dx * c - dy * s)).toFixed(1)} ${(y + 6 * (dx * s + dy * c)).toFixed(1)}`; };
  return h('svg', { class: 'bend', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    h('path', { d: path }), h('path', { d: `M${barb(2.5)}L${x} ${y}L${barb(-2.5)}` }));
}

export const micIcon = () => h('svg', { class: 'ico', viewBox: '0 0 16 16', 'aria-hidden': 'true' },
  h('path', { d: 'M6 1h4v8H6z' }), h('path', { d: 'M3 7h1.5v3h7V7H13v4.5H8.75V14H11v1.5H5V14h2.25v-2.5H3z' }),
  h('path', { class: 'no', d: 'M1 2.1 2.1 1 15 13.9 13.9 15z' }));

/** A key cap. @param {any} face a word or an icon */
export const key = (face) => h('kbd', null, face);

/** 161.374 -> "2:41.37" */
export function clock(seconds) {
  if (!Number.isFinite(seconds)) return '-:--.--';
  const hundredths = Math.round(seconds * 100);
  const s = Math.floor(hundredths / 100) % 60, m = Math.floor(hundredths / 6000);
  return `${m}:${String(s).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`;
}
export const km = (metres) => (metres / 1000).toFixed(2);
