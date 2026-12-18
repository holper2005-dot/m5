// Tuning values are APPROXIMATIONS of the reference game feel, not measured data.
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export const PLAYER = {
  radius: 0.3,
  eyeStand: 1.62,
  eyeCrouch: 1.05,
  bodyHeight: 1.7,      // colliders whose min.y is above this are ignored
  walk: 1.7,            // m/s
  sprint: 3.0,
  crouch: 1.0,
  accel: 14,            // m/s^2
  crouchTime: 0.25,     // s to fully crouch / stand
  pitchLimit: 1.45,     // rad
  staminaDrain: 0.34,   // per second while sprinting (~3 s of sprint)
  staminaRegen: 0.25,   // per second
  staminaDelay: 1.0,    // s after sprinting before regen starts
  staminaResume: 0.3,   // exhausted until stamina reaches this
};
