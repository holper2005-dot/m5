import { Sim } from './sim/sim.js';
import { DT } from './sim/constants.js';
import { eyeHeight } from './sim/pose.js';
import { LEVEL_TEST } from './game/levelTest.js';
import { LEVEL_HOUSE } from './game/levelHouse.js';
import { LocalSession } from './game/session.js';
import { Renderer } from './engine/renderer.js';
import { debug as texDebug } from './engine/textures.js';
import { defaultSettings, parseSettings, applyPreset, resolve, sensScale, AutoQuality } from './engine/quality.js';
import { Input } from './input/input.js';
import { bindKeyboard } from './input/keyboard.js';
import { bindTouch } from './input/touch.js';
import { Ui } from './game/ui.js';
import { listDrawables, drawStateFor, GHOST_PARTS, ghostDraw, ghostFx } from './game/drawables.js';
import { lightFactor } from './engine/lightfx.js';
import { AudioEngine } from './audio/engine.js';
import { AudioDirector } from './game/audioDirector.js';

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
function fail(e) { console.error(e); const el = $('err'); el.textContent = String(e && e.message || e); el.style.display = 'flex'; }
addEventListener('error', e => fail(e.error || e.message));

try {
  const test = params.has('test');
  const started = () => {
    $('start').style.display = 'none';
    const el = document.documentElement;
    try { el.requestFullscreen && el.requestFullscreen().catch(() => {}); } catch (_) {}
    try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {}
  };
  if (test) $('start').style.display = 'none';
  else for (const t of ['pointerdown', 'touchstart', 'click']) $('start').addEventListener(t, started, { once: true });   // any first touch/click dismisses it, even on WebViews without Pointer Events
  const level = params.get('level') === 'test' ? LEVEL_TEST : LEVEL_HOUSE;       // ?level=test = the M1 test rooms
  const sim = new Sim({ level, seed: parseInt(params.get('seed') || '12345', 10), ghost: params.get('ghost') !== 'off' });
  sim.addPlayer(1);
  const session = new LocalSession(sim, 1);
  const input = new Input(), canvas = $('game');
  const mobile = matchMedia('(pointer: coarse)').matches || /Android/i.test(navigator.userAgent);
  const ui = new Ui(session, { touch: mobile });
  const hooks = { onUse: () => ui.consumeUse(), onBag: () => ui.toggleBag(), onEscape: () => ui.consumeUse() };
  bindKeyboard(input, canvas, v => $('btn-crouch').classList.toggle('on', v), hooks);
  const touchCtl = bindTouch(input, hooks); $('btn-gear').addEventListener('pointerdown', e => { e.preventDefault(); ui.toggleSettings(); });

  // ---- settings: saved choice > ?q= preset > device default; auto mode lowers quality when frames are slow ----
  const KEY = 'hw.settings';
  let settings = defaultSettings({ mobile });
  try { if (!test) settings = parseSettings(localStorage.getItem(KEY), settings); } catch (_) { /* storage unavailable */ }
  const q = params.get('q'); if (q && ['low', 'med', 'high'].includes(q)) settings = applyPreset(settings, q);
  if (params.get('auto') === '1') settings = { ...settings, auto: true };
  if (params.has('breaktex')) params.get('breaktex').split(',').forEach(n => texDebug.broken.add(n));   // test hook: forces a texture failure
  const fixtures = level.fixtures || [], IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const drawables = [...listDrawables(sim.world, fixtures), { id: 'ghost', parts: GHOST_PARTS }];
  const renderer = new Renderer(canvas, level, { scale: params.has('scale') ? parseFloat(params.get('scale')) : undefined, settings, drawables, cell: parseFloat(params.get('cell') || '0') || undefined });
  let auto = new AutoQuality(settings);
  input.lookScale = sensScale(settings.sens);

  // ---- audio (starts after the first user gesture; missing files only produce a report) ----
  const audio = new AudioEngine(), director = new AudioDirector(audio);
  let audioStarted = false;
  const startAudio = () => { if (audioStarted || params.has('nosound')) return; audioStarted = true; audio.init().then(() => { audio.setVolume(settings.volume); if (audio.missing.length) console.warn('audio files missing:', audio.missing.join(', ')); }); };
  const resumeAudio = () => { startAudio(); audio.resume(); };
  addEventListener('pointerdown', resumeAudio); addEventListener('keydown', resumeAudio);
  if (test && !params.has('nosound')) startAudio();

  const applySettings = s => {
    settings = s; renderer.configure(resolve(s)); auto = new AutoQuality(s); audio.setVolume(s.volume); input.lookScale = sensScale(s.sens);
    $('vignette').style.display = renderer.postActive ? 'none' : 'block';
    try { if (!test) localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* ignore */ }
  };
  ui.bindSettings({
    get: () => settings, set: applySettings,
    diag: () => { const a = audio.report(), r = renderer.report; return `Графика: ${settings.preset}${settings.auto ? ' (авто)' : ''} · кадров/проходов ${renderer.stats.passes}\nТекстуры (запасные): ${r.fallbackTextures.join(', ') || 'нет'}\nЗвуки: ${a.loaded}/${a.total}${a.missing.length ? ', нет: ' + a.missing.join(', ') : ''}`; },
  });
  $('vignette').style.display = renderer.postActive ? 'none' : 'block';

  if (params.has('debug') || test) { $('debug').style.display = 'block'; window.__game = { sim, session, input, renderer, ui, audio, director, get settings() { return settings; }, applySettings }; }

  // A failing optional module (audio, auto-quality, HUD text) is switched off instead of freezing the game loop.
  const off = new Set(), safe = (name, fn) => { if (off.has(name)) return; try { fn(); } catch (e) { off.add(name); console.error(name, e); (window.__errors = window.__errors || []).push(name + ': ' + e.message); ui.toast('Модуль «' + name + '» отключён из-за ошибки'); } };
  const dbg = $('touchdbg'); let dbgOn = false;
  $('set-touchdbg').addEventListener('pointerdown', e => { e.preventDefault(); dbgOn = !dbgOn; dbg.style.display = dbgOn ? 'block' : 'none'; });
  const draw = [], events = [];
  let acc = 0, last = performance.now(), fpsT = last, fpsN = 0, fps = 0, simMs = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dtMs = now - last; acc += Math.min(0.25, dtMs / 1000); last = now;
    const s0 = performance.now(); events.length = 0;
    while (acc >= DT) { session.tick(input.sample(ui.blocking)); ui.onEvents(sim.events); for (const e of sim.events) events.push(e); acc -= DT; }
    simMs += (performance.now() - s0 - simMs) * 0.05;
    const a = acc / DT, p = session.local, pr = session.prev, focus = sim.focusFor(1);
    safe('hud', () => { ui.setFocus(focus); ui.tick(); });
    draw.length = 0;
    for (const id of sim.world.defs.keys()) {
      const d = drawStateFor(sim, id); if (!d) continue;
      d.glow = focus && focus.id === id ? 1 : 0; draw.push(d);
    }
    const lights = sim.activeLights(), lit = new Map(lights.map(l => [l.id, l]));
    for (const f of fixtures) draw.push({ id: f.id, model: IDENT, c: f.c, r: f.r, glow: 0, emit: lit.has(f.id) ? lightFactor(lit.get(f.id), now / 1000) : 0 });
    const eye = [pr.x + (p.x - pr.x) * a, pr.eye + (eyeHeight(p) - pr.eye) * a, pr.z + (p.z - pr.z) * a];
    renderer.render({ eye, yaw: p.yaw, pitch: p.pitch, flashlightOn: p.flashlightOn, lights, draw, ghost: ghostDraw(sim, now / 1000), fx: { ghost: ghostFx(sim) } }, now / 1000);
    safe('audio', () => director.update(Math.min(dtMs, 100) / 1000, sim, session, events, { eye }));
    safe('auto-quality', () => { const next = auto.sample(dtMs); if (next) { applySettings(next); ui.toast('Качество снижено для плавности'); } });
    const fill = $('stamina-fill'); fill.style.width = (p.stamina * 100).toFixed(0) + '%'; fill.classList.toggle('exhausted', p.exhausted);
    fpsN++; if (now - fpsT > 500) {
      fps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now; const s = renderer.stats, g = sim.ghost;
      $('debug').textContent = `fps ${fps.toFixed(0)}  tick ${sim.tick}  pos ${p.x.toFixed(2)},${p.z.toFixed(2)}  draws ${s.draws} passes ${s.passes} culled ${s.culledChunks}/${s.chunks}  cpu ${renderer.cpuMs.toFixed(1)}ms sim ${simMs.toFixed(2)}ms` + (g ? `  ghost ${g.state}` : '');
    }
    if (dbgOn && now - dbgT > 200) {
      dbgT = now; const st = touchCtl.stats, a = touchCtl.active, ua = (navigator.userAgent.match(/(Android [\d.]+|Chrome\/[\d.]+)/g) || []).join(' ');
      dbg.textContent = `input: ${st.mode}  down ${st.down} move ${st.move} up ${st.up} cancel ${st.cancel} ignored ${st.ignored} takeover ${st.takeover}  last ${st.lastType}\nstick id ${a.move} look id ${a.look}  vec ${input.touch.x.toFixed(2)},${input.touch.z.toFixed(2)}  speed ${Math.hypot(p.vx, p.vz).toFixed(2)}\ntick ${sim.tick}  fps ${fps.toFixed(0)}  ${innerWidth}x${innerHeight} dpr ${devicePixelRatio}  ${ua}\nerrors: ${(window.__errors || []).join(' | ') || 'none'}`;
    }
  }
  let dbgT = 0;
  requestAnimationFrame(frame);
  if (window.__boot) window.__boot.ok = true;
  const bt = $('boot'); if (bt) { bt.style.color = ''; bt.textContent = 'Нажмите, чтобы начать'; }
} catch (e) { fail(e); }
