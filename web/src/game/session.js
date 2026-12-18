import { eyeHeight } from '../sim/pose.js';

// The seam for multiplayer. A session owns a Sim and exposes:
//   tick(cmd)  - advance one fixed step using the local player's command
//   local      - the local player's state
//   prev       - local state at the previous tick (render interpolation)
// A future NetworkSession (client) will send cmd to the host and apply snapshots;
// the host session will gather commands from all peers. Rendering/HUD code only
// talks to this interface, never to the simulation internals.
export class LocalSession {
  constructor(sim, playerId) {
    this.sim = sim; this.id = playerId;
    this.prev = { x: 0, z: 0, eye: 1.62 };
    const p = this.local; this.prev = { x: p.x, z: p.z, eye: eyeHeight(p) };
  }
  get local() { return this.sim.players.get(this.id); }
  tick(cmd) {
    const p = this.local;
    this.prev = { x: p.x, z: p.z, eye: eyeHeight(p) };
    this.sim.step(new Map([[this.id, cmd]]));
  }
}
