// Milestone-1 test level: two rooms joined by a 1 m doorway. Pure data (no DOM),
// shared by the simulation (colliders) and the renderer (meshes + lights).
const H = 2.6;
const box = (x0, y0, z0, x1, y1, z1, mat, solid = true) => ({ min: [x0, y0, z0], max: [x1, y1, z1], mat, solid });

const boxes = [
  box(-6.2, -0.2, -4.2, 6.2, 0, 4.2, 'floor'),
  box(-6.2, H, -4.2, 6.2, H + 0.2, 4.2, 'ceiling'),
  // outer walls
  box(-6.2, 0, -4.2, 6.2, H, -4.0, 'wall'),
  box(-6.2, 0, 4.0, 6.2, H, 4.2, 'wall'),
  box(-6.2, 0, -4.0, -6.0, H, 4.0, 'wall'),
  box(6.0, 0, -4.0, 6.2, H, 4.0, 'wall'),
  // interior wall with a 1.0 m wide, 2.0 m high doorway at z in [-0.5, 0.5]
  box(-0.1, 0, -4.0, 0.1, H, -0.5, 'wall'),
  box(-0.1, 0, 0.5, 0.1, H, 4.0, 'wall'),
  box(-0.1, 2.0, -0.5, 0.1, H, 0.5, 'wall'),
  // table (top + legs)
  box(-4.5, 0.70, -2.2, -3.3, 0.75, -1.2, 'wood'),
  box(-4.48, 0, -2.18, -4.40, 0.70, -2.10, 'wood'),
  box(-3.40, 0, -2.18, -3.32, 0.70, -2.10, 'wood'),
  box(-4.48, 0, -1.30, -4.40, 0.70, -1.22, 'wood'),
  box(-3.40, 0, -1.30, -3.32, 0.70, -1.22, 'wood'),
  // shelf, pillar, crates
  box(-5.9, 0, 1.5, -5.4, 1.9, 3.0, 'wood'),
  box(2.6, 0, 1.0, 3.0, H, 1.4, 'concrete'),
  box(4.5, 0, -3.8, 5.3, 0.8, -3.0, 'wood'),
  box(4.7, 0.8, -3.7, 5.3, 1.4, -3.1, 'wood'),
];

export const LEVEL_TEST = {
  name: 'M1 test rooms',
  boxes,
  spawn: { x: -5.0, z: 0.0, yaw: -Math.PI / 2 },   // faces +X
  ambient: [0.022, 0.024, 0.032],
  fog: { color: [0.01, 0.012, 0.016], density: 0.06 },
  lights: [
    { pos: [-3.0, 2.3, 0.0], color: [1.0, 0.72, 0.42], radius: 7.5, flicker: false },
    { pos: [3.5, 2.3, -1.5], color: [0.35, 0.5, 0.8], radius: 6.0, flicker: true },
  ],
};
