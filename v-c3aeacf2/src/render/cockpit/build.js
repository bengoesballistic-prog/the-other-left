// What the part builders share: the batches they fill, the lamps and lit displays, and parts that move.
import * as THREE from '../../../vendor/three.module.js';
import { Batch } from './kit.js';
import { stick } from './atlas.js';
import { S } from './palette.js';
import { drawLamp, drawPilot } from './prints.js';
import { segments } from './lettering.js';

/**
 * @typedef {object} Kit
 * @property {Batch} solid      everything fixed inside the car
 * @property {Batch} print      things printed on it or stuck to it
 * @property {Batch} glass      fixed windows and dial lenses
 * @property {Batch} body       outside bodywork: bonnet, wings, door mirror
 * @property {import('./atlas.js').Atlas} atlas
 * @property {Lamps} lamps
 * @property {Screens} screens
 * @property {import('../../core/math.js').Rng} rng
 * @property {{matrix:any, w:number, h:number, side:number}[]} mirrors  door mirror faces, filled in with the rear view
 * @property {(name:string, at:any, fill:(solid:Batch, print:Batch, glass:Batch, mirrors:any[])=>void, o?:{daylight?:{value:number}})=>any} part
 */

const _c = new THREE.Color();

/** Little coloured windows with a bulb behind them. All of them are one mesh; switching one rewrites four colours. */
export class Lamps {
  constructor(atlas) { this.atlas = atlas; this.batch = new Batch(); this.map = new Map(); this.pics = {}; this.mesh = null; }
  add(name, at, w, h, hex, round = false) {
    const pic = (this.pics[round ? 'pilot' : name] ||= this.atlas.add(round ? 0.0092 : w, round ? 0.0092 : h, round ? drawPilot : drawLamp(name), 1.4));
    const from = this.batch.n; this.batch.at(at, () => stick(this.batch, pic, S.print, { w, h, lift: 0 }));
    _c.set(hex); this.map.set(name, { from, n: this.batch.n - from, c: [_c.r, _c.g, _c.b], level: -1 });
  }
  build(tex) {
    const g = this.batch.geometry(); g.deleteAttribute('aMat'); g.deleteAttribute('aFx');
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    this.mesh.name = 'lamps'; for (const k of this.map.keys()) this.set(k, 0);
    return this.mesh;
  }
  /** @param {string} name @param {number} level 0 off .. 1 lit */
  set(name, level) {
    const l = this.map.get(name); if (!l || !this.mesh || Math.abs(l.level - level) < 0.02) return;
    l.level = level; const a = this.mesh.geometry.attributes.color, k = 0.035 + level * 2.6, w = level * 0.35;
    for (let i = 0; i < l.n; i++) a.setXYZ(l.from + i, l.c[0] * k + w, l.c[1] * k + w, l.c[2] * k + w * 0.6);
    a.needsUpdate = true;
  }
}

const SW = 512, SH = 192, RH = 116;
/** The radio display and the trip meter share one small canvas, redrawn about ten times a second. */
export class Screens {
  constructor() {
    this.batch = new Batch(); this.canvas = document.createElement('canvas'); this.canvas.width = SW; this.canvas.height = SH;
    this.g = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    this.wait = 0; this.scroll = 0; this.clock = 0; this.bars = new Float32Array(9); this.peaks = new Float32Array(9); this.title = '';
  }
  _quad(at, w, h, x0, y0, x1, y1) {
    const b = this.batch, i = b.n;
    b.at(at, () => { for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) b.v((x - 0.5) * w, (y - 0.5) * h, 0, 0, 0, 1, (x0 + (x1 - x0) * x) / SW, 1 - (y1 + (y0 - y1) * y) / SH, S.print); });
    b.quad(i, i + 1, i + 2, i + 3);
  }
  radio(at, w, h) { this._quad(at, w, h, 0, 0, SW, RH); }
  trip(at, w, h) { this._quad(at, w, h, 0, RH + 4, 288, SH); }
  build() {
    const g = this.batch.geometry(); for (const n of ['aMat', 'aFx', 'color']) g.deleteAttribute(n);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.tex, color: new THREE.Color(1.5, 1.5, 1.5) }));
    this.mesh.name = 'screens';
    return this.mesh;
  }
  /** @param {number} dt @param {string} title @param {number} level 0..1 @param {number} metres */
  update(dt, title, level, metres) {
    this.wait -= dt; this.clock += dt;
    if (this.wait > 0) return;
    const step = 0.09; this.wait = step;
    if (title !== this.title) { this.title = title; this.scroll = 0; }
    this.scroll += step * 3.6;
    const g = this.g;
    // --- radio: green tube display
    const bg = g.createLinearGradient(0, 0, 0, RH); bg.addColorStop(0, '#06120c'); bg.addColorStop(1, '#0a1f14'); g.fillStyle = bg; g.fillRect(0, 0, SW, RH);
    const lit = '#8dffb4', ghost = 'rgba(120,255,175,.075)', amber = '#ffb03a', N = 11;
    const text = (title || 'NO SIGNAL').toUpperCase(), line = text.length > N ? text + '   ' : text.padEnd(N), at = text.length > N ? Math.floor(this.scroll) % line.length : 0;
    segments(g, Array.from({ length: N }, (_, i) => line[(at + i) % line.length]).join(''), 16, 42, 21, 52, 31.2, lit, ghost);
    g.fillStyle = amber; g.font = '700 17px Arial, Helvetica, sans-serif'; g.textBaseline = 'middle';
    g.fillText('TAPE', 14, 20); if (Math.floor(this.clock * 1.6) % 2) { g.beginPath(); g.moveTo(68, 12); g.lineTo(82, 20); g.lineTo(68, 28); g.fill(); }
    g.fillStyle = lit; g.fillText('ST', 100, 20); g.fillStyle = level > 0.05 ? '#ff5a35' : 'rgba(255,90,53,.2)'; g.fillText('LOUD', 140, 20);
    { const s = Math.floor(this.clock), m = Math.floor(s / 60) % 60; g.fillStyle = lit; g.fillText(`${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`, 262, 20); }
    // equaliser
    for (let i = 0; i < 9; i++) {
      const shape = 1 - Math.abs(i - 2.4) * 0.075, want = Math.min(1, level * shape * (0.62 + 0.62 * Math.abs(Math.sin(this.clock * (5.1 + i * 1.7) + i * 2.1))));
      this.bars[i] += (want - this.bars[i]) * (want > this.bars[i] ? 0.8 : 0.35); this.peaks[i] = Math.max(this.bars[i], this.peaks[i] - 0.045);
      for (let j = 0; j < 9; j++) { const on = this.bars[i] * 9 > j + 0.3 || Math.round(this.peaks[i] * 9) === j + 1; g.fillStyle = on ? (j > 6 ? '#ff5a35' : j > 4 ? amber : lit) : 'rgba(120,255,175,.09)'; g.fillRect(372 + i * 14.6, 98 - j * 10.4, 11.4, 7.4); }
    }
    // --- trip meter: amber figures
    g.fillStyle = '#120a03'; g.fillRect(0, RH + 4, 290, SH - RH - 4);
    const n = String(Math.max(0, Math.floor(metres))).padStart(6, '0').slice(-6);
    segments(g, n, 26, RH + 15, 25, 48, 42, '#ffa62e', 'rgba(255,166,46,.08)');
    this.tex.needsUpdate = true;
  }
}
