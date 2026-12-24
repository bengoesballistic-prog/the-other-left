// Where things are inside and around the car. Shared by the cabin physics, the AI and the renderer,
// so a hand reaching for the wiper knob ends up on the wiper knob.
//
// All numbers are metres in the BODY frame:
//   origin  = ground level, under the middle of the wheelbase, with the car at rest
//   forward = -Z, right = +X, up = +Y
// Left-hand drive: the driver sits at -X, the navigator at +X.

/** @returns {import('../types').V3Lit} */
const p = (x, y, z) => Object.freeze({ x, y, z });

export const CAR = Object.freeze({
  length: 3.86,
  width: 1.64,
  height: 1.38,
  wheelbase: 2.44,
  track: 1.42,
  wheelRadius: 0.3,
  /** centre of gravity in the body frame */
  cg: p(0, 0.44, -0.08),
  frontAxleZ: -1.22,
  rearAxleZ: 1.22,
  bonnetY: 0.9,
});

export const CABIN = Object.freeze({
  // --- people ---
  driverEye: p(-0.35, 1.1, 0.2),
  navEye: p(0.35, 1.09, 0.22),
  driverShoulders: [p(-0.53, 0.88, 0.3), p(-0.17, 0.88, 0.3)], // [left, right]
  navShoulders: [p(0.17, 0.87, 0.32), p(0.53, 0.87, 0.32)], // [left, right]
  seatTopY: 0.4,
  driverSeat: p(-0.36, 0.4, 0.26),
  navSeat: p(0.36, 0.4, 0.28),

  // --- glass ---
  /** windscreen corners: base (dash) and top (roof) edges */
  screenBaseY: 0.9,
  screenBaseZ: -0.82,
  screenTopY: 1.3,
  screenTopZ: -0.3,
  screenHalfBase: 0.66,
  screenHalfTop: 0.56,

  // --- dash ---
  dashTopY: 0.88,
  dashFrontZ: -0.84,
  dashBackZ: -0.46,
  dashBottomY: 0.56,
  wheelCentre: p(-0.35, 0.82, -0.27),
  wheelRadius: 0.185,
  wheelTilt: 0.42, // rad, top of the rim leans away from the driver
  handbrake: p(-0.02, 0.5, 0.02),
  /** the wiper knob the navigator has to hold */
  knob: p(0.13, 0.74, -0.45),
  radio: p(0, 0.63, -0.45),
  mirror: p(0, 1.23, -0.3),
  /** middle of the door mirror on the navigator's side; the driver's is its mirror image. Right behind the pillar: from there both are in the picture from either seat */
  doorMirror: p(0.905, 0.985, -0.555),

  // --- tablet ---
  tabletSize: p(0.27, 0.19, 0.016), // width, height, thickness
  /** centre of the tablet when the navigator is holding it */
  tabletHold: p(0.34, 0.79, -0.13),
  tabletHoldPitch: -0.82, // rad, tilts the screen up at the navigator
  tabletHoldYaw: -0.1,

  // --- floor and walls the loose tablet can hit ---
  floorY: 0.14,
  tunnelHalfX: 0.12,
  tunnelTopY: 0.36,
  cushionFrontZ: -0.02,
  cushionBackZ: 0.52,
  cushionTopY: 0.42,
  wallX: 0.71,
  firewallZ: -0.86,
  backZ: 0.56,

  // --- passenger door (the one that flies open). Hinged at its front edge. ---
  doorHinge: p(0.76, 0.56, -0.62),
  doorLength: 1.1,
  doorMaxAngle: 1.22, // rad
  /** the pull handle, measured along the closed door from the hinge */
  doorHandle: p(0.7, 0.62, 0.02),
});

/** u,v in 0..1 across the windscreen (u: driver's side 0 -> navigator's side 1, v: dash 0 -> roof 1) to a body-frame point. */
export function screenPoint(u, v, out = { x: 0, y: 0, z: 0 }) {
  const half = CABIN.screenHalfBase + (CABIN.screenHalfTop - CABIN.screenHalfBase) * v;
  out.x = (u * 2 - 1) * half;
  out.y = CABIN.screenBaseY + (CABIN.screenTopY - CABIN.screenBaseY) * v;
  out.z = CABIN.screenBaseZ + (CABIN.screenTopZ - CABIN.screenBaseZ) * v;
  // slight curve so the edges wrap back toward the pillars
  const c = u * 2 - 1;
  out.z += c * c * 0.07;
  return out;
}

/** Passenger door handle position for a given opening angle. */
export function doorPoint(angle, along, y, out = { x: 0, y: 0, z: 0 }) {
  // closed door runs from the hinge toward +Z; opening swings it out toward +X
  out.x = CABIN.doorHinge.x + Math.sin(angle) * along;
  out.y = y;
  out.z = CABIN.doorHinge.z + Math.cos(angle) * along;
  return out;
}

/**
 * Wiper blades: two arms pivoting at the bottom of the screen, both parked lying to the right (tandem).
 * Angles are measured in the plane of the glass from "lying toward +u", 0 = parked.
 */
export const WIPERS = Object.freeze([
  Object.freeze({ u: 0.17, v: -0.04, length: 0.51 }),
  Object.freeze({ u: 0.58, v: -0.04, length: 0.51 }),
]);
export const WIPER_SWEEP = 1.9; // rad from parked to fully over
