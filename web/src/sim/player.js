import { PLAYER } from './constants.js';
import { eyeHeight } from './pose.js';
import { performInteract } from './objects.js';
export { eyeHeight };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = v => (Number.isFinite(v) ? v : 0);   // never trust input (future network clients)

export const NEUTRAL_CMD = Object.freeze({
  moveX: 0, moveZ: 0, lookYaw: 0, lookPitch: 0,
  sprint: false, crouch: false, interact: false, flashlight: false,
});

export function createPlayer(id, spawn) {
  return {
    id, x: spawn.x, z: spawn.z, yaw: spawn.yaw || 0, pitch: 0,
    vx: 0, vz: 0, crouchT: 0,
    stamina: 1, exhausted: false, sprinting: false, recoverTimer: 0,
    flashlightOn: false,
    inv: [],                 // ids of items this player carries, in pickup order
  };
}

// Facing: yaw 0 looks toward -Z, positive yaw turns left.
export function stepPlayer(p, cmd, world, dt, events, tick, sim) {
  // --- look ---
  p.yaw += fin(cmd.lookYaw);
  p.yaw = ((p.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  p.pitch = clamp(p.pitch + fin(cmd.lookPitch), -PLAYER.pitchLimit, PLAYER.pitchLimit);

  // --- move intent ---
  let mx = clamp(fin(cmd.moveX), -1, 1), mz = clamp(fin(cmd.moveZ), -1, 1);
  let len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; len = 1; }
  const moving = len > 0.05;

  // --- crouch ---
  const step = dt / PLAYER.crouchTime;
  p.crouchT = cmd.crouch ? Math.min(1, p.crouchT + step) : Math.max(0, p.crouchT - step);
  const crouched = p.crouchT > 0.5;

  // --- sprint + stamina ---
  p.sprinting = !!cmd.sprint && moving && mz > 0.1 && !crouched && !p.exhausted;
  if (p.sprinting) {
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    p.recoverTimer = PLAYER.staminaDelay;
    if (p.stamina === 0) p.exhausted = true;
  } else {
    if (p.recoverTimer > 0) p.recoverTimer -= dt;
    else p.stamina = Math.min(1, p.stamina + PLAYER.staminaRegen * dt);
    if (p.exhausted && p.stamina >= PLAYER.staminaResume) p.exhausted = false;
  }

  // --- velocity ---
  const speed = crouched ? PLAYER.crouch : p.sprinting ? PLAYER.sprint : PLAYER.walk;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  const fx = -sy, fz = -cy, rx = cy, rz = -sy;
  const tx = (rx * mx + fx * mz) * speed, tz = (rz * mx + fz * mz) * speed;
  const dvx = tx - p.vx, dvz = tz - p.vz, dl = Math.hypot(dvx, dvz), maxd = PLAYER.accel * dt;
  if (dl <= maxd) { p.vx = tx; p.vz = tz; }
  else { p.vx += dvx / dl * maxd; p.vz += dvz / dl * maxd; }

  // --- integrate + collide (max step ~0.05 m < wall thickness 0.2 m: no tunnelling) ---
  const [nx, nz] = world.resolveCircle(p.x + p.vx * dt, p.z + p.vz * dt, PLAYER.radius, sim && sim.obbs);
  p.x = nx; p.z = nz;

  // --- one-shot actions ---
  if (cmd.flashlight) { p.flashlightOn = !p.flashlightOn; events.push({ type: 'flashlight', player: p.id, on: p.flashlightOn, tick }); }
  if (cmd.interact) {
    events.push({ type: 'interact', player: p.id, tick });
    if (sim) performInteract(sim, p, events, tick);
  }
}
