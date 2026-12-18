import { lineClear } from './objects.js';
import { eyeHeight } from './pose.js';

// Deterministic ghost AI. Lives entirely in the sim (all randomness via sim.rng); sound/visual
// effects only read its state and the events it emits.
export const GHOST = {
  roam: 1.0, investigate: 1.3, hunt: 1.9, manifestMove: 0.5, cool: 0.8,
  sight: 9, huntSight: 14, hearWalk: 3, hearSprint: 7, catchDist: 0.9, doorOpen: 0.9,
  firstIdle: [8, 12], firstEvent: [25, 40], firstHunt: [70, 120],
  idle: [3, 8], manifest: [3, 5], hunting: [25, 40], cooldown: [25, 45], look: [2, 4], event: [18, 40], huntEvery: [70, 120],
  kindCooldown: { door_slam: 45, light_flicker: 30, object_throw: 60, footsteps: 40, knock: 35, whisper: 50, apparition: 90 },
  weight: { door_slam: 3, light_flicker: 3, object_throw: 2, footsteps: 3, knock: 3, whisper: 2, apparition: 1.5 },
};
// Ghost types differ in how they behave, not just in numbers: speed, senses, which events they favour, how often they hunt, doors.
export const GHOST_TYPES = {
  spirit:      { hunt: 1.9, sight: 9, w: {}, eventMul: 1, huntMul: 1, huntDur: 1, coolMul: 1 },
  poltergeist: { hunt: 1.9, sight: 9, w: { object_throw: 3, door_slam: 2 }, eventMul: 0.8, huntMul: 1, huntDur: 1, coolMul: 1 },
  wraith:      { hunt: 2.2, sight: 11, w: { footsteps: 2, whisper: 1.5 }, eventMul: 1.1, huntMul: 1.1, huntDur: 1, coolMul: 1, phase: true },     // glides through closed doors
  banshee:     { hunt: 1.8, sight: 8, w: { whisper: 3, knock: 2.5 }, eventMul: 1, huntMul: 0.8, huntDur: 1, coolMul: 1, hearWalk: 4, hearSprint: 9 },
  demon:       { hunt: 2.0, sight: 10, w: { light_flicker: 1.5 }, eventMul: 1.2, huntMul: 0.5, huntDur: 1.3, coolMul: 0.6 },
};
const TY = g => GHOST_TYPES[g.type] || GHOST_TYPES.spirit;
export const eventWeights = g => Object.keys(GHOST.weight).reduce((o, k) => { o[k] = GHOST.weight[k] * (TY(g).w[k] || 1); return o; }, {});
const MIN_EVENT_GAP = 15;                                               // never closer than this, whatever the type
const rr = (sim, [a, b]) => sim.rng.range(a, b);
const emit = (sim, e) => sim.events.push({ ...e, tick: sim.tick });
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export const cloneGhost = g => JSON.parse(JSON.stringify(g));
// Hash helper shared with Sim.hash(): mixes any JSON-like value in a stable key order.
export function mixAny(v, mix, mixStr) {
  if (v === null || v === undefined) mix(0);
  else if (typeof v === 'number') mix(Math.round(v * 1e4));
  else if (typeof v === 'string') mixStr(v);
  else if (typeof v === 'boolean') mix(v ? 1 : 0);
  else if (Array.isArray(v)) { mix(v.length); v.forEach(x => mixAny(x, mix, mixStr)); }
  else for (const k of Object.keys(v).sort()) { mixStr(k); mixAny(v[k], mix, mixStr); }
}

// ---------- room graph ----------
const usable = (sim, l) => !l.door || !sim.state.get(l.door).locked;
function bfs(sim, from) {
  const prev = new Map([[from, null]]), q = [from];
  while (q.length) {
    const r = q.shift();
    for (const l of sim.world.links) {
      if (!usable(sim, l)) continue;
      const n = l.a === r ? l.b : l.b === r ? l.a : null;
      if (n && !prev.has(n)) { prev.set(n, { r, l }); q.push(n); }
    }
  }
  return prev;
}
const reachableRooms = (sim, from) => [...bfs(sim, from).keys()];
function pointIn(sim, room) {                                          // a random spot on free floor (not inside furniture)
  const [x0, z0, x1, z1] = sim.world.rooms.find(r => r.id === room).rect; let pt;
  for (let i = 0; i < 12; i++) { pt = { x: sim.rng.range(x0 + 0.8, x1 - 0.8), z: sim.rng.range(z0 + 0.8, z1 - 0.8) }; if (sim.world.isFree(pt.x, pt.z, 0.3)) return pt; }
  return pt;
}
export function segFree(world, a, b, r = 0.22) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i < n; i++) if (!world.isFree(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, r)) return false;
  return true;
}
// Walk round furniture: if the straight leg is blocked, try one side-step waypoint. Falls back to a straight line (a ghost may glide through).
export function detour(world, a, b) {
  if (segFree(world, a, b)) return [];
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, px = -dz / d, pz = dx / d, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  for (const k of [0.7, -0.7, 1.3, -1.3, 2.0, -2.0]) {
    const w = { x: mx + px * k, z: mz + pz * k };
    if (world.roomAt(w.x, w.z) && world.isFree(w.x, w.z, 0.25) && segFree(world, a, w) && segFree(world, w, b)) return [w];
  }
  return [];
}
// Waypoints: for each doorway A, {door}, B (ghost waits at A until the door is open), then the goal.
function setPath(sim, g, x, z) {
  const to = sim.world.roomAt(x, z) || g.room, prev = bfs(sim, g.room);
  if (!prev.has(to)) return false;
  const hops = []; for (let c = to; prev.get(c); c = prev.get(c).r) hops.unshift({ ...prev.get(c), c });
  const path = [];
  for (const { r, l } of hops) {
    const pts = (l.door ? [sim.world.defs.get(l.door).passA, sim.world.defs.get(l.door).passB] : l.pts).map(([px, pz]) => ({ x: px, z: pz }));
    if (l.a !== r) pts.reverse();
    path.push(pts[0]); if (l.door) path.push({ door: l.door }); path.push(pts[1]);
  }
  path.push({ x, z });
  let cur = { x: g.x, z: g.z }; g.path = [];                           // insert detours around furniture
  for (const w of path) { if (w.door) { g.path.push(w); continue; } g.path.push(...detour(sim.world, cur, w), w); cur = w; }
  return true;
}
function turnTo(g, want, dt) {                                        // limited turn rate: no instant snapping
  let diff = ((want - g.face + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  g.face += Math.max(-4 * dt, Math.min(4 * dt, diff));
}
function walk(sim, g, speed, dt) {          // true when the path is finished; moves at most speed*dt per tick in total
  let budget = speed * (g.state === 'hunting' ? 1 : g.leg) * dt;
  while (g.path.length) {
    const w = g.path[0];
    if (w.door) {
      if (TY(g).phase) { g.path.shift(); continue; }                        // wraith: no need to open doors
      const st = sim.state.get(w.door);
      if (st.t < GHOST.doorOpen) { if (!st.target) { st.target = 1; emit(sim, { type: 'ghost_door', id: w.door, open: true }); } return false; }
      g.path.shift(); continue;
    }
    const dx = w.x - g.x, dz = w.z - g.z, d = Math.hypot(dx, dz);
    if (d <= budget) { g.x = w.x; g.z = w.z; g.path.shift(); budget -= d; }
    else { g.x += dx / d * budget; g.z += dz / d * budget; turnTo(g, Math.atan2(-dx, -dz), dt); return false; }
  }
  return true;
}

// ---------- state machine ----------
function go(sim, g, state, dur = 0) {
  g.state = state; g.t = 0; g.dur = dur; g.path = []; g.planned = false; g.arrived = false;
  g.visible = state === 'manifesting' || state === 'hunting';
  if (state === 'manifesting') emit(sim, { type: 'ghost_appear', x: g.x, z: g.z });
  if (state === 'hunting') {
    g.lost = 0; g.repath = 0; emit(sim, { type: 'hunt_start', x: g.x, z: g.z });
    for (const l of sim.world.lights) if (l.id) sim.state.get(l.id).flick = 3;
  }
}
function endHunt(sim, g) { emit(sim, { type: 'hunt_end', x: g.x, z: g.z }); g.huntTimer = rr(sim, GHOST.huntEvery) * TY(g).huntMul; g.search = []; go(sim, g, 'cooldown', rr(sim, GHOST.cooldown) * TY(g).coolMul); }

function sense(sim, g, p) {
  const d = dist2(p.x, p.z, g.x, g.z); g.dist = d;
  const T = TY(g), range = g.state === 'hunting' ? T.sight + 5 : T.sight, quiet = p.crouchT > 0.5;
  g.sees = d < range && lineClear(sim, [g.x, 1.2, g.z], [p.x, eyeHeight(p), p.z]);
  g.hears = d < (T.hearWalk || GHOST.hearWalk) * (quiet ? 0.4 : 1) || (p.sprinting && d < (T.hearSprint || GHOST.hearSprint));
  if (g.sees) { g.lastSeen = { x: p.x, z: p.z }; g.aware = Math.min(1, g.aware + 0.02 + 0.08 * (1 - d / range)); }
  if (g.hears) g.aware = Math.min(1, g.aware + 0.05);
  if ((g.state === 'idle' || g.state === 'roaming') && g.age > 10 && g.age - g.lastReact > 12 && ((g.sees && d < 6) || g.hears)) {
    g.lastReact = g.age; g.target = { x: p.x, z: p.z };
    if (g.sees && sim.rng.next() < 0.3 + 0.4 * g.aware) go(sim, g, 'manifesting', rr(sim, GHOST.manifest)); else go(sim, g, 'investigating');
  }
}

// Rooms to search after losing the player: the room it senses them in (if it is aware), else around where they were last seen; nearest first.
function searchOrder(sim, g, p) {
  const from = (g.aware > 0.25 ? sim.world.roomAt(p.x, p.z) : g.lastSeen && sim.world.roomAt(g.lastSeen.x, g.lastSeen.z)) || g.room, dist = new Map([[from, 0]]), q = [from];
  while (q.length) { const r = q.shift(); for (const l of sim.world.links) { const n = l.a === r ? l.b : l.b === r ? l.a : null; if (n && !dist.has(n)) { dist.set(n, dist.get(r) + 1); q.push(n); } } }
  return [...dist.keys()].sort((a, b) => dist.get(a) - dist.get(b) || (a < b ? -1 : 1));
}
// Loud actions by the player (doors, switches, drawers, pickups) raise awareness and can draw the ghost to the spot.
const NOISE = { open: 0.35, close: 0.35, switch: 0.15, unlock: 0.3, pickup: 0.15, fail: 0.2 };
function hearNoise(sim, g) {
  for (const e of sim.events) {
    const loud = NOISE[e.type]; if (!loud || e.player === undefined) continue;
    const p = sim.players.get(e.player); if (!p) continue;
    const d = dist2(p.x, p.z, g.x, g.z), reach = 4 + 6 * loud * 2;
    if (d > reach) continue;
    g.aware = Math.min(1, g.aware + loud * (1 - d / reach));
    if ((g.state === 'idle' || g.state === 'roaming') && g.age > 10 && g.age - g.lastReact > 8) { g.lastReact = g.age; g.target = { x: p.x, z: p.z }; g.noise = { x: p.x, z: p.z }; go(sim, g, 'investigating'); }
  }
}
// The ghost touches things in its room: toggles a light, opens a drawer or door, or throws a loose item.
function interact(sim, g) {
  const w = sim.world, c = [];
  for (const [id, d] of w.defs) {
    const st = sim.state.get(id);
    if (d.type === 'switch' && w.roomAt(d.pos[0], d.pos[2]) === g.room) c.push(id);
    else if (d.type === 'container' && !st.locked && w.roomAt(d.ip[0], d.ip[2]) === g.room) c.push(id);
    else if (d.type === 'door' && !d.permanent && !st.locked && st.t === st.target && (dist2(d.hinge[0], d.hinge[1], g.x, g.z) < 3)) c.push(id);
  }
  if (!c.length) return;
  const id = sim.rng.pick(c), d = w.defs.get(id), st = sim.state.get(id);
  if (d.type === 'switch') st.on = !st.on; else st.target = 1 - st.target;
  emit(sim, { type: 'ghost_interact', id, objType: d.type });
}

function playerRoom(sim, p) { return sim.world.roomAt(p.x, p.z); }
const EVENTS = {
  door_slam(sim, g, p) {
    const c = [...sim.world.defs.values()].filter(d => d.type === 'door' && !d.permanent && !sim.state.get(d.id).locked
      && sim.state.get(d.id).t === sim.state.get(d.id).target && dist2(d.hinge[0], d.hinge[1], p.x, p.z) < 9);
    if (!c.length) return false;
    const d = sim.rng.pick(c), st = sim.state.get(d.id); st.target = 1 - st.target;
    emit(sim, { type: 'paranormal', kind: 'door_slam', id: d.id, open: !!st.target, x: d.hinge[0], z: d.hinge[1] }); return true;
  },
  light_flicker(sim, g, p) {
    const on = sim.activeLights().filter(l => l.id); if (!on.length) return false;
    const here = on.filter(l => l.room === playerRoom(sim, p)), l = sim.rng.pick(here.length ? here : on);
    sim.state.get(l.id).flick = sim.rng.range(1.5, 3.5);
    emit(sim, { type: 'paranormal', kind: 'light_flicker', id: l.id, x: l.pos[0], z: l.pos[2] }); return true;
  },
  object_throw(sim, g, p) {
    const c = [...sim.world.defs.values()].filter(d => d.type === 'item' && sim.state.get(d.id).loc === 'world' && !sim.state.get(d.id).fell && dist2(d.pos[0], d.pos[2], p.x, p.z) < 12);
    if (!c.length) return false;
    const d = sim.rng.pick(c), st = sim.state.get(d.id);
    for (let i = 0; i < 8; i++) {                       // land on free floor
      const a = sim.rng.range(0, 6.283), r = sim.rng.range(0.5, 1.2), x = d.pos[0] + Math.cos(a) * r, z = d.pos[2] + Math.sin(a) * r;
      if (sim.world.roomAt(x, z) && sim.world.isFree(x, z, 0.12)) {
        st.dx = x - d.pos[0]; st.dz = z - d.pos[2]; st.fell = true;
        emit(sim, { type: 'paranormal', kind: 'object_throw', id: d.id, x: d.pos[0], z: d.pos[2] }); return true;
      }
    }
    return false;
  },
  footsteps(sim, g, p) { return farSound(sim, p, 'footsteps', { count: sim.rng.int(4, 8) }); },
  knock(sim, g, p) { return farSound(sim, p, 'knock', { count: 3 }); },
  whisper(sim, g, p) {
    const a = sim.rng.range(0, 6.283), r = sim.rng.range(1.5, 2.5);
    emit(sim, { type: 'paranormal', kind: 'whisper', x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }); return true;
  },
  apparition(sim, g, p) {
    const room = playerRoom(sim, p); if (!room) return false;
    for (let i = 0; i < 10; i++) {
      const pt = pointIn(sim, room);
      if (dist2(pt.x, pt.z, p.x, p.z) >= 3) {
        g.x = pt.x; g.z = pt.z; g.room = room; go(sim, g, 'manifesting', rr(sim, GHOST.manifest));
        emit(sim, { type: 'paranormal', kind: 'apparition', x: pt.x, z: pt.z }); return true;
      }
    }
    return false;
  },
};
function farSound(sim, p, kind, extra) {
  const rooms = sim.world.rooms.filter(r => r.id !== playerRoom(sim, p)); if (!rooms.length) return false;
  const pt = pointIn(sim, sim.rng.pick(rooms).id);
  emit(sim, { type: 'paranormal', kind, x: pt.x, z: pt.z, ...extra }); return true;
}
function paranormal(sim, g, p) {
  let kinds = Object.keys(EVENTS).filter(k => k !== g.lastKind && g.age - (g.last[k] ?? -1e9) >= GHOST.kindCooldown[k]);
  while (kinds.length) {
    const wt = eventWeights(g), total = kinds.reduce((s, k) => s + wt[k], 0); let r = sim.rng.next() * total, kind = kinds[kinds.length - 1];
    for (const k of kinds) { if ((r -= wt[k]) < 0) { kind = k; break; } }
    if (EVENTS[kind](sim, g, p)) { g.last[kind] = g.age; g.lastKind = kind; g.events++; return true; }
    kinds = kinds.filter(k => k !== kind);
  }
  return false;
}

export function createGhost(sim, forcedType) {
  const w = sim.world; if (!w.rooms.length || !w.links.length) return null;
  const start = w.roomAt(w.spawn.x, w.spawn.z), opts = reachableRooms(sim, start).filter(r => r !== start);
  const type = forcedType || sim.rng.pick(Object.keys(GHOST_TYPES)), favorite = sim.rng.pick(opts.length ? opts : [start]), pt = pointIn(sim, favorite);
  return {
    type, aware: 0, noise: null, search: [], leg: 1, state: 'idle', t: 0, dur: rr(sim, GHOST.firstIdle), x: pt.x, z: pt.z, face: 0, room: favorite, favorite, visible: false,
    path: [], planned: false, arrived: false, target: null, lastSeen: null, sees: false, hears: false, dist: 99, senseT: 0, lastReact: -99,
    huntTimer: rr(sim, GHOST.firstHunt) * GHOST_TYPES[type].huntMul, eventTimer: rr(sim, GHOST.firstEvent), lost: 0, repath: 0, age: 0, last: {}, lastKind: '', events: 0,
  };
}

export function stepGhost(sim, dt) {
  const g = sim.ghost; if (!g) return;
  g.t += dt; g.age += dt; g.room = sim.world.roomAt(g.x, g.z) || g.room; g.aware = Math.max(0, g.aware - 0.03 * dt);
  for (const l of sim.world.lights) { const s = l.id && sim.state.get(l.id); if (s && s.flick > 0) s.flick = Math.max(0, s.flick - dt); }
  let p = null, best = 1e9;
  for (const q of sim.players.values()) { const d = dist2(q.x, q.z, g.x, g.z); if (d < best) { best = d; p = q; } }
  if (p && (g.senseT -= dt) <= 0) { g.senseT = 0.25; sense(sim, g, p); }
  const calm = g.state === 'idle' || g.state === 'roaming' || g.state === 'investigating';
  if (p && calm) {
    hearNoise(sim, g);
    g.huntTimer -= dt * (g.dist < 8 ? 2.5 : 1) * (1 + g.aware);
    if (g.huntTimer <= 0) { go(sim, g, 'hunting', rr(sim, GHOST.hunting) * TY(g).huntDur); return; }
    if ((g.eventTimer -= dt) <= 0) { g.eventTimer = Math.max(MIN_EVENT_GAP, rr(sim, GHOST.event) * TY(g).eventMul); paranormal(sim, g, p); if (g.state !== 'idle' && g.state !== 'roaming' && g.state !== 'investigating') return; }
  }
  switch (g.state) {
    case 'idle': if (g.t >= g.dur) go(sim, g, 'roaming'); break;
    case 'roaming': case 'cooldown': {
      if (g.state === 'cooldown' && g.t >= g.dur) { go(sim, g, 'roaming'); break; }
      if (!g.planned) {
        const room = sim.rng.next() < 0.5 ? g.favorite : sim.rng.pick(reachableRooms(sim, g.room)), pt = pointIn(sim, room);
        if (setPath(sim, g, pt.x, pt.z)) { g.planned = true; g.leg = rr(sim, [0.85, 1.15]); } else if (g.state === 'roaming') go(sim, g, 'idle', rr(sim, GHOST.idle)); else g.t = 0;
      } else if (walk(sim, g, g.state === 'roaming' ? GHOST.roam : GHOST.cool, dt)) {
        if (g.state === 'roaming') { if (sim.rng.next() < 0.3) interact(sim, g); go(sim, g, 'idle', rr(sim, GHOST.idle)); } else g.planned = false;
      }
      break;
    }
    case 'investigating':
      if (!g.planned) { if (setPath(sim, g, g.target.x, g.target.z)) { g.planned = true; g.leg = rr(sim, [0.85, 1.15]); } else go(sim, g, 'idle', 2); }
      else if (!g.arrived) {
        if (walk(sim, g, GHOST.investigate, dt)) { g.arrived = true; g.t = 0; g.dur = rr(sim, GHOST.look); if (sim.rng.next() < 0.4) interact(sim, g); }
      } else if (g.t >= g.dur) { if (g.sees && g.dist < 6 && sim.rng.next() < 0.35) go(sim, g, 'manifesting', rr(sim, GHOST.manifest)); else go(sim, g, 'roaming'); }
      break;
    case 'manifesting':
      if (p && g.room === sim.world.roomAt(p.x, p.z) && g.dist > 2) { const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz); g.x += dx / d * GHOST.manifestMove * dt; g.z += dz / d * GHOST.manifestMove * dt; g.face = Math.atan2(-dx, -dz); }
      if (g.t >= g.dur) { emit(sim, { type: 'ghost_vanish', x: g.x, z: g.z }); go(sim, g, 'idle', rr(sim, GHOST.idle)); }
      break;
    case 'hunting': {
      if (!p) { endHunt(sim, g); break; }
      if ((g.repath -= dt) <= 0) {
        g.repath = 0.5; g.lost = g.sees ? 0 : g.lost + 0.5;
        if (g.sees) { if (!setPath(sim, g, p.x, p.z)) g.path = []; }
        else if (!g.path.length) {                      // lost sight: last seen spot, then search rooms nearest-first
          let pt = g.lastSeen && g.lost < 3 ? g.lastSeen : null;
          if (!pt) { if (!g.search.length) g.search = searchOrder(sim, g, p); pt = pointIn(sim, g.search.shift() || g.room); }
          if (!setPath(sim, g, pt.x, pt.z)) g.path = [];
        }
      }
      walk(sim, g, TY(g).hunt, dt);
      if (g.sees && g.dist < GHOST.catchDist) { emit(sim, { type: 'player_caught', player: p.id }); endHunt(sim, g); }
      else if (g.t >= g.dur || g.lost > 15) endHunt(sim, g);
      break;
    }
  }
}
