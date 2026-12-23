// The little drawing of a stage on the PICK A STAGE screen: north up, the way the tablet shows it.
import { h } from './dom.js';

/** Accepts [[x, z], …], [{x, z}, …] or a Stage. @returns {number[][]} */
export function routePoints(source) {
  if (!source) return [];
  if (source.px && source.pz) {
    const out = [];
    for (let i = 0; i < source.n; i += Math.max(1, Math.round(12 / source.ds))) out.push([source.px[i], source.pz[i]]);
    return out;
  }
  return Array.from(source, (p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.z]));
}

/**
 * @param {number[][]} points world x and z in metres, start to finish
 * @param {{ w?: number, h?: number, pad?: number }} [size] in drawing units; the picture scales to its box
 */
export function routeMap(points, { w = 420, h: tall = 236, pad = 28 } = {}) {
  const svg = h('svg', { class: 'route', viewBox: `0 0 ${w} ${tall}`, role: 'img', 'aria-label': 'Map of the stage' });
  if (points.length < 2) return svg;
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = Math.min((w - pad * 2) / Math.max(1, x1 - x0), (tall - pad * 2) / Math.max(1, z1 - z0));
  const X = (x) => w / 2 + (x - (x0 + x1) / 2) * k, Y = (z) => tall / 2 + (z - (z0 + z1) / 2) * k; // north is -z, and up

  // a line every 250 m, so the size of the thing is honest
  const step = 250 * k;
  for (let x = (w / 2) % step; x < w; x += step) svg.append(h('line', { class: 'grid', x1: x, x2: x, y1: 0, y2: tall }));
  for (let y = (tall / 2) % step; y < tall; y += step) svg.append(h('line', { class: 'grid', x1: 0, x2: w, y1: y, y2: y }));

  const d = 'M' + points.map(([x, z]) => `${X(x).toFixed(1)} ${Y(z).toFixed(1)}`).join('L');
  svg.append(h('path', { class: 'verge', d }), h('path', { class: 'road', d, pathLength: 1 }));

  const label = (p, text) => {
    const x = X(p[0]), y = Y(p[1]), inward = x < w / 2 ? 1 : -1;
    return h('text', { x: x + inward * 11, y: y + 4, 'text-anchor': inward > 0 ? 'start' : 'end' }, text);
  };
  const a = points[0], b = points[points.length - 1];
  svg.append(h('rect', { class: 'begin', x: X(a[0]) - 5, y: Y(a[1]) - 5, width: 10, height: 10 }), label(a, 'START'));
  // chequered, two by two
  const fx = X(b[0]) - 6, fy = Y(b[1]) - 6;
  svg.append(h('rect', { class: 'end', x: fx, y: fy, width: 12, height: 12 }), h('path', { class: 'chequer', d: `M${fx} ${fy}h6v12h6v-6h-12z` }), label(b, 'FINISH'));
  // the scale and the north arrow go into the two emptiest corners
  const corners = [[0, 0], [w, 0], [0, tall], [w, tall]].map(([cx, cy]) => ({ cx, cy, room: Math.min(...points.map((p) => Math.hypot(X(p[0]) - cx, Y(p[1]) - cy))) }));
  corners.sort((p, q) => q.room - p.room);
  const [scaleAt, northAt] = corners;
  const bar = 500 * k, sx = scaleAt.cx ? w - 10 - bar : 10, sy = scaleAt.cy ? tall - 9 : 20;
  svg.append(h('path', { class: 'scale', d: `M${sx.toFixed(1)} ${sy - 5}v5h${bar.toFixed(1)}v-5` }), h('text', { class: 'small', x: sx + bar / 2, y: sy - 4, 'text-anchor': 'middle' }, '500 M'));
  const nx = northAt.cx ? w - 16 : 16, ny = northAt.cy ? tall - 34 : 12;
  svg.append(h('path', { class: 'north', d: `M${nx} ${ny + 15}v-14m-4 5 4-6 4 6` }), h('text', { class: 'small', x: nx, y: ny + 26, 'text-anchor': 'middle' }, 'N'));
  return svg;
}
