// Every material in the car. One place, so the whole interior can be re-tuned together.
import { stuff } from './kit.js';
import { LAYER as L } from './detail.js';

export const S = Object.freeze({
  // bodywork
  body: stuff(0xc48f2c, { rough: 0.46, layer: L.PAINT, wear: 0.5, dust: 0.34 }),
  bodyInner: stuff(0xb48530, { rough: 0.6, layer: L.PAINT, wear: 0.66, dust: 0.5 }),
  primer: stuff(0x6a625a, { rough: 0.85, layer: L.PAINT, wear: 0.7, dust: 0.5 }),
  floor: stuff(0x7b705b, { rough: 0.7, layer: L.PAN, wear: 0.9, dust: 0.8 }),
  under: stuff(0x191715, { rough: 0.95, layer: L.PAN, wear: 0.1, dust: 0.5 }),
  // cage
  cage: stuff(0xd9d2c0, { rough: 0.42, layer: L.PAINT, wear: 0.42, dust: 0.3 }),
  weld: stuff(0xb9b1a0, { rough: 0.55, layer: L.PAN, wear: 0.4, dust: 0.4 }),
  foam: stuff(0x2b2b2e, { rough: 0.93, layer: L.FOAM, wear: 0.45, dust: 0.42, fuzz: 0.35 }),
  // dash and trim
  flock: stuff(0x121212, { rough: 1, layer: L.FLOCK, wear: 0, dust: 0.17, fuzz: 0.8 }),
  vinyl: stuff(0x1e1b19, { rough: 0.6, layer: L.GRAIN, wear: 0.6, dust: 0.3 }),
  trim: stuff(0x64503e, { rough: 0.6, layer: L.GRAIN, wear: 0.55, dust: 0.32 }),
  black: stuff(0x161514, { rough: 0.5, layer: L.PLAIN, wear: 0.5, dust: 0.22 }),
  hollow: stuff(0x0b0a09, { rough: 0.95, layer: L.PLAIN, wear: 0, dust: 0.2 }),
  headlining: stuff(0xc0b59b, { rough: 0.85, layer: L.PERF, wear: 0.15, dust: 0.3 }),
  card: stuff(0x5b4a37, { rough: 0.9, layer: L.CARD, wear: 0.3, dust: 0.4 }),
  // metals
  alloy: stuff(0xb4b2ac, { rough: 0.44, metal: 0.72, layer: L.BRUSHED, wear: 0.55, dust: 0.1 }),
  tread: stuff(0xa9a7a2, { rough: 0.46, metal: 0.72, layer: L.CHECKER, wear: 0.5, dust: 0.55 }),
  steel: stuff(0x9f9b94, { rough: 0.36, metal: 0.85, layer: L.PLAIN, wear: 0.5, dust: 0.16 }),
  chrome: stuff(0xc9c7c2, { rough: 0.16, metal: 1, layer: L.PLAIN, wear: 0.3, dust: 0.1 }),
  darkSteel: stuff(0x4a4744, { rough: 0.5, metal: 0.9, layer: L.PLAIN, wear: 0.6, dust: 0.3 }),
  brass: stuff(0xb08a45, { rough: 0.35, metal: 1, layer: L.PLAIN, wear: 0.4, dust: 0.15 }),
  // soft and rubbery
  rubber: stuff(0x1a1918, { rough: 0.86, layer: L.RUBBER, wear: 0.4, dust: 0.36 }),
  mat: stuff(0x1b1a19, { rough: 0.9, layer: L.RIBS, wear: 0.3, dust: 0.95 }),
  grip: stuff(0x201e1d, { rough: 0.74, layer: L.GRAIN, wear: 0.9, dust: 0.1, fuzz: 0.5 }),
  cloth: stuff(0x26262a, { rough: 0.98, layer: L.CLOTH, wear: 0.4, dust: 0.36, fuzz: 0.9 }),
  plaid: stuff(0x3a3836, { rough: 0.98, layer: L.PLAID, wear: 0.1, dust: 0.3, fuzz: 0.7 }),
  beltBlue: stuff(0x2f5077, { rough: 0.8, layer: L.WEBBING, wear: 0.4, dust: 0.25, fuzz: 0.4 }),
  beltRed: stuff(0x9c2f22, { rough: 0.8, layer: L.WEBBING, wear: 0.4, dust: 0.25, fuzz: 0.4 }),
  // tape and plastic bits
  tapeSilver: stuff(0x8f8c86, { rough: 0.45, metal: 0.25, layer: L.TAPE, wear: 0.5, dust: 0.25 }),
  tapeBlack: stuff(0x1b1a1a, { rough: 0.62, layer: L.TAPE, wear: 0.6, dust: 0.3 }),
  tapeYellow: stuff(0xd0a01c, { rough: 0.5, layer: L.TAPE, wear: 0.5, dust: 0.25 }),
  red: stuff(0xb42e1c, { rough: 0.4, layer: L.PLAIN, wear: 0.75, dust: 0.1 }),
  orange: stuff(0xd8641a, { rough: 0.5, layer: L.PLAIN, wear: 0.4, dust: 0.1 }),
  cream: stuff(0xd8cfb4, { rough: 0.45, layer: L.PLAIN, wear: 0.4, dust: 0.2 }),
  paper: stuff(0xe4dcc6, { rough: 0.95, layer: L.CARD, wear: 0, dust: 0.12 }),
  wireRed: stuff(0xa32a1c, { rough: 0.5, wear: 0.2, dust: 0.25 }),
  wireBlue: stuff(0x27508a, { rough: 0.5, wear: 0.2, dust: 0.25 }),
  wireYellow: stuff(0xc9a42a, { rough: 0.5, wear: 0.2, dust: 0.25 }),
  wireGreen: stuff(0x3c7a3f, { rough: 0.5, wear: 0.2, dust: 0.25 }),
  // printed things: the picture supplies the colour
  print: stuff(0xffffff, { rough: 0.6, wear: 0.15, dust: 0.12 }),
  printTape: stuff(0xffffff, { rough: 0.32, wear: 0.25, dust: 0.1 }),
  printLit: stuff(0xffffff, { rough: 0.55, wear: 0, dust: 0.05, glow: 0.85 }),
  printDirty: stuff(0xffffff, { rough: 0.8, wear: 0.5, dust: 0.34 }),
});
