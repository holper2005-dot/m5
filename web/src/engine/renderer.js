import { mat4 } from './math.js';
import { buildChunks, buildMeshes, STRIDE } from './geometry.js';
import { paintTexture, getMaterial, FALLBACK_RGB } from './textures.js';
import { extractPlanes, aabbVisible, sphereVisible } from './frustum.js';
import { resolve, defaultSettings } from './quality.js';
import { lightFactor } from './lightfx.js';
import { MAXL, VS, fsSource, DVS, DFS, QVS, BRIGHT, BLUR, COMPOSITE } from './shaders.js';

const FOV = 65 * Math.PI / 180, ROOM_FOV = 125 * Math.PI / 180;
const FAR_BOX = [-1e4, -1e4, 1e4, 1e4];

const DUSTVS = `#version 300 es
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime, uPx; out vec3 vW; out float vA;
float h(float n){ return fract(sin(n*127.1)*43758.5453); }
void main(){
  float id = float(gl_VertexID); vec3 r = vec3(h(id), h(id+17.3), h(id+91.7)); vec3 box = vec3(10.0, 2.6, 10.0);
  vec3 p = r*box + vec3(sin(uTime*0.1+id)*0.3 + uTime*0.015, -uTime*0.02*(0.3+r.y), cos(uTime*0.13+id)*0.3 + uTime*0.01);
  p.x = mod(p.x - uEye.x + box.x*0.5, box.x) - box.x*0.5 + uEye.x; p.z = mod(p.z - uEye.z + box.z*0.5, box.z) - box.z*0.5 + uEye.z; p.y = 0.1 + mod(p.y, box.y);
  vW = p; vec4 c = uVP*vec4(p,1.0); gl_Position = c; gl_PointSize = uPx*(1.0 + r.y)/(0.4 + c.w*0.25); vA = 0.4 + 0.6*h(id+5.0);
}`;
const DUSTFS = `#version 300 es
precision mediump float; in vec3 vW; in float vA; out vec4 o;
uniform vec3 uFlashPos, uFlashDir; uniform vec2 uFlashCone; uniform float uFlashOn;
void main(){
  float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
  vec3 L = vW - uFlashPos; float d = length(L); float cone = uFlashOn * smoothstep(uFlashCone.x, uFlashCone.y, dot(L/d, uFlashDir)) * (1.0 - clamp(d/14.0, 0.0, 1.0));
  float k = a * vA * (0.015 + 0.85*cone); o = vec4(vec3(0.9,0.85,0.7)*k, k);
}`;

function sh(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
  return s;
}
function prog(gl, vs, fs) {
  const p = gl.createProgram(); gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
  return p;
}
const U = (gl, p, names) => names.reduce((o, n) => { o[n] = gl.getUniformLocation(p, n); return o; }, {});
const MAIN_UNIFORMS = ['uVP', 'uLightVP', 'uModel', 'uTex', 'uShadow', 'uEye', 'uAmbient', 'uFogColor', 'uFogDensity', 'uEmit', 'uGlow', 'uBump', 'uFar', 'uGhost', 'uGhostTint',
  'uNumLights', 'uLightPos', 'uLightCol', 'uLightBox', 'uFlashOn', 'uFlashPos', 'uFlashDir', 'uFlashCol', 'uFlashCone', 'uLightVP2', 'uShadow2', 'uRoomLight', 'uFlashRange'];

// opts: { settings (quality settings), drawables: [{ id, parts }], scale override }
export class Renderer {
  constructor(canvas, level, opts = {}) {
    this.canvas = canvas; this.level = level; this.frames = 0; this.cpuMs = 0;
    this.stats = { draws: 0, chunks: 0, culledChunks: 0, dyn: 0, culledDyn: 0, passes: 0, tris: 0 };
    this.report = { textures: {}, fallbackTextures: [], fallbackMaterials: [], warnings: [] };
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available on this device');
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));     // linear HDR scene target when the GPU can render to float textures
    this.rlp = mat4.create(); this.rlv = mat4.create(); this.rlvp = mat4.create(); this.roomLightId = null; this.roomFrame = 0;
    this.programs = new Map(); this.depth = prog(gl, DVS, DFS); this.ud = U(gl, this.depth, ['uLightVP', 'uModel']);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), texCache = {};
    const fallbackTex = name => {                                         // visible neutral checker in the material's base colour
      const c = FALLBACK_RGB[name] || [128, 128, 128], d = new Uint8Array(16 * 16 * 4);
      for (let i = 0; i < 256; i++) { const k = ((i & 15) >> 2) + (i >> 6) & 1 ? 0.88 : 1.0; d[i * 4] = c[0] * k; d[i * 4 + 1] = c[1] * k; d[i * 4 + 2] = c[2] * k; d[i * 4 + 3] = 255; }
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      return t;
    };
    const texture = name => {
      if (texCache[name]) return texCache[name];
      let tex, why = null;
      try {
        const cv = paintTexture(name), px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let m = 0, m2 = 0, n = 0;
        for (let i = 0; i < px.length; i += 28) { n++; const l = (px[i] + px[i + 1] + px[i + 2]) / 3; m += l; m2 += l * l; }
        m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m));
        if (m < 8 || m > 248 || sd < 1.5) throw new Error(`texture looks blank (mean ${m.toFixed(0)}, sd ${sd.toFixed(1)})`);   // black / white / flat = broken
        tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
        const err = gl.getError(); if (err) throw new Error('GL error ' + err);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        this.report.textures[name] = 'ok';
      } catch (e) { why = e.message; tex = fallbackTex(name); this.report.textures[name] = 'fallback: ' + why; this.report.fallbackTextures.push(name); this.report.warnings.push(`texture ${name}: ${why}`); }
      return (texCache[name] = tex);
    };
    const upload = (m, tex) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
      for (const [loc, size, off] of [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 3, 32], [4, 1, 44], [5, 1, 48]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off); }
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
      return { vao, count: m.i.length, tex: texture(tex) };
    };
    const noteMaterials = boxes => { for (const b of boxes) if (getMaterial(b.mat).fallback && !this.report.fallbackMaterials.includes(b.mat)) { this.report.fallbackMaterials.push(b.mat); this.report.warnings.push('unknown material ' + b.mat); } };
    noteMaterials(level.boxes);
    this.chunks = buildChunks(level.boxes, getMaterial, opts.cell || 8).map(c => ({ ...upload(c, c.tex), min: c.min, max: c.max }));
    this.dyn = new Map();
    const shapes = new Map();                                  // identical objects (same shape key) share one set of GPU buffers
    for (const d of opts.drawables || []) {
      const key = d.shape || d.id; if (!shapes.has(key)) { noteMaterials(d.parts); shapes.set(key, Object.entries(buildMeshes(d.parts, getMaterial)).map(([tex, m]) => upload(m, tex))); }
      this.dyn.set(d.id, shapes.get(key));
    }
    this.shapeCount = shapes.size;
    gl.bindVertexArray(null);

    this.ident = mat4.create(); this.proj = mat4.create(); this.view = mat4.create(); this.vp = mat4.create();
    this.lproj = mat4.create(); this.lview = mat4.create(); this.lvp = mat4.create();
    this.lightPos = new Float32Array(MAXL * 4); this.lightCol = new Float32Array(MAXL * 3); this.lightBox = new Float32Array(MAXL * 4);
    this.scaleOverride = opts.scale;
    this.dustProg = prog(gl, DUSTVS, DUSTFS); this.ux = U(gl, this.dustProg, ['uVP', 'uEye', 'uTime', 'uPx', 'uFlashPos', 'uFlashDir', 'uFlashCone', 'uFlashOn']);
    this._quadPrograms();
    this.vaoEmpty = gl.createVertexArray();
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    this.configure(resolve(opts.settings || defaultSettings()));
  }

  _quadPrograms() {
    const gl = this.gl, hdr = this.hdr; this.quad = { bright: prog(gl, QVS, BRIGHT(hdr)), blur: this.quad ? this.quad.blur : prog(gl, QVS, BLUR), comp: prog(gl, QVS, COMPOSITE(hdr)) };
    this.uq = { bright: U(gl, this.quad.bright, ['uScene']), blur: U(gl, this.quad.blur, ['uTex', 'uDir']), comp: U(gl, this.quad.comp, ['uScene', 'uBloom', 'uTime', 'uGrain', 'uChroma', 'uGhostFx', 'uBloomAmt', 'uAA', 'uTexel']) };
  }
  // Apply resolved quality parameters (see quality.js). Safe to call at any time.
  configure(cfg) {
    const gl = this.gl, old = this.cfg; this.cfg = cfg;
    if (!old || old.post !== cfg.post || old.bloomDiv !== cfg.bloomDiv || old.scale !== cfg.scale) this._postTargets(true);      // may switch HDR off if float targets are unsupported
    const hdr = this.hdr && cfg.post, key = `${cfg.shadowSize}|${cfg.pcf}|${cfg.roomShadow}|${cfg.bump > 0}|${cfg.spec}|${hdr}`;
    if (!this.programs.has(key)) { const p = prog(gl, VS, fsSource({ shadowSize: cfg.shadowSize, pcf: cfg.pcf, roomSize: cfg.roomShadow, bump: cfg.bump > 0, spec: cfg.spec, hdr })); this.programs.set(key, { p, u: U(gl, p, MAIN_UNIFORMS) }); }
    this.main = this.programs.get(key); this._hdrUsed = hdr;
    if (!old || old.shadowSize !== cfg.shadowSize) this._shadowMap(cfg.shadowSize);
    if (!old || old.roomShadow !== cfg.roomShadow) this._roomShadowMap(cfg.roomShadow);
    this.postActive = cfg.post;
  }
  _roomShadowMap(S) {
    const gl = this.gl; if (this.roomTex) { gl.deleteTexture(this.roomTex); gl.deleteFramebuffer(this.roomFbo); this.roomTex = this.roomFbo = null; }
    this.roomFrame = 0; this.roomSize = S; if (!S) return;
    const t = this.roomTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.roomFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.roomFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.report.warnings.push('room shadow framebuffer incomplete: room shadows disabled'); this.roomTex = null; this.cfg.roomShadow = 0; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  _shadowMap(S) {
    const gl = this.gl; if (this.shadowTex) { gl.deleteTexture(this.shadowTex); gl.deleteFramebuffer(this.fbo); }
    this.shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Shadow framebuffer incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  _target(w, h, depth) {
    const gl = this.gl, tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null; if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); this._free({ tex, fbo, rb }); return null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { tex, fbo, rb, w, h };
  }
  _free(t) { if (!t) return; const gl = this.gl; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); if (t.rb) gl.deleteRenderbuffer(t.rb); }
  _postTargets(force) {
    const c = this.canvas, w = c.width, h = c.height, p = this.post;
    if (!force && p && p.w === w && p.h === h) return;
    if (p) { this._free(p.scene); this._free(p.a); this._free(p.b); this.post = null; }
    if (!this.cfg.post || w < 4) return;
    const bw = Math.max(2, w / this.cfg.bloomDiv | 0), bh = Math.max(2, h / this.cfg.bloomDiv | 0);
    const make = () => { const scene = this._target(w, h, true), a = this._target(bw, bh, false), b = this._target(bw, bh, false); return scene && a && b ? { w, h, scene, a, b } : null; };
    let post = make();
    if (!post && this.hdr) {                                      // GPU refuses float render targets: fall back to the 8-bit pipeline (tonemapping inside the scene shader)
      this.hdr = false; this.report.warnings.push('HDR render target not supported: using 8-bit pipeline'); this._quadPrograms(); post = make();
    }
    if (!post) { this.report.warnings.push('post target incomplete: effects disabled'); this.cfg.post = false; }
    this.post = post; this.postActive = this.cfg.post;
  }
  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2) * (this.scaleOverride || this.cfg.scale);
    const w = Math.max(2, Math.floor(c.clientWidth * dpr)), h = Math.max(2, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this._postTargets(false); if ((this.hdr && this.cfg.post) !== this._hdrUsed) this.configure(this.cfg); }
  }

  drawScene(planes, withMaterial, draw, count, eye) {
    const gl = this.gl, st = this.stats, model = withMaterial ? this.main.u.uModel : this.ud.uModel, far2 = this.cfg.far * this.cfg.far;
    gl.uniformMatrix4fv(model, false, this.ident);
    for (const b of this.chunks) {
      if (count) st.chunks++;
      if (eye) { const dx = Math.max(b.min[0] - eye[0], 0, eye[0] - b.max[0]), dz = Math.max(b.min[2] - eye[2], 0, eye[2] - b.max[2]); if (dx * dx + dz * dz > far2) { if (count) st.culledChunks++; continue; } }
      if (!aabbVisible(planes, b.min, b.max)) { if (count) st.culledChunks++; continue; }
      if (withMaterial) { gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1f(this.main.u.uEmit, 1); }
      gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); if (count) { st.draws++; st.tris += b.count / 3; }
    }
    for (const d of draw) {
      if (count) st.dyn++;
      if (!sphereVisible(planes, d.c, d.r)) { if (count) st.culledDyn++; continue; }
      gl.uniformMatrix4fv(model, false, d.model);
      if (withMaterial) gl.uniform1f(this.main.u.uGlow, d.glow || 0);
      for (const b of this.dyn.get(d.id) || []) {
        if (withMaterial) { gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1f(this.main.u.uEmit, d.emit === undefined ? 1 : d.emit); }
        gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); if (count) { st.draws++; st.tris += b.count / 3; }
      }
    }
    if (withMaterial) { gl.uniform1f(this.main.u.uGlow, 0); gl.uniform1f(this.main.u.uEmit, 1); }
  }

  // view: { eye, yaw, pitch, flashlightOn, lights, draw, ghost:{model,c,r,alpha,tint}|null, fx:{ghost} }
  render(view, t) {
    const cpu0 = performance.now(), gl = this.gl, lv = this.level, cfg = this.cfg, S = cfg.shadowSize, draw = view.draw || [], st = this.stats;
    this.resize(); st.draws = st.chunks = st.culledChunks = st.dyn = st.culledDyn = st.passes = st.tris = 0;
    const { eye, yaw, pitch } = view;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const f = [-sy * cp, sp, -cy * cp], r = [cy, 0, -sy], up = [sy * sp, cp, cy * sp];
    const fp = [eye[0] + r[0] * 0.18 - up[0] * 0.16 + f[0] * 0.12, eye[1] + r[1] * 0.18 - up[1] * 0.16 + f[1] * 0.12, eye[2] + r[2] * 0.18 - up[2] * 0.16 + f[2] * 0.12];
    mat4.perspective(this.proj, FOV, this.canvas.width / this.canvas.height, 0.05, cfg.far);
    mat4.lookAt(this.view, eye[0], eye[1], eye[2], eye[0] + f[0], eye[1] + f[1], eye[2] + f[2], 0, 1, 0);
    mat4.multiply(this.vp, this.proj, this.view);
    const camPlanes = extractPlanes(this.vp);
    const lights = [...(view.lights || [])].map(l => ({ l, d: (l.pos[0] - eye[0]) ** 2 + (l.pos[1] - eye[1]) ** 2 + (l.pos[2] - eye[2]) ** 2 }))
      .sort((a, b) => a.d - b.d).slice(0, Math.min(MAXL, cfg.maxLights));

    // Ceiling lamp of the room the player stands in casts furniture shadows (downward 125-degree shadow map, melts away at its border).
    let roomIdx = -1;
    if (cfg.roomShadow > 0 && this.roomTex) {
      roomIdx = lights.findIndex(({ l }) => l.pos[1] >= 1.9 && l.box && eye[0] >= l.box[0] && eye[0] <= l.box[2] && eye[2] >= l.box[1] && eye[2] <= l.box[3]);
      if (roomIdx >= 0) {
        const l = lights[roomIdx].l, changed = this.roomLightId !== l.id; this.roomLightId = l.id;
        if (changed || this.roomFrame++ % cfg.roomSkip === 0) {                  // mobile: refreshed every 2nd frame
          mat4.perspective(this.rlp, ROOM_FOV, 1, 0.12, Math.max(4, l.radius));
          mat4.lookAt(this.rlv, l.pos[0], l.pos[1], l.pos[2], l.pos[0], l.pos[1] - 1, l.pos[2], 0, 0, 1);
          mat4.multiply(this.rlvp, this.rlp, this.rlv);
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.roomFbo); gl.viewport(0, 0, cfg.roomShadow, cfg.roomShadow); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.depth);
          gl.uniformMatrix4fv(this.ud.uLightVP, false, this.rlvp); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.5, 5);
          this.drawScene(extractPlanes(this.rlvp), false, draw.filter(d => d.id !== l.id), false, null);       // the lamp's own shade/bulb must not block its light
          gl.disable(gl.POLYGON_OFFSET_FILL); st.passes++; this.roomShadowDrawn = (this.roomShadowDrawn || 0) + 1;
        }
      } else this.roomLightId = null;
    }

    if (view.flashlightOn) {
      mat4.perspective(this.lproj, 62 * Math.PI / 180, 1, 0.1, 25);
      mat4.lookAt(this.lview, fp[0], fp[1], fp[2], fp[0] + f[0], fp[1] + f[1], fp[2] + f[2], up[0], up[1], up[2]);
      mat4.multiply(this.lvp, this.lproj, this.lview);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, S, S); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.depth);
      gl.uniformMatrix4fv(this.ud.uLightVP, false, this.lvp); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      this.drawScene(extractPlanes(this.lvp), false, draw, false, null);
      gl.disable(gl.POLYGON_OFFSET_FILL); st.passes++;
    }

    const post = cfg.post && this.post; gl.bindFramebuffer(gl.FRAMEBUFFER, post ? post.scene.fbo : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(lv.fog.color[0], lv.fog.color[1], lv.fog.color[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main.p); const u = this.main.u;
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniformMatrix4fv(u.uLightVP, false, this.lvp); gl.uniformMatrix4fv(u.uLightVP2, false, this.rlvp); gl.uniform1i(u.uRoomLight, roomIdx); gl.uniform1f(u.uFlashRange, cfg.flashRange);
    gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uAmbient, lv.ambient); gl.uniform3fv(u.uFogColor, lv.fog.color); gl.uniform1f(u.uFogDensity, lv.fog.density);
    gl.uniform1f(u.uBump, cfg.bump); gl.uniform1f(u.uFar, cfg.far); gl.uniform1f(u.uGhost, 0);
    lights.forEach(({ l }, i) => {                         // flicker is purely visual: strobe shaped by wall-clock time, triggered by sim state
      const k = lightFactor(l, t);
      this.lightPos.set([l.pos[0], l.pos[1], l.pos[2], l.radius], i * 4); this.lightCol.set([l.color[0] * k, l.color[1] * k, l.color[2] * k], i * 3); this.lightBox.set(l.box || FAR_BOX, i * 4);
    });
    gl.uniform1i(u.uNumLights, lights.length); gl.uniform4fv(u.uLightPos, this.lightPos); gl.uniform3fv(u.uLightCol, this.lightCol); gl.uniform4fv(u.uLightBox, this.lightBox);
    gl.uniform1f(u.uFlashOn, view.flashlightOn ? 1 : 0); gl.uniform3fv(u.uFlashPos, fp); gl.uniform3fv(u.uFlashDir, f); gl.uniform3fv(u.uFlashCol, [2.4, 2.3, 2.0]);
    const cone = [Math.cos(cfg.flashOuter * Math.PI / 180), Math.cos(cfg.flashInner * Math.PI / 180)]; gl.uniform2f(u.uFlashCone, cone[0], cone[1]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.roomTex || this.shadowTex); gl.uniform1i(u.uShadow2, 2); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uTex, 0);
    this.drawScene(camPlanes, true, draw, true, eye); st.passes++;

    const gh = view.ghost;                                 // translucent ghost, drawn after opaque geometry without depth writes
    if (gh && sphereVisible(camPlanes, gh.c, gh.r)) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(u.uGhost, gh.alpha); gl.uniform3fv(u.uGhostTint, gh.tint); gl.uniformMatrix4fv(u.uModel, false, gh.model);
      for (const b of this.dyn.get('ghost') || []) { gl.bindVertexArray(b.vao); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0); st.draws++; st.tris += b.count / 3; }
      gl.uniform1f(u.uGhost, 0); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (cfg.dust > 0) {                                    // floating dust, brightest inside the flashlight cone
      gl.useProgram(this.dustProg); const x = this.ux; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.uniformMatrix4fv(x.uVP, false, this.vp); gl.uniform3fv(x.uEye, eye); gl.uniform1f(x.uTime, t); gl.uniform1f(x.uPx, 5 * this.canvas.height / 400 * 0.5);
      gl.uniform3fv(x.uFlashPos, fp); gl.uniform3fv(x.uFlashDir, f); gl.uniform2f(x.uFlashCone, cone[0], cone[1]); gl.uniform1f(x.uFlashOn, view.flashlightOn ? 1 : 0);
      gl.bindVertexArray(this.vaoEmpty); gl.drawArrays(gl.POINTS, 0, cfg.dust); gl.depthMask(true); gl.disable(gl.BLEND); st.passes++;
    }
    if (post) this._postPass(post, t, view.fx ? view.fx.ghost : 0);
    this.frames++; this.cpuMs += (performance.now() - cpu0 - this.cpuMs) * 0.05;
  }

  _postPass(p, t, ghostFx) {
    const gl = this.gl, q = this.quad, uq = this.uq, cfg = this.cfg;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.vaoEmpty); gl.activeTexture(gl.TEXTURE0);
    const pass = (target, program, bind) => { gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null); gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height); gl.useProgram(program); bind(); gl.drawArrays(gl.TRIANGLES, 0, 3); this.stats.passes++; };
    pass(p.a, q.bright, () => { gl.bindTexture(gl.TEXTURE_2D, p.scene.tex); gl.uniform1i(uq.bright.uScene, 0); });
    pass(p.b, q.blur, () => { gl.bindTexture(gl.TEXTURE_2D, p.a.tex); gl.uniform1i(uq.blur.uTex, 0); gl.uniform2f(uq.blur.uDir, 1 / p.a.w, 0); });
    pass(p.a, q.blur, () => { gl.bindTexture(gl.TEXTURE_2D, p.b.tex); gl.uniform1i(uq.blur.uTex, 0); gl.uniform2f(uq.blur.uDir, 0, 1 / p.a.h); });
    pass(null, q.comp, () => {
      gl.bindTexture(gl.TEXTURE_2D, p.scene.tex); gl.uniform1i(uq.comp.uScene, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, p.a.tex); gl.uniform1i(uq.comp.uBloom, 1); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(uq.comp.uTime, t); gl.uniform1f(uq.comp.uGrain, cfg.grain ? 1 : 0.4); gl.uniform1f(uq.comp.uChroma, cfg.chroma ? 1 : 0); gl.uniform1f(uq.comp.uGhostFx, ghostFx || 0); gl.uniform1f(uq.comp.uBloomAmt, cfg.bloomDiv === 2 ? 0.7 : 0.5); gl.uniform1f(uq.comp.uAA, cfg.aa ? 1 : 0); gl.uniform2f(uq.comp.uTexel, 1 / this.canvas.width, 1 / this.canvas.height);
    });
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }
}
