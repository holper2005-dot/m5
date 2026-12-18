// Touch UI: floating move stick (left), drag-to-look (right), action buttons.
// Pointer Events when available, Touch Events otherwise (old WebViews). Per-finger tracking, so move + look + buttons work together.
// Releases are caught on the window too, and a stale stick (finger lost without an "up") is replaced by the next touch.
const DEADZONE = 0.12, LOOK_SENS = 0.0042;

export function bindTouch(input, hooks = {}, env = globalThis) {
  const $ = id => document.getElementById(id);
  const zoneMove = $('zone-move'), zoneLook = $('zone-look'), base = $('stick-base'), knob = $('stick-knob');
  const usePointer = !!env.PointerEvent;
  const stats = { mode: usePointer ? 'pointer' : 'touch', down: 0, move: 0, up: 0, cancel: 0, lastType: '-', ignored: 0, takeover: 0 };
  let move = null, look = null;                                   // { id, ... } of the finger that owns the stick / the look drag
  const size = () => [env.innerWidth || 800, env.innerHeight || 360];
  const radiusNow = () => { const [w, h] = size(); return Math.max(48, Math.min(90, Math.min(w, h) * 0.18)); };

  // ---- event adapter: calls fn({id,x,y,type}) for every finger, whichever API the WebView provides ----
  const names = usePointer ? { down: 'pointerdown', move: 'pointermove', up: 'pointerup', cancel: 'pointercancel' } : { down: 'touchstart', move: 'touchmove', up: 'touchend', cancel: 'touchcancel' };
  const norm = (e, t) => t ? { id: t.identifier, x: t.clientX, y: t.clientY, type: 'touch', raw: e } : { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, raw: e };
  const on = (target, kind, fn, opts) => target.addEventListener(names[kind], e => {
    if (stats.mode === 'touch') { if (e.cancelable && e.preventDefault) e.preventDefault(); for (const t of e.changedTouches || []) fn(norm(e, t)); } else fn(norm(e));
    stats[kind === 'down' ? 'down' : kind === 'move' ? 'move' : kind === 'up' ? 'up' : 'cancel']++; stats.lastType = names[kind];
  }, opts || (usePointer ? undefined : { passive: false }));
  const capture = (el, id) => { if (usePointer) try { el.setPointerCapture(id); } catch (_) { /* pointer already gone */ } };
  const holds = (el, id) => !usePointer || !el.hasPointerCapture || el.hasPointerCapture(id);

  // ---- move stick ----
  function endMove() { move = null; input.touch.x = input.touch.z = 0; base.style.display = 'none'; }
  on(zoneMove, 'down', e => {
    if (e.type === 'mouse') { stats.ignored++; return; }
    if (move) { if (holds(zoneMove, move.id)) { stats.ignored++; return; } stats.takeover++; endMove(); }   // old finger vanished without "up": take over
    move = { id: e.id, ox: e.x, oy: e.y, r: radiusNow() }; capture(zoneMove, e.id);
    base.style.cssText = `display:block;left:${e.x}px;top:${e.y}px;width:${move.r * 2}px;height:${move.r * 2}px;margin:-${move.r}px 0 0 -${move.r}px`; knob.style.transform = 'translate(-50%,-50%)';
  });
  on(zoneMove, 'move', e => {
    if (!move || e.id !== move.id) return;
    let dx = e.x - move.ox, dy = e.y - move.oy; const len = Math.hypot(dx, dy);
    if (len > move.r) { dx *= move.r / len; dy *= move.r / len; }
    knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    let x = dx / move.r, z = -dy / move.r; const m = Math.hypot(x, z);
    if (m < DEADZONE) x = z = 0; else { const k = (m - DEADZONE) / (1 - DEADZONE) / m; x *= k; z *= k; }
    input.touch.x = x; input.touch.z = z;
  });
  const upMove = e => { if (move && e.id === move.id) endMove(); };
  on(zoneMove, 'up', upMove); on(zoneMove, 'cancel', upMove); if (usePointer) zoneMove.addEventListener('lostpointercapture', e => upMove({ id: e.pointerId }));

  // ---- look drag ----
  on(zoneLook, 'down', e => { if (e.type === 'mouse') { stats.ignored++; return; } if (look && holds(zoneLook, look.id)) return; look = { id: e.id, x: e.x, y: e.y }; capture(zoneLook, e.id); });
  on(zoneLook, 'move', e => { if (!look || e.id !== look.id) return; input.addLook(e.x - look.x, e.y - look.y, LOOK_SENS); look.x = e.x; look.y = e.y; });
  const upLook = e => { if (look && e.id === look.id) look = null; };
  on(zoneLook, 'up', upLook); on(zoneLook, 'cancel', upLook); if (usePointer) zoneLook.addEventListener('lostpointercapture', e => upLook({ id: e.pointerId }));

  // ---- buttons ----
  const holdsBtn = [];
  const hold = (el, set) => {
    let id = null; const end = e => { if (id !== null && (e.id === undefined || e.id === id)) { id = null; set(false); el.classList.remove('on'); } };
    on(el, 'down', e => { id = e.id; capture(el, e.id); set(true); el.classList.add('on'); }); on(el, 'up', end); on(el, 'cancel', end);
    if (usePointer) el.addEventListener('lostpointercapture', e => end({ id: e.pointerId })); holdsBtn.push(() => end({}));
  };
  const tap = (el, fn) => on(el, 'down', () => fn());
  hold($('btn-sprint'), v => { input.sprintTouch = v; });
  tap($('btn-crouch'), () => { input.crouch = !input.crouch; $('btn-crouch').classList.toggle('on', input.crouch); });
  tap($('btn-interact'), () => { if (!(hooks.onUse && hooks.onUse())) input.interactPulse = true; });
  tap($('btn-bag'), () => { if (hooks.onBag) hooks.onBag(); });
  tap($('btn-light'), () => { input.flashPulse = true; });

  // ---- never leave the stick stuck: finger lifted outside the page, app paused, rotation, lost focus ----
  const winEnd = e => { upMove(e); upLook(e); };
  const winNames = usePointer ? ['pointerup', 'pointercancel'] : ['touchend', 'touchcancel'];
  for (const n of winNames) env.addEventListener(n, e => { if (usePointer) winEnd({ id: e.pointerId }); else for (const t of e.changedTouches || []) winEnd({ id: t.identifier }); }, true);
  const releaseAll = () => { endMove(); look = null; input.sprintTouch = false; holdsBtn.forEach(f => f()); $('btn-sprint').classList.remove('on'); };
  env.addEventListener('blur', releaseAll); env.addEventListener('orientationchange', releaseAll);
  if (env.document) env.document.addEventListener('visibilitychange', () => { if (env.document.hidden) releaseAll(); });
  let landscape = size()[0] > size()[1];
  env.addEventListener('resize', () => { const l = size()[0] > size()[1]; if (l !== landscape) { landscape = l; releaseAll(); } });
  env.addEventListener('contextmenu', e => e.preventDefault());
  return { releaseAll, stats, get active() { return { move: move && move.id, look: look && look.id }; } };
}
