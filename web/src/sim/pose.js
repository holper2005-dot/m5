import { PLAYER } from './constants.js';
// Camera eye height from crouch state (smoothstep between stand and crouch).
export function eyeHeight(p) {
  const t = p.crouchT, s = t * t * (3 - 2 * t);
  return PLAYER.eyeStand + (PLAYER.eyeCrouch - PLAYER.eyeStand) * s;
}
