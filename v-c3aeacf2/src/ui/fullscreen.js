// The whole screen, where the browser lets us: a page inside a page may not be allowed to ask.
export const canFill = () => !!globalThis.document?.fullscreenEnabled;
export const isFull = () => !!globalThis.document?.fullscreenElement;

/** Is this key going into a text field? @param {KeyboardEvent} e */
export const isTyping = (e) => /** @type {any} */ (e.target)?.type === 'text';

/** Only from a click or a key press. @param {boolean} [on] */
export function fill(on = !isFull()) {
  if (!canFill() || on === isFull()) return;
  const done = on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen();
  done?.catch?.(() => { /* refused: stay as we are */ });
}

/** F, anywhere in the game except where somebody is typing. */
export function fullscreenKey() {
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !canFill() || isTyping(e)) return;
    e.preventDefault();
    fill();
  });
}
