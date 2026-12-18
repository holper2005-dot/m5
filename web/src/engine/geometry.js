// Turns level boxes into one interleaved mesh per material: pos(3) normal(3) uv(2).
const FACES = [
  { n: [1, 0, 0],  c: (a, b) => [[b[0], a[1], b[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [b[0], b[1], b[2]]] },
  { n: [-1, 0, 0], c: (a, b) => [[a[0], a[1], a[2]], [a[0], a[1], b[2]], [a[0], b[1], b[2]], [a[0], b[1], a[2]]] },
  { n: [0, 1, 0],  c: (a, b) => [[a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]]] },
  { n: [0, -1, 0], c: (a, b) => [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]] },
  { n: [0, 0, 1],  c: (a, b) => [[a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]] },
  { n: [0, 0, -1], c: (a, b) => [[b[0], a[1], a[2]], [a[0], a[1], a[2]], [a[0], b[1], a[2]], [b[0], b[1], a[2]]] },
];

// One mesh per TEXTURE (many materials share a texture): vertex = pos(3) normal(3) uv(2) tint(3) specular(1) emission(1).
// matOf(name) -> { tex, uv, tint, spec, emit }. Tint/spec/emit travel with the vertices so different materials can share one draw call.
export const STRIDE = 13;

// Round primitives (M5): parts with `prim: 'cyl' | 'sph'`, centre (cx, cz), y0..y1, radii r0 (bottom) / r1 (top). Smooth normals, optional caps and
// `double` (inner surface too, for open lamp shades). `min`/`max` still hold the bounding box so culling, chunking and placement work unchanged.
const SEG_DEFAULT = 10;
function addPrim(m, p, d) {
  const s = d.uv, t = d.tint, sp = d.spec === undefined ? 1 : d.spec, em = d.emit || 0, seg = Math.max(6, p.seg || SEG_DEFAULT);
  const push = (x, y, z, nx, ny, nz, u, v) => { m.v.push(x, y, z, nx, ny, nz, u, v, t[0], t[1], t[2], sp, em); return m.v.length / STRIDE - 1; };
  const tri = (a, b, c, flip) => (flip ? m.i.push(a, c, b) : m.i.push(a, b, c));
  const y0 = p.min[1], y1 = p.max[1], h = y1 - y0 || 1e-6;
  if (p.prim === 'cyl') {
    const r0 = p.r0, r1 = p.r1 === undefined ? p.r0 : p.r1, slope = (r0 - r1) / h, circ = 2 * Math.PI * Math.max(r0, r1, 0.01);
    for (const inner of p.double ? [false, true] : [false]) {
      const ring = [];
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), nl = Math.hypot(1, slope), k2 = inner ? -1 : 1;
        const nx = ca / nl * k2, ny = slope / nl * k2, nz = sa / nl * k2, u = p.fit ? k / seg : k / seg * circ * s;
        ring.push([push(p.cx + ca * r0, y0, p.cz + sa * r0, nx, ny, nz, u, p.fit ? 0 : y0 * s), push(p.cx + ca * r1, y1, p.cz + sa * r1, nx, ny, nz, u, p.fit ? 1 : y1 * s)]);
      }
      for (let k = 0; k < seg; k++) { const [a0, a1] = ring[k], [b0, b1] = ring[k + 1]; tri(a0, b0, b1, !inner); tri(a0, b1, a1, !inner); }
    }
    if (p.cap !== false) for (const [y, r, ny] of [[y1, r1, 1], [y0, r0, -1]]) {
      if (r <= 1e-4) continue;
      const c = push(p.cx, y, p.cz, 0, ny, 0, p.fit ? 0.5 : 0, p.fit ? 0.5 : 0), ring = [], cu = p.fit ? 0.5 : r * s;
      for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI; ring.push(push(p.cx + Math.cos(a) * r, y, p.cz + Math.sin(a) * r, 0, ny, 0, (p.fit ? 0.5 : 0) + Math.cos(a) * cu, (p.fit ? 0.5 : 0) + Math.sin(a) * cu)); }
      for (let k = 0; k < seg; k++) tri(c, ring[k + 1], ring[k], ny < 0);
    }
  } else if (p.prim === 'cylx') {                       // horizontal tube along +x (fluorescent tubes, rods): x from min[0] to max[0], axis at (y = p.cy, z = p.cz)
    const r = p.r0, x0 = p.min[0], x1 = p.max[0], circ = 2 * Math.PI * r, ring = [];
    for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), v = k / seg * circ * s;
      ring.push([push(x0, p.cy + ca * r, p.cz + sa * r, 0, ca, sa, x0 * s, v), push(x1, p.cy + ca * r, p.cz + sa * r, 0, ca, sa, x1 * s, v)]); }
    for (let k = 0; k < seg; k++) { const [a0, a1] = ring[k], [b0, b1] = ring[k + 1]; tri(a0, b1, a1, false); tri(a0, b0, b1, false); }
    for (const [x, nx] of [[x1, 1], [x0, -1]]) { const c = push(x, p.cy, p.cz, nx, 0, 0, 0, 0), rg = [];
      for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI; rg.push(push(x, p.cy + Math.cos(a) * r, p.cz + Math.sin(a) * r, nx, 0, 0, Math.cos(a) * r * s, Math.sin(a) * r * s)); }
      for (let k = 0; k < seg; k++) tri(c, rg[k], rg[k + 1], nx < 0); }
  } else if (p.prim === 'sph') {
    const rows = Math.max(3, p.rows || Math.ceil(seg / 2)), r = p.r0, cy = (y0 + y1) / 2, ry = h / 2, grid = [];
    for (let j = 0; j <= rows; j++) {
      const th = j / rows * Math.PI, row = [];
      for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI, nx = Math.sin(th) * Math.cos(a), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(a);
        row.push(push(p.cx + nx * r, cy + ny * ry, p.cz + nz * r, nx, ny, nz, k / seg * (p.fit ? 1 : 2 * Math.PI * r * s), j / rows * (p.fit ? 1 : Math.PI * r * s))); }
      grid.push(row);
    }
    for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) { const a = grid[j][k], b = grid[j][k + 1], c = grid[j + 1][k + 1], e = grid[j + 1][k]; tri(a, b, c, false); tri(a, c, e, false); }
  }
}
export function buildMeshes(boxes, matOf) {
  const out = {};
  for (const bx of boxes) {
    if (bx.render === false) continue;
    const d = matOf(bx.mat), m = out[d.tex] || (out[d.tex] = { v: [], i: [] }), s = d.uv, t = d.tint, sp = d.spec === undefined ? 1 : d.spec, em = d.emit || 0;
    if (bx.prim) { addPrim(m, bx, d); continue; }
    for (const f of FACES) {
      const base = m.v.length / STRIDE, ua = f.n[0] ? 2 : 0, va = f.n[1] ? 2 : 1;
      for (const p of f.c(bx.min, bx.max)) {
        const u = bx.fit ? (p[ua] - bx.min[ua]) / ((bx.max[ua] - bx.min[ua]) || 1) : p[ua] * s, v = bx.fit ? (p[va] - bx.min[va]) / ((bx.max[va] - bx.min[va]) || 1) : p[va] * s;
        m.v.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2], u, v, t[0], t[1], t[2], sp, em);
      }
      m.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  for (const k of Object.keys(out)) { out[k].v = new Float32Array(out[k].v); out[k].i = new Uint32Array(out[k].i); }
  return out;
}

// Splits static boxes into spatial chunks (grid cells) x materials, each with an AABB,
// so the renderer can frustum-cull whole chunks on the CPU.
export function buildChunks(boxes, matOf, cell = 4) {
  const groups = new Map();
  for (const b of boxes) {
    if (b.render === false) continue;
    const key = Math.floor((b.min[0] + b.max[0]) / 2 / cell) + ',' + Math.floor((b.min[2] + b.max[2]) / 2 / cell);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  const out = [];
  for (const list of groups.values()) {
    const meshes = buildMeshes(list, matOf);
    for (const [tex, m] of Object.entries(meshes)) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const b of list) if (b.render !== false && matOf(b.mat).tex === tex) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], b.min[i]); max[i] = Math.max(max[i], b.max[i]); }
      out.push({ tex, v: m.v, i: m.i, min, max });
    }
  }
  return out;
}
