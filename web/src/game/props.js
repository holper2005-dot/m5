// Household props assembled from several boxes each. Local frame: origin = footprint centre on the floor, front = +z.
// place() rotates by quarter turns (r) and moves to the world. A prop carries one invisible collision proxy (render:false).
export const L = (x0, y0, z0, x1, y1, z1, mat, extra) => ({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], mat, solid: false, ...extra });
export const P = (x0, y0, z0, x1, y1, z1) => L(x0, y0, z0, x1, y1, z1, 'wall', { solid: true, render: false });
const ROT = [(x, z) => [x, z], (x, z) => [-z, x], (x, z) => [-x, -z], (x, z) => [z, -x]];     // r=1: front -> -x, r=2: -z, r=3: +x
export const rotXZ = (x, z, r) => ROT[r & 3](x, z);
// Round parts. Cyl(cx, y0, cz, r0, y1, r1, mat, extra): frustum (r0 bottom, r1 top); Sph(cx, cy, cz, r, mat, extra): ball (ry = vertical radius).
export const Cyl = (cx, y0, cz, r0, y1, r1, mat, extra) => ({ prim: 'cyl', cx, cz, r0, r1, min: [cx - Math.max(r0, r1), Math.min(y0, y1), cz - Math.max(r0, r1)], max: [cx + Math.max(r0, r1), Math.max(y0, y1), cz + Math.max(r0, r1)], mat, solid: false, ...extra });
export const CylX = (x0, x1, cy, cz, r, mat, extra) => ({ prim: 'cylx', cy, cz, r0: r, cx: (x0 + x1) / 2, min: [Math.min(x0, x1), cy - r, cz - r], max: [Math.max(x0, x1), cy + r, cz + r], mat, solid: false, ...extra });   // horizontal tube; not for place() with odd quarter turns
export const Sph = (cx, cy, cz, r, mat, extra) => { const ry = (extra && extra.ry) || r; return { prim: 'sph', cx, cz, r0: r, min: [cx - r, cy - ry, cz - r], max: [cx + r, cy + ry, cz + r], mat, solid: false, ...extra }; };
export function place(parts, cx, cz, r = 0, y = 0) {
  return parts.map(b => { const a = ROT[r & 3](b.min[0], b.min[2]), c = ROT[r & 3](b.max[0], b.max[2]);
    if (b.prim === 'cylx') { if (r & 1) throw new Error('place(): horizontal tubes cannot be rotated by a quarter turn'); const q = ROT[r & 3](b.cx, b.cz); return { ...b, cx: q[0] + cx, cz: q[1] + cz, min: [Math.min(a[0], c[0]) + cx, b.min[1] + y, Math.min(a[1], c[1]) + cz], max: [Math.max(a[0], c[0]) + cx, b.max[1] + y, Math.max(a[1], c[1]) + cz] }; }
    if (b.prim) { const q = ROT[r & 3](b.cx, b.cz); return { ...b, cx: q[0] + cx, cz: q[1] + cz, min: [Math.min(a[0], c[0]) + cx, b.min[1] + y, Math.min(a[1], c[1]) + cz], max: [Math.max(a[0], c[0]) + cx, b.max[1] + y, Math.max(a[1], c[1]) + cz] }; }
    return { ...b, min: [Math.min(a[0], c[0]) + cx, b.min[1] + y, Math.min(a[1], c[1]) + cz], max: [Math.max(a[0], c[0]) + cx, b.max[1] + y, Math.max(a[1], c[1]) + cz] }; });
}
export const WALL_R = { 'x+': 3, 'x-': 1, 'z+': 0, 'z-': 2 };          // wall whose inner face points to +x / -x / +z / -z
export const onWall = (parts, n, x, z, y = 0) => place(parts, x, z, WALL_R[n], y);
const sq = (cx, cz, s) => [cx - s, cz - s, cx + s, cz + s];
const legs = (w, d, i, l, h, mat, y0 = 0) => { const o = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(L(sx * (w / 2 - i), y0, sz * (d / 2 - i), sx * (w / 2 - i - l), h, sz * (d / 2 - i - l), mat)); return o; };

// ---------- seating, tables, beds ----------
export function table(w, d, h, mat = 'oak') {
  const t = 0.04, i = 0.05;
  return [L(-w / 2, h - t, -d / 2, w / 2, h, d / 2, mat), ...legs(w, d, i, 0.055, h - t, mat),
    L(-w / 2 + i, h - t - 0.08, d / 2 - i - 0.02, w / 2 - i, h - t, d / 2 - i, mat), L(-w / 2 + i, h - t - 0.08, -d / 2 + i, w / 2 - i, h - t, -d / 2 + i + 0.02, mat),
    L(-w / 2 + i, h - t - 0.08, -d / 2 + i, -w / 2 + i + 0.02, h - t, d / 2 - i, mat), L(w / 2 - i - 0.02, h - t - 0.08, -d / 2 + i, w / 2 - i, h - t, d / 2 - i, mat), P(-w / 2, 0, -d / 2, w / 2, h, d / 2)];
}
export function chair(mat = 'oak', cushion = 'fabric') {
  const p = [L(-.22, .42, -.22, .22, .46, .22, mat), L(-.19, .46, -.16, .19, .49, .19, cushion), ...legs(.44, .44, 0, .04, .42, mat),
    L(-.22, .46, -.22, -.18, .92, -.18, mat), L(.18, .46, -.22, .22, .92, -.18, mat), L(-.2, .84, -.22, .2, .92, -.19, mat)];
  for (let k = 0; k < 3; k++) p.push(L(-.17, .55 + k * .09, -.215, .17, .59 + k * .09, -.195, mat));
  return [...p, P(-.22, 0, -.22, .22, .46, .22)];
}
export function sofa(w, d = 0.9, mat = 'fabric') {
  const p = [...legs(w, d, 0.04, 0.07, 0.1, 'wood'), L(-w / 2, .1, -d / 2, w / 2, .4, d / 2, mat), L(-w / 2, .4, -d / 2, w / 2, .88, -d / 2 + .2, mat)];
  for (const s of [-1, 1]) p.push(L(s * (w / 2 - .17), .4, -d / 2 + .2, s * w / 2, .64, d / 2, mat));
  const n = Math.max(2, Math.round((w - .4) / .75)), cw = (w - .34) / n;
  for (let k = 0; k < n; k++) { const x0 = -w / 2 + .17 + k * cw; p.push(L(x0 + .01, .4, -d / 2 + .2, x0 + cw - .01, .52, d / 2 - .02, mat), L(x0 + .02, .52, -d / 2 + .2, x0 + cw - .02, .84, -d / 2 + .38, mat)); }
  p.push(L(w / 2 - .45, .52, -.05, w / 2 - .2, .72, .12, 'cloth', { tint: 1 }), P(-w / 2, 0, -d / 2, w / 2, .88, d / 2));
  return p;
}
export function bed(w, l) {
  const p = [...legs(w, l, 0.03, 0.08, 0.14, 'wood'), L(-w / 2, .14, -l / 2, w / 2, .3, l / 2, 'oak'), L(-w / 2, .14, -l / 2, w / 2, 1.05, -l / 2 + .07, 'oak'), L(-w / 2, .14, l / 2 - .05, w / 2, .56, l / 2, 'oak'),
    L(-w / 2 + .04, .3, -l / 2 + .07, w / 2 - .04, .53, l / 2 - .06, 'cloth'), L(-w / 2 + .02, .53, -l / 2 + .75, w / 2 - .02, .58, l / 2 - .04, 'blanket'), L(-w / 2 + .02, .58, l / 2 - .5, w / 2 - .02, .6, l / 2 - .03, 'cloth'),
    L(-w / 2 + .12, .53, -l / 2 + .12, -.04, .65, -l / 2 + .55, 'cloth'), L(.04, .53, -l / 2 + .12, w / 2 - .12, .65, -l / 2 + .55, 'cloth')];
  return [...p, P(-w / 2, 0, -l / 2, w / 2, .6, l / 2)];
}

// ---------- casework: cabinets, dressers, wardrobes ----------
// fronts: { x0, x1, y0, y1, kind: 'drawer'|'door', skip?: true }  (skip = the front is an interactive container, built separately)
export function casework({ w, d, h, mat = 'oak', top = 'oak', fronts = [], feet = 0.08, over = 0.02, topT = 0.04 }) {
  const p = [L(-w / 2, feet, -d / 2, w / 2, h - topT, d / 2, mat), L(-w / 2 - over, h - topT, -d / 2 - over, w / 2 + over, h, d / 2 + over, top)];
  p.push(feet > 0 ? L(-w / 2 + .03, 0, -d / 2 + .03, w / 2 - .03, feet, d / 2 - .03, 'dark') : L(0, 0, 0, 0.001, 0.001, 0.001, mat, { render: false }));
  for (const f of fronts) {
    if (f.skip) continue;
    p.push(L(f.x0 + .008, f.y0, d / 2, f.x1 - .008, f.y1, d / 2 + .018, mat));
    const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    p.push(f.kind === 'door' ? L(f.x1 - .06, cy - .08, d / 2 + .018, f.x1 - .045, cy + .08, d / 2 + .045, 'brass') : L(cx - .06, cy - .011, d / 2 + .018, cx + .06, cy + .011, d / 2 + .042, 'brass'));
  }
  return [...p.filter(b => b.render !== false), P(-w / 2, 0, -d / 2, w / 2, h, d / 2)];
}
export function wardrobe(w, d, h = 2.0) {
  const half = w / 2, fr = [{ x0: -half + .02, x1: -.005, y0: .14, y1: h - .1, kind: 'door' }, { x0: .005, x1: half - .02, y0: .14, y1: h - .1, kind: 'door' }];
  const p = casework({ w, d, h: h - .06, mat: 'oak', top: 'oak', fronts: fr, feet: 0.1, over: 0.015 }).filter(b => !b.solid);
  p.push(L(-half - .025, h - .06, -d / 2 - .025, half + .025, h, d / 2 + .025, 'oak'), L(-.05, 1.0, d / 2 + .018, -.03, 1.25, d / 2 + .045, 'brass'), L(.03, 1.0, d / 2 + .018, .05, 1.25, d / 2 + .045, 'brass'), P(-half, 0, -d / 2, half, h, d / 2));
  return p;
}
// A drawer that slides out (interactive). (x,z) is the middle of its front face on the furniture, r the outward direction. Used by the level for container defs.
export function drawer(id, x, z, r, { w, y0, y1, depth, name }) {
  const f = L(-w / 2, y0, 0, w / 2, y1, 0.025, 'oak'), h = L(-0.06, (y0 + y1) / 2 - .012, .025, .06, (y0 + y1) / 2 + .012, .05, 'brass'), t = L(-w / 2 + .03, y0 + .01, -depth, w / 2 - .03, y0 + .06, 0, 'oak');
  const s = rotXZ(0, depth, r), ip = rotXZ(0, 0.03, r);
  return { id, name, ip: [x + ip[0], (y0 + y1) / 2, z + ip[1]], slide: [s[0], 0, s[1]], parts: place([f, h, t], x, z, r) };
}

// ---------- storage / display ----------
export function shelfUnit(w, d, h, n = 4, seed = 1) {
  const p = [L(-w / 2, 0, -d / 2, -w / 2 + .03, h, d / 2, 'oak'), L(w / 2 - .03, 0, -d / 2, w / 2, h, d / 2, 'oak'), L(-w / 2, 0, -d / 2, w / 2, h, -d / 2 + .012, 'oak'), L(-w / 2, 0, -d / 2, w / 2, .08, d / 2, 'oak'), L(-w / 2, h - .03, -d / 2, w / 2, h, d / 2, 'oak')];
  let s = seed; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; const cols = ['book1', 'book2', 'book3', 'fabric'];
  for (let k = 1; k <= n; k++) {
    const y = .08 + k * (h - .11) / (n + 1); p.push(L(-w / 2 + .03, y, -d / 2, w / 2 - .03, y + .025, d / 2, 'oak'));
    let x = -w / 2 + .05; while (x < w / 2 - .12) { const bw = .025 + rnd() * .03, bh = .16 + rnd() * .12; if (rnd() > .18) p.push(L(x, y + .025, -d / 2 + .04, x + bw, y + .025 + bh, d / 2 - .04, cols[Math.floor(rnd() * 4)])); x += bw + (rnd() > .85 ? .08 : .004); }
  }
  return [...p, P(-w / 2, 0, -d / 2, w / 2, h, d / 2)];
}
export const rug = (w, d) => [L(-w / 2, 0.004, -d / 2, w / 2, 0.012, d / 2, 'rug', { fit: true })];
export const books = (n, mat = 'book1') => Array.from({ length: n }, (_, k) => L(-.12 + k * .004, .02 * k, -.08, .12 - k * .004, .02 * (k + 1), .08, k % 2 ? 'book2' : mat));
export const mug = () => [L(-.04, 0, -.04, .04, .09, .04, 'enamel'), L(.04, .03, -.012, .065, .075, .012, 'enamel')];
export const bowl = () => [L(-.12, 0, -.12, .12, .03, .12, 'enamel'), L(-.1, .03, -.1, .1, .05, .1, 'enamel'), L(-.05, .05, -.04, .0, .1, .02, 'leaf'), L(0, .05, 0, .06, .1, .06, 'fruit')];
export const vase = (mat = 'enamel') => [L(-.05, 0, -.05, .05, .02, .05, mat), L(-.035, .02, -.035, .035, .17, .035, mat), L(-.05, .17, -.05, .05, .22, .05, mat), L(-.02, .22, -.015, .015, .4, .015, 'leaf'), L(-.06, .3, -.02, .06, .34, .02, 'leaf')];
export const plant = () => [L(-.14, 0, -.14, .14, .26, .14, 'pot'), L(-.12, .26, -.12, .12, .3, .12, 'dirt'), L(-.03, .3, -.03, .03, .7, .03, 'leaf'), L(-.22, .5, -.05, .22, .62, .05, 'leaf'), L(-.05, .5, -.22, .05, .64, .22, 'leaf'), L(-.15, .7, -.15, .15, .86, .15, 'leaf'), P(-.14, 0, -.14, .14, .9, .14)];
export const candle = () => [L(-.03, 0, -.03, .03, .02, .03, 'brass'), L(-.012, .02, -.012, .012, .12, .012, 'cloth')];
export const tvSet = () => [L(-.5, .0, -.14, .5, .03, .14, 'dark'), L(-.04, .03, -.05, .04, .12, .05, 'dark'), L(-.55, .12, -.04, .55, .7, .04, 'dark'), L(-.52, .15, .04, .52, .67, .045, 'screen', { fit: true })];

// ---------- wall-mounted (local +z = away from the wall) ----------
export const picture = (w, h, art = 'art1') => [L(-w / 2, 0, 0, w / 2, h, .035, 'wood'), L(-w / 2 + .04, .04, .035, w / 2 - .04, h - .04, .04, art, { fit: true })];
export const mirror = (w, h) => [L(-w / 2, 0, 0, w / 2, h, .035, 'wood'), L(-w / 2 + .035, .035, .035, w / 2 - .035, h - .035, .04, 'mirror', { fit: true })];
export const clock = () => [L(-.16, 0, 0, .16, .32, .035, 'wood'), L(-.13, .03, .035, .13, .29, .042, 'clockface', { fit: true }), L(-.006, .16, .042, .006, .26, .05, 'dark'), L(-.006, .154, .042, .09, .166, .05, 'dark')];
export const radiator = (w) => { const p = [L(-w / 2, .1, 0, w / 2, .74, .05, 'enamel')]; for (let x = -w / 2 + .03; x < w / 2 - .06; x += .09) p.push(L(x, .12, .05, x + .06, .72, .09, 'enamel')); p.push(L(-w / 2 - .01, .08, 0, -w / 2 + .03, .16, .06, 'chrome'), L(w / 2 - .03, .08, 0, w / 2 + .01, .16, .06, 'chrome'), P(-w / 2, .1, 0, w / 2, .74, .09)); return p; };
export const plate = (kind = 'switch') => kind === 'socket'
  ? [L(-.04, -.04, 0, .04, .04, .012, 'plastic'), L(-.02, -.012, .012, -.006, .012, .016, 'dark'), L(.006, -.012, .012, .02, .012, .016, 'dark'), L(-.004, .02, .012, .004, .03, .015, 'dark')]
  : [L(-.04, -.06, 0, .04, .06, .012, 'plastic'), L(-.034, -.052, .012, .034, .052, .014, 'plastic')];
export const switchButton = () => [L(-.02, -.032, 0, .02, .032, .016, 'paint')];                 // local, centred; tilted by the renderer
export const windowFrame = (w, h) => [L(-w / 2 - .05, -.05, 0, w / 2 + .05, 0, .06, 'paint'), L(-w / 2 - .05, h, 0, w / 2 + .05, h + .05, .06, 'paint'), L(-w / 2 - .05, 0, 0, -w / 2, h, .06, 'paint'), L(w / 2, 0, 0, w / 2 + .05, h, .06, 'paint'),
  L(-w / 2, 0, .004, w / 2, h, .014, 'glass'), L(-.012, 0, .014, .012, h, .04, 'paint'), L(-w / 2, h / 2 - .012, .014, w / 2, h / 2 + .012, .04, 'paint'), L(-w / 2 - .09, -.05, 0, w / 2 + .09, -.02, .13, 'paint')];
export const curtains = (w, y0, y1) => [L(-w / 2 - .12, y1, .1, w / 2 + .12, y1 + .03, .14, 'brass'), L(-w / 2 - .1, y0, .1, -w / 2 + .32, y1, .17, 'curtain'), L(w / 2 - .32, y0, .1, w / 2 + .1, y1, .17, 'curtain')];
export const doorHardware = () => [];

// ---------- bathroom / kitchen fixtures ----------
export function bathtub(w = 1.7, d = 0.75, h = 0.55) {
  return [L(-w / 2, 0, -d / 2, w / 2, h - .05, d / 2, 'enamel'), L(-w / 2, h - .05, d / 2 - .07, w / 2, h, d / 2, 'enamel'), L(-w / 2, h - .05, -d / 2, w / 2, h, -d / 2 + .07, 'enamel'), L(-w / 2, h - .05, -d / 2, -w / 2 + .07, h, d / 2, 'enamel'), L(w / 2 - .07, h - .05, -d / 2, w / 2, h, d / 2, 'enamel'),
    L(-w / 2 + .07, h - .06, -d / 2 + .07, w / 2 - .07, h - .045, d / 2 - .07, 'dark'), L(-w / 2 + .12, .0, -d / 2 + .03, -w / 2 + .2, .03, d / 2 - .03, 'dark', { render: false }), L(w / 2 - .22, h, -d / 2 + .02, w / 2 - .12, h + .22, -d / 2 + .06, 'chrome'),
    L(w / 2 - .27, h + .22, -d / 2 + .02, w / 2 - .07, h + .26, -d / 2 + .1, 'chrome'), L(w / 2 - .31, h, -d / 2 + .02, w / 2 - .27, h + .06, -d / 2 + .06, 'chrome'), P(-w / 2, 0, -d / 2, w / 2, h, d / 2)].filter(b => b.render !== false || b.solid);
}
export const toilet = () => [L(-.12, 0, -.28, .12, .38, .15, 'enamel'), L(-.19, .36, -.3, .19, .42, .3, 'enamel'), L(-.18, .42, -.1, .18, .45, .3, 'enamel'), L(-.17, .45, -.08, .17, .47, .28, 'enamel'), L(-.2, .42, -.33, .2, .82, -.14, 'enamel'), L(-.22, .82, -.34, .22, .85, -.13, 'enamel'), L(-.03, .85, -.27, .03, .87, -.2, 'chrome'), P(-.2, 0, -.33, .2, .85, .3)];
export function fridge() {
  return [L(-.35, .04, -.33, .35, 1.8, .33, 'enamel'), L(-.3, 0, -.28, .3, .04, .28, 'dark'), L(-.35, 1.18, .33, .35, 1.2, .336, 'dark'), L(.27, .55, .33, .3, 1.05, .37, 'chrome'), L(.27, 1.3, .33, .3, 1.65, .37, 'chrome'), L(-.2, 1.5, .333, -.1, 1.6, .34, 'paper'), P(-.35, 0, -.33, .35, 1.8, .33)];
}

// ---------- lighting fixtures (M5: real round geometry): { stat: housing parts, dyn: glowing parts (bulbs/shades), pos: light position } ----------
const CEIL = 2.6;
export function chandelier(cx, cz) {
  const y = 2.2, stat = [Cyl(cx, CEIL - .02, cz, .09, CEIL, .09, 'brass'), Cyl(cx, CEIL - .04, cz, .045, CEIL - .02, .09, 'brass'), Cyl(cx, 2.38, cz, .007, CEIL - .04, .007, 'brass'),
    Sph(cx, 2.36, cz, .035, 'brass'), Cyl(cx, y + .03, cz, .05, 2.36, .02, 'brass'), Sph(cx, y + .03, cz, .055, 'brass', { ry: .04 }), Cyl(cx, y - .06, cz, .006, y, .02, 'brass'), Sph(cx, y - .07, cz, .02, 'brass')], dyn = [];
  const n = 4;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + .3, ca = Math.cos(a), sa = Math.sin(a), ex = cx + ca * .3, ez = cz + sa * .3;
    for (let t = 0; t <= 2; t++) { const f = t / 2, px = cx + ca * (.05 + .25 * f), pz = cz + sa * (.05 + .25 * f), py = y + .02 + .05 * Math.sin(f * Math.PI) - .02 * f; stat.push(Sph(px, py, pz, .014, 'brass', { seg: 6, rows: 3 })); }
    stat.push(Cyl(ex, y + .02, ez, .03, y + .05, .018, 'brass'), Cyl(ex, y + .05, ez, .017, y + .1, .017, 'enamel'));
    dyn.push(Sph(ex, y + .13, ez, .026, 'bulb', { ry: .036, seg: 8 }));
  }
  dyn.push(Sph(cx, y - .01, cz, .03, 'bulb', { ry: .035, seg: 8 }));
  return { stat, dyn, pos: [cx, y + .05, cz] };
}
export function pendant(cx, cz, w = .4) {     // ceiling rose, cord and a fabric drum shade with a visible bulb inside
  const y = 2.12, R = w / 2, stat = [Cyl(cx, CEIL - .025, cz, .07, CEIL, .07, 'paint'), Cyl(cx, CEIL - .04, cz, .035, CEIL - .025, .07, 'paint'), Cyl(cx, 2.3, cz, .005, CEIL - .04, .005, 'dark'),
    Cyl(cx, y + .17, cz, .02, 2.3, .02, 'dark'), Cyl(cx, y + .12, cz, .006, y + .17, .006, 'dark'), Cyl(cx, y + .12, cz, .012, y + .125, .012, 'dark')];
  return { stat, dyn: [Cyl(cx, y, cz, R, 2.3, R * .72, 'shade', { double: true, cap: false, seg: 14 }), Cyl(cx, y + .17, cz, .022, y + .19, .022, 'brass'), Sph(cx, y + .05, cz, .032, 'bulb', { ry: .045, seg: 8 })], pos: [cx, y + .06, cz] };
}
export function fluorescent(cx, cz, len = 1.2) {     // batten with end caps and two round tubes
  const stat = [L(cx - len / 2, 2.55, cz - .11, cx + len / 2, CEIL, cz + .11, 'plastic'), L(cx - len / 2 - .01, 2.52, cz - .12, cx + len / 2 + .01, 2.55, cz - .1, 'plastic'), L(cx - len / 2 - .01, 2.52, cz + .1, cx + len / 2 + .01, 2.55, cz + .12, 'plastic')];
  const tube = z => CylX(cx - len / 2 + .05, cx + len / 2 - .05, 2.522, z, .02, 'tube', { seg: 8 });
  return { stat, dyn: [tube(cz - .05), tube(cz + .05), L(cx - len / 2 + .02, 2.5, cz - .075, cx - len / 2 + .05, 2.545, cz + .075, 'plastic'), L(cx + len / 2 - .05, 2.5, cz - .075, cx + len / 2 - .02, 2.545, cz + .075, 'plastic')], pos: [cx, 2.46, cz] };
}
export function sconce(x, z, n, y = 1.75) {                  // wall lamp: backplate, arm, glass shade round the bulb; n = wall normal
  const stat = onWall([L(-.04, -.05, 0, .04, .05, .015, 'brass'), Cyl(0, -.012, .015, .014, .012, .014, 'brass'), L(-.012, -.012, .015, .012, .012, .085, 'brass')], n, x, z, y);
  const sh = onWall([Cyl(0, .0, .095, .03, .02, .04, 'brass'), Cyl(0, .02, .095, .062, .17, .045, 'shade', { double: true, cap: false, seg: 14 }), Sph(0, .08, .095, .022, 'bulb', { ry: .03, seg: 8 })], n, x, z, y - .03);
  const o = rotXZ(0, .1, WALL_R[n]); return { stat, dyn: sh, pos: [x + o[0], y + .06, z + o[1]] };
}
export function tableLamp(cx, cz, y0) {
  return { stat: [Cyl(cx, y0, cz, .075, y0 + .02, .07, 'brass'), Sph(cx, y0 + .1, cz, .05, 'enamel', { ry: .07 }), Cyl(cx, y0 + .15, cz, .012, y0 + .32, .01, 'brass')],
    dyn: [Cyl(cx, y0 + .22, cz, .14, y0 + .42, .085, 'shade', { double: true, cap: false, seg: 14 }), Sph(cx, y0 + .31, cz, .028, 'bulb', { ry: .04, seg: 8 })], pos: [cx, y0 + .32, cz] };
}
export function floorLamp(cx, cz) {
  return { stat: [Cyl(cx, 0, cz, .15, .025, .15, 'brass'), Cyl(cx, .025, cz, .015, 1.45, .015, 'brass'), Sph(cx, 1.4, cz, .02, 'brass'), P(cx - .13, 0, cz - .13, cx + .13, 1.5, cz + .13)],
    dyn: [Cyl(cx, 1.36, cz, .2, 1.7, .13, 'shade', { double: true, cap: false, seg: 14 }), Sph(cx, 1.5, cz, .03, 'bulb', { ry: .042, seg: 8 })], pos: [cx, 1.52, cz] };
}
