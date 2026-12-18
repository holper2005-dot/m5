import { doorPose, containerOffset, itemRestPos } from '../sim/objects.js';

// Visual description of every interactable + the per-frame model matrices derived from sim state.
const KEY = [
  { min: [-0.07, 0, -0.006], max: [0.05, 0.012, 0.006], mat: 'brass' },
  { min: [0.05, 0, -0.02], max: [0.10, 0.012, 0.02], mat: 'brass' },
  { min: [-0.07, 0, 0.006], max: [-0.04, 0.012, 0.02], mat: 'brass' },
];
const NOTE = [{ min: [-0.1, 0, -0.075], max: [0.1, 0.004, 0.075], mat: 'paper' }];

export function drawableParts(def) {
  switch (def.type) {
    case 'door': {
      const w = def.width;
      const o = [{ min: [0, 0, -0.025], max: [w, 2.0, 0.025], mat: 'door' }];
      for (const sd of [-1, 1]) {                                        // raised panels and a lever handle with a rose, both faces
        const z0 = sd > 0 ? 0.025 : -0.03, z1 = sd > 0 ? 0.03 : -0.025, zh = sd * 0.06;
        o.push({ min: [0.12, 1.12, z0], max: [w - 0.12, 1.85, z1], mat: 'oak' }, { min: [0.12, 0.15, z0], max: [w - 0.12, 1.0, z1], mat: 'oak' },
          { min: [w - 0.13, 0.97, Math.min(sd * 0.025, sd * 0.034)], max: [w - 0.07, 1.03, Math.max(sd * 0.025, sd * 0.034)], mat: 'brass' },
          { min: [w - 0.24, 0.985, Math.min(sd * 0.034, zh)], max: [w - 0.1, 1.015, Math.max(sd * 0.034, zh)], mat: 'brass' });
      }
      return o;
    }
    case 'item': return def.kind === 'key' ? KEY : NOTE;
    default: return def.parts;               // containers and switches carry their own geometry
  }
}
export const listDrawables = (world, fixtures = []) => {
  const out = [...world.defs].map(([id, def]) => ({ id, parts: drawableParts(def), shape: def.type === 'door' ? 'door' + def.width : def.type === 'item' ? 'item.' + def.kind : def.type === 'switch' && def.shape ? def.shape : id }));
  for (const f of fixtures) out.push({ id: f.id, parts: f.dyn, shape: f.id });                // glowing bulbs / shades of the light fixtures
  return out;
};

const models = new Map();
const model = id => { let m = models.get(id); if (!m) { m = new Float32Array(16); models.set(id, m); } m.fill(0); m[5] = 1; m[15] = 1; return m; };

// Returns { id, model, c:[x,y,z], r } or null when the object is not drawn (e.g. in an inventory).
export function drawStateFor(sim, id) {
  const def = sim.world.defs.get(id), st = sim.state.get(id), m = model(id);
  switch (def.type) {
    case 'door': {
      const o = doorPose(def, st.t);
      m[0] = o.ux; m[2] = o.uz; m[8] = -o.uz; m[10] = o.ux; m[12] = def.hinge[0]; m[14] = def.hinge[1];
      return { id, model: m, c: [o.cx, 1.0, o.cz], r: 1.1 };
    }
    case 'container': {
      const o = containerOffset(def, st); m[0] = m[10] = 1; m[12] = o[0]; m[13] = o[1]; m[14] = o[2];
      return { id, model: m, c: [def.ip[0] + o[0], def.ip[1] + o[1], def.ip[2] + o[2]], r: 1.0 };
    }
    case 'switch': {                                                   // rocker tilts with the switch state
      const a = st.on ? 0.3 : -0.3, c = Math.cos(a), sn = Math.sin(a);
      if (def.n[0] === 'x') { m[0] = c; m[1] = sn; m[4] = -sn; m[5] = c; m[10] = 1; } else { m[0] = 1; m[5] = c; m[6] = sn; m[9] = -sn; m[10] = c; }
      m[12] = def.pos[0]; m[13] = def.pos[1]; m[14] = def.pos[2]; return { id, model: m, c: def.pos, r: 0.3 };
    }
    case 'item': {
      let p = st.loc === 'world' ? itemRestPos(def, st) : def.pos;
      if (st.loc.startsWith('cont:')) {
        const cd = sim.world.defs.get(st.loc.slice(5)), cs = sim.state.get(st.loc.slice(5));
        if (cs.t < 0.02) return null;
        const o = containerOffset(cd, cs); p = [p[0] + o[0] - cd.slide[0], p[1] + o[1] - cd.slide[1], p[2] + o[2] - cd.slide[2]];
      } else if (st.loc !== 'world') return null;
      const c = Math.cos(def.yaw || 0), s = Math.sin(def.yaw || 0);
      m[0] = c; m[2] = -s; m[8] = s; m[10] = c; m[12] = p[0]; m[13] = p[1]; m[14] = p[2];
      return { id, model: m, c: p, r: 0.3 };
    }
  }
  return null;
}

// Ghost body (blocky veiled figure); drawn translucent by the renderer. Visual only: reads sim state, never writes it.
export const GHOST_PARTS = [
  { min: [-0.22, 0, -0.12], max: [0.22, 0.55, 0.12], mat: 'ghost' }, { min: [-0.2, 0.55, -0.11], max: [0.2, 1.0, 0.11], mat: 'ghost' },
  { min: [-0.18, 1.0, -0.1], max: [0.18, 1.45, 0.1], mat: 'ghost' }, { min: [-0.11, 1.45, -0.11], max: [0.11, 1.72, 0.11], mat: 'ghost' },
  { min: [-0.3, 1.05, -0.05], max: [-0.18, 1.42, 0.05], mat: 'ghost' }, { min: [0.18, 1.05, -0.05], max: [0.3, 1.42, 0.05], mat: 'ghost' },
  { min: [-0.13, 1.38, 0.08], max: [0.13, 1.75, 0.16], mat: 'ghost' },
];
const gm = new Float32Array(16);
export function ghostDraw(sim, time) {
  const g = sim.ghost; if (!g || !g.visible) return null;
  const c = Math.cos(g.face), s = Math.sin(g.face);
  gm.fill(0); gm[0] = c; gm[2] = -s; gm[5] = 1; gm[8] = s; gm[10] = c; gm[12] = g.x; gm[13] = 0.12 + 0.06 * Math.sin(time * 1.7); gm[14] = g.z; gm[15] = 1;
  const fade = g.state === 'hunting' ? Math.min(1, g.t / 0.5) * 0.9 : Math.min(1, g.t / 0.7) * Math.min(1, Math.max(0, (g.dur - g.t) / 0.9));
  return { model: gm, c: [g.x, 1, g.z], r: 1.4, alpha: fade, tint: g.state === 'hunting' ? [1.0, 0.35, 0.3] : [0.6, 0.8, 1.0] };
}
// 0..1 screen-effect strength when a visible ghost is close.
export const ghostFx = sim => { const g = sim.ghost; return g && g.visible ? Math.max(0, 1 - g.dist / 8) * (g.state === 'hunting' ? 1 : 0.6) : 0; };
