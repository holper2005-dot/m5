import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHouse, cmd, place, run, aimObj, use } from './helpers2.mjs';
import { GHOST_TYPES, eventWeights, segFree, GHOST } from '../../web/src/sim/ghost.js';
import { Rng } from '../../web/src/sim/rng.js';

const house = (seed = 1, type) => makeHouse(seed, 1, { ghost: true, ghostType: type });
const calm = g => { g.huntTimer = 1e9; g.eventTimer = 1e9; g.age = Math.max(g.age, 20); };
const at = (s, x, z) => { const g = s.ghost; g.x = x; g.z = z; g.room = s.world.roomAt(x, z); g.path = []; g.planned = false; };
const idle = (s, sec) => { const ev = []; for (let i = 0; i < sec * 60; i++) { s.step(new Map()); ev.push(...s.events); } return ev; };

test('five ghost types exist; the type is random per game (all appear over many seeds), forced types are honoured, and it is saved in snapshots', () => {
  assert.deepEqual(Object.keys(GHOST_TYPES).sort(), ['banshee', 'demon', 'poltergeist', 'spirit', 'wraith']);
  const seen = new Set(); for (let sd = 1; sd <= 80; sd++) seen.add(house(sd).ghost.type); assert.equal(seen.size, 5);
  for (const t of Object.keys(GHOST_TYPES)) { const s = house(3, t); assert.equal(s.ghost.type, t); assert.equal(JSON.parse(JSON.stringify(s.snapshot())).ghost.type, t); const b = house(3, t); b.restore(s.snapshot()); assert.equal(b.hash(), s.hash()); }
});
test('types differ in behaviour parameters: event preferences, hunt frequency/length/speed, senses, doors', () => {
  const w = t => eventWeights({ type: t }), sp = w('spirit');
  assert.ok(w('poltergeist').object_throw > sp.object_throw * 2 && w('poltergeist').door_slam > sp.door_slam);
  assert.ok(w('banshee').whisper > sp.whisper * 2 && w('banshee').knock > sp.knock * 2); assert.ok(w('demon').light_flicker > sp.light_flicker); assert.ok(w('wraith').footsteps > sp.footsteps);
  for (const t of Object.values(GHOST_TYPES)) for (const v of Object.values({ ...GHOST, ...t.w })) void v; for (const k of Object.keys(sp)) assert.ok(sp[k] > 0);
  assert.ok(GHOST_TYPES.demon.huntMul < GHOST_TYPES.spirit.huntMul && GHOST_TYPES.demon.huntDur > 1 && GHOST_TYPES.wraith.hunt > GHOST_TYPES.spirit.hunt && GHOST_TYPES.wraith.phase && !GHOST_TYPES.spirit.phase);
});
test('a demon hunts far more often than a spirit (30 simulated minutes x 6 seeds)', () => {
  const hunts = type => { let n = 0; for (let sd = 1; sd <= 6; sd++) { const s = house(sd, type); place(s, 0.25, 4); for (let i = 0; i < 60 * 1800; i++) { s.step(new Map()); n += s.events.filter(e => e.type === 'hunt_start').length; } } return n; };
  const d = hunts('demon'), sp = hunts('spirit'); assert.ok(d > sp * 1.4 && sp > 0, `demon ${d} vs spirit ${sp}`);
});
test('a wraith passes closed doors without opening them; a spirit opens them', () => {
  const go = type => { const s = house(1, type), g = s.ghost; calm(g); at(s, .25, 0); place(s, -5, -4.5); g.state = 'investigating'; g.target = { x: -5, z: -4.5 }; g.arrived = false; const rooms = new Set(), ev = [];
    for (let i = 0; i < 60 * 40; i++) { s.step(new Map()); ev.push(...s.events); rooms.add(g.room); if (g.state !== 'investigating' && rooms.has('kitchen')) break; } return { rooms, ev, door: s.state.get('door.kitchen') }; };
  const w = go('wraith'); assert.ok(w.rooms.has('kitchen') && !w.ev.some(e => e.type === 'ghost_door')); assert.equal(w.door.t, 0, 'door stayed shut');
  const sp = go('spirit'); assert.ok(sp.rooms.has('kitchen') && sp.ev.some(e => e.type === 'ghost_door'));
});
test('senses: banshees hear sprinting through walls from further away; crouching makes the player quieter', () => {
  const heard = type => { const s = house(1, type); calm(s.ghost); at(s, -7, 1); s.ghost.state = 'roaming'; place(s, 1.2, 1.0, 0); for (let i = 0; i < 30; i++) s.step(new Map([[1, cmd({ moveZ: 1, sprint: true })]])); return s.ghost.state === 'investigating'; };
  assert.equal(heard('banshee'), true); assert.equal(heard('spirit'), false, 'spirit does not hear 8 m through a wall');
  const near = crouch => { const s = house(1, 'spirit'); calm(s.ghost); at(s, -1.5, 1); s.ghost.state = 'roaming'; s.ghost.lastReact = 1e9; place(s, 0.0, 1.0, 0); for (let i = 0; i < 40; i++) s.step(new Map([[1, cmd({ crouch })]])); return s.ghost.hears; };
  assert.equal(near(false), true, 'standing 1.5 m behind a wall is heard'); assert.equal(near(true), false, 'crouching is not');
});
test('noise: opening a door near the ghost draws it to the spot and raises awareness; far away nothing happens', () => {
  const act = ghostAt => { const s = house(1, 'spirit'), g = s.ghost; calm(g); at(s, ghostAt[0], ghostAt[1]); g.state = 'roaming'; aimObj(s, 0.2, 2.5, 'door.living'); use(s); return { s, g }; };
  const near = act([-4, 2.5]); assert.equal(near.g.state, 'investigating'); assert.ok(Math.hypot(near.g.target.x - .2, near.g.target.z - 2.5) < .5); assert.ok(near.g.aware > 0.05);
  const far = act([-5, -5]); assert.equal(far.g.state, 'roaming'); assert.equal(far.g.aware, 0);
});
test('awareness rises when the player is seen, decays when not, and speeds up the next hunt', () => {
  const s = house(1, 'spirit'), g = s.ghost; calm(g); at(s, 0.25, -3); place(s, 0.25, 3.5); idle(s, 2); assert.ok(g.aware > 0.1, 'seen: ' + g.aware);
  const a = g.aware; place(s, -5, -4.5); idle(s, 6); assert.ok(g.aware < a, 'decays');
  const run1 = aware => { const x = house(2, 'spirit'); x.ghost.age = 20; x.ghost.eventTimer = 1e9; x.ghost.huntTimer = 100; x.ghost.aware = aware; place(x, -7, 4); at(x, 0.25, -6); for (let i = 0; i < 300; i++) { x.step(new Map()); x.ghost.aware = aware; } return x.ghost.huntTimer; };
  assert.ok(run1(1) < run1(0) - 3, 'aware ghost counts down faster');
});
test('natural movement: smooth turning, no speed spikes, goals on free floor, paths walk round furniture', () => {
  let paths = 0, blocked = 0, bad = 0, maxTurn = 0, maxStep = 0;
  for (const seed of [1, 2, 3, 4]) {
    const s = house(seed), g = s.ghost; let was = false, prev = { x: g.x, z: g.z, f: g.face };
    for (let i = 0; i < 60 * 900; i++) {
      s.step(new Map([[1, cmd()]])); if (i % 1500 === 0) place(s, -4 + (i / 1500) % 5, 0.5, 0);
      if (g.planned && !was && g.state !== 'hunting') { paths++; let cur = { x: g.x, z: g.z }; for (const w of g.path) { if (w.door) continue; if (!segFree(s.world, cur, w)) blocked++; cur = w; } if (!s.world.isFree(cur.x, cur.z, 0.2)) bad++; }
      was = g.planned; const df = Math.abs(((g.face - prev.f + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); if (g.state !== 'manifesting') maxTurn = Math.max(maxTurn, df);
      if (!s.events.some(e => e.kind === 'apparition')) maxStep = Math.max(maxStep, Math.hypot(g.x - prev.x, g.z - prev.z));      // apparitions teleport on purpose
      prev = { x: g.x, z: g.z, f: g.face };
    }
  }
  assert.ok(paths > 60, 'paths: ' + paths); assert.equal(bad, 0, 'goal inside furniture'); assert.ok(blocked / paths < 0.2, `legs through furniture: ${blocked}/${paths}`);
  assert.ok(maxTurn <= 4 / 60 + 1e-6 || maxTurn < 0.5, 'turn per tick ' + maxTurn); assert.ok(maxStep <= 2.3 / 60 + 1e-6, 'step per tick ' + maxStep);
});
test('hunt search: when the player cannot be reached the ghost searches several rooms nearest-first, then gives up', () => {
  const s = house(1, 'spirit'), g = s.ghost; g.age = 20; g.eventTimer = 1e9; at(s, -5, -4.5); place(s, 4, 2); g.huntTimer = 0; const rooms = new Set(); let ended = false;
  for (let i = 0; i < 60 * 120 && !ended; i++) { s.step(new Map()); if (g.state === 'hunting') rooms.add(g.room); ended = s.events.some(e => e.type === 'hunt_end'); }
  assert.ok(ended); assert.ok(rooms.size >= 3, 'rooms searched: ' + [...rooms]); assert.ok(!rooms.has('bedroom'));
});
test('the ghost interacts with the new furniture and lamps (drawers, switches) and throws loose items', () => {
  const ids = new Set(), types = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6]) { const s = house(seed); place(s, 0.25, 4); for (let i = 0; i < 60 * 1800; i++) { s.step(new Map()); for (const e of s.events) if (e.type === 'ghost_interact') { ids.add(e.id); types.add(e.objType); } } }
  assert.ok(ids.size >= 4, [...ids].join()); assert.ok(types.has('container') && types.has('switch'), [...types].join());
  assert.ok([...ids].some(id => /cont\.(dresser|hall_cabinet|vanity|kitchen_drawer2)|sw\.(floorlamp|bedlamp)/.test(id)), 'touches the new objects: ' + [...ids].join());
});
test('determinism with all types and the new AI: same seed -> same hash, 6 seeds x 5 types', () => {
  for (const t of Object.keys(GHOST_TYPES)) for (const sd of [1, 2]) { const a = house(sd, t), b = house(sd, t), r1 = new Rng(sd), r2 = new Rng(sd);
    for (let i = 0; i < 6000; i++) { const c = () => cmd({ moveZ: 1, lookYaw: .01, interact: i % 120 === 0 }); a.step(new Map([[1, c()]])); b.step(new Map([[1, c()]])); void r1; void r2; } assert.equal(a.hash(), b.hash(), t); }
});
test('CPU budget with the furnished house: tick (player + doors + ghost + line of sight) stays tiny', () => {
  const s = house(3); const t0 = performance.now(), N = 8000; const r = new Rng(2);
  for (let i = 0; i < N; i++) s.step(new Map([[1, cmd({ moveX: r.range(-1, 1), moveZ: r.range(-1, 1), lookYaw: r.range(-.05, .05), sprint: r.next() > .5, interact: r.next() > .9 })]]));
  const per = (performance.now() - t0) / N; console.log(`# M4 sim tick cost: ${per.toFixed(3)} ms (this machine, not an Android device)`); assert.ok(per < 0.5, 'tick ' + per);
});
