// Two pictures of their own: what the mirror shows until somebody renders a real rear view, and the strip on the glass.
import * as THREE from '../../../vendor/three.module.js';
import { write } from './lettering.js';
import { Rng } from '../../core/math.js';

const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/** Looking back out of the tailgate, as a camera facing backwards would see it (the mesh flips it into a mirror image). */
export function drawRearView() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 132; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), W = c.width, H = c.height, r = new Rng(4);
  const sky = g.createLinearGradient(0, 0, 0, H * 0.62); sky.addColorStop(0, '#aebfc9'); sky.addColorStop(1, '#efe2c4'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // forest closing in on a dusty road
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 46; i++) {
    const x = r.range(0, W), off = Math.abs(x - W * 0.5) / W, h = H * (0.18 + off * (0.5 + layer * 0.35) + r.range(0, 0.1)), w = 5 + layer * 5 + off * 14, base = H * (0.6 + off * 0.1);
    if (off < 0.035 + layer * 0.045) continue;
    g.fillStyle = ['#8f9382', '#5c6450', '#333a2a'][layer]; g.beginPath(); g.moveTo(x, base - h); g.lineTo(x + w * 0.5, base); g.lineTo(x - w * 0.5, base); g.fill();
  }
  g.fillStyle = '#6b6248'; g.fillRect(0, H * 0.6, W, H * 0.4);
  const road = g.createLinearGradient(0, H * 0.58, 0, H); road.addColorStop(0, '#d8caa6'); road.addColorStop(1, '#a3957c'); g.fillStyle = road; g.beginPath(); g.moveTo(W * 0.485, H * 0.585); g.lineTo(W * 0.515, H * 0.585); g.lineTo(W * 0.86, H); g.lineTo(W * 0.14, H); g.fill();
  g.strokeStyle = 'rgba(90,78,58,.45)'; g.lineWidth = 7; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W * (0.5 + s * 0.005), H * 0.59); g.lineTo(W * (0.5 + s * 0.17), H); g.stroke(); }
  for (let i = 0; i < 26; i++) { const x = W * r.range(0.3, 0.7), y = H * r.range(0.45, 0.8), q = r.range(14, 46), d = g.createRadialGradient(x, y, 0, x, y, q); d.addColorStop(0, 'rgba(232,215,178,.17)'); d.addColorStop(1, 'rgba(232,215,178,0)'); g.fillStyle = d; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
  // our own rear window, hoop, headrests
  g.fillStyle = '#17130e'; g.beginPath(); g.rect(0, 0, W, H); g.moveTo(W * 0.2, H * 0.16); g.lineTo(W * 0.15, H * 0.78); g.lineTo(W * 0.85, H * 0.78); g.lineTo(W * 0.8, H * 0.16); g.closePath(); g.fill('evenodd');
  g.fillStyle = 'rgba(20,16,10,.92)'; for (const x of [0.06, 0.94]) { g.beginPath(); g.roundRect(W * (x - 0.02) - 24, H * 0.3, 70, H, 16); g.fill(); }
  g.strokeStyle = '#a79f8b'; g.lineWidth = 9; g.beginPath(); g.moveTo(W * 0.02, H * 1.02); g.lineTo(W * 0.88, H * 0.06); g.stroke(); g.lineWidth = 11; g.beginPath(); g.moveTo(0, H * 0.075); g.lineTo(W, H * 0.075); g.stroke();
  g.strokeStyle = 'rgba(255,250,232,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, H * 0.055); g.lineTo(W, H * 0.055); g.stroke();
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.56); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(235,222,196,${r.range(0.05, 0.3)})`; g.fillRect(r.range(0, W), r.range(0, H), 1.3, 1.3); }
  return texture(c);
}

/** Vinyl strip with cut-out letters: from the seats you see it back to front with daylight in the letters. */
export function drawSunStrip() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 116; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), W = c.width, H = c.height, r = new Rng(11);
  g.fillStyle = 'rgba(19,32,28,.96)'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(206,196,164,.85)'; g.fillRect(0, H - 13, W, 5);
  g.globalCompositeOperation = 'destination-out';
  write(g, 'NO! THE OTHER LEFT!', W / 2, H * 0.21, H * 0.5, { align: 0.5, color: 'rgba(0,0,0,.88)', weight: 0.25, tracking: 0.42, slant: 0.12, cap: 'butt' });
  // bubbles, scratches, a corner that let go
  for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(0,0,0,${r.range(0.1, 0.4)})`; g.beginPath(); g.ellipse(r.range(0, W), r.range(0, H), r.range(1, 7), r.range(1, 4), r.range(0, 3), 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,1)'; g.beginPath(); g.moveTo(W, H); g.lineTo(W - 74, H); g.quadraticCurveTo(W - 40, H - 22, W, H - 50); g.fill();
  g.globalCompositeOperation = 'source-over';
  return texture(c);
}
