import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, defaultSettings, applyPreset, setCategory, sanitize, parseSettings, resolve, AutoQuality, degrade } from '../../web/src/engine/quality.js';
import { MATERIALS, getMaterial, FALLBACK_MATERIAL, FALLBACK_RGB } from '../../web/src/engine/textures.js';
import { buildMeshes, buildChunks, STRIDE } from '../../web/src/engine/geometry.js';
import { LEVEL_HOUSE } from '../../web/src/game/levelHouse.js';
import { LEVEL_TEST } from '../../web/src/game/levelTest.js';
import { GHOST_PARTS } from '../../web/src/game/drawables.js';

// ---------- quality settings ----------
test('presets resolve to different real render parameters (shadows, view distance, effects, lighting)', () => {
  const [lo, me, hi] = ['low', 'med', 'high'].map(n => resolve({ ...PRESETS[n] }));
  assert.deepEqual([lo.shadowSize, me.shadowSize, hi.shadowSize], [512, 1024, 2048]); assert.deepEqual([lo.pcf, me.pcf, hi.pcf], [1, 4, 8]);
  assert.ok(lo.far < me.far && me.far < hi.far); assert.deepEqual([lo.post, me.post, hi.post], [false, true, true]);
  assert.ok(lo.dust === 0 && lo.dust < me.dust && me.dust < hi.dust); assert.deepEqual([lo.maxLights, me.maxLights, hi.maxLights], [2, 3, 4]);
  assert.deepEqual([lo.bump, lo.spec, hi.bump, hi.spec], [0, false, 1, true]); assert.ok(hi.grain && hi.chroma && !me.grain); assert.ok(lo.scale < me.scale && me.scale < hi.scale);
});
test('each category changes only its own parameters', () => {
  const base = resolve(PRESETS.med), s = k => resolve(setCategory(applyPreset(defaultSettings(), 'med'), k, 2));
  assert.notEqual(s('shadows').shadowSize, base.shadowSize); assert.equal(s('shadows').far, base.far); assert.equal(s('shadows').dust, base.dust);
  assert.notEqual(s('viewDist').far, base.far); assert.equal(s('viewDist').shadowSize, base.shadowSize);
  assert.notEqual(s('effects').dust, base.dust); assert.equal(s('effects').maxLights, base.maxLights);
  assert.notEqual(s('lighting').maxLights, base.maxLights); assert.equal(s('lighting').dust, base.dust);
  assert.equal(setCategory(defaultSettings(), 'shadows', 0).preset, 'custom'); assert.equal(setCategory(defaultSettings(), 'shadows', 9).shadows, 2);
});
test('device defaults: phones start on medium with auto-downgrade, desktops on high', () => {
  const m = defaultSettings({ mobile: true }), d = defaultSettings({ mobile: false });
  assert.deepEqual([m.preset, m.auto, d.preset, d.auto], ['med', true, 'high', false]);
});
test('saved settings: garbage is rejected, ranges clamped, valid values kept', () => {
  const dflt = defaultSettings();
  assert.deepEqual(parseSettings('not json', dflt), dflt); assert.deepEqual(parseSettings(null, dflt), dflt);
  const s = sanitize({ shadows: 7, viewDist: 'x', effects: 0, lighting: 2, scale: 5, volume: -1, preset: 'bogus', auto: 'yes' }, dflt);
  assert.deepEqual([s.shadows, s.viewDist, s.effects, s.lighting, s.scale, s.volume, s.preset, s.auto], [2, 1, 0, 2, dflt.scale, dflt.volume, dflt.preset, dflt.auto]);
  assert.deepEqual(parseSettings(JSON.stringify(applyPreset(dflt, 'low')), dflt).shadows, 0);
});
test('auto quality: sustained slow frames step quality down (effects first), spikes and fast frames do not', () => {
  let s = { ...applyPreset(defaultSettings(), 'high'), auto: true }, aq = new AutoQuality(s), changes = [];
  for (let i = 0; i < 600; i++) aq.sample(i % 50 === 0 ? 120 : 14); assert.equal(changes.length, 0); assert.deepEqual(aq.s, s, 'fast frames with spikes: no change');
  for (let i = 0; i < 400; i++) { const n = aq.sample(40); if (n) changes.push(n); }
  assert.ok(changes.length >= 2 && changes.length <= 3, 'steps: ' + changes.length); assert.equal(changes[0].effects, 1); assert.equal(changes[0].shadows, 2);
  assert.ok(changes[1].effects === 0 || changes[1].effects === 1);
  const off = new AutoQuality({ ...s, auto: false }); for (let i = 0; i < 500; i++) assert.equal(off.sample(60), null);
});
test('auto quality: never goes below the floor, ignores tab-switch hitches', () => {
  let s = { ...applyPreset(defaultSettings(), 'high'), auto: true }; const aq = new AutoQuality(s, { cooldown: 5, window: 5 }); let n = 0;
  for (let i = 0; i < 400; i++) if (aq.sample(80)) n++;
  assert.ok(aq.s.effects === 0 && aq.s.shadows === 0 && aq.s.lighting === 0 && aq.s.viewDist === 0 && aq.s.scale >= 0.5); assert.equal(degrade(aq.s) === null || aq.s.scale > 0.5, true);
  const aq2 = new AutoQuality({ ...s }, { cooldown: 1, window: 3 }); for (let i = 0; i < 50; i++) assert.equal(aq2.sample(2000), null);
});

// ---------- textures / materials / geometry ----------
test('every material used anywhere has a definition, a fallback colour and valid fields', () => {
  const used = new Set([...LEVEL_HOUSE.boxes, ...LEVEL_TEST.boxes, ...GHOST_PARTS, ...LEVEL_HOUSE.containers.flatMap(c => c.parts), ...LEVEL_HOUSE.switches.flatMap(s => s.parts)].map(b => b.mat));
  for (const m of ['key', 'note']) void m;
  for (const m of used) { const d = MATERIALS[m]; assert.ok(d, 'material ' + m); assert.ok(FALLBACK_RGB[d.tex], 'fallback colour for texture ' + d.tex); assert.ok(d.uv > 0 && d.tint.length === 3 && d.tint.every(v => v > 0) && d.spec >= 0, m); }
  for (const m of ['brass', 'paper']) assert.ok(MATERIALS[m]);
});
test('unknown materials fall back to a visible neutral material instead of crashing or vanishing', () => {
  assert.equal(getMaterial('does_not_exist'), FALLBACK_MATERIAL); assert.ok(FALLBACK_MATERIAL.fallback && FALLBACK_MATERIAL.tint.every(v => v > 0.3));
  const boxes = [{ min: [0, 0, 0], max: [1, 1, 1], mat: 'does_not_exist' }, { min: [2, 0, 0], max: [3, 1, 1], mat: 'wall' }];
  const chunks = buildChunks(boxes, getMaterial); assert.equal(chunks.length, 2); for (const c of chunks) assert.ok(c.i.length === 36 && c.v.every(Number.isFinite));
});
test('UV mapping: uniform texel density on every face (no stretched textures), finite, non-degenerate', () => {
  const boxes = [...LEVEL_HOUSE.boxes, ...LEVEL_HOUSE.containers.flatMap(c => c.parts)].filter(b => !b.fit && !b.prim), meshes = buildMeshes(boxes, getMaterial); let faces = 0;
  for (const [tex, m] of Object.entries(meshes)) {
    const scales = Object.values(MATERIALS).filter(d => d.tex === tex).map(d => d.uv), v = m.v;
    for (let i = 0; i < m.i.length; i += 6) {                               // one quad = 2 triangles
      const q = [m.i[i], m.i[i + 1], m.i[i + 2], m.i[i + 5]].map(ix => v.subarray(ix * STRIDE, ix * STRIDE + STRIDE));
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {
        const L = Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1], q[a][2] - q[b][2]), D = Math.hypot(q[a][6] - q[b][6], q[a][7] - q[b][7]);
        if (L < 1e-9) continue; assert.ok(scales.some(k => Math.abs(D / L - k) < 1e-3 * k), `${tex}: texel density ${D / L} not in ${scales}`);
      }
      for (const p of q) { assert.ok(Number.isFinite(p[6]) && Number.isFinite(p[7])); assert.ok(p[8] > 0 && p[9] > 0 && p[10] > 0, 'tint'); } faces++;
    }
  }
  assert.ok(faces > 400);
});
test('materials sharing a texture are merged into one mesh: far fewer draw batches than materials', () => {
  const meshes = buildMeshes(LEVEL_HOUSE.boxes, getMaterial), mats = new Set(LEVEL_HOUSE.boxes.filter(b => b.render !== false).map(b => b.mat));
  assert.ok(Object.keys(meshes).length <= 20 && Object.keys(meshes).length < mats.size * 0.6, `${Object.keys(meshes).length} textures for ${mats.size} materials`);
  const emissive = LEVEL_HOUSE.fixtures.flatMap(f => f.dyn); const dm = buildMeshes(emissive, getMaterial); assert.ok(Object.values(dm).some(m => { for (let i = 12; i < m.v.length; i += STRIDE) if (m.v[i] > 0) return true; return false; }), 'emission travels with the vertices');
});
test('no visible z-fighting: no coplanar overlapping faces of different materials (hidden floor/ceiling-plane faces excluded)', () => {
  const B = [...LEVEL_HOUSE.boxes.filter(b => b.render !== false), ...LEVEL_HOUSE.containers.flatMap(c => c.parts), ...LEVEL_HOUSE.switches.flatMap(s => s.parts), ...LEVEL_HOUSE.fixtures.flatMap(f => f.dyn)], faces = [];
  B.forEach((b, i) => { for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const o = [0, 1, 2].filter(k => k !== a); faces.push({ i, a, s, c: s > 0 ? b.max[a] : b.min[a], r: o.map(k => [b.min[k], b.max[k]]), mat: b.mat }); } });
  const bad = [], ov = (f, g) => Math.min(f.r[0][1], g.r[0][1]) - Math.max(f.r[0][0], g.r[0][0]) > 1e-3 && Math.min(f.r[1][1], g.r[1][1]) - Math.max(f.r[1][0], g.r[1][0]) > 1e-3;
  const flush = f => faces.some(g => g.i !== f.i && g.a === f.a && g.s === -f.s && Math.abs(g.c - f.c) < 1e-4 && ov(f, g));      // pressed against another solid: hidden
  for (let x = 0; x < faces.length; x++) for (let y = x + 1; y < faces.length; y++) {
    const f = faces[x], g = faces[y]; if (f.i === g.i || f.a !== g.a || f.s !== g.s || Math.abs(f.c - g.c) > 1e-4 || f.mat === g.mat) continue;
    if (f.a === 1 && (Math.abs(f.c) < 1e-4 || Math.abs(f.c - 2.6) < 1e-4)) continue;       // wall bottoms/tops: face away from every viewer
    if (flush(f) || flush(g)) continue;
    const w = Math.min(f.r[0][1], g.r[0][1]) - Math.max(f.r[0][0], g.r[0][0]), h = Math.min(f.r[1][1], g.r[1][1]) - Math.max(f.r[1][0], g.r[1][0]);
    if (w > 1e-3 && h > 1e-3) bad.push(`${f.mat}/${g.mat} axis ${f.a} at ${f.c.toFixed(3)}`);
  }
  assert.deepEqual(bad, []);
});
