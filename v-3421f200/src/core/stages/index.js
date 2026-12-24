// Every stage there is, in the order of the menu.
import pinebox from './stage01.js';
import snow from './snow.js';
import desert from './desert.js';
import coast from './coast.js';
import night from './night.js';
import corn from './corn.js';

/** Finished ones and drafts. A draft is not in the menu, but index.html?stage=<id> goes there. */
export const ALL = [pinebox, snow, desert, coast, night, corn];
export const STAGES = ALL.filter((s) => !s.draft);
/** @param {string} id @returns the stage with that id, or the first one */
export const stageOf = (id) => ALL.find((s) => s.id === id) || ALL[0];
