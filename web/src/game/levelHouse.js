// M2 level: a single-storey house. Pure data (no DOM) shared by sim and renderer.
// Axes: +x east, +z south, y up. Walls are 0.2 m thick, centred on the lines below.
import { buildDecor } from './houseDecor.js';
const H = 2.6, T = 0.1;                      // wall height, half thickness
const box = (x0, y0, z0, x1, y1, z1, mat, solid = true) => ({ min: [x0, y0, z0], max: [x1, y1, z1], mat, solid });

// ---- wall builders: run `a..b` at a fixed coordinate, with openings { c, w, h } ----
function wall(alongZ, fixed, a, b, openings = []) {
  const out = [], ops = [...openings].sort((p, q) => p.c - q.c);
  const seg = (s, e, y0, y1) => {
    out.push(alongZ ? box(fixed - T, y0, s, fixed + T, y1, e, 'wall') : box(s, y0, fixed - T, e, y1, fixed + T, 'wall'));
    if (y0 === 0) for (const sd of [-1, 1]) { const o = sd * T, k = sd * (T + 0.012);       // skirting board on both faces, 1.2 cm proud
      out.push(alongZ ? box(Math.min(fixed + o, fixed + k), 0, s, Math.max(fixed + o, fixed + k), 0.1, e, 'paint', false) : box(s, 0, Math.min(fixed + o, fixed + k), e, 0.1, Math.max(fixed + o, fixed + k), 'paint', false)); }
  };
  let cur = a;
  for (const o of ops) {
    if (o.c - o.w / 2 > cur) seg(cur, o.c - o.w / 2, 0, H);
    seg(o.c - o.w / 2, o.c + o.w / 2, o.h, H);                       // lintel
    cur = o.c + o.w / 2;
  }
  if (b > cur) seg(cur, b, 0, H);
  return out;
}
// Decorative trim around a doorway (not solid).
function frame(alongZ, fixed, c, w, h) {
  const j = 0.05, d = T + 0.015, e = 0.012, o = [];   // e: trim overlaps the opening by 1.2 cm so no face is coplanar with the wall (z-fighting)
  if (alongZ) {
    o.push(box(fixed - d, 0, c - w / 2 - j, fixed + d, h, c - w / 2 + e, 'wood', false), box(fixed - d, 0, c + w / 2 - e, fixed + d, h, c + w / 2 + j, 'wood', false),
      box(fixed - d, h - e, c - w / 2 - j, fixed + d, h + j, c + w / 2 + j, 'wood', false));
  } else {
    o.push(box(c - w / 2 - j, 0, fixed - d, c - w / 2 + e, h, fixed + d, 'wood', false), box(c + w / 2 - e, 0, fixed - d, c + w / 2 + j, h, fixed + d, 'wood', false),
      box(c - w / 2 - j, h - e, fixed - d, c + w / 2 + j, h + j, fixed + d, 'wood', false));
  }
  return o;
}

const DW = 0.9, DH = 2.05;           // door opening width / height (leaf is 2.0 high)
const rooms = [                      // interior rectangles [x0, z0, x1, z1]
  { id: 'hall',     name: 'Коридор',  rect: [-0.9, -6.9, 1.4, 4.9] },
  { id: 'kitchen',  name: 'Кухня',    rect: [-7.9, -6.9, -1.1, -2.1] },
  { id: 'living',   name: 'Гостиная', rect: [-7.9, -1.9, -1.1, 4.9] },
  { id: 'bedroom',  name: 'Спальня',  rect: [1.6, -1.9, 7.9, 4.9] },
  { id: 'bathroom', name: 'Ванная',   rect: [1.6, -6.9, 5.4, -2.1] },
  { id: 'storage',  name: 'Кладовая', rect: [5.6, -6.9, 7.9, -2.1] },
];
const floorMat = { hall: 'floor', kitchen: 'tile', living: 'floor', bedroom: 'floor', bathroom: 'tile', storage: 'concrete' };
// Slabs run centreline to centreline so they tile exactly under the walls.
const slabs = { hall: [-1, -7, 1.5, 5], kitchen: [-8, -7, -1, -2], living: [-8, -2, -1, 5], bedroom: [1.5, -2, 8, 5], bathroom: [1.5, -7, 5.5, -2], storage: [5.5, -7, 8, -2] };

for (const r of rooms) r.floor = floorMat[r.id];
const boxes = [];
for (const [r, s] of Object.entries(slabs)) {
  boxes.push(box(s[0], -0.2, s[1], s[2], 0, s[3], floorMat[r]), box(s[0], H, s[1], s[2], H + 0.2, s[3], 'ceiling'));
}
// outer shell
boxes.push(
  ...wall(false, -7, -8, 8),                                  // north
  ...wall(false, 5, -8, 8, [{ c: 0.25, w: DW, h: DH }]),      // south (front door)
  ...wall(true, -8, -7, 5), ...wall(true, 8, -7, 5));
// interior walls
boxes.push(
  ...wall(true, -1, -7, 5, [{ c: -4.5, w: DW, h: DH }, { c: 2.5, w: DW, h: DH }]),     // living|kitchen vs hall
  ...wall(true, 1.5, -7, 5, [{ c: -4.5, w: DW, h: DH }, { c: 2.0, w: DW, h: DH }]),    // hall vs bathroom|bedroom
  ...wall(false, -2, -8, -1, [{ c: -5.0, w: 1.4, h: 2.2 }]),                           // kitchen | living (open archway)
  ...wall(false, -2, 1.5, 8, [{ c: 6.75, w: DW, h: DH }]),                             // bathroom/storage | bedroom
  ...wall(true, 5.5, -7, -2));                                                         // bathroom | storage
boxes.push(...frame(true, -1, -4.5, DW, DH), ...frame(true, -1, 2.5, DW, DH), ...frame(true, 1.5, -4.5, DW, DH), ...frame(true, 1.5, 2.0, DW, DH),
  ...frame(false, -2, 6.75, DW, DH), ...frame(false, 5, 0.25, DW, DH), ...frame(false, -2, -5.0, 1.4, 2.2));

// ---- furniture, appliances, decor, drawers, switches, light fixtures: see houseDecor.js ----
const decor = buildDecor();
boxes.push(...decor.boxes);

// ---- doors: hinge, closed direction, swing sign (see doorPose) ----
const door = (id, hinge, dir, swing, extra) => ({ id, hinge, dir, swing, width: DW, openAngle: 1.75, ...extra });
const doors = [
  door('door.kitchen', [-1, -4.95], [0, 1], 1, { passA: [-0.1, -4.5], passB: [-1.9, -4.5] }),
  door('door.living',  [-1, 2.95], [0, -1], -1, { passA: [-0.1, 2.5], passB: [-1.9, 2.5] }),
  door('door.bath',    [1.5, -4.95], [0, 1], -1, { passA: [0.6, -4.5], passB: [2.4, -4.5] }),
  door('door.bedroom', [1.5, 2.45], [0, -1], 1, { locked: true, keyId: 'item.key.bedroom', passA: [0.6, 2.0], passB: [2.4, 2.0] }),
  door('door.storage', [6.3, -2], [1, 0], 1, { locked: true, keyId: 'item.key.storage', passA: [6.75, -1.1], passB: [6.75, -2.9] }),
  door('door.front',   [-0.2, 5], [1, 0], -1, { permanent: true, passA: [0.25, 4.1], passB: [0.25, 5.9] }),
];

const containers = decor.containers;

// ---- items: pos is where the item rests (for drawer contents: where it rests when the drawer is fully open) ----
const items = [
  { id: 'item.note.living',   kind: 'note', pos: [-4.6, 0.435, 2.0], yaw: 0.4 },
  { id: 'item.key.bedroom',   kind: 'key',  pos: [-5.2, 0.555, -6.1], yaw: 1.2, loc: 'cont:cont.kitchen_drawer', opens: 'door.bedroom' },
  { id: 'item.note.bath',     kind: 'note', pos: [4.8, 0.855, -6.65], yaw: -0.5 },
  { id: 'item.key.storage',   kind: 'key',  pos: [7.15, 0.355, 0.40], yaw: 0.3, loc: 'cont:cont.nightstand', opens: 'door.storage' },
  { id: 'item.note.bedroom',  kind: 'note', pos: [7.1, 0.355, 0.62], yaw: 1.0, loc: 'cont:cont.nightstand' },
  { id: 'item.note.storage',  kind: 'note', pos: [6.55, 0.255, -5.8], yaw: 0.2, loc: 'cont:cont.storage_crate' },
];

const roomRect = id => { const r = rooms.find(q => q.id === id).rect; return [r[0] - 0.02, r[1] - 0.02, r[2] + 0.02, r[3] + 0.02]; };
const switches = decor.switches;
const lights = decor.lights.map(l => ({ ...l, box: roomRect(l.room) }));

// Room graph for the ghost: a door link uses the door's passA/passB points (a-side first); open links give explicit points a->b.
const links = [
  { a: 'hall', b: 'kitchen', door: 'door.kitchen' }, { a: 'hall', b: 'living', door: 'door.living' },
  { a: 'hall', b: 'bathroom', door: 'door.bath' }, { a: 'hall', b: 'bedroom', door: 'door.bedroom' },
  { a: 'bedroom', b: 'storage', door: 'door.storage' }, { a: 'kitchen', b: 'living', pts: [[-5, -2.8], [-5, -1.2]] },
];

export const LEVEL_HOUSE = {
  name: 'Дом',
  boxes, rooms, links, doors, containers, items, switches, lights, fixtures: decor.fixtures,
  spawn: { x: 0.25, z: 4.0, yaw: 0 },        // hallway, facing north
  ambient: [0.03, 0.032, 0.042],
  fog: { color: [0.008, 0.01, 0.014], density: 0.05 },
};
