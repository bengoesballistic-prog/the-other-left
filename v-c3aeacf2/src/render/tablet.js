// The navigator's map: a battered field tablet, and the road on its screen.
//
// The screen is what the navigator lives by, so it obeys three rules:
//   - the road ahead always points up, and turns smoothly
//   - big shapes, few colours; nothing small matters
//   - no arrows and no advice. Reading the bends is the player's job.
import * as THREE from '../../vendor/three.module.js';
import { CABIN } from '../core/layout.js';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle, hash2 } from '../core/math.js';
import { Kit, kitMaterial, paintText, roundRect, steps } from './carBody.js';

/** @typedef {import('../types').Stage} Stage */
/** @typedef {import('../types').Run} Run */

// ================================================================ the map

// The picture is laid out on a 1024 x 720 sheet, whatever the real canvas size.
const W = 1024, H = 720;
const CAR_X = W / 2, CAR_Y = 536;                 // the arrow sits in the lower third
const NEAR = 110, FAR = 220, MORE = 7;            // metres visible ahead: crawling, flat out, and for every m/s beyond that
const REDRAW = 1 / 30;

const THEMES = {
  dark: {
    ground: '#0b0905', grid: '#1b160c', ring: '#2c2413',
    rim: '#1f180c', other: '#42361f', past: '#6a5630',
    edge: '#6b4308', ahead: '#ffb52e', core: '#ffd77d', gap: '#0b0905',
    mud: '#5a2f0e', mudRim: '#2c1503', ink: '#1d1002', paper: '#fff0c9',
    arrow: '#ff4a17', arrowRim: '#fff4d8', arrowEdge: '#1a0c02', pill: '#1a140a', pillRim: '#6a5630', text: '#ffd98c',
    snow: '#7d8f9c', snowRim: '#2a3942', sand: '#8a6a24', sandRim: '#3a2a0c', wet: '#2f5f78', wetRim: '#12303f', chaff: '#8c7a35', chaffRim: '#383010',
    water: '#10242c', ice: '#152126', rock: '#241a10', field: '#17170a', building: '#4a3a1e', track: '#2b2312', shore: '#2c4c58', fence: '#33291a', contour: '#1c1710', name: '#7a6538',
  },
  light: {
    ground: '#e9e0c8', grid: '#dcd1b4', ring: '#c9bb97',
    rim: '#b3a481', other: '#cfc3a2', past: '#b19f78',
    edge: '#3d1802', ahead: '#e2600c', core: '#ff8b32', gap: '#e9e0c8',
    mud: '#4a260b', mudRim: '#221004', ink: '#241002', paper: '#fff6de',
    arrow: '#16202b', arrowRim: '#fffaf0', arrowEdge: '#16202b', pill: '#f7f0dc', pillRim: '#8d7c55', text: '#2b1c0a',
    snow: '#8fb3c8', snowRim: '#4f7186', sand: '#b98a2c', sandRim: '#6e4e10', wet: '#4d8fb0', wetRim: '#24566e', chaff: '#b7a04a', chaffRim: '#6b5c1e',
    water: '#b9d3da', ice: '#d3e2e6', rock: '#d3c3a2', field: '#dfdcae', building: '#a08c62', track: '#cdbf9c', shore: '#7ea5b0', fence: '#bfae88', contour: '#dccfae', name: '#8d7c55',
  },
};

/** Which samples a line needs to stay within `slack` metres of the real one (Douglas-Peucker). */
function simplify(px, pz, from, to, slack, out) {
  const ax = px[from], az = pz[from], bx = px[to] - ax, bz = pz[to] - az, l = Math.hypot(bx, bz) || 1;
  let worst = slack, at = -1;
  for (let i = from + 1; i < to; i++) {
    const d = Math.abs((px[i] - ax) * bz - (pz[i] - az) * bx) / l;
    if (d > worst) { worst = d; at = i; }
  }
  if (at < 0) { out.push(to); return; }
  simplify(px, pz, from, at, slack, out);
  simplify(px, pz, at, to, slack, out);
}

const mixHex = (a, b, t) => {
  const p = (s, i) => parseInt(s.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(lerp(p(a, i), p(b, i), t)).toString(16).padStart(2, '0')).join('');
};

/** What comes down from above, in one word: whoever has the map is the only one who can know. */
const FALLS = { snow: 'BRANCH', dust: 'DUST', gulls: 'GULLS', husks: 'CHAFF', mud: 'MUD', rain: 'WATER' };

/** m, as the crow flies: how far the end of the next corner is from the end of this one, typically */
function stride({ corners, px, pz, ds }) {
  const all = [];
  for (let k = 0; k + 1 < corners.length; k++) {
    const i = Math.round(corners[k].s1 / ds), to = Math.min(px.length - 1, Math.round(corners[k + 1].s1 / ds)); let far = 0;
    for (let j = i; j <= to; j += 2) far = Math.max(far, Math.hypot(px[j] - px[i], pz[j] - pz[i]));
    all.push(far);
  }
  return all.length ? all.sort((a, b) => a - b)[all.length >> 1] : 75;
}

/** What a nasty patch looks like on the map, by what it does to the windscreen. */
const PATCH = { mud: ['mud', 'mudRim'], snow: ['snow', 'snowRim'], dust: ['sand', 'sandRim'], rain: ['wet', 'wetRim'], gulls: ['sand', 'sandRim'], husks: ['chaff', 'chaffRim'] };

/** Draws the stage on a canvas. Knows nothing about 3D, so it could just as well sit in a menu. */
export class StageMap {
  /** @param {number} [pixels] canvas width */
  constructor(pixels = W) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = pixels;
    this.canvas.height = Math.round((pixels * H) / W);
    this.g = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d', { alpha: false }));
    this.q = pixels / W;
    /** @type {Stage | null} */
    this.stage = null;
  }

  /** @param {Stage} stage */
  setStage(stage) {
    this.stage = stage;
    const { px, pz, n, ds } = stage;
    this.patch = PATCH[stage.place?.glass] || PATCH.mud;
    this.falls = FALLS[stage.place?.glass] || FALLS.mud;
    /** The forest is what the zoom was made for. Where corners are further apart, the map has to show more, or the next one is not on it */
    this.wide = clamp(stride(stage) / 75, 1, 1.5);
    /** what lies beside the road, as the place describes it */
    this.land = (stage.map || []).filter((m) => m.points?.length).map((m) => {
      const path = new Path2D(); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      m.points.forEach(([x, z], i) => { path[i ? 'lineTo' : 'moveTo'](x, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
      if (m.fill) path.closePath();
      return { path, fill: m.fill, line: m.line, width: m.width || 3, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    });
    this.names = (stage.map || []).filter((m) => m.label);
    /** indices of the samples worth drawing */
    this.kept = [0];
    this.strips = [];
    const block = Math.max(8, Math.round(48 / ds));
    for (let a = 0; a < n - 1; a += block) {
      const b = Math.min(n - 1, a + block), idx = [a];
      simplify(px, pz, a, b, 0.1, idx);
      this.kept.push(...idx.slice(1));
      const path = new Path2D();
      path.moveTo(px[a], pz[a]);
      let x0 = px[a], x1 = x0, z0 = pz[a], z1 = z0;
      for (const i of idx) { path.lineTo(px[i], pz[i]); x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
      this.strips.push({ path, end: b * ds, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 });
    }
    // one ragged blob per mud patch, in units of its own half length and half width
    this.blobs = stage.puddles.map((_, k) => {
      const p = new Path2D(), m = 22;
      for (let i = 0; i <= m; i++) {
        const a = (i / m) * Math.PI * 2, r = 0.86 + 0.26 * hash2(i % m, k, 5);
        p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      for (let i = 0; i < 5; i++) {
        const a = hash2(i, k, 8) * Math.PI * 2, r = 1.25 + 0.3 * hash2(i, k, 9), s = 0.08 + 0.1 * hash2(i, k, 10);
        p.moveTo(Math.cos(a) * r + s, Math.sin(a) * r); p.arc(Math.cos(a) * r, Math.sin(a) * r, s, 0, 7);
      }
      return p;
    });
  }

  /** Road heading at distance s. */
  yawAt(s) {
    const { yaw, ds, n } = /** @type {Stage} */ (this.stage);
    const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f);
    return lerp(yaw[i], yaw[i + 1], f - i);
  }
  _point(s) {
    const { px, pz, ds, n } = /** @type {Stage} */ (this.stage);
    const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f), t = f - i;
    return [lerp(px[i], px[i + 1], t), lerp(pz[i], pz[i + 1], t)];
  }
  /** Centreline between two distances. */
  _line(s0, s1) {
    const { px, pz, ds } = /** @type {Stage} */ (this.stage), K = this.kept, p = new Path2D();
    let a = 0, b = K.length;
    while (a < b) { const m = (a + b) >> 1; if (K[m] * ds <= s0) a = m + 1; else b = m; }
    const start = this._point(s0), end = this._point(s1);
    p.moveTo(start[0], start[1]);
    for (; a < K.length && K[a] * ds < s1; a++) p.lineTo(px[K[a]], pz[K[a]]);
    p.lineTo(end[0], end[1]);
    return p;
  }

  /**
   * @param {{ x: number, z: number, s: number, heading: number, carYaw: number, range: number, theme: 'dark'|'light', note?: string }} v
   *   heading = world yaw that points up on the screen, range = metres shown ahead of the car
   */
  draw(v) {
    const { g, q, stage } = this, c = THEMES[v.theme] || THEMES.dark;
    g.setTransform(q, 0, 0, q, 0, 0);
    g.fillStyle = c.ground;
    g.fillRect(0, 0, W, H);
    if (!stage) return;
    const k = CAR_Y / v.range, ca = Math.cos(v.heading), sa = Math.sin(v.heading);
    const ex = CAR_X - k * (ca * v.x - sa * v.z), ey = CAR_Y - k * (sa * v.x + ca * v.z);
    const onGround = () => g.setTransform(q * k * ca, q * k * sa, -q * k * sa, q * k * ca, q * ex, q * ey);
    const onGlass = () => g.setTransform(q, 0, 0, q, 0, 0);
    const toGlass = (x, z) => [ex + k * (ca * x - sa * z), ey + k * (sa * x + ca * z)];
    const metres = (px) => px / k;

    // --- faint paper grid (50 m) and distance rings, so speed and distance can be felt
    onGround();
    const reach = 760 / k, cell = 50;
    // --- water, fields, tracks that lead nowhere: under everything else, and quiet
    g.lineJoin = g.lineCap = 'round';
    for (const m of this.land) {
      if (Math.hypot(m.x - v.x, m.z - v.z) > m.r + reach) continue;
      if (m.fill) { g.fillStyle = c[m.fill] || c.field; g.fill(m.path); }
      if (m.line) { g.strokeStyle = c[m.line] || c.track; g.lineWidth = Math.max(metres(4), m.width); g.stroke(m.path); }
    }
    g.lineWidth = metres(2.5);
    g.strokeStyle = c.grid;
    g.beginPath();
    for (let x = Math.ceil((v.x - reach) / cell) * cell; x < v.x + reach; x += cell) { g.moveTo(x, v.z - reach); g.lineTo(x, v.z + reach); }
    for (let z = Math.ceil((v.z - reach) / cell) * cell; z < v.z + reach; z += cell) { g.moveTo(v.x - reach, z); g.lineTo(v.x + reach, z); }
    g.stroke();
    onGlass();
    g.strokeStyle = c.ring;
    g.lineWidth = 3;
    for (let r = 50; r * k < 640; r += 50) { g.beginPath(); g.arc(CAR_X, CAR_Y, r * k, -Math.PI * 0.93, -Math.PI * 0.07); g.stroke(); }

    // --- the road
    const fat = 24 + 5.4 * k;                                      // px. Much wider than life, a little slimmer when zoomed out so hairpins stay open
    const line = 4.5 + 0.7 * k;
    onGround();
    g.lineJoin = 'round';
    // how far ahead it glows: past the top of the screen, then it sinks back into the rest of the stage
    const s0 = clamp(v.s, 0, stage.length), bright = v.range * 1.25, fade = v.range * 0.8, parts = 20;
    const cx = v.x - Math.sin(v.heading) * 150 / k, cz = v.z - Math.cos(v.heading) * 150 / k;   // middle of the picture
    const seen = this.strips.filter((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + 640 / k);
    const stroke = (path, width, colour, cap = 'round') => { g.lineCap = /** @type {CanvasLineCap} */ (cap); g.lineWidth = metres(width); g.strokeStyle = colour; g.stroke(path); };
    for (const p of seen) stroke(p.path, fat * 0.8 + line * 2, c.rim);
    for (const p of seen) stroke(p.path, fat * 0.8, p.end <= s0 ? c.past : c.other);
    stroke(this._line(Math.max(0, s0 - 60), s0), fat * 0.8, c.past, 'butt');
    const ahead = this._line(s0, Math.min(stage.length, s0 + bright)), rest = [];
    for (let i = parts - 1; i >= 0; i--) {
      const a = s0 + bright + (fade * i) / parts - 1.5, b = a + fade / parts + 3;
      if (a < stage.length - 1) rest.push([this._line(a, Math.min(stage.length, b)), (i + 0.5) / parts]);
    }
    for (const [p, t] of rest) stroke(p, lerp(fat, fat * 0.8, t) + line * 2, mixHex(c.edge, c.rim, t), 'butt');
    stroke(ahead, fat + line * 2 + 14, c.gap, 'butt');             // a moat, so two bits of road side by side never read as one
    stroke(ahead, fat + line * 2, c.edge);
    for (const [p, t] of rest) stroke(p, lerp(fat, fat * 0.8, t), mixHex(c.ahead, c.other, t), 'butt');
    stroke(ahead, fat, c.ahead);
    for (const [p, t] of rest) if (t < 0.6) stroke(p, fat * 0.42 * (1 - t), mixHex(c.core, mixHex(c.ahead, c.other, t), t / 0.6), 'butt');
    stroke(ahead, fat * 0.42, c.core);

    // --- mud, crests, start and finish
    const lift = fat / k / 4.7;                                    // the drawn road is this much wider than the real one
    stage.puddles.forEach((m, i) => {
      if (Math.hypot(m.x - cx, m.z - cz) > 700 / k) return;
      const live = m.s > s0 - 25 && m.s < s0 + bright + fade * 0.5;
      const [x, z] = this._point(m.s), a = this.yawAt(m.s), off = m.lat * lift * 0.8;
      g.save();
      g.translate(x + Math.cos(a) * off, z - Math.sin(a) * off);
      g.rotate(-a);
      g.scale(Math.max(metres(fat * 0.36), Math.min(m.wid, 5) * lift * 0.56), Math.max(metres(25), m.len * 0.62));
      g.globalAlpha = live ? 1 : 0.45;
      g.lineWidth = 0.26;
      g.strokeStyle = c[this.patch[1]]; g.stroke(this.blobs[i]);
      g.fillStyle = c[this.patch[0]]; g.fill(this.blobs[i]);
      g.restore();
    });
    /** A word on a small plate next to the road: upright, whole, and never on top of the line. */
    const plate = (word, u, w, turn, gap, size) => {
      const wide = paintText(g, word, 0, -200, size, { weight: 1.5 }), beside = Math.abs(Math.cos(turn)) > 0.7, pad = size * 0.4;
      const tx = clamp(beside ? (u < W * 0.55 ? u + gap + pad * 1.6 : u - gap - pad * 1.6 - wide) : u - wide / 2, 26, W - 26 - wide);
      const ty = clamp(beside ? w : w - gap - size * 1.15, 44, H - 44);
      g.fillStyle = c.pill; g.strokeStyle = c.pillRim; g.lineWidth = size / 9.5;
      g.beginPath(); g.roundRect(tx - pad, ty - size * 0.84, wide + pad * 2, size * 1.68, size * 0.32); g.fill(); g.stroke();
      paintText(g, word, tx, ty, size, { weight: 1.5, ink: c.text });
    };
    for (const m of stage.crests) {
      if (m.s < s0 - 30 || m.s > s0 + bright + fade * 0.4) continue;
      // bars across the road and the word. Nothing pointed: on this map an arrowhead means left or right
      const [x, z] = this._point(m.s), w = metres(fat * 0.42), h = metres(9);
      g.save();
      g.translate(x, z); g.rotate(-this.yawAt(m.s));
      g.lineCap = 'butt'; g.lineWidth = metres(7); g.strokeStyle = c.ink;
      g.beginPath();
      for (const d of [-1, 1]) { g.moveTo(-w, h * d); g.lineTo(w, h * d); }
      g.stroke();
      g.restore();
      const [u, v2] = toGlass(x, z);
      if (m.s > s0 && u > 0 && u < W && v2 > 0 && v2 < H) { onGlass(); plate('JUMP', u, v2, v.heading - this.yawAt(m.s), fat / 2 + 4, 27); onGround(); }
    }
    for (const m of stage.drops || []) {
      if (m.s < s0 - 20 || m.s > s0 + bright + fade * 0.4) continue;
      // three drops across the road, and what they are
      const [x, z] = this._point(m.s), w = metres(fat * 0.3);
      g.save();
      g.translate(x, z); g.rotate(-this.yawAt(m.s));
      for (const d of [-1, 0, 1]) {
        g.beginPath(); g.arc(d * w, metres(d ? 6 : -8), metres(6.5), 0, 7);
        g.lineWidth = metres(5); g.strokeStyle = c[this.patch[1]]; g.stroke(); g.fillStyle = c[this.patch[0]]; g.fill();
      }
      g.restore();
      const [u, v2] = toGlass(x, z);
      if (m.s > s0 && u > 0 && u < W && v2 > 0 && v2 < H) { onGlass(); plate(this.falls, u, v2, v.heading - this.yawAt(m.s), fat / 2 + 4, 27); onGround(); }
    }
    // where the weather begins: two ragged lines across the road, and what one drives into
    for (const m of stage.fronts || []) {
      if (!m.word || m.from < s0 - 30 || m.from > s0 + bright + fade * 0.4) continue;
      const [x, z] = this._point(m.from), w = metres(fat * 0.62);
      g.save();
      g.translate(x, z); g.rotate(-this.yawAt(m.from)); g.lineCap = g.lineJoin = 'round'; g.lineWidth = metres(6); g.strokeStyle = c[this.patch[0]];
      for (const d of [-1, 1]) { g.beginPath(); for (let i = 0; i <= 8; i++) g[i ? 'lineTo' : 'moveTo'](w * (i / 4 - 1), metres(9 * d + (i % 2 ? 4 : -4))); g.stroke(); }
      g.restore();
      const [u, v2] = toGlass(x, z);
      if (m.from > s0 && u > 0 && u < W && v2 > 0 && v2 < H) { onGlass(); plate(m.word, u, v2, v.heading - this.yawAt(m.from), fat / 2 + 4, 27); onGround(); }
    }
    const gate = (s, name, chequered) => {
      const [x, z] = this._point(s), [u, w] = toGlass(x, z);
      if (u < -120 || u > W + 120 || w < -80 || w > H + 80) return;
      const turn = v.heading - this.yawAt(s);
      g.save();
      onGlass();
      g.translate(u, w); g.rotate(turn);
      const half = fat / 2 + 17, rows = chequered ? 3 : 1, size = chequered ? 11 : 15, cols = Math.round((half * 2) / size);
      g.fillStyle = c.ink; g.fillRect(-half - 5, (-rows * size) / 2 - 5, half * 2 + 10, rows * size + 10);
      g.fillStyle = c.paper;
      if (chequered) { for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if ((i + j) % 2) g.fillRect(-half + (i * half * 2) / cols, (j - rows / 2) * size, (half * 2) / cols, size); } else g.fillRect(-half, -size / 2, half * 2, size);
      g.restore();
      onGlass();
      plate(name, u, w, turn, half, 38);
      onGround();
    };
    gate(stage.startS, 'START', false);
    gate(stage.finishS, 'FINISH', true);

    // --- a few names, small, out of the way of everything
    onGlass();
    for (const m of this.names) {
      const [u, w] = toGlass(m.x, m.z), wide = paintText(g, m.label, 0, -200, 24, { weight: 1.2 });
      if (u > -wide && u < W + wide && w > -30 && w < H - 110) paintText(g, m.label, u - wide / 2, w, 24, { weight: 1.2, ink: c.name });
    }

    // --- the car
    g.save();
    g.translate(CAR_X, CAR_Y);
    g.rotate(-wrapAngle(v.carYaw - v.heading));                    // yaw + is left, canvas angles + are clockwise
    g.beginPath(); g.moveTo(0, -46); g.lineTo(33, 34); g.lineTo(0, 17); g.lineTo(-33, 34); g.closePath();
    g.strokeStyle = c.arrowEdge; g.lineWidth = 26; g.stroke();
    g.strokeStyle = c.arrowRim; g.lineWidth = 14; g.stroke();
    g.fillStyle = c.arrow; g.fill();
    g.restore();

    // --- how far to go
    const left = Math.max(0, stage.finishS - v.s), text = v.note || (left >= 995 ? `${(left / 1000).toFixed(1)} KM` : `${Math.round(left / 10) * 10} M`);
    const wide = paintText(g, text, 0, -200, 50, { weight: 1.35 });     // off the sheet, only to measure it
    g.fillStyle = c.pill; g.strokeStyle = c.pillRim; g.lineWidth = 4;
    g.beginPath(); g.roundRect(22, H - 98, wide + 106, 80, 14); g.fill(); g.stroke();
    paintText(g, text, 104, H - 58, 50, { weight: 1.35, ink: c.text });
    g.fillStyle = c.text;                                          // a chequered flag
    g.fillRect(42, H - 86, 5, 56);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.fillRect(47 + i * 10, H - 86 + j * 10, 10, 10);
  }
}

// ================================================================ the thing itself

const SIZE = CABIN.tabletSize;
const LCD = { w: 0.234, h: 0.1645, y: 0.0032 };   // the lit part. Its shape matches the map sheet
const GLASS = { w: LCD.w + 0.006, h: LCD.h + 0.006 };
const FRONT = SIZE.z / 2;

/** Small print on the case. [x, y, w, h] in the 1024 x 512 sheet; metres on the case are worked out from the height given at use. */
const PRINT = {
  name: [0, 0, 620, 60], left: [0, 70, 300, 90], other: [310, 70, 420, 90], dymo: [0, 170, 330, 56], icons: [340, 170, 440, 56],
  tag: [0, 240, 512, 272], warn: [540, 240, 300, 200], scuffA: [740, 0, 284, 160], scuffB: [850, 240, 170, 250],
};

function paintPrint() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  const cell = (name, fn) => { const [x, y, w, h] = PRINT[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  let seed = 3;
  const rnd = () => hash2(seed++, 77, 1);
  /** wear: scratches out bits of whatever was just drawn */
  const wear = (w, h, n, size) => {
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) { g.globalAlpha = 0.25 + rnd() * 0.75; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * size, 1 + rnd() * size * 0.5); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };
  const tape = (w, h, base) => {
    g.fillStyle = base;
    g.beginPath(); g.moveTo(3, 5);
    for (let i = 0; i <= 14; i++) g.lineTo(w - 3 - rnd() * 7, 4 + ((h - 8) * i) / 14);
    for (let i = 14; i >= 0; i--) g.lineTo(3 + rnd() * 7, 4 + ((h - 8) * i) / 14);
    g.fill();
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(80,55,20,${0.03 + rnd() * 0.07})`; g.fillRect(rnd() * w, 0, 1 + rnd() * 5, h); }
    g.fillStyle = 'rgba(60,40,15,.22)'; g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, w, 6);
    g.globalCompositeOperation = 'source-over';
  };
  cell('name', (w, h) => {
    const wide = paintText(g, 'GUESSMATE', 6, h / 2, 40, { weight: 1.7, stretch: 1.35, track: 0.8, ink: '#c9c3ae' });
    paintText(g, '2000', wide + 26, h / 2, 40, { weight: 0.8, stretch: 1.1, slant: 0.2, ink: '#e0702a' });
    wear(w, h, 90, 5);
  });
  cell('left', (w, h) => { tape(w, h, '#cdbd8e'); paintText(g, 'LEFT', w / 2, h / 2 + 1, 50, { weight: 0.95, wobble: 0.6, align: 'center', ink: '#1c1a18' }); });
  cell('other', (w, h) => { tape(w, h, '#cdbd8e'); paintText(g, 'OTHER LEFT', w / 2, h / 2, 46, { weight: 0.95, wobble: 0.7, align: 'center', ink: '#1c1a18', fit: w - 40 }); });
  cell('dymo', (w, h) => {
    g.fillStyle = '#8f1d14'; g.beginPath(); g.roundRect(2, 4, w - 4, h - 8, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(2, 6, w - 4, 4);
    paintText(g, 'DO NOT DROP', w / 2, h / 2 + 1, 27, { weight: 1, track: 1.7, align: 'center', ink: '#f3ead8', fit: w - 24 });
  });
  cell('icons', () => {                                              // five button legends, 88 px each, mostly rubbed off
    g.strokeStyle = g.fillStyle = '#d8d2bd'; g.lineWidth = 5; g.lineCap = 'round';
    const at = (i, fn) => { g.save(); g.translate(44 + i * 88, 28); fn(); g.restore(); };
    at(0, () => { g.beginPath(); g.arc(0, 1, 13, -1, 4.14); g.moveTo(0, -16); g.lineTo(0, -2); g.stroke(); });
    at(1, () => { g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.stroke(); });
    at(2, () => { g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.moveTo(0, -12); g.lineTo(0, 12); g.stroke(); });
    at(3, () => { g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; g.moveTo(Math.cos(a) * 13, Math.sin(a) * 13); g.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); } g.stroke(); });
    at(4, () => { paintText(g, 'OK', 0, 0, 26, { weight: 1.2, align: 'center', ink: '#d8d2bd' }); });
    wear(440, 56, 130, 7);
  });
  cell('tag', (w, h) => {
    g.fillStyle = '#d9d4c4'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
    g.strokeStyle = '#7a2418'; g.lineWidth = 7; g.beginPath(); g.roundRect(16, 16, w - 32, h - 32, 10); g.stroke();
    paintText(g, 'IF FOUND', w / 2, 66, 50, { weight: 1.7, align: 'center', ink: '#7a2418' });
    paintText(g, 'PLEASE TELL US', w / 2, 128, 40, { weight: 1.2, align: 'center', ink: '#1d1a16' });
    paintText(g, 'WHERE WE ARE', w / 2, 182, 40, { weight: 1.2, align: 'center', ink: '#1d1a16' });
    paintText(g, 'PROPERTY OF CAR 02', w / 2, 230, 18, { weight: 1, align: 'center', ink: '#6b6250' });
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(70,50,25,${rnd() * 0.12})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 2 + rnd() * 26, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    wear(w, h, 60, 8);
  });
  cell('warn', (w, h) => {
    g.fillStyle = '#d99a1c'; g.beginPath(); g.moveTo(w / 2, 14); g.lineTo(w - 40, h - 22); g.lineTo(40, h - 22); g.closePath(); g.fill();
    g.strokeStyle = '#191510'; g.lineWidth = 10; g.lineJoin = 'round'; g.stroke();
    paintText(g, '?', w / 2, h / 2 + 22, 84, { weight: 1.3, align: 'center', ink: '#191510' });
    wear(w, h, 40, 6);
  });
  for (const name of ['scuffA', 'scuffB']) cell(name, (w, h) => {    // pale scratches for the edges of the case
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      g.strokeStyle = `rgba(190,186,170,${0.08 + rnd() * 0.3})`; g.lineWidth = 0.8 + rnd() * 2.2;
      const x = rnd() * w, y = rnd() * h, a = 0.5 + rnd() * 0.9, l = 6 + rnd() * 50;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

/** Greasy fingers on the glass. Grey level = how much light the grease scatters. */
function paintSmudges() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 360;
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 360);
  let seed = 11;
  const rnd = () => hash2(seed++, 5, 3);
  g.globalCompositeOperation = 'lighter';
  const blot = (x, y, r, a) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(255,255,255,${a})`); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 26; i++) blot(rnd() * 512, rnd() * 360, 40 + rnd() * 90, 0.05);
  // prints gather where thumbs reach: the lower corners and the right-hand side
  for (const [x, y, a] of [[40, 300, 0.5], [70, 262, -0.4], [470, 306, -0.6], [446, 262, 0.2], [484, 214, -0.2], [30, 190, 0.7], [404, 332, 0.9], [420, 48, 0.3], [330, 200, 0.5]]) {
    g.save(); g.translate(x, y); g.rotate(a);
    blot(0, 0, 22, 0.09);
    g.lineWidth = 1.1;
    for (let r = 2.5; r < 17; r += 2.4) { g.strokeStyle = `rgba(255,255,255,${0.04 + rnd() * 0.08})`; g.beginPath(); g.ellipse(rnd() * 2, 6 - r * 0.3, r * 0.7, r, 0, 2.6 + rnd(), 6.6 + rnd() * 1.4); g.stroke(); }
    g.restore();
  }
  for (const [x0, y0, x1, y1, w] of [[120, 330, 260, 40, 26], [300, 300, 470, 120, 20], [30, 60, 170, 20, 16]]) {   // sleeve wipes
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.02 + rnd() * 0.05})`; g.lineWidth = 1 + rnd() * 5;
      const o = (i - 4) * (w / 7);
      g.beginPath(); g.moveTo(x0 + o, y0 + rnd() * 20); g.quadraticCurveTo((x0 + x1) / 2 + o + 24, (y0 + y1) / 2 + 24, x1 + o, y1 + rnd() * 20); g.stroke();
    }
  }
  for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.4})`; g.fillRect(rnd() * 512, rnd() * 360, 1 + rnd(), 1 + rnd()); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4;
  return tex;
}

/** Follow a rounded rectangle by distance-like parameter 0..n (n = number of outline points). */
function loop(w, h, r, z, seg = 5) {
  const pts = roundRect(w, h, r, seg), n = pts.length;
  return Object.assign((u) => {
    const f = ((u % n) + n) % n, i = Math.floor(f), t = f - i, a = pts[i], b = pts[(i + 1) % n];
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), z];
  }, { n });
}
/** Skin between two loops. */
function band(kit, a, b) {
  kit.sheet(steps(0, a.n, a.n), [0, 1], (u, v) => { const p = a(u), q = b(u); return [lerp(p[0], q[0], v), lerp(p[1], q[1], v), lerp(p[2], q[2], v)]; });
}

/** The row under the screen: buttons in the middle, a strip of tape either side, where no thumb covers it. */
const CHIN = -SIZE.y / 2 + 0.0092, buttonX = (i) => (i - 2) * 0.0192 - 0.0015;
const CASE = 0x474a42, CASE_DARK = 0x1a1b1a, RUBBER = 0x141516, ORANGE = 0xc85a1c;

function buildCase() {
  const kit = new Kit(), w = SIZE.x, h = SIZE.y, zf = FRONT;
  const y = LCD.y;
  // shell: a chain of rounded frames from the edge of the glass, over the front, round the side, to the back
  kit.paint(CASE_DARK, 0.45);
  const up = (l) => Object.assign((u) => { const p = l(u); return [p[0], p[1] + y, p[2]]; }, { n: l.n });
  const g0 = up(loop(GLASS.w, GLASS.h, 0.004, zf - 0.0014)), g1 = up(loop(GLASS.w + 0.003, GLASS.h + 0.003, 0.005, zf + 0.0002));
  const g2 = up(loop(GLASS.w + 0.005, GLASS.h + 0.005, 0.0055, zf + 0.0002));
  band(kit, g1, g0); band(kit, g2, g1);
  kit.paint(CASE, 0.6);
  const f0 = loop(w - 0.013, h - 0.013, 0.013, zf), f1 = loop(w - 0.005, h - 0.005, 0.017, zf - 0.0035);
  const b1 = loop(w - 0.005, h - 0.005, 0.017, -zf + 0.0035), b0 = loop(w - 0.013, h - 0.013, 0.013, -zf);
  band(kit, f0, g2); band(kit, f1, f0); band(kit, b1, f1); band(kit, b0, b1);
  kit.place([0, 0, -zf], [0, Math.PI, 0], (k) => k.plate(roundRect(w - 0.013, h - 0.013, 0.013, 5)));

  // rubber corners: a C-shaped lip that follows the outline round each corner and thins out at both ends
  const lip = [[-0.0125, 0.0010], [-0.0120, 0.0024], [-0.0015, 0.0026], [0.0022, 0.0006], [0.0032, -0.0036]];
  const prof = [...lip.map(([o, z]) => [o, zf + z]), ...lip.map(([o, z]) => [o, -zf - z]).reverse()];
  const X = (w - 0.005) / 2, Y = (h - 0.005) / 2, R = 0.017, alongX = 0.030, alongY = 0.026, arc = (R * Math.PI) / 2, total = alongX + arc + alongY;
  const corner = (u) => {                                            // top right, from the top edge round to the side
    const d = u * total;
    if (d < alongX) return [X - R - alongX + d, Y, 0, 1];
    if (d < alongX + arc) { const a = (d - alongX) / R; return [X - R + Math.sin(a) * R, Y - R + Math.cos(a) * R, Math.sin(a), Math.cos(a)]; }
    return [X, Y - R - (d - alongX - arc), 1, 0];
  };
  const bumper = (u, v) => {
    const i = Math.min(prof.length - 2, Math.floor(v)), t = v - i, [px, py, nx, ny] = corner(u);
    let o = lerp(prof[i][0], prof[i + 1][0], t), z = lerp(prof[i][1], prof[i + 1][1], t);
    const end = smoothstep(0, 0.07, u) * smoothstep(1, 0.93, u);
    const rib = 1 - 0.55 * Math.max(0, 1 - Math.abs(((u * 11) % 1) - 0.5) / 0.16) * smoothstep(0.24, 0.3, u) * smoothstep(0.76, 0.7, u);
    if (o > 0) o = lerp(-0.0006, o * rib, end); else o = lerp(o * 0.82, o, end);
    z = Math.sign(z) * lerp(zf - 0.0004, Math.abs(z), end * (0.5 + 0.5 * rib));
    return [px + nx * o, py + ny * o, z];
  };
  kit.paint(RUBBER, 0.93);
  const us = steps(0, 1, 44), vs = steps(0, prof.length - 1, prof.length - 1);
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const from = kit.count;
    kit.place([0, 0, 0], [0, 0, 0], (k) => k.sheet(us, vs, bumper), [sx, sy, 1]);
    if (sx < 0 && sy > 0) {                                          // somebody dropped it on this one
      kit.trim(from, (px, py) => {
        const a = px + X, b = Y - py, bite = 0.0165 + 0.0022 * Math.sin((a - b) * 900) + 0.0016 * Math.sin((a - b) * 2300 + 1);
        return bite - Math.hypot(a + 0.004, b + 0.004);
      });
      kit.paint(0x8b8776, 0.95);                                     // paler plastic where it broke
      kit.place([-X + 0.0093, Y - 0.0093, 0], [0, 0, 0.785], (k) => k.box(0.016, 0.0135, zf * 2 + 0.0006, 0.002));
      kit.place([-X + 0.0052, Y - 0.0108, 0.001], [0.3, 0.2, 1.1], (k) => k.box(0.007, 0.006, zf * 2 - 0.002, 0.0015));
      kit.paint(RUBBER, 0.93);
    }
  }

  // buttons along the chin. The fourth has been pressed so often that it stays in
  for (let i = 0; i < 5; i++) {
    const x = buttonX(i), by = CHIN, sunk = i === 3 ? 0.0012 : 0;
    kit.paint(0x0c0c0c, 0.8); kit.place([x, by, zf], [0, 0, 0], (k) => k.box(0.0186, 0.0092, 0.0008));
    kit.paint(i === 0 ? ORANGE : i === 3 ? 0x3c3e3a : 0x2a2b2a, 0.55); kit.place([x, by, zf + 0.0012 - sunk], [0, 0, i === 4 ? 0.05 : 0], (k) => k.box(0.0164, 0.0072, 0.0032, 0.0012));
  }
  // power light
  kit.paint(0x34e05a, 0.4, 0, 0, 1); kit.place([-0.044, h / 2 - 0.0062, zf + 0.0002], [Math.PI / 2, 0, 0], (k) => k.rod(0.0016, 0.0008, 8));
  // screws, one of them missing
  for (const [sx, sy] of [[-1, 1], [1, 1], [1, -1]]) {
    kit.paint(0x8f8d84, 0.42, 0.8);
    kit.place([sx * 0.1253, sy * 0.047, zf], [Math.PI / 2, 0, 0], (k) => k.lathe([[0.0034, 0], [0.0031, 0.0008], [0, 0.0011]], 10));
    kit.paint(0x141414, 0.9);
    kit.place([sx * 0.1253, sy * 0.047, zf + 0.0011], [0, 0, sx + sy * 0.7], (k) => { k.box(0.0044, 0.0009, 0.0002); k.box(0.0009, 0.0044, 0.0002); });
  }
  kit.paint(0x0b0b0b, 0.9);
  kit.place([-0.1253, -0.047, zf], [Math.PI / 2, 0, 0], (k) => k.rod(0.0028, 0.0002, 10));

  // stubby aerial on the top edge
  kit.paint(RUBBER, 0.85);
  kit.place([-0.06, h / 2 - 0.004, -0.001], [0, 0, 0.03], (k) => k.lathe([[0.0062, 0], [0.0062, 0.008], [0.005, 0.0095], [0.0046, 0.031], [0.0036, 0.0345], [0, 0.0352]], 12));
  kit.paint(ORANGE, 0.6);
  kit.place([-0.06, h / 2 + 0.0035, -0.001], [0, 0, 0.03], (k) => k.lathe([[0.0065, 0], [0.0065, 0.0022]], 12));

  // back: battery door, cooling ribs, and the strap a hand goes through
  const back = (x, yy, fn, dz = 0) => kit.place([x, yy, -zf - dz], [0, Math.PI, 0], fn);
  kit.paint(0x3b3e37, 0.65);
  back(0, -0.052, (k) => k.box(0.12, 0.05, 0.003, 0.001));
  kit.paint(0x2c2e2a, 0.7);
  for (let i = 0; i < 7; i++) back(0, 0.03 + i * 0.0075, (k) => k.box(0.15, 0.003, 0.0026));
  kit.paint(0x5b5646, 0.95);
  const strap = (u, v) => [(u - 0.5) * 0.225, 0.012 + (v - 0.5) * 0.042, -zf - 0.0012 - 0.021 * Math.sin(Math.PI * u) ** 0.7];
  kit.sheet(steps(0, 1, 16), [0, 1], (u, v) => strap(1 - u, v));
  kit.sheet(steps(0, 1, 16), [0, 1], (u, v) => { const p = strap(u, v); p[2] += 0.0012; return p; });
  kit.paint(ORANGE, 0.9);
  for (const s of [-1, 1]) back(s * 0.108, 0.012, (k) => k.box(0.016, 0.046, 0.004, 0.0012), 0.001);
  // eyelet for the pen string
  kit.paint(0x8f8d84, 0.4, 0.8);
  kit.place([w / 2 - 0.03, -h / 2 - 0.0005, 0], [0, 0, 0], (k) => k.pipe(steps(0, TAU * 0.875, 7).map((a) => [Math.cos(a) * 0.004, Math.sin(a) * 0.004, 0]), 0.0011, 5, true));
  return kit;
}
const TAU = Math.PI * 2;

/** Stickers and lettering: thin sheets just above the case, all from one picture. */
function buildPrint() {
  const kit = new Kit(), zf = FRONT + 0.0004;
  /** height in metres; width follows from the picture */
  const put = (name, x, y, high, { z = zf, turn = 0, back = false, part = null } = {}) => {
    let [px, py, pw, ph] = PRINT[name];
    if (part) { px += part[0]; pw = part[1]; }
    const wide = (high * pw) / ph;
    kit.place([x, y, back ? -zf - 0.0012 : z], [0, back ? Math.PI : 0, turn], (k) => k.sheet([-0.5, 0.5], [-0.5, 0.5], (u, v) => [u * wide, v * high, 0],
      { uv: (u, v) => [(px + (u + 0.5) * pw) / 1024, 1 - (py + (0.5 - v) * ph) / 512] }));
  };
  put('name', -0.002, SIZE.y / 2 - 0.0062, 0.0066);
  put('left', -0.0675, CHIN + 0.0002, 0.0104, { turn: 0.025 });
  put('other', 0.0683, CHIN - 0.0002, 0.0094, { turn: -0.02 });
  put('dymo', 0.0605, SIZE.y / 2 - 0.0062, 0.0062, { turn: -0.02 });
  for (let i = 0; i < 5; i++) put('icons', buttonX(i), CHIN, 0.0062, { z: FRONT + 0.0030 - (i === 3 ? 0.0012 : 0), part: [i * 88, 88] });
  put('tag', 0.0, -0.052, 0.046, { back: true, z: 0 });
  put('warn', 0.085, -0.055, 0.03, { back: true });
  put('scuffB', -0.1257, -0.07, 0.02, { turn: 0.2 }); put('scuffB', 0.1262, 0.07, 0.02, { turn: 2.9 }); put('scuffA', -0.05, SIZE.y / 2 - 0.006, 0.009);
  return kit;
}

/** The lit screen under dirty glass. */
function screenMaterial(map, smudges, uniforms) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uMap: { value: map }, uSmudge: { value: smudges } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGlass; varying vec3 vAcross; varying vec3 vUpward;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlass = uv;
        vAcross = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vUpward = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vGlass; varying vec3 vAcross; varying vec3 vUpward;
        vec3 lcd;
        uniform sampler2D uMap; uniform sampler2D uSmudge; uniform vec2 uLcd; uniform float uBright; uniform float uBleed; uniform float uGlitch; uniform float uTime; uniform vec3 uHaze;
        vec3 blurred(vec2 p, float lod) {        // the mip chain is a free blur; four taps hide its squares
          float o = 0.35 * exp2(lod) / 1024.0;
          return 0.25 * (textureLod(uMap, p + vec2(o, o), lod).rgb + textureLod(uMap, p + vec2(-o, o), lod).rgb + textureLod(uMap, p + vec2(o, -o), lod).rgb + textureLod(uMap, p - vec2(o, o), lod).rgb);
        }`)
      .replace('#include <map_fragment>', `
        float grease = texture2D(uSmudge, vGlass).r;
        diffuseColor.rgb = vec3(0.0015 + grease * 0.06);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.09 + grease * 0.9;')
      .replace('#include <emissivemap_fragment>', `
        vec2 p = (vGlass - 0.5) * uLcd + 0.5;
        vec2 inset = min(p, 1.0 - p);
        float lit = smoothstep(0.0, 0.003, min(inset.x, inset.y));
        if (uGlitch > 0.001) {                   // a knock tears the picture sideways for a moment
          float row = floor(p.y * 26.0 + uTime * 31.0);
          p.x += uGlitch * 0.11 * (fract(sin(row * 12.99) * 43758.5) - 0.5);
        }
        vec3 pic = texture2D(uMap, p).rgb;
        pic += (blurred(p, 4.0) * 0.16 + blurred(p, 6.0) * 0.10) * uBleed;      // light bleeding through a cheap panel
        // liquid crystal cells: only visible with your nose on the glass, gone before they can shimmer
        vec2 cell = p * vec2(512.0, 360.0), wide = fwidth(cell);
        float close = 1.0 - smoothstep(0.16, 0.34, max(wide.x, wide.y));
        vec2 gap = smoothstep(vec2(0.0), vec2(0.16), fract(cell)) * smoothstep(vec2(1.0), vec2(0.84), fract(cell));
        pic *= mix(1.0, 0.72 + 0.28 * gap.x * gap.y, close);
        // the panel only faces the person holding it: louvres in the film close to the sides, contrast sinks above and below
        vec3 toEye = normalize(vViewPosition);
        float aside = abs(dot(toEye, normalize(vAcross))), tilt = abs(dot(toEye, normalize(vUpward)));
        float film = max(smoothstep(0.44, 0.70, aside), smoothstep(0.80, 0.97, tilt));
        vec3 soft = blurred(p, 7.5);
        pic = mix(pic, (soft * 0.2 + uHaze) * (1.0 - 0.35 * aside), film);
        lcd = pic * lit * uBright * (1.0 - grease * 0.35);`)
      // the sky in the reflections is really behind the roof
      // and from the side the louvres swallow the small lamp in front of it that stands for its own light at night
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.25; reflectedLight.indirectDiffuse *= 0.5; reflectedLight.directSpecular *= 1.0 - 0.9 * film;')
      // Added after the film curve, which would turn amber into cream: the map must look exactly as it was drawn.
      .replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\ngl_FragColor.rgb += lcd;');
  };
  return mat;
}

/**
 * @param {import('../types').RenderCtx} ctx  ctx.scene is the cabin scene
 * @returns {import('../types').RenderModule & { group: THREE.Group, map: StageMap }}
 */
export function createTablet(ctx) {
  const pixels = { low: 768, medium: 1024, high: 1024 }[ctx.quality.level] || 1024;
  const map = new StageMap(pixels);
  const picture = new THREE.CanvasTexture(map.canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 8;                         // it is always seen at a slant
  const smudges = paintSmudges(), print = paintPrint();
  const uniforms = {
    uLcd: { value: new THREE.Vector2(GLASS.w / LCD.w, GLASS.h / LCD.h) }, uBright: { value: 1 }, uBleed: { value: 1 }, uGlitch: { value: 0 }, uTime: { value: 0 },
    uHaze: { value: new THREE.Color(0x0e1214) },          // what the driver sees of it, all the time: nearly nothing
  };
  const lamps = { value: new THREE.Vector4(1, 0, 0, 0) };

  const group = new THREE.Group();
  group.name = 'tablet';
  const caseMat = kitMaterial({}, { lamps });
  const body = new THREE.Mesh(buildCase().geometry(), caseMat);
  body.castShadow = body.receiveShadow = true;
  const labels = new THREE.Mesh(buildPrint().geometry(), new THREE.MeshStandardMaterial({ map: print, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  labels.receiveShadow = true;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(GLASS.w, GLASS.h), screenMaterial(picture, smudges, uniforms));
  screen.position.set(0, LCD.y, FRONT - 0.001);
  screen.receiveShadow = true;
  group.add(body, labels, screen);
  ctx.scene.add(group);

  const pen = createPen(ctx.scene, caseMat);

  /** what the screen is showing, eased so that nothing on it ever jumps */
  const shown = { s: 0, heading: 0, range: NEAR, theme: '', key: '', wait: 0, flicker: 0, glitch: 0, fresh: true };

  const redraw = (run, view) => {
    const note = run.phase === 'wrecked' ? 'RECALCULATING' : run.phase === 'finished' ? 'YOU HAVE ARRIVED' : '';
    const { pos, yaw } = run.car;
    // nothing moved: leave the texture alone
    const key = [pos.x.toFixed(2), pos.z.toFixed(2), yaw.toFixed(3), shown.heading.toFixed(3), shown.range.toFixed(1), view.tabletTheme, note].join();
    if (key === shown.key) return;
    shown.key = key;
    map.draw({ x: pos.x, z: pos.z, s: run.s, heading: shown.heading, carYaw: yaw, range: shown.range, theme: view.tabletTheme, note });
    picture.needsUpdate = true;
  };

  return {
    group, map,
    update(dt, run, view) {
      const t = run.cabin.tablet;
      group.visible = !t.lost;
      pen.object.visible = !t.lost;
      if (t.lost) return;
      if (run.stage !== map.stage) { map.setStage(run.stage); shown.fresh = true; }
      group.position.set(t.pos.x, t.pos.y, t.pos.z);
      group.quaternion.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w);
      group.updateMatrixWorld();
      pen.update(dt, run, group);

      // Up on the screen is where the road goes, not where the car happens to point: in a slide the arrow swings, the map does not.
      const speed = Math.abs(run.car.speed);
      const heading = map.yawAt(run.s + clamp(speed * 0.4, 4, 11)), range = (lerp(NEAR, FAR, smoothstep(5, 31, speed)) + MORE * Math.max(0, speed - 31)) * map.wide;
      if (shown.fresh || Math.abs(run.s - shown.s) > 25) { shown.heading = heading; shown.range = range; shown.fresh = false; }
      shown.s = run.s;
      shown.heading += wrapAngle(heading - shown.heading) * (1 - Math.exp(-7 * dt));
      shown.range = damp(shown.range, range, 0.9, dt);

      shown.glitch = damp(shown.glitch, 0, 9, dt);
      shown.flicker = Math.max(0, shown.flicker - dt);
      uniforms.uTime.value = view.time % 100;
      uniforms.uGlitch.value = shown.glitch;
      uniforms.uBright.value = (shown.flicker > 0 && Math.sin(view.time * 70) > 0.1 ? 0.45 : 1);
      lamps.value.x = view.time % 1.6 < 0.12 ? 0.15 : 1.6;

      // the driver only ever sees a blur, so his copy can be lazy
      shown.wait -= dt;
      if (view.tabletTheme !== shown.theme) { shown.theme = view.tabletTheme; shown.wait = 0; uniforms.uBleed.value = view.tabletTheme === 'light' ? 0.15 : 1; }
      if (shown.wait > 0.002) return;
      shown.wait = Math.max(0, shown.wait + (view.role === 'navigator' ? REDRAW : REDRAW * 3));
      redraw(run, view);
    },
    onEvents(events) {
      for (const e of events) {
        const hard = e.type === 'tabletHit' ? e.speed * 0.25 : e.type === 'impact' ? e.speed * 0.12 : e.type === 'land' ? e.speed * 0.05 : 0;
        if (hard > 0.25) { shown.glitch = Math.max(shown.glitch, clamp01(hard)); if (hard > 0.5) shown.flicker = Math.max(shown.flicker, 0.1 + clamp01(hard) * 0.2); }
      }
    },
    reset() { shown.fresh = true; shown.key = ''; shown.glitch = shown.flicker = shown.wait = 0; pen.reset(); },
    dispose() {
      ctx.scene.remove(group, pen.object);
      for (const m of [body, labels, screen]) { m.geometry.dispose(); m.material.dispose(); }
      picture.dispose(); smudges.dispose(); print.dispose(); pen.dispose();
    },
  };
}

// ---------------------------------------------------------------- the pen on its string

const LINKS = 5, LINK = 0.0135, PEN = 0.098;

/** A pen nobody uses, tied to the case. Five bits of string and a stick, thrown about by whatever the car does. */
function createPen(scene, material) {
  const object = new THREE.Group();
  object.name = 'tablet pen';
  const kit = new Kit();
  kit.paint(ORANGE, 0.45);
  kit.lathe([[0, 0], [0.0012, 0.001], [0.0014, 0.007], [0.0036, 0.014], [0.0038, 0.082], [0.0041, 0.083], [0.0041, 0.094], [0.0026, 0.0975], [0, 0.098]], 10);
  kit.paint(0x1b1c1d, 0.6);
  kit.lathe([[0.00385, 0.018], [0.0041, 0.019], [0.0041, 0.036], [0.00385, 0.037]], 10);
  kit.place([0, 0.074, 0.0047], [0, 0, 0], (k) => k.box(0.0022, 0.03, 0.0012));
  const pen = new THREE.Mesh(kit.geometry(), material);
  const cord = new Kit().paint(0xb8ad90, 0.9).rod(0.0009, 1, 5);
  const string = new THREE.InstancedMesh(cord.geometry(), material, LINKS);
  string.frustumCulled = false;
  pen.castShadow = true;
  object.add(pen, string);
  scene.add(object);

  // nodes 0..LINKS along the string, then the far end of the pen. Node 0 is tied to the case.
  const N = LINKS + 2, now = Array.from({ length: N }, () => new THREE.Vector3()), old = now.map((p) => p.clone());
  const tie = new THREE.Vector3(SIZE.x / 2 - 0.03, -SIZE.y / 2 - 0.004, 0);
  const pull = new THREE.Vector3(), q = new THREE.Quaternion(), d = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  let loose = true, debt = 0;

  const solve = (h, group) => {
    d.copy(tie).applyMatrix4(group.matrixWorld);
    now[0].copy(d); old[0].copy(d);
    for (let i = 1; i < N; i++) {
      const p = now[i], x = p.x, y = p.y, z = p.z, keep = 0.985;
      p.x += (x - old[i].x) * keep + pull.x * h * h; p.y += (y - old[i].y) * keep + pull.y * h * h; p.z += (z - old[i].z) * keep + pull.z * h * h;
      old[i].set(x, y, z);
    }
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i + 1 < N; i++) {
        const a = now[i], b = now[i + 1], want = i === N - 2 ? PEN : LINK;
        d.subVectors(b, a);
        const l = d.length() || 1e-6;
        if (i < N - 2 && l < want) continue;                       // string goes slack
        const fix = (l - want) / l;
        if (i === 0) b.addScaledVector(d, -fix); else { a.addScaledVector(d, fix * 0.5); b.addScaledVector(d, -fix * 0.5); }
      }
      // rest on the floor or in the lap instead of falling through
      for (let i = 1; i < N; i++) {
        const p = now[i], lap = p.x > 0.17 && p.x < 0.53 && p.z > -0.22 && p.z < 0.3;
        p.y = Math.max(p.y, lap ? 0.566 : CABIN.floorY + 0.005);
      }
    }
  };
  return {
    object,
    reset() { loose = true; },
    /** @param {number} dt @param {Run} run @param {THREE.Group} group */
    update(dt, run, group) {
      // gravity as felt in the car: leaning, braking and landing all count
      q.set(run.car.quat.x, run.car.quat.y, run.car.quat.z, run.car.quat.w).invert();
      pull.set(0, -9.81, 0).applyQuaternion(q);
      pull.x -= run.car.acc.x; pull.y -= run.car.acc.y; pull.z -= run.car.acc.z;
      pull.clampLength(0, 45);
      if (loose) {                                                   // first frame, or a restart: hang straight down
        d.copy(tie).applyMatrix4(group.matrixWorld);
        now.forEach((p, i) => { p.copy(d); p.y -= i > LINKS ? LINKS * LINK + PEN : i * LINK; old[i].copy(p); });
        loose = false;
      }
      debt = Math.min(debt + dt, 0.05);
      while (debt > 1 / 120) { solve(1 / 120, group); debt -= 1 / 120; }
      // draw
      now[0].copy(tie).applyMatrix4(group.matrixWorld);
      for (let i = 0; i < LINKS; i++) {
        d.subVectors(now[i + 1], now[i]);
        const l = d.length() || 1e-6;
        q.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
        string.setMatrixAt(i, m.compose(now[i], q, one.set(1, l, 1)));
      }
      string.instanceMatrix.needsUpdate = true;
      d.subVectors(now[LINKS], now[N - 1]).normalize();              // the string is tied to the blunt end
      pen.position.copy(now[LINKS]).addScaledVector(d, -PEN);
      pen.quaternion.setFromUnitVectors(UP, d);
    },
    dispose() { pen.geometry.dispose(); string.geometry.dispose(); string.dispose(); material.dispose(); },
  };
}
