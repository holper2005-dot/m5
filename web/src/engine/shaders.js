// M5 shaders: lit-surface program (lights, shadows, materials), bloom/composite (HDR, filmic tonemap, FXAA).
// Lighting model (per pixel, all in linear space):
//  - room lamps: inverse-square falloff with a smooth radius window (no hard edge), wrapped diffuse (soft terminator), glossy Blinn-Phong with
//    Fresnel, a soft room-boundary weight (no knife edge at doors) and a weak non-directional "bounce" term so light spreads naturally;
//  - one ceiling lamp (the one of the player's room) casts furniture shadows from a downward shadow map (soft edges, fades out at the border);
//  - flashlight: real spot (smooth cone, inverse-square, shadow map), plus a faint wide halo so the surroundings of the beam are not black.
export const MAXL = 4;

export const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in vec3 aTint; layout(location=4) in float aSpec; layout(location=5) in float aEmit;
uniform mat4 uVP; uniform mat4 uLightVP; uniform mat4 uLightVP2; uniform mat4 uModel;
out vec3 vPos; out vec3 vNor; out vec2 vUv; out vec4 vLc; out vec4 vLc2; out vec3 vTint; out float vSpec; out float vEmit;
void main(){ vTint=aTint; vSpec=aSpec; vEmit=aEmit; vec4 w=uModel*vec4(aPos,1.0); vPos=w.xyz; vNor=mat3(uModel)*aNor; vUv=aUv; vLc=uLightVP*w; vLc2=uLightVP2*w; gl_Position=uVP*w; }`;

// PCF taps for a shadow sampler. pcf: 1 = hardware bilinear only, 4, 8 taps. size = shadow map resolution.
const pcfCode = (smp, size, pcf, uv, z) => {
  const t = `(1.0/${size}.0)`;
  const tap = (ox, oy) => `texture(${smp}, vec3(${uv}+vec2(${ox},${oy})*${t}, ${z}))`;
  if (pcf === 1) return `texture(${smp}, vec3(${uv}, ${z}))`;
  if (pcf === 4) return `0.25*(${tap('-.8', '-.8')}+${tap('.8', '-.8')}+${tap('-.8', '.8')}+${tap('.8', '.8')})`;
  return `0.125*(${[[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3], [-.45, -.45], [.45, -.45], [-.45, .45], [.45, .45]].map(([x, y]) => tap(x.toFixed(2), y.toFixed(2))).join('+')})`;
};

// shadowSize/pcf: flashlight map; roomSize: ceiling-lamp map (0 = no room shadows); bump: texture-height normal perturbation; spec: glossy highlights; hdr: output linear HDR (composite tonemaps)
export const fsSource = ({ shadowSize, pcf, roomSize, bump, spec, hdr }) => `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in vec4 vLc; in vec4 vLc2; in vec3 vTint; in float vSpec; in float vEmit; out vec4 o;
#define MAXL ${MAXL}
uniform sampler2D uTex; uniform sampler2DShadow uShadow; uniform sampler2DShadow uShadow2;
uniform vec3 uEye, uAmbient, uFogColor; uniform float uFogDensity, uEmit, uGlow, uBump, uFar, uGhost; uniform vec3 uGhostTint;
uniform int uNumLights; uniform int uRoomLight; uniform vec4 uLightPos[MAXL]; uniform vec3 uLightCol[MAXL]; uniform vec4 uLightBox[MAXL];
uniform float uFlashOn, uFlashRange; uniform vec3 uFlashPos, uFlashDir, uFlashCol; uniform vec2 uFlashCone;
const float PI = 3.14159265;
float window(float d, float R){ float x = clamp(d/R, 0.0, 1.0); x = 1.0 - x*x*x*x; return x*x; }       // smooth radius cut-off (reaches 0 with zero slope)
void main(){
  vec3 N = normalize(vNor);
  vec4 tx = texture(uTex, vUv);
  vec3 V = uEye - vPos; float dist = length(V); V /= dist;
  ${bump ? `{ float h = dot(textureLod(uTex, vUv, 1.5).rgb, vec3(.3,.59,.11)); vec3 dpx = dFdx(vPos), dpy = dFdy(vPos); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx*r1 + dhy*r2); N = normalize(abs(det)*N - uBump*0.28/(1.0+dist*0.5)*grad); }` : ''}
  vec3 albedo = pow(tx.rgb, vec3(2.2)) * vTint;
  float gloss = clamp(vSpec/16.0, 0.0, 1.0), shin = mix(12.0, 96.0, gloss), norm = (shin + 8.0) / (8.0*PI);
  vec3 specCol = mix(vec3(1.0), albedo/max(max(albedo.r, max(albedo.g, albedo.b)), 0.02), 0.6*gloss);          // metals tint their highlights
  float f0 = mix(0.025, 0.12, gloss);
  float up = N.y*0.5 + 0.5;
  float ao = mix(0.55, 1.0, smoothstep(0.0, 0.45, vPos.y)) * mix(0.75, 1.0, smoothstep(0.0, 0.35, 2.6 - vPos.y));
  ao = mix(1.0, ao, 1.0 - abs(N.y));                        // darker near floor / ceiling on walls and furniture sides
  float lao = mix(1.0, ao, 0.6), corner = 1.0;
  vec3 direct = vec3(0.0), indirect = vec3(0.0);
  for(int i=0;i<MAXL;i++){
    if(i>=uNumLights) break;
    vec4 bx = uLightBox[i]; vec3 lc = uLightCol[i]; float R = uLightPos[i].w;
    vec3 L = uLightPos[i].xyz - vPos; float d = length(L); L /= d;
    float outside = max(max(max(bx.x - vPos.x, vPos.x - bx.z), max(bx.y - vPos.z, vPos.z - bx.w)), 0.0);
    float inRoom = 1.0 - smoothstep(0.0, 0.4, outside);        // soft room boundary instead of a hard cut
    float wd = min(min(vPos.x - bx.x, bx.z - vPos.x), min(vPos.z - bx.y, bx.w - vPos.z));
    if(outside <= 0.0) corner = min(corner, mix(0.62, 1.0, smoothstep(0.0, 0.7, wd)));      // room corners and wall edges: contact darkening
    // ambient bounce: light that has bounced off the walls (not directional, reaches through doorways, softens every transition)
    indirect += albedo * lc * 0.075 * window(d, R*1.25) / (1.0 + 0.4*d*d) * (0.6 + 0.4*up) * mix(0.3, 1.0, inRoom);
    if(inRoom <= 0.0) continue;
    float att = 2.4 * window(d, R) / (1.0 + 0.7*d*d);
    float ndl = max((dot(N,L) + 0.22) / 1.22, 0.0);               // wrapped diffuse: soft terminator on cloth, plaster and skin-like surfaces
    float sp = 0.0;
    ${spec ? 'float nh = max(dot(N, normalize(L+V)), 0.0); float fr = f0 + (1.0-f0)*pow(1.0 - max(dot(normalize(L+V), V), 0.0), 5.0); sp = pow(nh, shin) * norm * fr * step(0.0, dot(N,L)) * 0.9;' : ''}
    float sh = 1.0;
    ${roomSize > 0 ? `if(i == uRoomLight && vLc2.w > 0.0){
      vec3 s = vLc2.xyz / vLc2.w * 0.5 + 0.5;
      float fade = 1.0 - smoothstep(0.72, 0.98, max(abs(s.x*2.0-1.0), abs(s.y*2.0-1.0)));      // shadow melts away toward the frustum border (no visible edge)
      if(fade > 0.0 && s.z < 1.0){ float z = s.z - 0.0012; vec2 u2 = s.xy; float v = ${pcfCode('uShadow2', roomSize, pcf, 'u2', 'z')}; sh = mix(1.0, mix(0.12, 1.0, v), fade); }
    }` : ''}
    direct += (albedo*ndl + sp*specCol) * lc * att * inRoom * sh * lao;
  }
  vec3 amb = mix(uAmbient*0.6, uAmbient*1.25, up);                 // sky/ground-ish hemisphere ambient
  vec3 col = albedo * amb * ao * corner + direct * mix(1.0, corner, 0.5) + indirect * ao * corner;
  if(uFlashOn > 0.5){
    vec3 L = uFlashPos - vPos; float d = length(L); L /= d;
    float cs = dot(-L, uFlashDir);
    float cone = smoothstep(uFlashCone.x, uFlashCone.y, cs);
    float halo = smoothstep(uFlashCone.x - 0.18, uFlashCone.x, cs) * 0.07;           // faint wide spill around the beam
    float att = 1.1 * window(d, uFlashRange) / (1.0 + 0.22*d*d);
    float ndl = max((dot(N,L) + 0.12) / 1.12, 0.0);
    float sp = 0.0;
    ${spec ? 'float nh = max(dot(N, normalize(L+V)), 0.0); float fr = f0 + (1.0-f0)*pow(1.0 - max(dot(normalize(L+V), V), 0.0), 5.0); sp = pow(nh, shin) * norm * fr * step(0.0, dot(N,L));' : ''}
    float sh = 1.0;
    if(vLc.w > 0.0){
      vec3 s = vLc.xyz / vLc.w * 0.5 + 0.5;
      if(s.x>0.0 && s.x<1.0 && s.y>0.0 && s.y<1.0){ float z = s.z - 0.0008; vec2 u1 = s.xy; sh = ${pcfCode('uShadow', shadowSize, pcf, 'u1', 'z')}; }
    }
    float edge = smoothstep(0.0, 0.14, 1.0 - 2.0*length(vLc.xy/vLc.w));            // soft beam rim
    float beam = (cone * mix(0.55, 1.0, edge) + halo);
    col += (albedo*ndl + sp*specCol) * uFlashCol * att * beam * mix(1.0, sh, step(0.001, cone)) * lao;
  }
  col += (albedo*0.6 + vec3(0.06,0.055,0.04)) * uGlow;       // focus highlight
  col += albedo * vEmit * uEmit * 2.4;                       // glowing bulbs and lamp shades (HDR: they bloom for real)
  float fog = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
  fog = max(fog, smoothstep(uFar*0.7, uFar, dist));
  col = mix(col, uFogColor, fog);
  ${hdr ? 'vec3 outc = col;' : 'col *= 1.3; col = col/(1.0+col); vec3 outc = pow(col, vec3(1.0/2.2));'}
  float alpha = 1.0;
  if(uGhost > 0.0){                                          // translucent apparition: fresnel rim + flicker
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0);
    outc = uGhostTint * (0.25 + rim*1.1) * (0.85 + 0.15*sin(vPos.y*18.0 + uGhost*40.0));
    ${hdr ? 'outc = pow(outc, vec3(2.2));' : ''}
    alpha = uGhost * (0.42 + rim*0.58);
  }
  o = vec4(outc, alpha);
}`;

export const DVS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uLightVP; uniform mat4 uModel;
void main(){ gl_Position = uLightVP*uModel*vec4(aPos,1.0); }`;
export const DFS = `#version 300 es
precision mediump float; void main(){}`;

export const QVS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
// bloom source: only what is really brighter than white (HDR) or, in LDR mode, the old luminance threshold
export const BRIGHT = hdr => `#version 300 es
precision mediump float; in vec2 vUv; out vec4 o; uniform sampler2D uScene;
void main(){ vec3 c = texture(uScene, vUv).rgb; float l = dot(c, vec3(.3,.59,.11)); o = vec4(c*${hdr ? 'smoothstep(0.9, 2.4, l)' : 'smoothstep(0.55, 0.85, l)'}, 1.0); }`;
export const BLUR = `#version 300 es
precision mediump float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uDir;
void main(){ o = vec4(texture(uTex, vUv).rgb*0.227 + (texture(uTex, vUv+uDir*1.38).rgb + texture(uTex, vUv-uDir*1.38).rgb)*0.316 + (texture(uTex, vUv+uDir*3.23).rgb + texture(uTex, vUv-uDir*3.23).rgb)*0.07, 1.0); }`;

// composite: tonemap (HDR) + FXAA-lite + chromatic aberration + ghost tint + vignette + grain
export const COMPOSITE = hdr => `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uScene, uBloom; uniform float uTime, uGrain, uChroma, uGhostFx, uBloomAmt, uAA; uniform vec2 uTexel;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 tone(vec3 c){ ${hdr ? 'c *= 1.15; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2));' : 'return c;'} }
vec3 S(vec2 uv){ return tone(texture(uScene, uv).rgb); }
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 fxaa(vec2 uv){                                         // edge-directed blur only where there is a visible luminance edge (cheap FXAA)
  vec3 m = S(uv), nw = S(uv + vec2(-1.0,-1.0)*uTexel), ne = S(uv + vec2(1.0,-1.0)*uTexel), sw = S(uv + vec2(-1.0,1.0)*uTexel), se = S(uv + vec2(1.0,1.0)*uTexel);
  float lM = lum(m), lNW = lum(nw), lNE = lum(ne), lSW = lum(sw), lSE = lum(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if(lMax - lMin < max(0.03, lMax*0.12)) return m;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((lNW + lNE + lSW + lSE)*0.03125, 0.0078));
  dir = clamp(dir*rcp, -6.0, 6.0) * uTexel;
  vec3 a = 0.5*(S(uv + dir*(1.0/3.0-0.5)) + S(uv + dir*(2.0/3.0-0.5)));
  vec3 b = a*0.5 + 0.25*(S(uv + dir*-0.5) + S(uv + dir*0.5));
  float lb = lum(b); return (lb < lMin || lb > lMax) ? a : b;
}
void main(){
  vec2 d = vUv - 0.5; float ca = (uChroma*0.0012 + uGhostFx*0.006) * dot(d,d)*4.0 + uGhostFx*0.002;
  vec3 c = uAA > 0.5 ? fxaa(vUv) : S(vUv);
  if(ca > 0.00001) c = vec3(S(vUv + d*ca).r, c.g, S(vUv - d*ca).b);
  c += tone(texture(uBloom, vUv).rgb) * uBloomAmt;
  c = mix(c, vec3(dot(c, vec3(.3,.59,.11))) * vec3(0.9,0.95,1.1), uGhostFx*0.45);
  c *= 1.0 - smoothstep(0.35, 0.95, length(d*vec2(1.25,1.0))) * 0.6;
  c += (hash(gl_FragCoord.xy + uTime*61.0) - 0.5) * (0.014*uGrain + 0.08*uGhostFx);
  o = vec4(c, 1.0);
}`;
