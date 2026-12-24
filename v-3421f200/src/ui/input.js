// Keyboard, mouse and gamepad for whoever is in the car. The game polls it once per frame:
//
//   const input = createInput(canvas, settings);
//   input.capture();            // from the click or key press that puts the player in the car
//   const f = input.read(dt);   // every frame, in any state, so nothing piles up
//   input.release();            // whenever a menu or a result screen comes up
//
// The menus listen to the keyboard themselves (ui.js) and call preventDefault() on the keys they use. Those are
// ignored here, so one key press never does two things.
import { PAD, axis, buttonDown, buttonValue, firstPad } from './pads.js';

/** @typedef {import('../ai/calls.js').CallKey} CallKey */
/**
 * @typedef {object} Frame  Reused between reads: take what you need, do not keep it.
 * @property {import('../types').DriverInput} driver  keys give -1, 0 or 1. Smoothing is the car's job.
 * @property {{ dx: number, dy: number }} look  radians since the last read, the way the mouse moved: + = right, + = down
 * @property {boolean} eDown   E went down since the last read
 * @property {boolean} eUp     E was let go since the last read
 * @property {number} eHeld    seconds E has been held, 0 if it is not
 * @property {number} eWas     with eUp: how long it had been held
 * @property {boolean} lmb     left mouse button is down
 * @property {boolean} lmbDown
 * @property {boolean} lmbUp
 * @property {CallKey[]} calls tapped since the last read, in order (the same keys as steering and pedals)
 * @property {boolean} restart R
 * @property {boolean} escape  Esc, or the browser took the mouse away, or the window lost focus. Once per occasion.
 * @property {boolean} any     something was pressed, whatever it was
 */

/** What each key does. By position on the keyboard, so WASD stays a cross on every layout. */
const KEYS = {
  KeyW: 'straight', ArrowUp: 'straight',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'handbrake', KeyE: 'tablet', KeyR: 'restart', Escape: 'escape',
};
// The navigator's extra calls. The number row is a steering dial: 1 U-turn left … 5 straight … 9 U-turn right.
for (let n = 1; n <= 9; n++) { KEYS[`Digit${n}`] = `dial${n}`; KEYS[`Numpad${n}`] = `dial${n}`; }
Object.assign(KEYS, { KeyM: 'mud', KeyJ: 'jump', KeyZ: 'keepLeft', KeyC: 'keepRight' });
const CALLS = new Set(['left', 'right', 'straight', 'brake', 'mud', 'jump', 'keepLeft', 'keepRight', ...Array.from({ length: 9 }, (_, i) => `dial${i + 1}`)]);
const PAD_CALLS = /** @type {[number, CallKey][]} */ ([[PAD.UP, 'straight'], [PAD.DOWN, 'brake'], [PAD.LEFT, 'left'], [PAD.RIGHT, 'right']]);

const RAD_PER_PIXEL = 0.0022;
const PAD_LOOK_SPEED = 2.6;   // rad/s at full stick
const EDGE = 0.07;            // without pointer lock, the outer 7% of the window keeps turning your head...
const EDGE_SPEED = 1.9;       // ...this fast, rad/s...
const EDGE_REST = 0.6;        // ...until the mouse has been still this long, s

/** @param {HTMLCanvasElement} canvas @param {import('./settings.js').SettingsStore} settings */
export function createInput(canvas, settings) {
  const doc = canvas.ownerDocument;
  const win = /** @type {Window} */ (doc.defaultView);

  let driving = false;
  /** @type {Set<string>} game keys that are physically down, in menus too: a foot already on the throttle at the start counts */
  const held = new Set();
  /** @type {CallKey[]} */
  let calls = [];
  const edge = { eDown: false, eUp: false, lmbDown: false, lmbUp: false, restart: false, escape: false, any: false };
  let lmb = false;
  let eSince = 0, eWas = 0;                    // timed by the clock, not by frames: a slow frame must not turn a tap into a hold
  let moveX = 0, moveY = 0;                    // pixels since the last read
  const cursor = { x: 0.5, y: 0.5, still: 9 }; // where it is, 0..1, and for how long it has not moved
  let entering = true;                         // the first movement after coming back into the window is a jump
  /** @type {Set<number>} pad buttons that are down */
  let padHeld = new Set();

  // --- keyboard ---
  const on = (action) => { if (driving) for (const code of held) if (KEYS[code] === action) return true; return false; };

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts stay the browser's
    if (!e.repeat) edge.any = true;
    const action = KEYS[e.code];
    if (!action) return;
    const pressed = !e.repeat && !held.has(e.code);
    held.add(e.code);
    if (!driving || e.defaultPrevented) return;
    e.preventDefault();
    if (!pressed) return;
    if (CALLS.has(action)) calls.push(/** @type {CallKey} */ (action));
    else if (action === 'tablet') pressE();
    else if (action === 'restart') edge.restart = true;
    else if (action === 'escape') reportEscape();
  }
  function onKeyUp(e) {
    if (held.delete(e.code) && driving && KEYS[e.code] === 'tablet') letGoOfE();
  }
  const seconds = () => win.performance.now() / 1000;
  function pressE() { edge.eDown = true; eSince = seconds(); }
  function letGoOfE() { edge.eUp = true; eWas = seconds() - eSince; }

  // One press of Esc can reach us twice: as a key, and as the mouse being let go.
  let lastEscape = -1e9;
  function reportEscape() {
    const t = win.performance.now();
    if (!driving || t - lastEscape < 400) return;
    lastEscape = t;
    edge.escape = true;
  }

  /** The window lost focus: we will not hear about keys being let go. */
  function letGoOfEverything() {
    if (on('tablet')) letGoOfE();
    if (lmb) edge.lmbUp = true;
    held.clear();
    padHeld.clear();
    lmb = false;
  }

  // --- mouse ---
  let wasLocked = false;   // the mouse was ours
  let everLocked = false;
  let lettingGo = false;   // we are giving it back ourselves
  let refusals = 0;
  let lastRefusal = -1e9;
  const locked = () => doc.pointerLockElement === canvas;

  function refused() {
    const t = win.performance.now();
    if (t - lastRefusal < 100) return; // the event and the promise both report the same refusal
    lastRefusal = t;
    refusals++;
  }
  /** Ask for the mouse. If the browser says no, looking around still works. */
  function lock() {
    // Browsers refuse for a second after Esc, which is worth another try. A frame that has never allowed it never will.
    if (!driving || locked() || (!everLocked && refusals >= 2)) return;
    // Long after the last key or click, say after a trip to another map, no browser says yes. That is not a refusal
    const active = /** @type {any} */ (win.navigator)?.userActivation;
    if (active && !active.isActive && !everLocked) return;
    try {
      const asked = /** @type {any} */ (canvas.requestPointerLock?.());
      asked?.catch?.(refused);
    } catch { refused(); }
  }
  /** Give the mouse back, without that counting as Esc. */
  function unlock() {
    if (!locked()) return;
    lettingGo = true;
    try { doc.exitPointerLock(); } catch { lettingGo = false; }
  }
  function onLockChange() {
    if (locked()) { wasLocked = everLocked = true; lettingGo = false; return; }
    if (wasLocked && !lettingGo) reportEscape();
    wasLocked = lettingGo = false;
    entering = true;
  }
  function onMouseMove(e) {
    if (!driving) return;
    if (!locked()) {
      cursor.x = e.clientX / win.innerWidth;
      cursor.y = e.clientY / win.innerHeight;
      cursor.still = 0;
      if (entering) { entering = false; return; }
    }
    const dx = e.movementX || 0, dy = e.movementY || 0;
    if (Math.abs(dx) > 500 || Math.abs(dy) > 500) return; // some drivers now and then report one absurd jump
    moveX += dx;
    moveY += dy;
  }
  function onMouseDown(e) {
    edge.any = true;
    if (!driving || e.button !== 0) return;
    e.preventDefault(); // no text selection, no dragging
    win.focus();
    lmb = edge.lmbDown = true;
    lock();
  }
  function onMouseUp(e) {
    if (e.button !== 0 || !lmb) return;
    lmb = false;
    edge.lmbUp = true;
  }
  const onMouseLeave = () => { entering = true; };
  const onMenu = (e) => { if (driving) e.preventDefault(); };
  const onBlur = () => { reportEscape(); letGoOfEverything(); };
  const onHide = () => { if (doc.hidden) onBlur(); };

  /** @type {[EventTarget, string, (e: any) => void][]} */
  const wires = [
    [win, 'keydown', onKeyDown], [win, 'keyup', onKeyUp], [win, 'blur', onBlur], [doc, 'visibilitychange', onHide],
    [doc, 'pointerlockchange', onLockChange], [doc, 'pointerlockerror', refused],
    [doc, 'mousemove', onMouseMove], [canvas, 'mousedown', onMouseDown], [win, 'mouseup', onMouseUp],
    [doc.documentElement, 'mouseleave', onMouseLeave], [canvas, 'contextmenu', onMenu],
  ];
  for (const [target, type, fn] of wires) target.addEventListener(type, fn);

  /** @type {Frame} */
  const frame = {
    driver: { steer: 0, throttle: 0, brake: 0, handbrake: false }, look: { dx: 0, dy: 0 },
    eDown: false, eUp: false, eHeld: 0, eWas: 0, lmb: false, lmbDown: false, lmbUp: false,
    calls: [], restart: false, escape: false, any: false,
  };

  /** @param {number} dt seconds since the last read @returns {Frame} */
  function read(dt) {
    const s = settings.values;
    const d = frame.driver;
    d.steer = (on('left') ? 1 : 0) - (on('right') ? 1 : 0);
    d.throttle = on('straight') ? 1 : 0;
    d.brake = on('brake') ? 1 : 0;
    d.handbrake = on('handbrake');

    let dx = moveX * RAD_PER_PIXEL, dy = moveY * RAD_PER_PIXEL;
    moveX = moveY = 0;
    if (driving && !locked()) {
      // no pointer lock: the cursor stops at the edge of the window, your head should not
      cursor.still += dt;
      if (cursor.still < EDGE_REST) {
        const push = (v) => (v < EDGE ? Math.max(-1, v / EDGE - 1) : v > 1 - EDGE ? Math.min(1, 1 - (1 - v) / EDGE) : 0);
        dx += push(cursor.x) * EDGE_SPEED * dt;
        dy += push(cursor.y) * EDGE_SPEED * dt;
      }
    }

    const pad = firstPad();
    let padTablet = false, padGrab = false;
    if (pad) {
      const now = new Set();
      pad.buttons.forEach((_, i) => { if (buttonDown(pad, i)) now.add(i); });
      const pressed = (i) => now.has(i) && !padHeld.has(i);
      const let_go = (i) => !now.has(i) && padHeld.has(i);
      for (const i of now) if (!padHeld.has(i)) edge.any = true;
      if (driving) {
        // whichever is used harder wins, so a pad lying on the desk changes nothing
        if (!d.steer) d.steer = -axis(pad, 0);
        d.throttle = Math.max(d.throttle, buttonValue(pad, PAD.RT));
        d.brake = Math.max(d.brake, buttonValue(pad, PAD.LT));
        d.handbrake ||= now.has(PAD.A);
        dx += axis(pad, 2) * PAD_LOOK_SPEED * dt;
        dy += axis(pad, 3) * PAD_LOOK_SPEED * dt;
        for (const [i, call] of PAD_CALLS) if (pressed(i)) calls.push(call);
        if (pressed(PAD.X)) pressE();
        if (let_go(PAD.X)) letGoOfE();
        if (pressed(PAD.B)) edge.restart = true;
        if (pressed(PAD.START)) reportEscape();
        if (pressed(PAD.RB)) edge.lmbDown = true;
        if (let_go(PAD.RB)) edge.lmbUp = true;
        padTablet = now.has(PAD.X);
        padGrab = now.has(PAD.RB);
      }
      padHeld = now;
    }

    frame.look.dx = driving ? dx * s.sensitivity : 0;
    frame.look.dy = driving ? dy * s.sensitivity * (s.invertY ? -1 : 1) : 0;
    frame.eHeld = on('tablet') || padTablet ? Math.max(0.001, seconds() - eSince) : 0;
    frame.eWas = eWas;
    frame.lmb = lmb || padGrab;
    frame.calls = calls;
    calls = [];
    for (const k of Object.keys(edge)) { frame[k] = edge[k]; edge[k] = false; }
    return frame;
  }

  /** @param {boolean} value */
  function setDriving(value) {
    if (value === driving) return;
    driving = value;
    // what was pressed on one side of the change stays there; what is still down carries over
    for (const k of Object.keys(edge)) if (k !== 'any') edge[k] = false;
    calls = [];
    lmb = false;
    moveX = moveY = 0;
    eSince = seconds();
    entering = true;
    cursor.still = 9;
  }

  return {
    read,
    /** The player is in the car: game keys are ours now, and so is the mouse if the browser agrees. Call it from a click or key press. */
    capture() { setDriving(true); lock(); },
    /** Back to menus: keys are the page's again, the cursor returns, and read() reports nothing but `any`. */
    release() { setDriving(false); unlock(); },
    get driving() { return driving; },
    /** 'locked': the mouse is ours. 'free': not (yet). Looking around works either way; a click in the picture asks again. */
    get pointer() { return locked() ? 'locked' : 'free'; },
    /** This frame will never give us the mouse, so do not tell the player to click for it. */
    get lockRefused() { return !everLocked && refusals >= 2; },
    dispose() {
      unlock();
      for (const [target, type, fn] of wires) target.removeEventListener(type, fn);
    },
  };
}
