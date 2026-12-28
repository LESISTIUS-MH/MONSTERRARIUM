/* Falling water and falling lava with real gravity, for every tank.
   A fall is a strip along a path. What runs through it is kept in slices of equal falling TIME, so a slice moves on one place per tick and still speeds up, stretches and thins exactly as gravity makes it.
   A body in the stream (skin points of the monster and of the food, also while it is held) takes the slices away where it stands: the gap below it falls on, the water bursts and runs off, and its weight pushes the body.
   Falls(T, api, { list: [{ p: [[x, y, z, half width, (across x, across z)], ...] top to bottom, dir: [x, z] across where a point has none of its own, lava: false, v0 }], foam, cracks, melt, colour }) -> { step(dt, t), list }. Two draw calls. */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LAVA = `
float lh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
float ln(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(lh(i),lh(i+vec2(1,0)),f.x),mix(lh(i+vec2(0,1)),lh(i+vec2(1,1)),f.x),f.y);}
float lf(vec2 p){return .53*ln(p)+.27*ln(p*2.03+7.)+.13*ln(p*4.1+3.)+.07*ln(p*8.3+1.);}
vec3 hot(float T){return vec3(1.03*smoothstep(.06,.50,T),.60*smoothstep(.30,.98,T)+.24*smoothstep(.95,1.3,T),.10*smoothstep(.60,1.,T)+.34*smoothstep(1.02,1.35,T));}   // what glows at this temperature: dark red, orange, yellow
/* lava that hangs and falls: a glowing sheet drawn out into threads, with thin dark skin that tears lengthwise. x across (m), T falling time, cool 0..1 */
vec3 curtain(float x,float T,float cool,float rim,float li){
 float w=.045*(ln(vec2(x*7.,T*.30))-.5)+.012*(ln(vec2(x*31.,T*.5))-.5),X=x+w,big=lf(vec2(X*12.,T*.24)),mid=lf(vec2(X*31.+5.,T*.21)),fine=lf(vec2(X*52.+11.,T*.26));
 float h=.55*big+.30*mid+.15*fine,sk=lf(vec2(X*19.+40.,T*.17))*.7+.3*lf(vec2(X*60.,T*.30)),skin_=smoothstep(.64-.22*cool,.76-.18*cool,sk);
 float K=.70+1.55*(h-.45)-.26*cool-.45*rim-.52*skin_*(.55+.45*cool);
 float l=clamp(.75-dFdx(h)*9.,.35,1.35);vec3 c=hot(K)*mix(1.,l,.35);return c+vec3(.095,.072,.066)*skin_*l*(.35+.65*li)*(.6+.8*fine);}
/* lava that runs over the ground, one flow with the fall: molten and streaky where it lands, then a rough skin of rock forms on it in rags, more and thicker downstream and along the banks.
   x across (m), y along (m), v speed here, a age 0..1, rim 0..1 */
vec3 flowAt(vec2 p,float a,float rim,float li){
 vec2 w=vec2(ln(p*vec2(6.,3.2))-.5,ln(p*vec2(6.,3.2)+17.)-.5);vec2 q=p+w*vec2(.055,.10);
 float melt=lf(q*vec2(24.,6.5)),thread=lf(q*vec2(62.,11.)+9.),n=.62*lf(q*vec2(9.5,5.)+31.)+.38*lf(q*vec2(27.,17.)+3.);            // long drawn-out streaks, and where the skin has formed
 float cover=mix(.05,.38,smoothstep(.08,1.05,a))+.26*rim*rim,s=smoothstep(1.-cover-.14,1.-cover+.20,n*1.45-.12);
 vec2 rp=q*vec2(44.,17.),rf=q*vec2(118.,60.);float ro=lf(rp),rb=lf(rp+vec2(.0,.42)),r2=lf(rf),rl=lf(rf+vec2(0.,.5));                                       // the rock of the skin: lumps lit from above
 float K=mix(.70,.54,smoothstep(0.,1.,a))+1.25*(melt-.48)+.40*(thread-.5)-.35*rim;
 float deep=s*(1.05+.35*(1.-cover))-.10*(1.-smoothstep(.30,.62,abs(n*2.-1.)));vec3 c=hot(K-mix(.52,.90,a)*deep);
 float lum=clamp(.72+(ro-rb)*2.2+(r2-rl)*1.2,.25,1.4);vec3 rock=mix(vec3(.088,.074,.068),vec3(.170,.140,.122),ro)*lum;
 return c+rock*smoothstep(.35,.95,s)*(.22+.78*li);}
/* what moves with a different speed in the middle and at the banks would be drawn out for ever: two copies that start again in turn, each unseen when it does */
vec3 flow(vec2 p,float v,float t,float a,float rim,float li){const float P=26.;float f=fract(t/P),g=fract(t/P+.5),k=abs(f*2.-1.);
 return mix(flowAt(p-vec2(0.,v*(f-.5)*P),a,rim,li),flowAt(p-vec2(3.7,v*(g-.5)*P+1.9),a,rim,li),smoothstep(.15,.85,k));}
`;
const G = 9, NC = 20, M = 48, NS = 72, NP = 300;
window.Falls = (T, api, o) => {
  const pace = o.pace || 1;   // 1: life size. Below 1 the water and its drops run in slow time, as a tall fall looks from far away: still a steady acceleration, of G * pace * pace
  const F = o.list.map(f => {
    // ---- the path in even steps, and how long the stream needs to get there
    const L = [0]; for (let i = 1; i < f.p.length; i++) L.push(L[i - 1] + Math.hypot(...[0, 1, 2].map(k => f.p[i][k] - f.p[i - 1][k])));
    const len = L[L.length - 1], S = [], g = f.lava ? .0062 : G; let v = f.v0 || (f.lava ? .03 : .45), tau = 0, j = 0;
    for (let i = 0; i < NS; i++) {
      const s = len * i / (NS - 1); while (j < L.length - 2 && s > L[j + 1]) j++; const u = clamp((s - L[j]) / (L[j + 1] - L[j]), 0, 1), a = f.p[j], b = f.p[j + 1], q = a.map((c, k) => mix(c, b[k], u));
      const steep = Math.max(0, (a[1] - b[1]) / (L[j + 1] - L[j]));
      if (i) { const ds = len / (NS - 1), v1 = Math.sqrt(Math.max(1e-6, v * v + 2 * ds * (g * steep - (f.lava ? 0 : mix(9, .5, clamp(steep * 1.4 - .3, 0, 1)) * v * .35)))); tau += 2 * ds / (v + Math.max(v1, f.lava ? .02 : .3)); v = Math.max(v1, f.lava ? .02 : .3); if (f.lava && steep < .6 && v > .042) v = .042 + (v - .042) * Math.exp(-ds * (1 - steep / .6) * 7); }
      let dx = a[4] !== undefined ? mix(a[4], b[4], u) : f.dir ? f.dir[0] : 1, dz = a[4] !== undefined ? mix(a[5], b[5], u) : f.dir ? f.dir[1] : 0; const l = Math.hypot(dx, dz) || 1; S.push({ x: q[0], y: q[1], z: q[2], w: q[3], tau, v, dx: dx / l, dz: dz / l, steep }); }
    return { f, S, T: tau, tick: tau / M, acc: 0, c: new Float32Array(NC * M).fill(1), mn: new Float32Array(NC), mx: new Float32Array(NC), m0: new Int16Array(NC), m1: new Int16Array(NC), own: new Array(NC), lava: !!f.lava, mid: S[NS >> 1], reach: len / 2 + .75, foot: S[NS - 1], ring: 0 };
  });
  // ---- one mesh for all of them; the slices of every fall stand in one small picture
  const P = [], U = [], Q = [], I = [], W = 12; F.forEach((f, k) => { const b0 = P.length / 3; f.S.forEach((s, i) => { for (let a = 0; a <= W; a++) { const e = -1 + 2 * a / W, bulge = s.steep * .045 * (1 - e * e); P.push(s.x + s.dx * s.w * e * (f.lava ? 1.12 : 1), s.y, s.z + s.dz * s.w * e + bulge * (f.lava ? 2.2 : 1)); U.push(s.w * e + k * .37, s.tau); Q.push(e, s.tau / f.T, s.steep, k + (f.lava ? .5 : 0)); } });
    for (let i = 0; i < NS - 1; i++) for (let a = 0; a < W; a++) { const c = b0 + i * (W + 1) + a; I.push(c, c + W + 1, c + 1, c + 1, c + W + 1, c + W + 2); } });
  const g = new T.BufferGeometry; g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(U, 2)); g.setAttribute("q", new T.Float32BufferAttribute(Q, 4)); g.setIndex(I);
  const H = F.length * M, px = new Uint8Array(NC * H).fill(255), sl = new T.DataTexture(px, NC, H, T.RedFormat, T.UnsignedByteType); sl.magFilter = sl.minFilter = T.LinearFilter; sl.unpackAlignment = 1; sl.needsUpdate = true;
  const nul = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); nul.needsUpdate = true; const fr = new Array(8).fill(0);
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, uniforms: { a: { value: o.foam || nul }, b: { value: o.cracks || nul }, d: { value: o.melt || nul }, s: { value: sl }, t: { value: 0 }, l: { value: 1 }, n: { value: F.length }, fr: { value: fr }, k: { value: new T.Color(...(o.colour || [.84, .94, .95])) } },
    vertexShader: "attribute vec4 q;varying vec2 u;varying vec4 v;void main(){u=uv;v=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform sampler2D a,b,d,s;uniform float t,l,n,fr[8];uniform vec3 k;varying vec2 u;varying vec4 v;${LAVA}
void main(){float e=abs(v.x),i=floor(v.w+.01),f=fr[int(i)],M=${M}.;
 float r=clamp(v.y*M-f,.5,M-.5),c=texture2D(s,vec2(v.x*.5+.5,(i*M+r)/(n*M))).r;                       // how much of the stream is there
 if(fract(v.w)>.25){float T=u.y-t,wl=.74+.30*ln(vec2(sign(v.x)*5.+9.,T*.30))-.05*ln(vec2(sign(v.x)*7.+3.,T*1.3)),x=e/wl;                     // lava: thick, slow, torn at the sides; the skin stretches because the fall gets faster
  float cool=clamp(.02+.42*v.y+.5*(ln(vec2(u.x*6.,T*.12))-.5),0.,1.);vec3 q=curtain(u.x,T,cool,smoothstep(.55,1.,x),l);
  float al=smoothstep(1.,.93,x)*smoothstep(1.,.80,v.y+.16*(ln(vec2(u.x*17.,T*.45))-.5))*smoothstep(.20,.34,c+.30*(ln(vec2(u.x*30.,T*1.1))-.5));if(al<.01)discard;gl_FragColor=vec4(q,al);return;}
 float T=u.y-t,A=texture2D(a,vec2(u.x*3.4,T*.95)).r,B=texture2D(a,vec2(u.x*6.1+.31,T*1.25+.2)).r,C=texture2D(a,vec2(u.x*2.1+.6,T*.60+.5)).r;
 float w=mix(A*B*1.6,A*.5+B*.5,.35+.4*v.z)+.35*C*v.z,edge=smoothstep(1.,.45,e+.45*(.5-C)),far=v.y*v.z;                       // further down it is faster, so thinner and torn into threads
 float al=clamp(mix(.12+1.*smoothstep(.30,.85,w),.34+.95*smoothstep(.22+.16*far,.80+.10*far,w),v.z),0.,.95)*edge*smoothstep(.10,.75,c+.35*(w-.5))*smoothstep(0.,.16,v.y+.10*(w-.5));
 if(al<.004)discard;float st=mix(smoothstep(.42,1.12,w)*(.45+.55*smoothstep(.25,.85,texture2D(a,vec2(u.x*11.,T*.55+.7)).r)),smoothstep(.2,.9,w),smoothstep(.2,.8,l));gl_FragColor=vec4(k*mix(mix(.30,.62,l),mix(1.55,1.1,l),st)*mix(vec3(.16,.205,.25),vec3(1.),l),al*mix(.80,1.,l));}` });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -3; api.scene.add(mesh);
  // ---- drops: loose water and loose lava, thrown and pulled down by the same gravity
  const pp = new Float32Array(NP * 3).fill(-9), pq = new Float32Array(NP * 4), D = Array.from({ length: NP }, () => ({ on: 0 })), dg = new T.BufferGeometry; let next = 0; dg.setAttribute("position", new T.BufferAttribute(pp, 3)); dg.setAttribute("q", new T.BufferAttribute(pq, 4));
  const dm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { l: { value: 1 }, h: { value: 1000 } }, vertexShader: "attribute vec4 q;varying vec4 v;uniform float h;void main(){v=q;vec4 e=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*e;gl_PointSize=max(1.5,q.x*q.z*h*projectionMatrix[1][1]/-e.z);}",
    fragmentShader: "uniform float l;varying vec4 v;void main(){vec2 d=(gl_PointCoord-.5)*2.;d.x*=v.z;float e=length(d);if(e>1.)discard;if(v.w>.5){gl_FragColor=vec4(mix(vec3(1.,.72,.26),vec3(.86,.16,.02),smoothstep(.1,.95,e)),v.y*smoothstep(1.,.7,e));}else{float g=smoothstep(.55,0.,length(d-vec2(-.2,-.3)));gl_FragColor=vec4(vec3(.78,.88,.90)*mix(.18,1.,l)+g*.25*l,v.y*(.35+.65*g)*smoothstep(1.,.6,e));}}" });
  const drops = new T.Points(dg, dm); drops.frustumCulled = false; drops.renderOrder = 3; api.scene.add(drops);
  const drop = (x, y, z, vx, vy, vz, r, lava) => { const d = D[next = (next + 1) % NP]; Object.assign(d, { on: 1, x, y, z, vx, vy, vz, r, lava, t: 0, hit: 0 }); };
  const WL = api.pool ? api.pool[0] : -9, wetAt = (x, z) => api.pool && x > api.pool[1] && x < api.pool[2] && -z < api.pool[3] && api.gh(x, z) < WL, floor = (x, z) => wetAt(x, z) ? WL + (api.level ? api.level() || 0 : 0) : api.gh(clamp(x, -2.49, 2.49), clamp(z, -2.99, -.01));
  // ---- skin points of everything that can stand in the stream
  const skins = new WeakMap, v = new T.Vector3; function skin(b) {
    let s = skins.get(b); if (!s) { const root = b.root || b.g, ms = []; if (root) root.traverse(q => { if (q.isSkinnedMesh) ms.push(q); }); if (!ms.length) return null; const all = ms.reduce((n, q) => n + q.geometry.attributes.position.count, 0), pt = []; for (const q of ms) { const n = q.geometry.attributes.position.count, k = Math.max(4, Math.round(170 * n / all)); for (let i = 0; i < k; i++) pt.push([q, (i + Math.random()) * n / k | 0]); } s = { pt, w: new Float32Array(pt.length * 3), wet: 0, lava: 0 }; skins.set(b, s); }
    s.pt.forEach(([q, i], j) => { v.fromBufferAttribute(q.geometry.attributes.position, i); q.applyBoneTransform(i, v); v.applyMatrix4(q.matrixWorld); s.w[j * 3] = v.x; s.w[j * 3 + 1] = v.y; s.w[j * 3 + 2] = v.z; }); return s; }
  const at = b => b.pos || b.c || b, bodies = () => [...(api.beasts || []), ...(api.animals || [])]; let dirty = true;
  function step(dt, t) {
    m.uniforms.t.value = t * pace % 1000; const L = api.light ? api.light() : 1; m.uniforms.l.value = dm.uniforms.l.value = L; dm.uniforms.h.value = (api.R ? api.R.domElement.height : innerHeight) / 2;
    const B = bodies(); for (const b of B) b.press = 0;
    F.forEach((f, k) => {
      f.mn.fill(9); f.mx.fill(-9); f.m0.fill(M); f.m1.fill(-1); f.own.fill(null);
      for (const b of B) { const c = at(b); if (Math.hypot(c.x - f.mid.x, c.y - f.mid.y, c.z - f.mid.z) > f.reach + (b.len || .5) * .4) continue; const s = skin(b); if (!s) continue;
        for (let j = 0; j < s.w.length; j += 3) { const X = s.w[j], Y = s.w[j + 1], Z = s.w[j + 2]; let bi = -1, bd = .16; for (let i = 0; i < NS; i += 2) { const q = f.S[i], d = (Y - q.y) ** 2 + ((X - q.x) ** 2 + (Z - q.z) ** 2) * .35; if (d < bd) { bd = d; bi = i; } } if (bi < 0) continue;
          const q = f.S[bi], e = ((X - q.x) * q.dx + (Z - q.z) * q.dz) / q.w, n = (Z - q.z) * q.dx - (X - q.x) * q.dz; if (Math.abs(n) > .30 || Math.abs(Y - q.y) > .12) continue; const c0 = (e * .5 + .5) * NC, r = .045 / q.w * NC * .5, cell = clamp(q.tau / f.T * M | 0, 0, M - 1);
          for (let i = Math.max(0, Math.ceil(c0 - r - .5)); i <= Math.min(NC - 1, c0 + r - .5); i++) { f.mn[i] = Math.min(f.mn[i], n); f.mx[i] = Math.max(f.mx[i], n); if (cell < f.m0[i]) { f.m0[i] = cell; f.own[i] = b; } f.m1[i] = Math.max(f.m1[i], cell); } } }
      // ---- one tick: everything falls on by one slice; the source is never quite even
      f.acc += dt * pace; let n = 0; while (f.acc >= f.tick && n++ < M) { f.acc -= f.tick; let out = 0; for (let c = 0; c < NC; c++) out += f.c[(M - 1) * NC + c]; f.out = out / NC; f.c.copyWithin(NC, 0, (M - 1) * NC); for (let c = 0; c < NC; c++) f.c[c] = f.lava ? .9 + .1 * Math.sin(t * .5 + c * .8) : .86 + .14 * Math.sin(t * pace * 5.3 + c * 1.9) * Math.sin(t * pace * 2.1 + c * .7); dirty = true; block(f, true); }
      if (f.lava && f.hole > 0) heal(f, dt); if (f.acc > f.tick * M) f.acc = 0; if (!n) block(f, false); fr[k] = f.acc / f.tick;
      // ---- where it lands
      const o = f.foot, q = f.out ?? 1; f.ring -= dt; if (q > .15) { const y = floor(o.x, o.z); if (!f.lava) { if (Math.random() < dt * pace * 34 * q) { const e = rnd(-1, 1) * o.w; drop(o.x + o.dx * e, y + .012, o.z + o.dz * e + .02, rnd(-.38, .38), rnd(.35, .95), rnd(-.1, .4), rnd(.006, .014), 0); } if (f.ring < 0 && wetAt(o.x, o.z)) { f.ring = rnd(.18, .4); api.sip && api.sip(o.x + o.dx * rnd(-1, 1) * o.w, o.z + rnd(0, .05), 1.4); } }
        else if (Math.random() < dt * .8 * q) drop(o.x + o.dx * rnd(-.7, .7) * o.w, y + .03, o.z + .03, rnd(-.14, .14), rnd(.3, .7), rnd(.02, .2), rnd(.008, .016), 1); } });
    // lava is thick: a hole in it gets soft edges and closes from all sides within a few seconds
    function heal(f, dt) { f.hole -= dt; const c = f.c, a = f.old || (f.old = new Float32Array(c.length)), k = Math.min(.2, 3.2 * dt); a.set(c); for (let i = 0; i < M; i++) for (let j = 0; j < NC; j++) { const n = i * NC + j, l = a[j ? n - 1 : n], r = a[j < NC - 1 ? n + 1 : n], u = a[i ? n - NC : n], d = a[i < M - 1 ? n + NC : n], m = Math.max(l, r, u, d); c[n] = Math.min(1, a[n] + k * (l + r + u + d - 4 * a[n]) + (m > .25 ? dt * .35 * Math.max(0, .92 - a[n]) : 0)); } dirty = true; }
    function block(f, tick) { for (let c = 0; c < NC; c++) { const b = f.own[c]; if (!b || f.mn[c] > .05 || f.mx[c] < -.05) continue; let got = 0; for (let i = f.m0[c]; i <= f.m1[c]; i++) { const j = i * NC + c; if (f.c[j] > .01) { if (i === f.m0[c]) got = f.c[j]; f.c[j] = 0; dirty = true; f.hole = 14; } }
        b.press = Math.min(1, b.press + (f.lava ? 1.5 : 1.1) / NC); b.pressLava = f.lava; if (got < .2 || !tick) continue; const q = f.S[clamp(Math.round(f.m0[c] / M * NS), 0, NS - 1)], s = skins.get(b), e = ((c + .5) / NC * 2 - 1) * q.w, side = Math.sign(e + rnd(-.03, .03)), hard = clamp(q.v / 5, .25, 1);
        if (!f.lava) { if (Math.random() < .50 * got) drop(q.x + q.dx * e, q.y + .02, q.z + q.dz * e + rnd(0, .08), side * rnd(.1, .9) * hard + q.dx * rnd(-.2, .2), rnd(.2, 1.3) * hard, rnd(-.1, .7) * hard, rnd(.006, .015), 0); if (Math.random() < .30 * got) run(s, f, q, 0); s.wet = 7; }
        else { if (Math.random() < .10 * got) drop(q.x + q.dx * e, q.y + .02, q.z + rnd(.02, .10), side * rnd(.05, .25), rnd(.05, .3), rnd(.05, .3), rnd(.010, .020), 1); if (Math.random() < .25 * got) run(s, f, q, 1); } } }
    // what runs off a body lets go at its lowest places
    function run(s, f, q, lava) { let b = -1, y = 9; for (let i = 0; i < 7; i++) { const j = (Math.random() * s.pt.length | 0) * 3; if (q && Math.abs(s.w[j] - q.x) > .32) continue; if (s.w[j + 1] < y) { y = s.w[j + 1]; b = j; } } if (b >= 0) drop(s.w[b], y - .004, s.w[b + 2], rnd(-.05, .05), lava ? 0 : -rnd(0, .3), rnd(-.05, .05), lava ? rnd(.010, .020) : rnd(.005, .012), lava); }
    // ---- the weight of it on the body: slower, pushed down and out, swinging when it hangs from the hand
    for (const b of B) { const s = skins.get(b), P = b.load = (b.load || 0) + ((b.press || 0) - (b.load || 0)) * (1 - Math.exp(-7 * dt)); if (P > .02 && b.state) {
        if (b.state === "held") { b.om = (b.om || 0) + dt * P * (16 * Math.sin(t * 11 + (b.id || 0)) + 9 * Math.sin(t * 4.3)); b.touch = 1; }
        else if (b.state === "fall") b.vy -= G * .6 * P * dt; else if (b.state === "swim") { b.vy = (b.vy || 0) - 1.6 * P * dt; b.touch = Math.max(b.touch || 0, .3); }
        else if (b.sp !== undefined && !api.beasts.includes(b)) { b.sp *= Math.exp(-1.5 * P * dt); const X = b.x, Z = b.z + .10 * P * dt; if (!api.inside || api.inside(X, Z)) b.z = Z; if (b.pressLava && api.alarm && !(b.burn > t)) { b.burn = t + 4; b.touch = 1; } } }
      if (s && s.wet > 0 && !(b.press > .02)) { const c = at(b); if (Math.random() < dt * 9 * (s.wet / 7) ** 2) { if (!B.near) skin(b); run(s, null, null, 0); } s.wet -= dt; } }
    // ---- loose drops
    const ds = dt * pace; let any = false; D.forEach((d, i) => { if (!d.on) return; any = true; d.t += ds; const kd = d.lava ? .4 : .7; d.vy -= G * ds; d.vx *= 1 - kd * ds; d.vz *= 1 - kd * ds; d.x += d.vx * ds; d.y += d.vy * ds; d.z += d.vz * ds; if (Math.abs(d.x) > 2.47) { d.x = Math.sign(d.x) * 2.47; d.vx *= -.15; } if (d.z > -.03) { d.z = -.03; d.vz *= -.15; }
      const y = floor(d.x, d.z); if (d.y < y || d.t > 3) { if (d.y < y && !d.lava && wetAt(d.x, d.z) && Math.random() < .25 && api.sip) api.sip(d.x, d.z, .6); if (!d.lava && d.y < y && d.r > .009 && !d.hit) { d.hit = 1; d.y = y + .003; d.vy = rnd(.15, .4); d.vx += rnd(-.25, .25); d.r *= .55; } else if (d.lava && d.y < y && d.t < 2.4) { d.y = y + .002; d.vx = d.vz = d.vy = 0; d.t = Math.max(d.t, 1.6); } else { d.on = 0; pp[i * 3 + 1] = -9; return; } }
      const long = clamp(1 + Math.abs(d.vy) * (d.lava ? .25 : .55), 1, 4); pp[i * 3] = d.x; pp[i * 3 + 1] = d.y; pp[i * 3 + 2] = d.z; pq[i * 4] = d.r * 2; pq[i * 4 + 1] = d.lava ? clamp((2.4 - d.t) * 2, 0, 1) : .9; pq[i * 4 + 2] = long; pq[i * 4 + 3] = d.lava ? 1 : 0; });
    dg.attributes.position.needsUpdate = dg.attributes.q.needsUpdate = true; drops.visible = any;
    if (dirty) { dirty = false; F.forEach((f, k) => { for (let i = 0; i < NC * M; i++) px[k * NC * M + i] = clamp(f.c[i], 0, 1) * 255; }); sl.needsUpdate = true; }
  }
  /** the fall behind this point of the picture (-1..1): how far back it hangs, and the lowest a held animal gets there */
  if (api.cam) { api.cam.updateMatrixWorld(true); }
  const shot = F.map(f => f.S.filter((_, i) => i % 3 === 0).map(q => { v.set(q.x, q.y, q.z).project(api.cam); const x = v.x, y = v.y; v.set(q.x + q.w, q.y, q.z).project(api.cam); return [x, y, Math.abs(v.x - x), q.z]; }));
  const under = (nx, ny) => { for (let k = 0; k < F.length; k++) { if (F[k].S[0].y - F[k].foot.y < .8) continue; for (const [x, y, w, z] of shot[k]) if (Math.abs(ny - y) < .035 && Math.abs(nx - x) < w + .05) return { z, y: F[k].foot.y }; } return null; };
  return { mesh, drops, list: F, D, skin, step, under, drop };
};
window.Falls.LAVA = LAVA;
})();
