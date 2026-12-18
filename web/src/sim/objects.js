import { PLAYER } from './constants.js';
import { eyeHeight } from './pose.js';
import { circleVsObb, segHitsAabb } from './geometry2d.js';

export const DOOR_TIME = 0.7;        // seconds for a full swing
export const CONTAINER_TIME = 0.45;
export const DOOR_HEIGHT = 2.0, DOOR_HALF_THICK = 0.025;
export const REACH = { door: 2.0, container: 2.0, item: 2.0, switch: 1.8 };     // metres from the eye
export const HIT_RADIUS = { door: 0.5, container: 0.3, item: 0.16, switch: 0.14 }; // how far off-aim still counts
const SURFACE_GAP = 0.08;   // line of sight stops this far short of the target (objects sit on surfaces)

export const ease = t => t * t * (3 - 2 * t);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- state ----------
export function initObjectState(world) {
  const st = new Map();
  for (const [id, d] of world.defs) {
    if (d.type === 'door') st.set(id, { t: 0, target: 0, locked: !!d.locked, blocked: false });
    else if (d.type === 'container') st.set(id, { t: 0, target: 0, locked: !!d.locked });
    else if (d.type === 'item') st.set(id, { loc: d.loc || 'world', used: false, read: false, dx: 0, dz: 0, fell: false });
    else if (d.type === 'switch') st.set(id, { on: !!d.on });
  }
  for (const l of world.lights) if (l.id) st.set(l.id, { flick: 0 });   // paranormal flicker timer (seconds left)
  return st;
}

// Where an item rests; paranormal "throws" shift it (dx,dz) and drop it to the floor (fell).
export const itemRestPos = (d, st) => [d.pos[0] + st.dx, st.fell ? 0.01 : d.pos[1], d.pos[2] + st.dz];

// ---------- geometry of moving parts ----------
export function doorPose(def, t) {
  const th = def.swing * def.openAngle * ease(t), c = Math.cos(th), s = Math.sin(th);
  const ux = def.dir[0] * c - def.dir[1] * s, uz = def.dir[0] * s + def.dir[1] * c;
  return { ux, uz, cx: def.hinge[0] + ux * def.width / 2, cz: def.hinge[1] + uz * def.width / 2, hl: def.width / 2, ht: DOOR_HALF_THICK };
}
export function containerOffset(def, st) { const s = ease(st.t); return [def.slide[0] * s, def.slide[1] * s, def.slide[2] * s]; }

export function doorObbs(sim) {
  const out = [];
  for (const [id, d] of sim.world.defs) if (d.type === 'door') out.push(doorPose(d, sim.state.get(id).t));
  return out;
}

// World-space point a player aims at to use an object; null if it can't be used right now.
export function interactionPoint(sim, id) {
  const d = sim.world.defs.get(id), st = sim.state.get(id);
  switch (d.type) {
    case 'door': { const o = doorPose(d, st.t); return [o.cx, 1.0, o.cz]; }
    case 'container': { const o = containerOffset(d, st); return [d.ip[0] + o[0], d.ip[1] + o[1], d.ip[2] + o[2]]; }
    case 'switch': return d.pos;
    case 'item': {
      if (st.loc === 'world') return itemRestPos(d, st);
      if (st.loc.startsWith('cont:')) {
        const cid = st.loc.slice(5), cd = sim.world.defs.get(cid), cs = sim.state.get(cid);
        if (cs.t < 0.8) return null;                       // drawer must be (almost) fully open
        const o = containerOffset(cd, cs), full = cd.slide;
        return [d.pos[0] + o[0] - full[0], d.pos[1] + o[1] - full[1], d.pos[2] + o[2] - full[2]];
      }
      return null;                                         // in an inventory
    }
  }
  return null;
}

export function lineClear(sim, a, b, selfId) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  const k = len > SURFACE_GAP ? 1 - SURFACE_GAP / len : 1;
  const e = [a[0] + dx * k, a[1] + dy * k, a[2] + dz * k];
  for (const bx of sim.world.solidBoxes) if (segHitsAabb(a, e, bx.min, bx.max)) return false;
  for (const [id, d] of sim.world.defs) {
    if (d.type !== 'door' || id === selfId) continue;
    const o = doorPose(d, sim.state.get(id).t);
    const loc = p => [(p[0] - o.cx) * o.ux + (p[2] - o.cz) * o.uz, p[1], -(p[0] - o.cx) * o.uz + (p[2] - o.cz) * o.ux];
    if (segHitsAabb(loc(a), loc(e), [-o.hl, 0, -o.ht], [o.hl, DOOR_HEIGHT, o.ht])) return false;
  }
  return true;
}

// ---------- focus (what the player is looking at) ----------
export function findFocus(sim, p) {
  const eye = [p.x, eyeHeight(p), p.z], cp = Math.cos(p.pitch);
  const dir = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
  let best = null;
  for (const [id, def] of sim.world.defs) {
    const ip = interactionPoint(sim, id); if (!ip) continue;
    const vx = ip[0] - eye[0], vy = ip[1] - eye[1], vz = ip[2] - eye[2], d = Math.hypot(vx, vy, vz);
    if (d > REACH[def.type]) continue;
    const along = vx * dir[0] + vy * dir[1] + vz * dir[2]; if (along <= 0.05) continue;
    const perp = Math.sqrt(Math.max(0, d * d - along * along)), hr = HIT_RADIUS[def.type];
    if (perp > hr) continue;
    if (!lineClear(sim, eye, ip, id)) continue;
    const score = perp / hr + d * 0.15;
    if (!best || score < best.score) best = { id, def, score, d };
  }
  if (!best) return null;
  const { id, def } = best, st = sim.state.get(id);
  const f = { id, type: def.type, distance: best.d };
  if (def.type === 'door' || def.type === 'container') {
    if (def.permanent) f.action = 'stuck';
    else if (st.locked) { f.action = p.inv.includes(def.keyId) ? 'unlock' : 'locked'; f.keyId = def.keyId; }
    else f.action = st.target ? 'close' : 'open';
  } else if (def.type === 'item') { f.action = 'take'; f.itemKind = def.kind; }
  else if (def.type === 'switch') f.action = st.on ? 'switch_off' : 'switch_on';
  return f;
}

// ---------- using objects ----------
export function performInteract(sim, p, events, tick) {
  const f = findFocus(sim, p); if (!f) return;
  const { id } = f, def = sim.world.defs.get(id), st = sim.state.get(id), base = { id, player: p.id, tick };
  if (def.type === 'door' || def.type === 'container') {
    if (def.permanent) { events.push({ type: 'fail', reason: 'stuck', ...base }); return; }
    if (st.locked) {
      if (!p.inv.includes(def.keyId)) { events.push({ type: 'fail', reason: 'locked', keyId: def.keyId, ...base }); return; }
      st.locked = false; sim.state.get(def.keyId).used = true; st.target = 1;
      events.push({ type: 'unlock', keyId: def.keyId, ...base }, { type: 'open', objType: def.type, ...base });
      return;
    }
    st.target = st.target ? 0 : 1;
    events.push({ type: st.target ? 'open' : 'close', objType: def.type, ...base });
  } else if (def.type === 'item') {
    st.loc = 'inv:' + p.id; p.inv.push(id);
    events.push({ type: 'pickup', kind: def.kind, ...base });
    if (def.kind === 'note') { st.read = true; events.push({ type: 'note_read', ...base }); }
  } else if (def.type === 'switch') {
    st.on = !st.on; events.push({ type: 'switch', on: st.on, ...base });
  }
}

// ---------- per-tick animation ----------
// A door never moves into a player: if the next pose would overlap anyone it waits.
export function updateObjects(sim, dt) {
  for (const [id, def] of sim.world.defs) {
    const st = sim.state.get(id);
    if (def.type === 'door') {
      if (st.t === st.target) { st.blocked = false; continue; }
      const nt = clamp(st.t + Math.sign(st.target - st.t) * dt / DOOR_TIME, 0, 1);
      const pose = doorPose(def, nt);
      let blocked = false;
      for (const p of sim.players.values()) if (circleVsObb(p.x, p.z, PLAYER.radius + 0.04, pose)) { blocked = true; break; }
      st.blocked = blocked; if (!blocked) st.t = nt;
    } else if (def.type === 'container' && st.t !== st.target) {
      st.t = clamp(st.t + Math.sign(st.target - st.t) * dt / CONTAINER_TIME, 0, 1);
    }
  }
}
