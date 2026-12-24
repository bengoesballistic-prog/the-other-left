import { Game } from './game.js';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const root = document.getElementById('ui');
const game = new Game(canvas, root);
// handy in the console, and how the browser tests look inside
/** @type {any} */ (window).game = game;
game.boot().catch((e) => {
  console.error(e);
  game.ui?.loading(-1, /webgl|context/i.test(String(e)) ? 'This browser will not give us 3D graphics. Try Chrome, Edge or Firefox on a computer.' : 'Something broke while loading. Reload the page to try again.');
});
