// The pieces a route is made of, laid end to end.
//
//   S(length)              straight
//   L(degrees, radius)     left-hander     R(degrees, radius)   right-hander
//
// Options on any piece
//   mud:   [where, side, length, width]   a nasty patch: mud, a snowdrift, deep sand, a puddle. where 0..1 along the piece, side in metres right of centre
//   crest: [where, height, length]        a hump. Short and tall enough and the car leaves the ground
//   drop:  [where, amount]                something from above hits the windscreen there. amount 0..1
//   climb: metres                         how much higher the road is at the end of the piece. As soon as one piece says so, the road ignores the
//                                         hills of the place and does what the route says (smoothed until nothing is steeper than place.steepest)
//   part:  'name'                         this piece belongs to a stretch the place does something special with: 'lake', 'canyon' ...
//   wide:  metres                         the road is this wide here, instead of the stage's usual width
//   tight: radius                         the corner tightens to this radius half way round
//   ease:  metres                         how gradually the corner starts and ends (13)

/** @typedef {import('../../types').Piece} Piece */
/** @typedef {Omit<Piece, 'kind' | 'len' | 'deg' | 'r'>} More */
/** @param {number} len @param {More} [more] @returns {Piece} */
export const S = (len, more = {}) => ({ kind: 'S', len, ...more });
/** @param {number} deg @param {number} r @param {More} [more] @returns {Piece} */
export const L = (deg, r, more = {}) => ({ kind: 'L', deg, r, ...more });
/** @param {number} deg @param {number} r @param {More} [more] @returns {Piece} */
export const R = (deg, r, more = {}) => ({ kind: 'R', deg, r, ...more });
