// Gamepads, for the car (input.js) and for the menus (ui.js). The list can throw inside a locked-down frame,
// so everything that asks for it goes through firstPad().

/** Button numbers of the browser's "standard" layout. */
export const PAD = Object.freeze({ A: 0, B: 1, X: 2, RB: 5, LT: 6, RT: 7, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 });

let forbidden = false;

/** @returns {Gamepad | null} the first usable pad */
export function firstPad() {
  if (forbidden) return null;
  try {
    for (const pad of navigator.getGamepads?.() || []) if (pad?.connected && pad.mapping === 'standard') return pad;
  } catch { forbidden = true; }
  return null;
}

/** 0..1. Triggers call themselves pressed halfway down, so the value comes first; some plain buttons have no value. @param {Gamepad} pad @param {number} i */
export const buttonValue = (pad, i) => { const b = pad.buttons[i]; return b ? b.value || (b.pressed ? 1 : 0) : 0; };
export const buttonDown = (pad, i) => buttonValue(pad, i) > 0.5;

/** A stick axis without its slop around the middle, -1..1. @param {Gamepad} pad @param {number} i */
export function axis(pad, i, dead = 0.14) {
  const v = pad.axes[i] || 0, a = Math.abs(v);
  return a < dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (0.97 - dead));
}
