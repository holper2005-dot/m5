// Brightness multiplier of a light at wall-clock time t. Purely visual: strobing after a paranormal flicker, slow pulsing for 'flicker' lights.
export function lightFactor(l, t) {
  if (l.flickNow) return 0.15 + 0.85 * (Math.sin(t * 47) > 0.2 ? 1 : 0) * (Math.sin(t * 13) > -0.3 ? 1 : 0.3);
  return l.flicker ? 1 - 0.7 * Math.max(0, Math.sin(t * 23 + Math.sin(t * 7) * 3)) * Math.max(0, Math.sin(t * 1.7)) : 1;
}
