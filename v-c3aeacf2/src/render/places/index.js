// How each place looks, fetched only when somebody goes there.
/** @type {Record<string, () => Promise<{ default: () => import('../../types').PlaceView }>>} */
const VIEWS = {
  forest: () => import('./forest.js'),
  corn: () => import('./corn.js'),
  coast: () => import('./coast.js'),
  snow: () => import('./snow.js'),
  desert: () => import('./desert.js'),
  night: () => import('./night.js'),
};

/** A fresh view of a place, ready for Renderer.load(). @param {string} place Place.id @returns {Promise<import('../../types').PlaceView>} */
export async function viewOf(place) { return (await (VIEWS[place] || VIEWS.forest)()).default(); }
