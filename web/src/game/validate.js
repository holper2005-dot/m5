// Structural checks for level data. Returns a list of human-readable errors (empty = valid).
export function validateLevel(level) {
  const errs = [], seen = new Set();
  const uniq = (id, what) => { if (!id) errs.push(`${what} without id`); else if (seen.has(id)) errs.push(`duplicate id ${id}`); else seen.add(id); };
  const doors = level.doors || [], conts = level.containers || [], items = level.items || [], sws = level.switches || [], lights = level.lights || [];
  for (const [arr, what] of [[doors, 'door'], [conts, 'container'], [items, 'item'], [sws, 'switch'], [lights, 'light']]) arr.forEach(o => uniq(o.id, what));
  const ids = new Set(seen);
  for (const d of doors) {
    if (d.locked && !d.permanent && !items.some(i => i.id === d.keyId && i.kind === 'key')) errs.push(`${d.id}: locked but key ${d.keyId} does not exist`);
  }
  for (const i of items) {
    if (i.loc && i.loc.startsWith('cont:') && !conts.some(c => 'cont:' + c.id === i.loc)) errs.push(`${i.id}: container ${i.loc} does not exist`);
    if (i.opens && !doors.some(d => d.id === i.opens)) errs.push(`${i.id}: opens unknown door ${i.opens}`);
  }
  for (const l of lights) if (l.switch && !sws.some(s => s.id === l.switch)) errs.push(`${l.id}: unknown switch ${l.switch}`);
  for (const k of items.filter(i => i.kind === 'key')) {
    const d = doors.find(x => x.id === k.opens); if (!d || d.keyId !== k.id) errs.push(`${k.id}: key/door link is not mutual`);
  }
  return errs;
}
