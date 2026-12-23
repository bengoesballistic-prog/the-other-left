// The numbers of every bone, and where the joints are while the body is being modelled.
// Person frame: origin half way between the shoulder joints, +X the person's right, +Y up, -Z forward.
import { HAND_BONES, HAND, WRIST, FOREARM_END } from './hand.js';

export const PELVIS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
const ARM_AT = 5, ARM_BONES = 6;
/** side 0 = left, 1 = right. Bones of an arm above the hand. */
export const arm = (side, part) => ARM_AT + side * (ARM_BONES + HAND_BONES) + part;
export const CLAVICLE = 0, ARM_SWING = 1, ARM_FULL = 2, ELBOW = 3, FORE = 4, FORE_TWIST = 5;
/** @param {number} part a bone number from hand.js */
export const hand = (side, part) => ARM_AT + side * (ARM_BONES + HAND_BONES) + ARM_BONES + part;
const LEG_AT = ARM_AT + 2 * (ARM_BONES + HAND_BONES);
export const leg = (side, part) => LEG_AT + side * 4 + part;
export const THIGH = 0, KNEE = 1, SHIN = 2, FOOT = 3;
/** does not move with the person: where the belts go through the seat */
export const SEAT = LEG_AT + 8;
export const BONES = SEAT + 1;
export { HAND, WRIST, FOREARM_END };

/** Lengths, metres. */
export const UPPER_ARM = 0.300, FOREARM = 0.268, THIGH_LEN = 0.430, SHIN_LEN = 0.420;

/** Joints while modelling. Sides are mirror images: these are the right-hand ones. */
export const REST = {
  hips: [0, -0.385, -0.085],
  waist: [0, -0.255, -0.066],
  chest: [0, -0.105, -0.026],
  neck: [0, 0.066, 0.014],
  head: [0, 0.160, -0.012],
  shoulder: [0.180, 0, 0],
  elbow: [0.2400, -0.2052, -0.2105],
  wrist: [0.1880, -0.0962, -0.4521],
  hip: [0.092, -0.385, -0.085],
  knee: [0.129, -0.351, -0.512],
  ankle: [0.112, -0.647, -0.810],
};
/** eye position in the person frame, for the head pivot and to keep things out of the camera's way */
export const EYE = [0, 0.220, -0.100];
