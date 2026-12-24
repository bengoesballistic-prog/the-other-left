// The little picture of a place on the PICK A STAGE screen: four shades of amber, as many dots as a cheap LCD has.
// The pictures are in postcards.js, made from the game itself by tools/postcards.mjs.
import { h } from './dom.js';
import { POSTCARDS } from './postcards.js';

export const WIDE = 176, TALL = 104;
/** From off to fully lit: the unit's own ground and text colours, and two steps between them. */
const SHADES = [[20, 16, 10], [84, 63, 32], [153, 122, 66], [226, 192, 116]];

export function postcard() {
  const el = h('canvas', { class: 'postcard', width: WIDE, height: TALL, 'aria-hidden': 'true' });
  let shown = '';
  return {
    el,
    /** @param {string} id of a stage. One without a picture leaves the screen dark @returns {boolean} is there a picture */
    show(id) {
      const packed = POSTCARDS[id];
      if (id === shown) return !!packed;
      shown = id;
      const g = el.getContext?.('2d');
      if (!g) return !!packed;
      const picture = g.createImageData(WIDE, TALL), bytes = packed ? atob(packed) : '';
      for (let i = 0; i < WIDE * TALL; i++) {
        const shade = SHADES[((bytes.charCodeAt(i >> 2) || 0) >> ((i & 3) * 2)) & 3];
        picture.data.set([shade[0], shade[1], shade[2], 255], i * 4);
      }
      g.putImageData(picture, 0, 0);
      return !!packed;
    },
  };
}
