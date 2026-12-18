// Procedurally painted 256px tileable textures (no external assets, no licences).
import { Rng } from '../sim/rng.js';
const SIZE = 256;
const cl = v => (v < 0 ? 0 : v > 255 ? 255 : v);

// M5: the base tone is SMOOTH, tileable value noise (broad mottling like real plaster/wood/cloth) plus a barely visible fine grain.
// Per-pixel white noise (the old look) shimmers and reads as "noisy and pixelated" once it is magnified and lit.
const sstep = t => t * t * (3 - 2 * t);
function valueNoise(N, cells, rng) {
  const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rng.next() * 2 - 1;
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const fy = y / N * cells, y0 = Math.floor(fy), ty = sstep(fy - y0), r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < N; x++) {
      const fx = x / N * cells, x0 = Math.floor(fx), tx = sstep(fx - x0), xa = x0 % cells, xb = (x0 + 1) % cells;
      const a = g[r0 + xa] + (g[r0 + xb] - g[r0 + xa]) * tx, b = g[r1 + xa] + (g[r1 + xb] - g[r1 + xa]) * tx;
      out[y * N + x] = a + (b - a) * ty;
    }
  }
  return out;
}
function base(ctx, rgb, amp, rng) {
  const N = ctx.canvas.width, img = ctx.createImageData(N, N), d = img.data, n1 = valueNoise(N, 6, rng), n2 = valueNoise(N, 16, rng), n3 = valueNoise(N, 48, rng);
  for (let i = 0; i < N * N; i++) {
    const n = (n1[i] * 0.55 + n2[i] * 0.3 + n3[i] * 0.15) * amp * 0.6 + (rng.next() - 0.5) * 2.2;
    d[i * 4] = cl(rgb[0] + n); d[i * 4 + 1] = cl(rgb[1] + n); d[i * 4 + 2] = cl(rgb[2] + n); d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function stains(ctx, rng, n, rgba) {
  for (let i = 0; i < n; i++) {
    const x = rng.range(70, 186), y = rng.range(70, 186), r = rng.range(30, 60);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  }
}
function grain(ctx, rng, n, rgba, vertical) {
  ctx.fillStyle = rgba;
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, SIZE), b = rng.range(0, SIZE), l = rng.range(20, 90);
    vertical ? ctx.fillRect(a, b, 1, Math.min(l, SIZE - b)) : ctx.fillRect(a, b, Math.min(l, SIZE - a), 1);
  }
}

const PAINT = {
  wall(ctx, rng) {
    base(ctx, [112, 104, 86], 22, rng);
    for (let x = 0; x < SIZE; x += 32) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x, 0, 16, SIZE); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, 0, 1, SIZE); }
    ctx.fillStyle = 'rgba(70,55,35,0.10)';                                   // damask-like diamonds
    for (let y = 16; y < SIZE; y += 32) for (let x = 16; x < SIZE; x += 32) { ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 5, y); ctx.fill(); }
    stains(ctx, rng, 7, 'rgba(40,30,20,0.2)'); grain(ctx, rng, 30, 'rgba(30,25,15,0.12)', true);
  },
  floor(ctx, rng) {
    base(ctx, [88, 60, 38], 14, rng);
    for (let r = 0; r < 4; r++) {
      const y = r * 64;
      ctx.fillStyle = rng.next() > 0.5 ? 'rgba(255,230,200,0.06)' : 'rgba(0,0,0,0.10)'; ctx.fillRect(0, y, SIZE, 64);
      ctx.fillStyle = 'rgba(10,5,0,0.55)'; ctx.fillRect(0, y, SIZE, 2); ctx.fillRect(Math.floor(rng.range(10, 240)), y, 2, 64);
    }
    grain(ctx, rng, 220, 'rgba(30,15,5,0.18)', false);
    for (let i = 0; i < 6; i++) { const x = rng.range(10, 240), y = rng.range(10, 240), g = ctx.createRadialGradient(x, y, 0, x, y, 7); g.addColorStop(0, 'rgba(25,12,4,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - 8, y - 8, 16, 16); }   // knots
  },
  ceiling(ctx, rng) { base(ctx, [150, 146, 136], 16, rng); stains(ctx, rng, 4, 'rgba(60,50,30,0.2)'); },
  wood(ctx, rng) { base(ctx, [62, 42, 28], 12, rng); grain(ctx, rng, 260, 'rgba(10,5,2,0.34)', true); grain(ctx, rng, 90, 'rgba(150,110,70,0.16)', true); },
  concrete(ctx, rng) { base(ctx, [110, 112, 114], 30, rng); stains(ctx, rng, 6, 'rgba(20,20,20,0.18)'); },
};

PAINT.tile = (ctx, rng) => {
  base(ctx, [150, 160, 156], 12, rng);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { ctx.fillStyle = (x + y) % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'; ctx.fillRect(x * 64, y * 64, 64, 64); }
  ctx.fillStyle = 'rgba(30,35,32,0.7)';
  for (let i = 0; i < 4; i++) { ctx.fillRect(i * 64, 0, 2, SIZE); ctx.fillRect(0, i * 64, SIZE, 2); }
  stains(ctx, rng, 4, 'rgba(50,60,40,0.22)');
};
PAINT.fabric = (ctx, rng) => {
  base(ctx, [92, 48, 46], 26, rng);
  for (let i = 0; i < SIZE; i += 4) { ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(i, 0, 1, SIZE); ctx.fillRect(0, i, SIZE, 1); }
};
PAINT.oak = (ctx, rng) => {
  base(ctx, [152, 108, 66], 10, rng);
  for (let x = 0; x < SIZE; x += 4) { const a = rng.range(0.05, 0.3); ctx.fillStyle = rng.next() > 0.8 ? `rgba(230,190,140,${a * 0.5})` : `rgba(60,34,14,${a})`; ctx.fillRect(x + rng.range(0, 3), 0, rng.range(1, 2.5), SIZE); }
  for (let i = 0; i < 5; i++) { const x = rng.range(20, 230), y = rng.range(20, 230); ctx.strokeStyle = 'rgba(50,28,10,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 3, 9, 0, 0, 6.3); ctx.stroke(); }
};
PAINT.cloth = (ctx, rng) => { base(ctx, [214, 208, 196], 12, rng); for (let i = 0; i < SIZE; i += 3) { ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(i, 0, 1, SIZE); ctx.fillRect(0, i, SIZE, 1); } };
PAINT.rug = (ctx, rng) => {
  base(ctx, [122, 38, 34], 14, rng);
  ctx.fillStyle = 'rgba(230,200,140,0.8)'; ctx.fillRect(10, 10, SIZE - 20, 6); ctx.fillRect(10, SIZE - 16, SIZE - 20, 6); ctx.fillRect(10, 10, 6, SIZE - 20); ctx.fillRect(SIZE - 16, 10, 6, SIZE - 20);
  ctx.fillStyle = 'rgba(20,20,40,0.55)'; for (let y = 40; y < SIZE - 30; y += 36) for (let x = 40; x < SIZE - 30; x += 36) { ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 14, y); ctx.lineTo(x, y + 14); ctx.lineTo(x - 14, y); ctx.fill(); }
};
PAINT.glass = (ctx, rng) => {
  const g = ctx.createLinearGradient(0, 0, SIZE, SIZE); g.addColorStop(0, 'rgb(18,26,38)'); g.addColorStop(1, 'rgb(34,48,66)'); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgba(190,210,235,0.10)'; ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(90, 0); ctx.lineTo(0, 120); ctx.lineTo(0, 60); ctx.fill(); ctx.fillRect(0, 0, SIZE, 1);
};
PAINT.mirror = (ctx, rng) => {
  const g = ctx.createLinearGradient(0, 0, SIZE, SIZE); g.addColorStop(0, 'rgb(120,140,150)'); g.addColorStop(0.5, 'rgb(70,86,96)'); g.addColorStop(1, 'rgb(104,122,132)'); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(60, 0); ctx.lineTo(120, 0); ctx.lineTo(40, SIZE); ctx.lineTo(0, SIZE); ctx.fill();
};
PAINT.art1 = (ctx, rng) => {                                                // moonlit hills
  const g = ctx.createLinearGradient(0, 0, 0, SIZE); g.addColorStop(0, 'rgb(20,34,50)'); g.addColorStop(0.7, 'rgb(70,88,92)'); g.addColorStop(1, 'rgb(30,40,36)'); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgb(220,225,205)'; ctx.beginPath(); ctx.arc(180, 60, 22, 0, 6.3); ctx.fill();
  for (const [c, y, a] of [['rgb(26,34,34)', 150, 30], ['rgb(14,20,20)', 190, 22]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, SIZE); for (let x = 0; x <= SIZE; x += 8) ctx.lineTo(x, y + Math.sin(x / 26 + y) * a); ctx.lineTo(SIZE, SIZE); ctx.fill(); }
  ctx.fillStyle = 'rgb(8,10,10)'; ctx.fillRect(60, 160, 4, 40); ctx.beginPath(); ctx.arc(62, 156, 14, 0, 6.3); ctx.fill();
};
PAINT.art2 = (ctx, rng) => {                                                // faceless portrait
  ctx.fillStyle = 'rgb(70,56,40)'; ctx.fillRect(0, 0, SIZE, SIZE); const g = ctx.createRadialGradient(128, 110, 10, 128, 130, 150); g.addColorStop(0, 'rgba(160,130,90,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgb(24,18,14)'; ctx.beginPath(); ctx.ellipse(128, 215, 80, 60, 0, 0, 6.3); ctx.fill(); ctx.fillRect(116, 150, 24, 40);
  ctx.fillStyle = 'rgb(196,170,132)'; ctx.beginPath(); ctx.ellipse(128, 110, 36, 46, 0, 0, 6.3); ctx.fill(); ctx.fillStyle = 'rgb(16,12,10)'; ctx.beginPath(); ctx.ellipse(128, 84, 40, 28, 0, Math.PI, 6.3); ctx.fill();
};
PAINT.clockface = (ctx, rng) => {
  ctx.fillStyle = 'rgb(226,220,200)'; ctx.fillRect(0, 0, SIZE, SIZE); ctx.fillStyle = 'rgb(30,26,22)';
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r0 = i % 3 ? 100 : 86; ctx.save(); ctx.translate(128, 128); ctx.rotate(a); ctx.fillRect(-3, -112, 6, i % 3 ? 14 : 24); ctx.restore(); }
};
PAINT.paper = (ctx, rng) => { base(ctx, [214, 204, 170], 14, rng); stains(ctx, rng, 3, 'rgba(90,60,20,0.25)'); };
PAINT.smooth = (ctx, rng) => {                               // enamel / gloss paint / plastic: clean, very slightly mottled, no stains
  base(ctx, [200, 200, 196], 34, rng);
  const g = ctx.createLinearGradient(0, 0, SIZE, SIZE); g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.06)'); ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
};
PAINT.metal = (ctx, rng) => { base(ctx, [128, 132, 136], 34, rng); grain(ctx, rng, 220, 'rgba(255,255,255,0.14)', false); grain(ctx, rng, 160, 'rgba(0,0,0,0.12)', false); };

export const debug = { broken: new Set() };      // tests: names whose painting is forced to fail
export const FALLBACK_RGB = { smooth: [200, 200, 196], oak: [152, 108, 66], cloth: [214, 208, 196], rug: [122, 38, 34], glass: [26, 38, 52], mirror: [100, 120, 130], art1: [60, 74, 80], art2: [110, 90, 66], clockface: [226, 220, 200], wall: [112, 104, 86], floor: [88, 60, 38], ceiling: [150, 146, 136], wood: [62, 42, 28], concrete: [110, 112, 114], tile: [150, 160, 156], fabric: [92, 48, 46], paper: [214, 204, 170], metal: [128, 132, 136] };

export const MATERIALS = {
  wall:     { tex: 'wall',     uv: 0.5, tint: [1, 1, 1], spec: 0.3 },
  floor:    { tex: 'floor',    uv: 0.5, tint: [1, 1, 1], spec: 2 },
  ceiling:  { tex: 'ceiling',  uv: 0.4, tint: [1, 1, 1], spec: 0 },
  wood:     { tex: 'wood',     uv: 1.0, tint: [1, 1, 1], spec: 1 },
  concrete: { tex: 'concrete', uv: 0.5, tint: [1, 1, 1], spec: 0.5 },
  tile:     { tex: 'tile',     uv: 0.6, tint: [1, 1, 1], spec: 6 },
  fabric:   { tex: 'fabric',   uv: 1.5, tint: [1, 1, 1], spec: 0 },
  paper:    { tex: 'paper',    uv: 3.0, tint: [1, 1, 1], spec: 0.3 },
  metal:    { tex: 'metal',    uv: 1.0, tint: [0.8, 0.82, 0.85], spec: 8 },
  brass:    { tex: 'metal',    uv: 6.0, tint: [1.7, 1.25, 0.45], spec: 10 },
  door:     { tex: 'wood',     uv: 1.0, tint: [1.25, 1.05, 0.85], spec: 1 },
  plastic:  { tex: 'smooth',   uv: 2.0, tint: [1.0, 1.0, 0.95], spec: 4 },
  oak:      { tex: 'oak',      uv: 1.0, tint: [1, 1, 1], spec: 3 },
  cloth:    { tex: 'cloth',    uv: 2.0, tint: [1, 1, 1], spec: 0 },
  blanket:  { tex: 'fabric',   uv: 1.5, tint: [0.5, 0.85, 0.6], spec: 0 },
  curtain:  { tex: 'fabric',   uv: 1.2, tint: [1.15, 0.5, 0.45], spec: 0 },
  rug:      { tex: 'rug',      uv: 1.0, tint: [1, 1, 1], spec: 0 },
  glass:    { tex: 'glass',    uv: 1.0, tint: [1, 1, 1], spec: 14 },
  mirror:   { tex: 'mirror',   uv: 1.0, tint: [1, 1, 1], spec: 16 },
  screen:   { tex: 'glass',    uv: 1.0, tint: [0.7, 0.8, 0.9], spec: 16 },
  art1:     { tex: 'art1',     uv: 1.0, tint: [1, 1, 1], spec: 2 },
  art2:     { tex: 'art2',     uv: 1.0, tint: [1, 1, 1], spec: 2 },
  clockface:{ tex: 'clockface',uv: 1.0, tint: [1, 1, 1], spec: 1 },
  shade:    { tex: 'paper',    uv: 3.0, tint: [1.1, 0.85, 0.6], spec: 0, emit: 0.55 },
  bulb:     { tex: 'smooth',   uv: 6.0, tint: [1.2, 1.0, 0.7], spec: 6, emit: 1 },
  tube:     { tex: 'smooth',   uv: 6.0, tint: [1.0, 1.0, 0.95], spec: 6, emit: 0.55 },     // fluorescent tubes: big surfaces, so less emission per area than a bulb
  paint:    { tex: 'smooth',   uv: 2.0, tint: [1.15, 1.15, 1.1], spec: 4 },
  enamel:   { tex: 'smooth',   uv: 2.0, tint: [1.3, 1.3, 1.34], spec: 14 },
  chrome:   { tex: 'metal',    uv: 4.0, tint: [1.5, 1.55, 1.6], spec: 16 },
  dark:     { tex: 'concrete', uv: 2.0, tint: [0.12, 0.12, 0.13], spec: 6 },
  counter:  { tex: 'concrete', uv: 1.0, tint: [0.38, 0.4, 0.43], spec: 8 },
  leaf:     { tex: 'fabric',   uv: 3.0, tint: [0.25, 0.65, 0.3], spec: 0 },
  fruit:    { tex: 'paper',    uv: 6.0, tint: [1.0, 0.35, 0.25], spec: 4 },
  pot:      { tex: 'concrete', uv: 2.0, tint: [1.1, 0.6, 0.45], spec: 2 },
  dirt:     { tex: 'concrete', uv: 2.0, tint: [0.35, 0.27, 0.2], spec: 0 },
  book1:    { tex: 'fabric',   uv: 6.0, tint: [0.95, 0.3, 0.25], spec: 1 },
  book2:    { tex: 'fabric',   uv: 6.0, tint: [0.3, 0.4, 0.8], spec: 1 },
  book3:    { tex: 'fabric',   uv: 6.0, tint: [0.9, 0.75, 0.3], spec: 1 },
  ghost:    { tex: 'paper',    uv: 2.0, tint: [0.85, 1.0, 1.1], spec: 0 },
};

const HIRES = new Set(['smooth', 'wall', 'floor', 'wood', 'tile', 'oak', 'ceiling', 'fabric', 'cloth', 'rug', 'concrete']);   // painted at 512 px (logical 256 coordinates, scaled)
export function paintTexture(kind) {
  if (debug.broken.has(kind)) throw new Error('forced texture failure: ' + kind);
  if (!PAINT[kind]) throw new Error('no painter for texture ' + kind);
  const res = HIRES.has(kind) ? SIZE * 2 : SIZE, k = res / SIZE;
  const c = document.createElement('canvas'); c.width = c.height = res;
  const rng = new Rng([...kind].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)), ctx = c.getContext('2d');
  ctx.scale(k, k);                                           // painters keep drawing in 256 x 256 coordinates
  PAINT[kind](ctx, rng);
  return c;
}

// Unknown material names never crash or vanish: they render as a neutral lit grey.
export const FALLBACK_MATERIAL = { tex: '__fallback', uv: 1, tint: [0.75, 0.75, 0.75], spec: 0, fallback: true };
export const getMaterial = name => MATERIALS[name] || FALLBACK_MATERIAL;
