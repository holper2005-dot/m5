import { PLAYER } from './constants.js';
import { pushOutObb } from './geometry2d.js';

// Static world: axis-aligned boxes + object definitions (doors, containers, items, switches).
// Collision is 2D (XZ circle vs AABB / door leaf OBB); floors are flat at y=0.
export class World {
  constructor(level) {
    this.boxes = level.boxes;
    this.lights = level.lights || [];
    this.rooms = level.rooms || [];
    this.links = level.links || [];
    this.spawn = level.spawn;
    this.solidBoxes = level.boxes.filter(b => b.solid !== false);
    this.colliders = level.boxes
      .filter(b => b.solid !== false && b.max[1] > 0.1 && b.min[1] < PLAYER.bodyHeight)
      .map(b => ({ minX: b.min[0], maxX: b.max[0], minZ: b.min[2], maxZ: b.max[2] }));
    // Every interactable has a globally unique string id.
    this.defs = new Map();
    const reg = (arr, type) => {
      for (const d of arr || []) {
        if (this.defs.has(d.id)) throw new Error('duplicate object id ' + d.id);
        this.defs.set(d.id, { ...d, type });
      }
    };
    reg(level.doors, 'door'); reg(level.containers, 'container');
    reg(level.switches, 'switch'); reg(level.items, 'item');
  }

  // Push a circle out of all colliders (static boxes, then door leaves). Returns [x, z].
  resolveCircle(x, z, r, obbs) {
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const b of this.colliders) {
        const cx = Math.min(Math.max(x, b.minX), b.maxX);
        const cz = Math.min(Math.max(z, b.minZ), b.maxZ);
        const dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-12) {
          const d = Math.sqrt(d2), k = (r - d) / d;
          x += dx * k; z += dz * k;
        } else {
          const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bt = b.maxZ - z;
          const m = Math.min(l, rr, t, bt);
          if (m === l) x = b.minX - r;
          else if (m === rr) x = b.maxX + r;
          else if (m === t) z = b.minZ - r;
          else z = b.maxZ + r;
        }
        moved = true;
      }
      if (obbs) for (const o of obbs) {
        const out = pushOutObb(x, z, r, o);
        if (out) { x = out[0]; z = out[1]; moved = true; }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  // Room containing (x,z); rooms are interior rects, widened to the wall centre lines.
  roomAt(x, z) {
    for (const r of this.rooms) { const q = r.rect; if (x >= q[0] - 0.1 && x <= q[2] + 0.1 && z >= q[1] - 0.1 && z <= q[3] + 0.1) return r.id; }
    return null;
  }

  isFree(x, z, r) {
    for (const b of this.colliders) {
      const cx = Math.min(Math.max(x, b.minX), b.maxX);
      const cz = Math.min(Math.max(z, b.minZ), b.maxZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return false;
    }
    return true;
  }
}
