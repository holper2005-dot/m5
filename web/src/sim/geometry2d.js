const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Oriented box in the XZ plane: centre (cx,cz), unit axis u=(ux,uz), half length hl along u,
// half thickness ht along the perpendicular n=(-uz,ux).
export function circleVsObb(x, z, r, o) {
  const rx = x - o.cx, rz = z - o.cz;
  const lx = rx * o.ux + rz * o.uz, lz = -rx * o.uz + rz * o.ux;
  const dx = lx - clamp(lx, -o.hl, o.hl), dz = lz - clamp(lz, -o.ht, o.ht);
  return dx * dx + dz * dz < r * r;
}

// Returns the corrected [x,z] if the circle overlaps the box, else null.
export function pushOutObb(x, z, r, o) {
  const rx = x - o.cx, rz = z - o.cz;
  let lx = rx * o.ux + rz * o.uz, lz = -rx * o.uz + rz * o.ux;
  const qx = clamp(lx, -o.hl, o.hl), qz = clamp(lz, -o.ht, o.ht);
  const dx = lx - qx, dz = lz - qz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-12) { const d = Math.sqrt(d2), k = (r - d) / d; lx += dx * k; lz += dz * k; }
  else {
    const a = lx + o.hl, b = o.hl - lx, c = lz + o.ht, d = o.ht - lz, m = Math.min(a, b, c, d);
    if (m === a) lx = -o.hl - r; else if (m === b) lx = o.hl + r; else if (m === c) lz = -o.ht - r; else lz = o.ht + r;
  }
  return [o.cx + lx * o.ux - lz * o.uz, o.cz + lx * o.uz + lz * o.ux];
}

// Segment a->b (3D) vs axis-aligned box (slab method).
export function segHitsAabb(a, b, min, max) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (a[i] < min[i] || a[i] > max[i]) return false; }
    else {
      let ta = (min[i] - a[i]) / d, tb = (max[i] - a[i]) / d;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }
  }
  return true;
}
