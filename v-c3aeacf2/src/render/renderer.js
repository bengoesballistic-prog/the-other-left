// Puts the picture together. Two scenes: the world, then the cabin drawn over it with its own depth, lights
// and a tight shadow box, so the inside of the car stays crisp and never clips into a tree.
import * as THREE from '../../vendor/three.module.js';
import { createFront } from './front.js';
import { LOOK, SUN_DIR, useLook, setupRenderer, createEnvironment, createLights } from './look.js';
import { Head } from './head.js';
import { fieldOfView } from './lens.js';
import { SpeedBlur } from './blur.js';
import { createCabinShade } from './cabinShade.js';
import { createFx } from './fx.js';
import { createCarBody } from './carBody.js';
import { createCockpit } from './cockpit.js';
import { createWindscreen } from './windscreen.js';
import { createCrew } from './crew.js';
import { createTablet } from './tablet.js';

/** @type {Record<string, import('../types').Quality>} */
export const QUALITY = {
  low: { level: 'low', shadows: true, shadowSize: 1024, drawDistance: 170, grass: 0.35, mirror: true },
  medium: { level: 'medium', shadows: true, shadowSize: 2048, drawDistance: 240, grass: 0.7, mirror: true },
  high: { level: 'high', shadows: true, shadowSize: 4096, drawDistance: 320, grass: 1, mirror: true },
};

/** The rear view: how wide its picture is, how many samples smooth it, and every how many frames it is taken. */
const REAR_VIEW = { low: [256, 0, 6], medium: [384, 4, 3], high: [512, 4, 2] };

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

export class Renderer {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    setupRenderer(gl);
    gl.autoClear = false;
    gl.info.autoReset = false;
    this.gl = gl;
    /** everything that has been built and has an update() @type {{ m: import('../types').RenderModule, world: boolean }[]} */
    this.modules = [];

    this.worldCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.25, 1400);
    this.cabinCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.025, 14);
    this.worldCam.matrixAutoUpdate = false;
    this.head = new Head();
    this.carMatrix = new THREE.Matrix4();
    this.carPos = new THREE.Vector3();
    this.carQuat = new THREE.Quaternion();
    this.scale = Math.min(window.devicePixelRatio || 1, 1.5);
    this.frame = 0;
    this.slow = 0; this.fast = 0; this.strain = 0; this.gpuMs = 0;
    /** @type {any} */ this.timer = null; /** @type {WebGLQuery | null} */ this.query = null;
  }

  /** Two empty scenes with sky and sun. */
  _stageSet(level) {
    const gl = this.gl;
    useLook(this.view.look);
    gl.toneMappingExposure = LOOK.exposure;
    // turns the world so that the sun looks along Z, the way a directional light's shadow camera sees it, and back
    this.fromSun = new THREE.Quaternion().setFromRotationMatrix(_m.lookAt(SUN_DIR, _v.set(0, 0, 0), _up)); this.toSun = this.fromSun.clone().invert();
    this.quality = QUALITY[level];
    this.world = new THREE.Scene();
    this.cabin = new THREE.Scene();
    this.world.fog = new THREE.FogExp2(LOOK.haze, LOOK.hazeDensity);
    const env = createEnvironment(gl);
    this.world.environment = env; this.world.environmentIntensity = LOOK.worldEnv;
    this.cabin.environment = env; this.cabin.environmentIntensity = LOOK.cabinEnv;
    const q = this.quality;
    this.worldLights = createLights(this.world, { shadowSize: q.shadowSize, extent: 42, near: 1, far: 170, distance: 85, shadows: q.shadows && LOOK.sunShadow });
    this.cabinLights = createLights(this.cabin, { shadowSize: Math.min(2048, q.shadowSize), extent: 1.9, near: 20, far: 64, distance: 60, shadows: q.shadows });
    this.cabinLights.sun.shadow.bias = -0.0009;
    this.cabinLights.sun.shadow.normalBias = 0.006;
    this.modules = [];
    this.blur = level === 'low' ? null : new SpeedBlur(level === 'high' ? 16 : 12);
  }

  /**
   * Go somewhere, or look at the same place in another level of detail. Whatever was built before is taken down first.
   * @param {import('../types').Stage} stage @param {import('../types').PlaceView} view how that place looks
   * @param {'low'|'medium'|'high'} level @param {(f: number, label: string) => void} [onStep]
   */
  async load(stage, view, level, onStep) {
    if (this.world) this._strike();
    this.stage = stage; this.view = view;
    this._stageSet(level);
    await this.build(onStep);
  }

  /** Take everything down. */
  _strike() {
    for (const { m } of this.modules.reverse()) try { m.dispose?.(); } catch (e) { console.warn('left something behind', e); }
    try { this.shade?.dispose?.(); } catch (e) { console.warn('left something behind', e); }
    this.mirrorTarget?.dispose(); this.mirrorTarget = null; this.mirrorGlass = null; this.mirrorSeen = false;
    this.blur?.dispose(); this.blur = null;
    this.carShadow?.traverse((/** @type {any} */ o) => { o.geometry?.dispose(); o.material?.dispose(); });
    for (const l of [this.worldLights, this.cabinLights]) l.sun.shadow.map?.dispose();
    this.world.environment?.dispose();
    for (const s of [this.world, this.cabin]) s.clear();
    for (const k of ['fx', 'body', 'cockpit', 'glass', 'crew', 'tablet', 'shade']) this[k] = null;
    this.gl.renderLists.dispose();
  }

  /** Builds everything, handing control back between steps so the loading screen can breathe. */
  async build(onStep) {
    const { view } = this;
    /** @type {import('../types').RenderCtx} */
    const worldCtx = { renderer: this.gl, scene: this.world, quality: this.quality, stage: this.stage, view };
    /** @type {import('../types').RenderCtx} */
    const cabinCtx = { renderer: this.gl, scene: this.cabin, quality: this.quality, stage: this.stage, view };
    const vital = true;                 // a road and a cockpit. Everything else is decoration if it comes to that
    /** label, what to build, in the world or in the car, can we drive without it @type {[string, () => any, boolean, boolean?][]} */
    const steps = [
      ...view.world(worldCtx).map((/** @type {[string, () => any]} */ [label, make], i) => /** @type {any} */ ([label, make, true, i === 0])),
      ['Buying the car', () => (this.body = createCarBody(worldCtx)), true],
      [view.fxLabel || 'Mixing mud', () => (this.fx = createFx(worldCtx)), true],
      ...(this.stage.fronts.length && LOOK.front ? [/** @type {any} */ (['Whistling up the wind', () => createFront(worldCtx, this), true])] : []),
      ['Gutting the interior', () => (this.cockpit = createCockpit(cabinCtx)), false, vital],
      ['Fitting the glass', () => (this.glass = createWindscreen(cabinCtx)), false],
      ['Finding a friend', () => (this.crew = createCrew(cabinCtx)), false],
      ['Charging the tablet', () => (this.tablet = createTablet(cabinCtx)), false],
      ...(view.cabin?.(cabinCtx) || []).map(([label, make]) => /** @type {any} */ ([label, make, false])),
      ['Pointing the sun', () => { this.shade = createCabinShade(cabinCtx); }, false],
    ];
    onStep?.(0, view.preparing || 'Boiling gravel');
    await view.prepare?.(this.quality.level).catch(() => {});     // e.g. paints the ground in the background
    /** how long everything took, ms */
    this.laps = {};
    for (let i = 0; i < steps.length; i++) {
      const [label, make, world, needed] = steps[i];
      onStep?.(i / (steps.length + 1), label);
      await nextFrame();
      try {
        const t = performance.now(), m = await make();
        if (m?.update) this.modules.push({ m, world });
        this.laps[label] = Math.round(performance.now() - t);
      } catch (e) {
        if (needed) throw e;
        console.error(`playing on without: ${label}`, e);
      }
    }
    view.finish?.();
    this._carShadow();
    this._mirror();
    this._sortCabin();
    onStep?.(steps.length / (steps.length + 1), 'Warming the tyres');
    await nextFrame();
    this.resize();
  }

  /** Compile shaders before the first real frame, so nothing hitches when the lights go green. */
  async warmUp() {
    const both = [[this.world, this.worldCam], [this.cabin, this.cabinCam]]; if (this.blur) both.push([this.blur.scene, this.worldCam]);
    for (const [s, c] of /** @type {[any, any][]} */ (both)) {
      try { await this.gl.compileAsync(s, c); } catch { /* older drivers: it will compile on first use */ }
    }
  }

  _carShadow() {
    // From the driver's seat the body is not drawn, but the ground still needs its shadow.
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const g = new THREE.Group();
    for (const [w, h, l, x, y, z] of [[1.6, 0.5, 3.8, 0, 0.55, 0], [1.3, 0.5, 1.9, 0, 1.08, 0.35], [0.2, 0.6, 0.6, -0.7, 0.3, -1.22], [0.2, 0.6, 0.6, 0.7, 0.3, -1.22], [0.2, 0.6, 0.6, -0.7, 0.3, 1.22], [0.2, 0.6, 0.6, 0.7, 0.3, 1.22]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.set(x, y, z); m.castShadow = true; g.add(m);
    }
    this.carShadow = g; this.world.add(g);
  }

  _mirror() {
    let glass = null;
    this.cabin.traverse((o) => { if (o.name === 'mirrorGlass') glass = o; });
    if (!glass || !this.quality.mirror) return;
    const [w, samples, every] = REAR_VIEW[this.quality.level], h = Math.round(w * 0.292);
    this.mirrorTarget = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    this.mirrorCam = new THREE.PerspectiveCamera(17, w / h, 0.3, 260);
    this.mirrorEvery = every;
    this.mirrorCam.matrixAutoUpdate = false;
    const tex = this.mirrorTarget.texture; tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.offset.x = 1;
    glass.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: true });
    this.mirrorGlass = glass;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.gl.setPixelRatio(this.scale);
    this.gl.setSize(w, h, false);
    for (const c of [this.worldCam, this.cabinCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    this.outside = null;                   // lens has to be set again for the new shape
  }

  /** @param {number} v what the player asked for: up and down, degrees, looking at the road in a wide window */
  setFov(v) {
    this.fov = v;
    this._open();
    if (this.outside) this.outside = null;
  }
  /** Both cameras in the car see the same. @param {number} [down] rad below the horizon, see lens.js */
  _open(down = 0) {
    const fov = fieldOfView(this.fov, this.cabinCam.aspect, down);
    for (const c of [this.worldCam, this.cabinCam]) if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  /** The sharpest picture worth drawing on this screen, in pixels per CSS pixel. */
  get finest() { return Math.min(window.devicePixelRatio || 1, 1.75); }

  /** Trade sharpness for speed until the frame rate holds. `strain` counts the seconds in which even that was not enough. */
  /** As sharp as this screen can be. What the map before could take says nothing about this one. */
  sharpen() { this.scale = Math.min(this.finest, 1.5); this.slow = this.fast = this.strain = 0; this.resize(); }
  /** @param {number} dt @param {number} [cap] pictures a second that somebody has asked for: then it is not slow, it is waiting */
  adapt(dt, cap = 0) {
    if (dt > 0.2) return;
    const wait = cap ? 1.3 / cap : 0;
    if (this.scale <= 0.56) this.strain = dt > Math.max(1 / 40, wait) ? this.strain + dt : Math.max(0, this.strain - dt * 0.5);
    if (dt > Math.max(1 / 48, wait)) { this.slow += dt; this.fast = 0; } else { this.fast += dt; this.slow = Math.max(0, this.slow - dt * 2); }
    const was = this.scale;
    if (this.slow > 0.8) { this.scale = Math.max(0.55, was * 0.86); this.slow = 0; }
    else if (this.fast > 12) { this.scale = Math.min(this.finest, was * 1.08); this.fast = 0; }
    if (this.scale !== was) { this.resize(); this.setFov(this.fov); }
  }

  /** What one picture costs the graphics card: gpuMs, a running average, 0 where the browser does not tell. */
  _timed(draw) {
    const c = /** @type {WebGL2RenderingContext} */ (this.gl.getContext());
    this.timer ??= c.getExtension('EXT_disjoint_timer_query_webgl2') || false;
    if (!this.timer) return draw();
    if (!this.query && this.frame % 10 === 0) {
      this.query = c.createQuery();
      c.beginQuery(this.timer.TIME_ELAPSED_EXT, this.query);
      try { draw(); } finally { c.endQuery(this.timer.TIME_ELAPSED_EXT); }
      return;
    }
    draw();
    if (!this.query || !c.getQueryParameter(this.query, c.QUERY_RESULT_AVAILABLE)) return;
    if (!c.getParameter(this.timer.GPU_DISJOINT_EXT)) {
      const ms = c.getQueryParameter(this.query, c.QUERY_RESULT) / 1e6;
      this.gpuMs = this.gpuMs ? this.gpuMs * 0.85 + ms * 0.15 : ms;
    }
    c.deleteQuery(this.query); this.query = null;
  }

  reset(run, role) {
    this.head.reset(role);
    for (const { m } of this.modules) m.reset?.(run);
  }
  onEvents(events, run) {
    for (const e of events) if (e.type === 'impact') this.head.knock(e.speed, e.dir); else if (e.type === 'wreck') this.head.knock(e.speed * 0.8, { x: 0, y: 0, z: -1 });
    for (const { m } of this.modules) m.onEvents?.(events, run);
  }

  /**
   * @param {number} dt
   * @param {import('../types').Run} run
   * @param {import('../types').ViewState} view
   * @param {{pos:any, quat:any}} pose the car's position smoothed between simulation ticks
   * @param {{outside: boolean, t: number, headMotion: number}} shot
   */
  render(dt, run, view, pose, shot) {
    const gl = this.gl;
    this.frame++;
    gl.info.reset();
    this.carPos.copy(pose.pos); this.carQuat.copy(pose.quat);
    this.carMatrix.compose(this.carPos, this.carQuat, _one);
    if (this.body) {
      this.body.group.position.copy(this.carPos); this.body.group.quaternion.copy(this.carQuat);
      this.body.group.visible = shot.outside;
    }
    this.carShadow.position.copy(this.carPos); this.carShadow.quaternion.copy(this.carQuat);
    this.carShadow.visible = !shot.outside;

    this._lens(shot.outside);
    if (shot.outside) this._menuCamera(shot.t);
    else {
      this.head.update(dt, run, shot.headMotion);
      const h = this.head;
      this._open(h.role === 'navigator' ? -h.pitch : 0);          // only he has something to read down there
      this.cabinCam.position.set(h.px, h.py, h.pz);
      this.cabinCam.rotation.set(h.rx, h.ry, h.rz, 'YXZ');
      this.cabinCam.updateMatrixWorld();
      this.crew?.setEye?.(h.px, h.py, h.pz);          // your own body stays under your head
      this.crew?.wear?.(view.helmet ? h : null, this.cabinCam, shot.headMotion);
      this.worldCam.matrix.multiplyMatrices(this.carMatrix, this.cabinCam.matrixWorld);
    }
    this.worldCam.matrixWorldNeedsUpdate = true;
    this.worldCam.updateMatrixWorld(true);

    for (const { m, world } of this.modules) if (world || !shot.outside) m.update(dt, run, view, this.worldCam);

    // The shadow box follows the car. It moves in whole shadow pixels, seen from the sun, or every edge would crawl.
    _v.copy(this.carPos);
    if (!shot.outside) { this.worldCam.getWorldDirection(_d); _d.y = 0; _d.normalize(); _v.addScaledVector(_d, 14); }
    const texel = 84 / this.quality.shadowSize;
    _v.applyQuaternion(this.toSun);
    _v.x = Math.round(_v.x / texel) * texel; _v.y = Math.round(_v.y / texel) * texel;
    _v.applyQuaternion(this.fromSun);
    this.worldLights.aim(SUN_DIR, _v);

    this._timed(() => this._draw(gl, run, shot, view.blur));
  }

  /**
   * The cockpit hides two thirds of the picture. So its solid parts are drawn first, squeezed into the nearest twentieth of
   * the depth range, and the forest behind them is never shaded. Then the world, then what you look through: glass, mud, print.
   */
  _draw(gl, run, shot, blur) {
    if (this.mirrorTarget && !shot.outside && (this.frame % this.mirrorEvery === 0 || !this.mirrorSeen)) { this.mirrorSeen = true; this._renderMirror(gl); }

    gl.setRenderTarget(null);
    gl.clear(true, true, false);
    if (shot.outside) { gl.render(this.world, this.worldCam); return; }

    _q.copy(this.carQuat).invert();
    this.cabinLights.aim(_d.copy(SUN_DIR).applyQuaternion(_q), _centre);
    this.cabin.environmentRotation.setFromQuaternion(_q);
    this.shade?.update(run, this.carMatrix);
    if (this.frame % 60 === 0) this._sortCabin();

    const c = this.cabinCam, shadows = gl.shadowMap;
    _plain.copy(c.projectionMatrix); _plainInverse.copy(c.projectionMatrixInverse);
    c.projectionMatrix.premultiply(NEAREST); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.layers.set(SOLID);
    gl.render(this.cabin, c);
    gl.render(this.world, this.worldCam);
    if (blur) this.blur?.draw(gl, this.worldCam, run);
    c.layers.set(SEE_THROUGH);
    shadows.autoUpdate = false;                // the cabin's shadows were drawn a moment ago
    gl.render(this.cabin, c);
    shadows.autoUpdate = true;
    c.layers.enableAll();
    c.projectionMatrix.copy(_plain); c.projectionMatrixInverse.copy(_plainInverse);
  }

  _sortCabin() {
    this.cabin.traverse((/** @type {any} */ o) => {
      if (o.isLight) o.layers.enable(SEE_THROUGH);
      else if (o.material) o.layers.set((Array.isArray(o.material) ? o.material[0] : o.material).transparent ? SEE_THROUGH : SOLID);
    });
  }

  _renderMirror(gl) {
    const c = this.mirrorCam;
    _m.makeRotationY(Math.PI); _m.setPosition(0, 1.22, 1.6);
    c.matrix.multiplyMatrices(this.carMatrix, _m); c.matrixWorldNeedsUpdate = true; c.updateMatrixWorld(true);
    // it borrows the shadows of the last frame. Right after loading there is no last frame
    const auto = gl.shadowMap.autoUpdate, { sun } = this.worldLights; gl.shadowMap.autoUpdate = auto && sun.castShadow && !sun.shadow.map;
    gl.setRenderTarget(this.mirrorTarget); gl.clear(true, true, false); gl.render(this.world, c);
    gl.shadowMap.autoUpdate = auto;
  }

  /** Slow, low drift around the parked car for the title screen. */
  _menuCamera(t) {
    const a = -0.62 + Math.sin(t * 0.09) * 0.14, r = 5.6 + Math.sin(t * 0.07) * 0.3;
    _v.set(Math.sin(a) * r, 0.8 + Math.sin(t * 0.11) * 0.08, -Math.cos(a) * r).applyQuaternion(this.carQuat).add(this.carPos);
    _v.y = Math.max(_v.y, this.stage.heightAt(_v.x, _v.z) + 0.45);
    _d.set(0.35, 0.66, -0.2).applyQuaternion(this.carQuat).add(this.carPos);
    _m.lookAt(_v, _d, _up); _m.setPosition(_v);
    this.worldCam.matrix.copy(_m);
  }

  /** The menu gets a longer lens, and is shifted so the car sits right of the sat-nav and under the title. */
  _lens(outside) {
    if (outside === this.outside) return;
    this.outside = outside;
    const c = this.worldCam;
    if (outside) {
      const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
      c.fov = 46;
      if (w / h > 1.2) c.setViewOffset(w, h, -w * 0.23, -h * 0.25, w, h);
    } else { c.clearViewOffset(); this.setFov(this.fov); }
    c.updateProjectionMatrix();
  }
}

const SOLID = 0, SEE_THROUGH = 1;
// z' = 0.05 z - 0.95 w: from [-1, 1] to [-1, -0.9]. In the world that is the first 26 cm in front of the eye, where nothing is
// ever drawn, and it still tells two labels in the cabin apart that lie a tenth of a millimetre on top of each other.
const NEAREST = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.05, -0.95, 0, 0, 0, 1);
const _plain = new THREE.Matrix4(), _plainInverse = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _centre = new THREE.Vector3(0, 0.8, 0);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
