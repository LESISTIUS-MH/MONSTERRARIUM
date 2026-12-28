/* A stream that really runs over the ground: shallow water on a grid of 1.5 cm, solved while you look.
   The bed (window.BED.<tank>, made by build/scenes/<tank>.py) is the height of everything solid, rocks too. Water comes in where the fall lands, fills the basins, spills over the lowest place of each rim,
   speeds up under gravity, is braked by the bed, parts around stones and around animals that stand in it, and ends in the large pool.
   Stream(T, api, { bed (with src: [[x, y, radius, m3/s], ...]), foam, colour, pace, falls, run: speed of the river along the glass }) -> { step(dt, t), stats() } */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = 9;
window.Stream = (T, api, o) => {
  const B = o.bed, nx = B.nx, ny = B.ny, d = B.d, n = nx * ny, raw = Uint8Array.from(atob(B.h), c => c.charCodeAt(0)), u16 = new Uint16Array(raw.buffer), pace = o.pace || 1, WL = api.pool ? api.pool[0] : -9;
  const bed = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n), u = new Float32Array(n), v = new Float32Array(n), qx = new Float32Array(n), qy = new Float32Array(n), k = new Float32Array(n), src = B.src.map(() => []), sea = new Uint8Array(n);   // u: through the right side of a cell, v: through its far side (y runs away from the glass)
  for (let i = 0; i < n; i++) z[i] = bed[i] = u16[i] / 65535 * 4;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i, x = B.x0 + i * d, y = B.y0 + j * d; B.src.forEach((q, e) => { if (Math.hypot(x - q[0], y - q[1]) < q[2]) src[e].push(c); }); if (bed[c] < WL && y < api.pool[3] + .02) sea[c] = 1; }
  src.forEach((l, e) => { const lo = Math.min(...l.map(c => bed[c])); src[e] = l.filter(c => bed[c] < lo + .10); });      // the water comes in on the ground, not on the rock beside it
  let lost = 0, wet = 0, act = Int32Array.from({ length: n }, (_, c) => c);      // act: the cells where water can come
  function solve(dt, Q) {
    src.forEach((l, e) => { const add = Q * B.src[e][3] * dt / (Math.max(1, l.length) * d * d); for (const c of l) h[c] += add; });
    for (let c = 0; c < n; c++) if (sea[c]) h[c] = WL - bed[c];
    const g = G * dt / d, cf = o.rough || .13, top = d / dt * .45;
    for (let y = 0; y < act.length; y++) {
      const c = act[y], i = c % nx, j = c / nx | 0, a = h[c], e = z[c] + a;
      if (i < nx - 1) { const b = h[c + 1]; if (a > 1e-5 || b > 1e-5) { const f = z[c + 1] + b, hf = Math.max(e, f) - Math.max(z[c], z[c + 1]); if (hf > 1e-5) { let w = u[c] - g * (f - e); w /= 1 + dt * cf * Math.abs(w) / Math.max(hf, .002); u[c] = clamp(w, -top, top); qx[c] = u[c] * Math.min(hf, u[c] > 0 ? a : b); } else u[c] = qx[c] = 0; } else u[c] = qx[c] = 0; }
      if (j < ny - 1) { const b = h[c + nx]; if (a > 1e-5 || b > 1e-5) { const f = z[c + nx] + b, hf = Math.max(e, f) - Math.max(z[c], z[c + nx]); if (hf > 1e-5) { let w = v[c] - g * (f - e); w /= 1 + dt * cf * Math.abs(w) / Math.max(hf, .002); v[c] = clamp(w, -top, top); qy[c] = v[c] * Math.min(hf, v[c] > 0 ? a : b); } else v[c] = qy[c] = 0; } else v[c] = qy[c] = 0; } }
    // no cell gives more than it has
    const r = dt / d; for (let y = 0; y < act.length; y++) { const c = act[y], i = c % nx, j = c / nx | 0, out = Math.max(0, qx[c]) + Math.max(0, qy[c]) + (i ? Math.max(0, -qx[c - 1]) : 0) + (j ? Math.max(0, -qy[c - nx]) : 0); k[c] = out * r > h[c] ? h[c] / (out * r) : 1; }
    for (let y = 0; y < act.length; y++) { const c = act[y], i = c % nx, j = c / nx | 0; if (i < nx - 1 && qx[c]) { const f = qx[c] * (qx[c] > 0 ? k[c] : k[c + 1]) * r; h[c] -= f; h[c + 1] += f; } if (j < ny - 1 && qy[c]) { const f = qy[c] * (qy[c] > 0 ? k[c] : k[c + nx]) * r; h[c] -= f; h[c + nx] += f; } }
    for (let y = 0; y < act.length; y++) { const c = act[y]; if (!(h[c] > 0)) h[c] = 0; }
    for (let i = 0; i < nx; i++) { for (const c of [i, (ny - 1) * nx + i]) if (!sea[c]) { lost += h[c]; h[c] = 0; } } for (let j = 0; j < ny; j++) for (const c of [j * nx, j * nx + nx - 1]) if (!sea[c]) { lost += h[c]; h[c] = 0; }
  }
  const SUB = .0055, ever = new Uint8Array(n); for (let i = 0; i < 1900; i++) { solve(SUB, i < 900 ? 2.5 : 1); if (i % 60 === 0) for (let c = 0; c < n; c++) if (h[c] > 1e-4) ever[c] = 1; }   // the basins are full when the tank opens
  for (let e = 0; e < 6; e++) { const w = ever.slice(); for (let c = nx; c < n - nx; c++) if (w[c] || w[c - 1] || w[c + 1] || w[c - nx] || w[c + nx]) ever[c] = 1; } act = act.filter(c => ever[c]);
  // ---- what is drawn: a sheet on the water, one point per cell
  const px = new Float32Array(n * 4), tx = new T.DataTexture(px, nx, ny, T.RGBAFormat, T.FloatType); tx.minFilter = tx.magFilter = T.NearestFilter; const vy = new Float32Array(n), pz = new Float32Array(n).fill(0);
  const P = [], U = [], I = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { P.push(B.x0 + i * d, 0, -(B.y0 + j * d)); U.push(i, j); if (i < nx - 1 && j < ny - 1 && (ever[j * nx + i] || ever[j * nx + i + 1] || ever[(j + 1) * nx + i])) { const c = j * nx + i; I.push(c, c + 1, c + nx, c + 1, c + nx + 1, c + nx); } }
  const g = new T.BufferGeometry; g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12, uniforms: { s: { value: tx }, a: { value: o.foam }, t: { value: 0 }, l: { value: 1 }, k: { value: new T.Color(...(o.colour || [.84, .94, .95])) }, w: { value: WL } },
    vertexShader: `uniform highp sampler2D s;varying vec4 q;varying vec3 p;varying vec3 nn;void main(){ivec2 c=ivec2(uv);q=texelFetch(s,c,0);ivec2 m=textureSize(s,0)-1;
 float r=texelFetch(s,min(c+ivec2(1,0),m),0).r,f=texelFetch(s,min(c+ivec2(0,1),m),0).r,l=texelFetch(s,max(c-ivec2(1,0),ivec2(0)),0).r,b=texelFetch(s,max(c-ivec2(0,1),ivec2(0)),0).r;
 nn=normalize(vec3(l-r,${(2 * d).toFixed(4)},f-b));p=vec3(position.x,q.r,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(p+vec3(0.,.003,.004),1.);}`,
    fragmentShader: `uniform sampler2D a;uniform float t,l,w;uniform vec3 k;varying vec4 q;varying vec3 p;varying vec3 nn;
float F(vec2 x,float st){return mix(texture2D(a,x*vec2(2.6,2.4)).r*.6+texture2D(a,x*vec2(5.3,4.7)+.37).r*.5,texture2D(a,x*vec2(6.4,1.15)).r*.55+texture2D(a,x*vec2(13.,2.3)+.21).r*.55,st);}
void main(){if(q.g<.0012||p.y<w+.002)discard;vec2 V=q.ba;float sp=length(V),st=smoothstep(.35,1.1,sp),st2=1.-clamp(nn.y,0.,1.);
 vec2 x=vec2(p.x,p.z-p.y);                                     // along the ground, also where that is steep
 const float P=.34;float f=fract(t/P),e=fract(t/P+.5),b=abs(f*2.-1.);float A=mix(F(x-V*f*P+floor(t/P)*vec2(.37,.61),st),F(x-V*e*P+floor(t/P+.5)*vec2(.53,.29)+.5,st),b);      // the foam goes exactly as fast as the water under it
 float edge=smoothstep(.0012,.006,q.g),wh=clamp(smoothstep(.55,1.55,sp)*.62+smoothstep(.12,.55,st2)*.55,0.,1.);
 float fo=smoothstep(.66-.30*wh,1.10-.20*wh,A)*wh;float gl=pow(clamp(dot(normalize(nn+vec3((A-.5)*.5,0.,(A-.5)*.3)),normalize(vec3(-.25,.75,.6))),0.,1.),24.);
 float dp=1.-exp(-q.g*26.);float al=clamp(.10+.52*dp+.80*fo+.40*gl,0.,.93)*edge;vec3 c=mix(mix(vec3(.30,.40,.38),vec3(.10,.19,.18),dp),k*1.12,clamp(fo*1.15+gl*.6,0.,1.))*mix(vec3(.17,.215,.26),vec3(1.),l);gl_FragColor=vec4(c,al);}` });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -3.2; api.scene.add(mesh);
  let hit = [], look = 0, acc = 0, block = 0;
  function show() {
    wet = 0; for (let y = 0; y < act.length; y++) { const c = act[y], i = c % nx, j = c / nx | 0, H = h[c]; let E = z[c] + H; if (H > .0012) wet++; else if (i && j && i < nx - 1 && j < ny - 1) { let s = 0, m_ = 0; for (const q of [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) if (h[c + q] > .0012) { s += z[c + q] + h[c + q]; m_++; } if (m_) E = s / m_; }   // the sheet goes on level into the bank, it does not climb it
      const f = Math.max(H, .002), U_ = H > 1e-5 ? (qx[c] + (i ? qx[c - 1] : 0)) * .5 / f : 0, V_ = H > 1e-5 ? (qy[c] + (j ? qy[c - nx] : 0)) * .5 / f : 0;
      let ex = 0, ey = 0; if (H > .0012 && i && j && i < nx - 1 && j < ny - 1) { ex = (z[c + 1] + h[c + 1] - z[c - 1] - h[c - 1]) / (2 * d); ey = (z[c + nx] + h[c + nx] - z[c - nx] - h[c - nx]) / (2 * d); }
      const S = -V_ - (U_ * ex + V_ * ey), a = .35;   // how fast it goes along x, and along the ground towards the viewer
      px[c * 4] = E; px[c * 4 + 1] = px[c * 4 + 1] * .5 + H * .5; px[c * 4 + 2] += (clamp(U_, -2, 2) - px[c * 4 + 2]) * a; px[c * 4 + 3] += (clamp(S, -2.6, 2.6) - px[c * 4 + 3]) * a; vy[c] = U_ * ex + V_ * ey; }
    tx.needsUpdate = true;
  }
  // where falling water meets something: it was going down fast and just downstream it no longer is
  function meet() { hit = []; for (let j = 3; j < ny - 3; j++) for (let i = 3; i < nx - 3; i++) { const c = j * nx + i; if (h[c] < .002 || vy[c] > -.35) continue; const U_ = px[c * 4 + 2], V_ = -(px[c * 4 + 3] + vy[c]), l = Math.hypot(U_, V_) || 1, e = Math.round(j + V_ / l * 3) * nx + Math.round(i + U_ / l * 3); if (vy[e] > vy[c] * .45) hit.push([e, -vy[c], U_, V_]); } }
  // animals that stand in it: the water goes around them
  function bodies() {
    z.set(bed); if (!o.falls) return; for (const b of [...(api.beasts || []), ...(api.animals || [])]) { const p = b.pos || b.c || b, x = p.x, y = -p.z; if (!(x > B.x0 - .5 && x < B.x0 + nx * d + .5 && y > B.y0 - .5 && y < B.y0 + ny * d + .5)) continue; const s = o.falls.skin(b); if (!s) continue;
      for (let q = 0; q < s.w.length; q += 3) { const i = Math.round((s.w[q] - B.x0) / d), j = Math.round((-s.w[q + 2] - B.y0) / d); if (i < 2 || j < 2 || i > nx - 3 || j > ny - 3) continue; const c = j * nx + i, up = s.w[q + 1] - bed[c]; if (up > .10 || up < -.05) continue; for (const e of [c, c + 1, c - 1, c + nx, c - nx]) if (!sea[e]) z[e] = bed[e] + .10; } }
  }
  function step(dt, t) {
    m.uniforms.t.value = t * pace % 990; m.uniforms.l.value = api.light ? api.light() : 1; if (river) { river.uniforms.t.value = t % 990; river.uniforms.l.value = m.uniforms.l.value; } acc = Math.min(acc + dt * pace, .06); const rain = api.rain ? api.rain() : 0, q = (1 + .8 * rain) * (1 + .10 * Math.sin(t * 1.7) * Math.sin(t * .63)); while (acc >= SUB) { acc -= SUB; solve(SUB, q); }
    show(); if ((look -= dt) < 0) { look = .3; meet(); } if ((block -= dt) < 0) { block = .12; bodies(); }
    if (hit.length && o.falls && Math.random() < dt * pace * 45) { const [c, w, a, b] = hit[Math.random() * hit.length | 0], i = c % nx, j = c / nx | 0; if (h[c] > .001) o.falls.drop(B.x0 + i * d + rnd(-.01, .01), z[c] + h[c] + .008, -(B.y0 + j * d), a * .35 + rnd(-.25, .25), w * rnd(.25, .75), -b * .35 + rnd(-.1, .25), rnd(.004, .010), 0); if (api.sip && sea[c] && Math.random() < .25) api.sip(B.x0 + i * d, -(B.y0 + j * d), 1.2); }
  }
  // ---- the river along the glass: foam that drifts with the current, slower at the banks
  let river = null; if (o.run && api.pool && !window.Water3D) { const [, x0, x1, y1] = api.pool, a = 150, b = 34, P2 = [], D2 = [], I2 = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const x = clamp(x0 + (x1 - x0) * i / a, -2.499, 2.499), y = clamp(y1 * j / b, .001, 2.99); P2.push(x, WL + .004, -y); D2.push(WL - api.gh(x, -y)); if (i < a && j < b) { const c = j * (a + 1) + i; I2.push(c, c + 1, c + a + 1, c + 1, c + a + 2, c + a + 1); } }
    const g2 = new T.BufferGeometry; g2.setAttribute("position", new T.Float32BufferAttribute(P2, 3)); g2.setAttribute("e", new T.Float32BufferAttribute(D2, 1)); g2.setIndex(I2);
    river = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10, uniforms: { a: { value: o.foam }, t: { value: 0 }, l: { value: 1 }, k: m.uniforms.k, v: { value: o.run } }, vertexShader: "attribute float e;varying float E;varying vec2 p;void main(){E=e;p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform sampler2D a;uniform float t,l,v;uniform vec3 k;varying float E;varying vec2 p;
float S(vec2 q){return texture2D(a,q*vec2(1.1,3.2)).r*.55+texture2D(a,q*vec2(2.7,6.)+.3).r*.5;}
void main(){if(E<.004)discard;float w=v*smoothstep(.0,.30,E);const float P=3.;float f=fract(t/P),e=fract(t/P+.5),b=abs(f*2.-1.);vec2 q=p+.03*vec2(sin(p.y*9.+t*.6),sin(p.x*7.-t*.5));
 float A=mix(S(q-vec2(w*f*P,0.)+floor(t/P)*vec2(.31,.17)),S(q-vec2(w*e*P,0.)+floor(t/P+.5)*vec2(.43,.29)+.5),b),up=smoothstep(.9,-1.4,p.x)*smoothstep(-.35,-1.1,p.y);      // more foam where the water comes in
 float al=(.42*smoothstep(.70-.16*up,1.,A)+.05*smoothstep(.45,.7,A))*smoothstep(.004,.05,E);if(al<.004)discard;gl_FragColor=vec4(k*mix(vec3(.20,.25,.30),vec3(1.),l),al);}` });
    const r2 = new T.Mesh(g2, river); r2.frustumCulled = false; r2.renderOrder = -3.3; api.scene.add(r2); }
  show(); show(); meet();
  return { mesh, step, stats() { let vol = 0, max = 0, far = 0, nan = 0; for (let c = 0; c < n; c++) { if (!(h[c] >= 0)) nan++; if (!sea[c]) vol += h[c] * d * d; max = Math.max(max, Math.abs(u[c]), Math.abs(v[c])); } return { nan, litres: +(vol * 1000).toFixed(2), top: +max.toFixed(2), wet, hits: hit.length, lost: +(lost * d * d * 1000).toFixed(2) }; }, h, z, sea, nx, ny, cells: act.length };
};
})();
