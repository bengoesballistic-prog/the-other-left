// Which map sounds how. The forest is not here: it is what everything sounds like when nobody says otherwise.
import coast from './coast.js';
import corn from './corn.js';
import desert from './desert.js';
import night from './night.js';
import snow from './snow.js';

/** @type {Record<string, import('./country.js').Recipe>} */
export const RECIPES = { snow, desert, coast, night, corn };
