// Real snow for the tanks where it can snow. It has depth, it packs under feet, it lies on ice, branches and backs, and it falls off.
// Everything is driven by the snowfall itself, so a cold tank and a hill tank on a freezing day behave the same.
(() => {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const MAX = .060;            // medium snow: up to the knee of a grown plant eater
const RATE = .130 / 3600;    // m per second in full snowfall: a thin layer in a few minutes, medium after about an hour
const SAFE = .6;             // ice this thick carries an animal

const TINT = { value: null };   // the same white as the snow on the ground
/** the shape of the body as a whole: every point gets the mean direction of the skin round it. Fur is made of loose flat strips; without this each strip would catch snow, or not, by itself */
function soft(g) {
  if (!g || g.attributes.snN || !g.attributes.normal) return; g.computeBoundingBox(); const p = g.attributes.position, n = g.attributes.normal, b = g.boundingBox, R = Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) * .045, C = new Map, key = (i, j, k) => (i + 64) * 65536 + (j + 64) * 256 + k + 64, at = i => [Math.floor((p.getX(i) - b.min.x) / R), Math.floor((p.getY(i) - b.min.y) / R), Math.floor((p.getZ(i) - b.min.z) / R)];
  for (let i = 0; i < p.count; i++) { const k = key(...at(i)), e = C.get(k) || [0, 0, 0, 0, 0, 0, 0]; e[0] += n.getX(i); e[1] += n.getY(i); e[2] += n.getZ(i); e[3] += p.getX(i); e[4] += p.getY(i); e[5] += p.getZ(i); e[6]++; C.set(k, e); }
  const o = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const [a, c, d] = at(i); let x = 0, y = 0, z = 0; for (let u = -2; u < 3; u++) for (let v = -2; v < 3; v++) for (let w = -2; w < 3; w++) { const e = C.get(key(a + u, c + v, d + w)); if (!e) continue; const m = e[6], q = ((e[3] / m - p.getX(i)) ** 2 + (e[4] / m - p.getY(i)) ** 2 + (e[5] / m - p.getZ(i)) ** 2) / (R * R), t = Math.exp(-q * .9); x += e[0] * t; y += e[1] * t; z += e[2] * t; } const l = Math.hypot(x, y, z) || 1; o[i * 3] = x / l; o[i * 3 + 1] = y / l; o[i * 3 + 2] = z / l; }
  g.setAttribute("snN", new p.constructor(o, 3));
}
/** a layer of snow on the back of an animal: lies on what faces up, breaks up in patches as it falls off */
function dress(m, u) {
  if (m.snowy) return; m.snowy = u; const was = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : "";
  m.onBeforeCompile = (h, r) => {
    was.call(m, h, r); h.uniforms.uSnB = u; h.uniforms.uSnC = TINT;
    h.vertexShader = "attribute vec3 snN;varying vec3 vSnP,vSnN;\n" + h.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSnP=position;").replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\nvec3 snQ=dot(snN,snN)>.1?snN:normal;\n#ifdef USE_SKINNING\nsnQ=(skinMatrix*vec4(snQ,0.)).xyz;\n#endif\nvSnN=normalMatrix*snQ;");
    h.fragmentShader = "varying vec3 vSnP,vSnN;uniform float uSnB;uniform vec3 uSnC;\n" + h.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
     if(uSnB>.004){float up=dot(normalize(vSnN),(viewMatrix*vec4(0.,1.,0.,0.)).xyz),fur=clamp(dot(diffuseColor.rgb,vec3(.6)),0.,1.);vec3 q=vec3(abs(vSnP.x),vSnP.yz)*1.1;float n=.5+.17*(sin(q.x*3.1+1.7*sin(q.z*2.3))+sin(q.z*4.3+1.3*sin(q.y*3.7))+sin(q.y*5.1+q.x*2.9));
      float s=smoothstep(.34,.74,up+.30*(n-.5)+.45*(fur-.22)*(1.-smoothstep(.55,.95,up)))*smoothstep(n*.75,n*.75+.45,uSnB*1.25);diffuseColor.rgb=mix(diffuseColor.rgb,uSnC*.92,s*.93);normal=normalize(mix(normal,normalize(vSnN),s*.6));}`);
  };
  m.customProgramCacheKey = () => key + "|snow"; m.needsUpdate = true;
}

function make(T, c) {
  TINT.value = c.colour();
  const { scene, GX, GY, gh0, cell, cx, cz, WS, WX, poolZ, animals, beasts } = c, NX = 500, NY = 300, N = NX * NY, S = new Float32Array(N), B = new Float32Array(N), G0 = new Float32Array(N), hold = new Float32Array(N), take = new Float32Array(N), wetC = new Uint8Array(N), bank = new Uint8Array(N);
  /** the snow in the picture of this tank is lighter at dusk and at night than the lamps on the live snow make it: homes/<tank>.js says how much, [light, r, g, b] */
  const TONE = ((typeof HOMES !== "undefined" && HOMES[c.kind]) || {}).snowTone, tone = l => { if (!TONE) return [1, 1, 1]; let i = 0; while (i < TONE.length - 2 && l > TONE[i + 1][0]) i++; const a = TONE[i], b = TONE[i + 1], f = clamp((l - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map(n => mix(a[n], b[n], f)); };
  const X = i => -2.5 + 5 * (i + .5) / NX, Z = j => -3 * (j + .5) / NY, at = (x, z) => { const i = (x + 2.5) / 5 * NX | 0, j = -z / 3 * NY | 0; return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i; };
  const inPool = (x, z) => WS && x > WX[0] && x < WX[1] && -z < poolZ;
  // ---- what catches snow: less under rock and branches, none on steep ground
  const R1 = 63, R2 = 38, roofed = new Float32Array(R1 * R2); for (let j = 0; j < R2; j++) for (let i = 0; i < R1; i++) { const u = i - 31, v = j, y = c.roof.get(u + "," + v); roofed[j * R1 + i] = y > gh0(u * .08, -v * .08) + .3 ? 1 : 0; }
  const shelter = (x, z) => { let s = 0, n = 0; const a = Math.round(x / .08) + 31, b = Math.round(-z / .08); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = a + i, q = b + j; if (p < 0 || q < 0 || p >= R1 || q >= R2) continue; s += roofed[q * R1 + p]; n++; } return n ? s / n : 0; };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = X(i), z = Z(j), h = G0[k] = B[k] = gh0(x, z), e = .02, sl = Math.hypot(gh0(x + e, z) - gh0(x - e, z), gh0(x, z + e) - gh0(x, z - e)) / (2 * e);
    wetC[k] = inPool(x, z) && h < WS - .002 ? 1 : 0; hold[k] = wetC[k] ? 1 : clamp(1 - (sl - .75) / .9, .04, 1);
    const n = .5 + .2 * (Math.sin(x * 4.1 + 1.7 * Math.sin(z * 3.2)) + Math.sin(z * 5.3 + 1.6 * Math.sin(x * 2.7))) + .1 * Math.sin(x * 17 + z * 11);
    take[k] = (1 - .72 * shelter(x, z)) * mix(.78, 1.2, n);
  }
  { const q = new Float32Array(N), n = 4, soft = (A, O, st, m, L) => { for (let k = 0; k < N; k++) { const i = st === 1 ? k % NX : k / NX | 0; let s = 0; for (let e = -n; e <= n; e++) s += A[k + (clamp(i + e, 0, L - 1) - i) * st]; O[k] = s / (2 * n + 1); } }, r = new Float32Array(N); soft(G0, q, 1, 0, NX); soft(q, r, NX, 0, NY); for (let k = 0; k < N; k++) if (!wetC[k]) { B[k] = clamp(r[k], G0[k] - .002, G0[k] + .004); if (WS && G0[k] < WS + .05 && inPool(X(k % NX), Z(k / NX | 0))) bank[k] = 1; } for (let e = 0; e < 2; e++) { soft(take, q, 1, 0, NX); soft(q, take, NX, 0, NY); } } const B0 = B.slice(), smax = (a, b, w) => Math.max(a, b) + Math.max(0, w - Math.abs(a - b)) ** 2 / (4 * w);
  // ---- the lake: ice starts at the bank and closes towards the middle; one drinking hole stays open
  const hole = { x: 9, z: 9, r: .27 }, broken = []; let ice = 0, phase = "open", iceT = 0; const start = new Float32Array(N); for (let k = 0; k < N; k++) if (wetC[k]) start[k] = clamp((WS - G0[k]) / .35, 0, 1) * .22 + rnd(0, .02);
  const TOP = () => WS + c.lvl() + .006, UH = { value: new T.Vector3(9, 9, .27) }, thick = (x, z, s, whole) => { let f = clamp((ice - s) / .22, 0, 1); if (!f) return 0; const d = Math.hypot(x - hole.x, z - hole.z) + .02 * Math.sin(x * 40) * Math.sin(z * 37); if (!whole) f *= clamp((d - hole.r) / .05, 0, 1); for (const b of broken) f *= clamp((Math.hypot(x - b.x, z - b.z) - b.r) / .03, 0, 1); return f; };
  const solid = (x, z) => phase !== "open" && inPool(x, z) && Math.hypot(x - hole.x, z - hole.z) > hole.r + .03;
  // ---- coarse depth, for bodies: they stand on what they have packed under them
  const CX = 100, CY = 60, coarse = new Float32Array(CX * CY); function average() { for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) { let s = 0; for (let b = 0; b < 5; b++) for (let a = 0; a < 5; a++) s += S[(j * 5 + b) * NX + i * 5 + a]; coarse[j * CX + i] = s / 25; } }
  const mean = (x, z) => { const u = clamp((x + 2.5) / 5 * CX - .5, 0, CX - 1.001), v = clamp(-z / 3 * CY - .5, 0, CY - 1.001), i = u | 0, j = v | 0, k = j * CX + i; return mix(mix(coarse[k], coarse[k + 1], u - i), mix(coarse[k + CX], coarse[k + CX + 1], u - i), v - j); };
  /** the ground that carries: earth or ice, plus the packed part of the snow */
  const lift = (x, z, h) => { if (h < WS + .01 && solid(x, z)) h = Math.max(h, TOP()); return h + mean(x, z) * .42; };
  const depth = (x, z) => { const k = at(x, z); return k < 0 ? 0 : S[k]; };

  // ---- the snow you see
  const data = new Float32Array(N * 2), tx = new T.DataTexture(data, NX, NY, T.RGFormat, T.FloatType); tx.minFilter = tx.magFilter = T.LinearFilter; let dirty = true, upT = 0;
  const MXn = 250, MY = 150, gp = [], gu = [], gi = []; for (let j = -1; j <= MY; j++) for (let i = 0; i <= MXn; i++) { const v = Math.max(j, 0); gp.push(-2.5 + 5 * i / MXn, j < 0 ? 0 : 1, -3 * v / MY); gu.push(i / MXn, v / MY); }
  for (let j = 0; j <= MY; j++) for (let i = 0; i < MXn; i++) { const k = j * (MXn + 1) + i, w = MXn + 1; gi.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); }
  const geo = new T.BufferGeometry; geo.setAttribute("position", new T.Float32BufferAttribute(gp, 3)); geo.setAttribute("normal", new T.Float32BufferAttribute(gp.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(gu, 2)); geo.setIndex(gi);
  const mat = new T.MeshStandardMaterial({ color: 0xe6edf8, roughness: .92, transparent: true, side: T.DoubleSide }); const u = { tS: { value: tx }, tB: { value: c.stain } };
  mat.onBeforeCompile = h => {
    Object.assign(h.uniforms, u); h.vertexShader = "uniform sampler2D tS;varying vec2 vQ;varying float vT;\n" + h.vertexShader.replace("#include <begin_vertex>", "vec4 q=textureLod(tS,uv,0.);vQ=uv;vT=position.y;vec3 transformed=vec3(position.x,q.g+q.r*position.y+.001,position.z);");
    h.fragmentShader = "uniform sampler2D tS,tB;varying vec2 vQ;varying float vT;\n" + h.fragmentShader.replace("#include <map_fragment>", `vec4 q=texture2D(tS,vQ);diffuseColor.a=smoothstep(.0012,.009,q.r);if(diffuseColor.a<.02)discard;diffuseColor.rgb*=mix(vec3(.72,.80,.92),vec3(1.),smoothstep(.0,.25,vT));vec4 bl=texture2D(tB,vQ);diffuseColor.rgb=mix(diffuseColor.rgb,bl.rgb,bl.a*.9);`)
      .replace("#include <normal_fragment_maps>", `vec2 e=vec2(1./${NX}.,1./${NY}.);vec2 a=texture2D(tS,vQ+vec2(e.x,0.)).rg,b=texture2D(tS,vQ-vec2(e.x,0.)).rg,f=texture2D(tS,vQ+vec2(0.,e.y)).rg,g=texture2D(tS,vQ-vec2(0.,e.y)).rg;
       vec3 wn=normalize(vec3((b.r+b.g-a.r-a.g)/.02,.62,(f.r+f.g-g.r-g.g)/.02));wn=normalize(mix(vec3(0.,.55,.8),wn,smoothstep(.2,.9,vT)));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`);
  };
  const mesh = new T.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = -4; mesh.visible = false; scene.add(mesh);
  // ice: a pale sheet with its thickness visible against the glass
  let iceM = null, ia = null, ip = null; if (WS) {
    const x0 = Math.max(-2.5, WX[0]), x1 = Math.min(2.5, WX[1]), z1 = Math.min(3, poolZ), n = Math.ceil((x1 - x0) / .035), m = Math.ceil(z1 / .035), p = [], ix = []; for (let j = -1; j <= m; j++) for (let i = 0; i <= n; i++) p.push(x0 + (x1 - x0) * i / n, j < 0 ? -1 : 0, -z1 * Math.max(0, j) / m);
    for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, w = n + 1; ix.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); }
    const g = new T.BufferGeometry; ip = Float32Array.from(p); ia = new Float32Array(p.length / 3 * 4).fill(1); g.setAttribute("position", new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute("normal", new T.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute("color", new T.BufferAttribute(ia, 4)); g.setIndex(ix);
    const M = new T.MeshStandardMaterial({ color: 0xbfd6e2, roughness: .28, vertexColors: true, transparent: true, side: T.DoubleSide }); M.onBeforeCompile = h => { h.uniforms.tB = { value: c.stain }; h.uniforms.uH = UH; h.vertexShader = "varying vec3 vI;varying float vT2;\n" + h.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvI=position;vT2=position.z<-.001?1.:0.;"); h.fragmentShader = "uniform sampler2D tB;uniform vec3 uH;varying vec3 vI;varying float vT2;\n" + h.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      {vec2 p=vI.xz*3.1+.35*vec2(sin(vI.z*7.),sin(vI.x*6.));float cl=.5+.5*sin(p.x*2.3+2.*sin(p.y*1.9));diffuseColor.rgb*=.90+.10*cl;diffuseColor.a*=.86+.14*cl;if(vT2>.5){vec4 bl=texture2D(tB,vec2((vI.x+2.5)/5.,-vI.z/3.));diffuseColor.rgb=mix(diffuseColor.rgb,bl.rgb,bl.a*.9);diffuseColor.a=max(diffuseColor.a,bl.a*.9);}float hd=distance(vI.xz,uH.xy)+.012*sin(vI.x*31.)*sin(vI.z*27.+1.);diffuseColor.a*=smoothstep(uH.z,uH.z+.03,hd);if(diffuseColor.a<.02)discard;}`); };
    iceM = new T.Mesh(g, M); iceM.receiveShadow = true; iceM.frustumCulled = false; iceM.renderOrder = -4.5; iceM.visible = false; scene.add(iceM);
  }
  function drawIce() { if (!iceM) return; iceM.visible = ice > .01; if (!iceM.visible) return; UH.value.set(hole.x, hole.z, hole.r); const P = iceM.geometry.attributes.position, top = TOP(); for (let k = 0; k < ip.length / 3; k++) { const x = ip[k * 3], z = ip[k * 3 + 2], q = at(clamp(x, -2.49, 2.49), Math.min(z, -.005)), t = q >= 0 && wetC[q] ? thick(x, z, start[q], true) : 0; P.array[k * 3 + 1] = top + (ip[k * 3 + 1] ? -.075 * ice * t : 0); ia[k * 4 + 3] = t * (ip[k * 3 + 1] ? .7 : .30 + .5 * Math.min(1, ice * 1.3)); } P.needsUpdate = iceM.geometry.attributes.color.needsUpdate = true; }

  // ---- snow in the air: restored original soft feathered snow flakes (kicked up, shaken off, crumbling)
  const NP = 480, pp = new Float32Array(NP * 3).fill(-9), ps = new Float32Array(NP), pv = Array.from({ length: NP }, () => [0, 0, 0, 0]); let pn = 0, live = 0;
  const pgeo = new T.BufferGeometry; pgeo.setAttribute("position", new T.BufferAttribute(pp, 3)); pgeo.setAttribute("s", new T.BufferAttribute(ps, 1));
  const pMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { l: { value: 1 }, c: { value: new T.Color(0xf0f6ff) } },
    vertexShader: "attribute float s;varying float vA;void main(){vA=clamp(s*95.,.25,1.);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(s*1980./-p.z,1.5,24.);}",
    fragmentShader: "uniform float l;uniform vec3 c;varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.18,d)*vA*.88;if(a<.01)discard;gl_FragColor=vec4(c*(.30+.75*l),a);}"
  });
  const pts = new T.Points(pgeo, pMat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  function bit(x, y, z, vx, vy, vz, s) { const i = pn = (pn + 1) % NP; pp.set([x, y, z], i * 3); pv[i] = [vx, vy, vz, 1]; ps[i] = s; live = 2; }
  /** feet or bodies throw up what lies there: deeper snow and more speed give more; dx,dz = the way it is thrown */
  function kick(x, y, z, n, f, dx = 0, dz = 0) { const d = depth(x, z); if (d < .004) return false; n = Math.min(80, Math.ceil(n * (2.5 + d * 80))); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), r = f * rnd(.2, 1.3); bit(x + rnd(-.03, .03), Math.max(y, gh0(x, z) + d * .6) + .01, z + rnd(-.03, .03), Math.cos(a) * r + dx * rnd(.4, 1), f * rnd(1.2, 4.0) + .12, Math.sin(a) * r + dz * rnd(.4, 1), rnd(.0045, .013)); } return true; }
  /** a foot goes in: packed at the bottom, pushed up around the edge */
  function press(x, z, r, deep, rim = 1) { const a = (x + 2.5) / 5 * NX, b = -z / 3 * NY, q = r / 5 * NX, n = Math.ceil(q * 1.8); let out = 0; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const p = (a | 0) + i, w = (b | 0) + j; if (p < 0 || w < 0 || p >= NX || w >= NY) continue; const d = Math.hypot(p + .5 - a, w + .5 - b) / q, k = w * NX + p; if (d < 1) { const t = Math.min(S[k], mix(S[k], S[k] * .28, deep * (1 - d * d * .35))); out += S[k] - t; S[k] = t; } else if (d < 1.7 && S[k] > .004) S[k] = Math.min(MAX * 1.5, S[k] + rim * .16 * S[k] * Math.sin((d - 1) / .7 * Math.PI) * deep); } dirty = true; return out; }
  function heap(x, z, r, h) { const a = (x + 2.5) / 5 * NX, b = -z / 3 * NY, q = r / 5 * NX, n = Math.ceil(q); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const p = (a | 0) + i, w = (b | 0) + j; if (p < 0 || w < 0 || p >= NX || w >= NY) continue; const k = w * NX + p, d = Math.hypot(i, j) / q; if (d < 1 && (!wetC[k] || solid(X(p), Z(w)))) S[k] = Math.min(MAX * 1.7, S[k] + h * (1 - d * d) * rnd(.75, 1.2)); } dirty = true; }
  function crack(x, z, r) { if (ice < .03 || phase !== "open" && solid(x, z)) return; for (const b of broken) if (Math.hypot(b.x - x, b.z - z) < r * .6) { b.t = 0; return; } if (broken.length > 14) broken.shift(); broken.push({ x, z, r, r0: r, t: 0 }); for (let i = 0; i < 14; i++) bit(x + rnd(-r, r), TOP(), z + rnd(-r, r), rnd(-.3, .3), rnd(.2, .9), rnd(-.3, .3), rnd(.008, .02)); iceT = 9; }

  // ---- branches, stumps and rock tops: places in the picture that face the sky and have nothing right above them
  /** single dots of a needle or a stalk are too small to stand free: they get the depth of what is round them, so that snow covers them and does not break up into grains */
  function calm(p, W, H) {
    const D = new Float32Array(W * H), px = W / 5; for (let k = 0; k < D.length; k++) D[k] = 7 + 20 * (p[k * 4] * 256 + p[k * 4 + 1]) / 65535; const q = new Float32Array(8), O = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]; let ch = 0;
    for (let turn = 0; turn < 2; turn++) { const A = D.slice(); for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i, d = A[k]; if (d > 10.62 || d < 7.68) continue; let n = 0; for (let e = 0; e < 8; e++) { q[e] = A[k + O[e]]; if (Math.abs(q[e] - d) < .08) n++; } if (n > 2) continue; const x = ((i + .5) / W * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / H * 2) * 2 * d / 7.6; if (n > (y - gh0(x, 7.6 - d) < .35 ? 2 : 1)) continue; q.sort(); D[k] = q[4]; ch++; } }
    { const w = [], A = D.slice(); for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) { const k = j * W + i, d = A[k]; if (d > 10.5 || d < 7.68) continue; let n = 0; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) if (Math.abs(A[k + b * W + a] - d) < .09) n++; if (n > 13) continue; const x = ((i + .5) / W * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / H * 2) * 2 * d / 7.6, u = y - gh0(x, 7.6 - d); if (u > .22 || u < .012) continue; w.length = 0; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) w.push(A[k + b * W + a]); w.sort((a, b) => a - b); if (w[16] > d + .04 && w[16] < 10.6) { D[k] = w[16]; ch++; } } }
    for (let k = 0; k < D.length; k++) { const v = Math.round((D[k] - 7) / 20 * 65535); p[k * 4] = v >> 8; p[k * 4 + 1] = v & 255; } count.dots = ch; return p;
  }
  const count = { drops: 0, onBacks: 0, prints: 0, kicks: 0, dots: 0 };
  const pads = []; { const im = c.zImage, cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0); const pic = g.getImageData(0, 0, cv.width, cv.height), p = calm(pic.data, cv.width, cv.height), V = .052, m = new Map, W_ = cv.width, H_ = cv.height, dep = (i, j) => { if (i < 0 || j < 0 || i >= W_ || j >= H_) return 27; const k = (j * W_ + i) * 4; return 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; }, px = W_ / 5, wide = (i, j, d) => { let a = 0, b = 0; const n = Math.round(.07 * px); while (a < n && Math.abs(dep(i - a - 1, j) - d) < .05) a++; while (b < n && Math.abs(dep(i + b + 1, j) - d) < .05) b++; return [(a + b) / 2 / px, (b - a) / 2 / px]; }; for (let j = 0; j < cv.height; j += 2) for (let i = 0; i < cv.width; i += 2) { const k = (j * cv.width + i) * 4, d = 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; if (d > 10.5 || d < 7.68) continue; const x = ((i + .5) / cv.width * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / cv.height * 2) * 2 * d / 7.6, z = 7.6 - d; if (Math.abs(x) > 2.4 || y > 3.9 || y < gh0(x, z) + .1 || inPool(x, z) && y < WS + .06 || dep(i, j - Math.round(.03 * px)) < d + .09 || dep(i, j - Math.round(.06 * px)) < d + .09) continue; const q = Math.floor(x / V) + "," + Math.floor(z / V), e = m.get(q) || m.set(q, new Map).get(q), iy = Math.floor(y / V), o = e.get(iy); if (!o) e.set(iy, { n: 1, x, y, z, i, j, d }); else { o.n++; if (y > o.y) { o.x = x; o.y = y; o.z = z; o.i = i; o.j = j; o.d = d; } } }
    if (c.sky && c.sky.z) { g.putImageData(pic, 0, 0); const q = new T.CanvasTexture(cv); q.colorSpace = T.NoColorSpace; q.minFilter = q.magFilter = T.NearestFilter; q.generateMipmaps = false; q.needsUpdate = true; c.sky.z.value = q; if (c.sky.zs) c.sky.zs.value = q; }
    // how much snow a point of the picture can carry: most right under the sky, less further below the top edge of a branch
    { const K = new Uint8Array(W_ * H_), O = new Uint8Array(W_ * H_), cap = Math.round(.045 * px); for (let i = 0; i < W_; i++) { let run = 99; for (let j = 2; j < H_; j++) { const k = (j * W_ + i) * 4, d = 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; if (d > 10.5 || d < 7.68) { run = 99; continue; } const up1 = dep(i, j - Math.round(.018 * px)), up2 = dep(i, j - Math.round(.04 * px)); if (up1 > d + .07 && up2 > d + .07) run = 0; else if (Math.abs(dep(i, j - 1) - d) > .07) run = Math.min(99, run + 2); else run++; if (run > cap) continue; const x = ((i + .5) / W_ * 2 - 1) * 2.5 * d / 7.6, z = 7.6 - d, y = 2 + (1 - (j + .5) / H_ * 2) * 2 * d / 7.6; if (Math.abs(x) > 2.45 || y < gh0(x, z) + .05 || inPool(x, z) && y < WS + .04) continue; O[j * W_ + i] = 255 * (1 - run / (cap + 1)); } }
      { const ok = new Uint8Array(W_ * H_), w = [1, 4, 6, 4, 1]; for (let k = 0; k < ok.length; k++) { const d = 7 + 20 * (p[k * 4] * 256 + p[k * 4 + 1]) / 65535; ok[k] = d <= 10.5 && d >= 7.68 ? 1 : 0; }   // tufts instead of grains; nothing next to the branch
        const soft = (A, st) => { const R_ = new Float32Array(A.length); for (let k = 2 * W_; k < A.length - 2 * W_; k++) { if (!ok[k]) continue; let s = 0, n = 0; for (let e = -2; e < 3; e++) { const q = k + e * st; if (ok[q]) { s += A[q] * w[e + 2]; n += w[e + 2]; } } R_[k] = s / n; } return R_; };
        const R_ = soft(soft(O, 1), W_); for (let j = 0; j < H_; j++) for (let i = 0; i < W_; i++) K[(H_ - 1 - j) * W_ + i] = Math.min(255, R_[j * W_ + i] * 1.15); }
      if (c.sky) { const q = new T.DataTexture(K, W_, H_, T.RedFormat, T.UnsignedByteType); q.magFilter = q.minFilter = T.LinearFilter; q.unpackAlignment = 1; q.needsUpdate = true; c.sky.sm.value = q; } }
    for (const e of m.values()) { const l = [...e.keys()].sort((a, b) => b - a); l.forEach((iy, n) => { const o = e.get(iy); if (e.has(iy + 1) || e.has(iy + 2) && n) return; const [w, s] = wide(o.i, Math.min(H_ - 1, o.j + 2), dep(o.i, Math.min(H_ - 1, o.j + 2))); if (w < .012) return; pads.push({ x: o.x + s, y: o.y, z: o.z, open: n ? .45 : 1, L: 0, cap: rnd(.5, 1), r: Math.min(.062, w * 1.1) * rnd(.85, 1.1), a: rnd(-.25, .25), sx: rnd(1, 1.25) }); }); }
    for (let i = pads.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[pads[i], pads[j]] = [pads[j], pads[i]]; } pads.length = Math.min(pads.length, 760); }
  const lump = new T.IcosahedronGeometry(1, 2); { const q = lump.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), n = 1 + .13 * Math.sin(x * 4.1 + z * 2.3) + .1 * Math.sin(z * 5.2 - x * 1.7); q.setXYZ(i, x * n, y > 0 ? y * n : y * .35, z * n); lump.attributes.normal.setXYZ(i, x, y, z); } }
  const lm = new T.MeshStandardMaterial({ color: 0xe6edf8, roughness: .92 }), NF = 26, lumps = new T.InstancedMesh(lump, lm, pads.length + NF); lumps.frustumCulled = false; lumps.castShadow = false; lumps.receiveShadow = true; lumps.visible = false; scene.add(lumps); const fall = Array.from({ length: NF }, () => ({ on: false })), M4 = new T.Matrix4, Q = new T.Quaternion, UP = new T.Vector3(0, 1, 0), P3 = new T.Vector3, S3 = new T.Vector3;
  const put = (i, x, y, z, a, sx, sy, sz) => lumps.setMatrixAt(i, M4.compose(P3.set(x, y, z), Q.setFromAxisAngle(UP, a), S3.set(sx, sy, sz))), padAt = i => { const p = pads[i], f = Math.sqrt(p.L); put(i, 0, -9, 0, 0, .001, .001, .001); };
  for (let i = 0; i < pads.length; i++) padAt(i); for (let i = 0; i < NF; i++) put(pads.length + i, 0, -9, 0, 0, .001, .001, .001); let padT = 0, padDirty = false;
  function release(i) { const p = pads[i]; if (p.L < .15) return; const f = fall.find(q => !q.on); if (!f) return; Object.assign(f, { on: true, x: p.x, y: p.y, z: p.z + .02, vx: rnd(-.08, .08), vy: 0, vz: rnd(0, .12), a: p.a, m: p.L, r: p.r, from: p, t: 0 }); p.L *= rnd(0, .25); for (let n = 0; n < 8; n++) bit(p.x + rnd(-.04, .04), p.y, p.z + .03, rnd(-.12, .12), rnd(-.1, .2), rnd(-.05, .15), rnd(.005, .012)); padAt(i); padDirty = true; count.drops++; }
  /** a heavy landing shakes the branches near it */
  const crowns = () => { if (c.sky) { let s = 0; for (const p of pads) s += p.L / p.open; c.sky.sa.value = pads.length ? Math.min(1, s / pads.length * 1.15) : 0; c.sky.ic.value = ice; } };
  function thump(x, z) { pads.forEach((p, i) => { if (p.L > .2 && Math.hypot(p.x - x, p.z - z) < .9 && Math.random() < .45) release(i); }); }
  function fallStep(dt) { fall.forEach((f, n) => { if (!f.on) return; f.t += dt; f.vy -= 7 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z = Math.min(-.05, f.z + f.vz * dt); if (Math.random() < dt * 30) bit(f.x + rnd(-.03, .03), f.y + .03, f.z, rnd(-.05, .05), f.vy * .4, rnd(-.05, .05), rnd(.005, .011)); let hit = false;
      for (const a of animals) if (!hit && a.state !== "caught" && Math.abs(f.y - a.c.y) < a.h * .5 && Math.hypot(f.x - a.c.x, f.z - a.c.z) < a.len * .28) { hit = true; a.snow = Math.min(1, (a.snow || 0) + .35 * f.m); a.touch = 1; count.onBacks++; }
      for (const b of beasts) if (!hit && f.y < b.y + .5 && f.y > b.y + .2 && Math.hypot(f.x - b.x, f.z - b.z) < .22) { hit = true; b.snow = Math.min(1, (b.snow || 0) + .25 * f.m); b.touch && b.touch(.25); count.onBacks++; }
      if (!hit && f.t > .12) pads.forEach((p, i) => { if (!hit && p !== f.from && f.y < p.y + .02 && f.y > p.y - .08 && Math.hypot(p.x - f.x, p.z - f.z) < .07) { p.L > .3 ? release(i) : (p.L = Math.min(1, p.L + f.m * .3), padAt(i), padDirty = true); f.m *= .75; f.from = p; f.vy *= .5; if (f.m < .15) hit = true; } });
      const g = c.gh(f.x, f.z), k = at(f.x, f.z), water = k >= 0 && wetC[k] && !solid(f.x, f.z), y = water ? TOP() : g + depth(f.x, f.z) * .7; if (f.y < y) { hit = true; if (water) { c.sip(f.x, f.z, 2); crack(f.x, f.z, .06); } else { heap(f.x, f.z, f.r * 1.5, .028 * f.m); kick(f.x, y, f.z, 5, .16); } }
      if (hit) { for (let i = 0; i < 12; i++) bit(f.x + rnd(-.05, .05), f.y + .01, f.z + rnd(-.04, .04), rnd(-.35, .35), rnd(.05, .55), rnd(-.3, .3), rnd(.006, .015)); f.on = false; put(pads.length + n, 0, -9, 0, 0, .001, .001, .001); } else { const s = f.r * (.55 + .4 * f.m); put(pads.length + n, f.x, f.y, f.z, f.a += dt * 3, s, s * .7, s); } padDirty = true; }); }

  // ---- animals: a thin layer on the back while they stand in it, shed when they run, washed off in water
  function wear(o, dt, x, z, v, run, wet, len, y) { let s = o.snow ?? (c.always ? rnd(.35, .5) : 0); const sn = c.snow(); if (wet) s = Math.max(0, s - dt / 1.5); else { if (sn > .02) s += (.75 - Math.min(.75, s)) * Math.sqrt(sn) * (1 - shelter(x, z) * .8) * dt / 60; const low = c.always ? .22 : 0, loss = v > run ? 1 / 7 : v > .02 ? (c.always ? 1 / 2600 : 1 / 1000) : sn > .02 ? 0 : c.always ? 1 / 4000 : 1 / 900; if (s > low && loss) { s = Math.max(low, s - dt * loss * (.3 + s)); if (v > run && s > .08 && Math.random() < dt * 26 * s) { const q = rnd(-.3, .3) * len, w = o.yaw; bit(x + Math.sin(w) * q + rnd(-.04, .04), y + rnd(-.02, .03), z + Math.cos(w) * q, -Math.sin(w) * v * .3, rnd(.05, .3), -Math.cos(w) * v * .3, rnd(.006, .013)); } } } o.snow = s; return s; }
  let restT = 0; function bodies(dt) {
    restT += dt; const rest = restT > .5; if (rest) restT = 0;
    for (const a of animals) { const wet = a.state === "swim", s = wear(a, dt, a.x, a.z, a.sp || 0, c.walkV * 1.5, wet, a.len, a.c.y + a.h * .35); if (!a.snU) a.snU = a.ms.filter(m => m.u && m.u.uSnB).map(m => m.u.uSnB); for (const q of a.snU) q.value = s; if (wet) crack(a.x, a.z, .15); else if (a.state === "drink" && phase === "open") crack(a.x + Math.sin(a.yaw) * a.len * .5, a.z + Math.cos(a.yaw) * a.len * .5, .07); if (rest && a.state === "sleep") press(a.x, a.z, a.len * .2, .15, 0); }
    for (const b of beasts) { const v = Math.hypot(b.vx || 0, b.vz || 0), s = wear(b, dt, b.x, b.z, v, .3, false, .9, b.y + .42); if (!b.snU) { b.snU = { value: 0 }; for (const m of b.mats || []) dress(m, b.snU); if (b.g) b.g.traverse(o => { if (o.isMesh) soft(o.geometry); }); } b.snU.value = s; if (b.state === "drink" && b.mouth && phase === "open") crack(b.mouth.x, b.mouth.z, .09); if (rest && b.parts && (b.state === "sleep" || b.corpse)) for (const [x, z, r] of b.parts()) press(x, z, r * .75, .15, 0); /* no rim: twice a second it would grow into a wall round the body */ }
  }

  // ---- where animals may go changes with the ice
  const icy = k => phase === "ice" && c.wade[k] && gh0(cx(k), cz(k)) < WS + .02 && solid(cx(k), cz(k)), onIce = o => inPool(o.x, o.z) && gh0(o.x, o.z) < WS - .005;
  function phaseTo(p) { phase = p; c.chart(p === "ice" ? icy : p === "leave" ? icyWas : null, p === "leave"); if (p !== "leave") for (const b of beasts) b.survey && b.survey(); iceT = 9; } const icyWas = k => c.wade[k] && gh0(cx(k), cz(k)) < WS + .02 && Math.hypot(cx(k) - hole.x, cz(k) - hole.z) > hole.r + .03;
  /** the hole goes where most animals already know a place to drink */
  function dig() { const l = []; for (const b of beasts) if (b.sips) l.push(...b.sips()); const f = c.shore.map(q => [q.x + Math.sin(q.an) * q.rr, q.z + Math.cos(q.an) * q.rr]), from = l.length ? l : f; let bs = -1; for (let i = 0; i < Math.min(from.length, 120); i++) { const q = from[Math.random() * from.length | 0]; let n = 0; for (const p of l) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < .13) n += 1; for (const p of f) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < .2) n += 3; if (n > bs) { bs = n; hole.x = q[0]; hole.z = q[1]; } } } if (WS) dig();
  let leaveT = 0; function freeze(dt) {
    if (!WS) return; const sn = c.snow(), cold = sn > .02 || c.freezing(); let on = false; for (const o of [...animals, ...beasts]) if (onIce(o)) on = true;
    ice = clamp(ice + (cold ? dt / 2600 * (1.15 - ice) : -dt / 16000), phase !== "open" && on ? .35 : 0, 1); for (let i = broken.length - 1; i >= 0; i--) { const b = broken[i]; b.t += dt; if (cold) b.r = b.r0 * (1 - b.t / 700); if (b.r <= 0 || !ice) broken.splice(i, 1); }
    if (phase === "open" && ice > SAFE) { broken.length = 0; phaseTo("ice"); } else if (phase === "ice" && ice < SAFE - .12) phaseTo("leave"); else if (phase === "leave") { if (ice > SAFE) phaseTo("ice"); else if (!on) phaseTo("open"); else if ((leaveT -= dt) < 0) { leaveT = 4; for (const b of beasts) if (onIce(b)) b.ashore && b.ashore(k => icyWas(k)); for (const a of animals) if (onIce(a) && ["idle", "look", "roam"].includes(a.state)) c.wander(a); } }
  }

  let acc = 0; function lay(dt) {
    const sn = c.snow(), cold = sn > .02 || c.freezing(), r = sn > .02 ? RATE * Math.sqrt(sn) * dt : 0, m = sn > .02 ? 0 : c.always ? 0 : cold ? .004 / 3600 * dt : .03 / 3600 * dt, top = WS ? TOP() : 0; let any = 0;
    for (let k = 0; k < N; k++) { let s = S[k]; if (wetC[k]) { const f = thick(X(k % NX), Z(k / NX | 0), start[k]); B[k] = smax(top, G0[k], .02); if (f <= .3) { S[k] = 0; continue; } } if (bank[k]) B[k] = mix(B0[k], smax(top, B0[k], .02), Math.min(1, ice * 3)); const rim = WS ? clamp((Math.hypot(X(k % NX) - hole.x, Z(k / NX | 0) - hole.z) - hole.r - .02) / .15, 0, 1) : 1, cap = MAX * hold[k] * rim * rim * (3 - 2 * rim); if (rim < 1 && s > cap) s = cap; if (r && s < cap) s += r * take[k] * (1 - s / cap); else if (s > cap) s -= (s - cap) * Math.min(1, dt / 3000); s = Math.max(0, s - m); S[k] = s; if (s > any) any = s; }
    if (sn > .02) {
      // Fresh snowfall physically layers up and smoothly fills in pressed snow footprints!
      const fill = clamp(Math.sqrt(sn) * dt * .22, 0, .25);
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i, avg = (S[k - 1] + S[k + 1] + S[k - NX] + S[k + NX]) * .25;
        if (avg > S[k] + .0006) S[k] += (avg - S[k]) * fill;
      }
    }
    mesh.visible = any > .001; average(); dirty = true; if (iceM) drawIce();
  }
  function up() { for (let k = 0; k < N; k++) { data[k * 2] = S[k]; data[k * 2 + 1] = B[k]; } tx.needsUpdate = true; dirty = false; upT = 0; }
  function step(dt) {
    const sn = c.snow(); freeze(dt); acc += dt; if (acc > 2 || iceT > 1) { lay(acc); acc = 0; iceT = 0; }
    padT += dt; if (padT > 1) { const q = padT; padT = 0; pads.forEach((p, i) => { const was = p.L; if (sn > .02) p.L = Math.min(1, p.L + Math.sqrt(sn) * p.open * q / 1700); else p.L = Math.max(0, p.L - q / (c.always ? 1e9 : c.freezing() ? 40000 : 5000)); const over = p.L > p.cap ? 1 / 40 : !c.freezing() && sn < .02 && p.L > .2 ? 1 / 1500 : p.L > .35 ? 1 / 9000 : 0; if (over && Math.random() < q * over) release(i); else if (Math.abs(p.L - (p.shown ?? 0)) > .01 || was && !p.L) { padAt(i); p.shown = p.L; padDirty = true; } }); crowns(); } lumps.visible = fall.some(f => f.on);
    fallStep(dt); if (padDirty) { lumps.instanceMatrix.needsUpdate = true; padDirty = false; } bodies(dt);
    if (live > 0) { live = 0; pMat.uniforms.l.value = c.light(); pMat.uniforms.c.value.copy(TINT.value || new T.Color(0xf0f6ff)); for (let i = 0; i < NP; i++) { const k = i * 3; if (pp[k + 1] < -5) continue; live = 2; const v = pv[i]; for (let j = 0; j < 3; j++) { v[j] *= Math.exp(-(j === 1 ? 1.2 : 2.4) * dt); } v[1] -= 4.5 * dt; for (let j = 0; j < 3; j++) pp[k + j] += v[j] * dt; const x = pp[k], z = pp[k + 2], q = at(x, z), y = q < 0 ? gh0(x, z) : B[q] + S[q]; if (pp[k + 1] < y) { if (q >= 0 && S[q] > .003 && S[q] < MAX) S[q] += .0012; pp[k + 1] = -9; } } pgeo.attributes.position.needsUpdate = pgeo.attributes.s.needsUpdate = true; }
    pts.visible = live > 0; upT += dt; if (dirty && upT > .13) up(); const cu = c.colour(); if (TONE) { const q = tone(c.light()); cu.r *= q[0]; cu.g *= q[1]; cu.b *= q[2]; if (c.sky && c.sky.li) c.sky.li.value = mix(.3, 1, c.light()) * (1 + (q[1] - 1) * .5); } mat.color.copy(cu); lm.color.copy(cu); if (TONE && c.lit && c.sky && c.sky.cp) { const q = c.lit(), s = v => Math.pow(Math.min(1, v), 1 / 2.2) * 1.03; c.sky.cp.value.set(s(cu.r * q[0]), s(cu.g * q[1]), s(cu.b * q[2])); } TINT.value = cu;
    if (!c.test && (saveT += dt) > 30) { saveT = 0; let d = 0; for (let k = 0; k < N; k += 97) d += S[k]; localStorage["snow_" + c.kind] = JSON.stringify({ d: d / (N / 97) / MAX, ice, pad: pads.reduce((a, p) => a + p.L, 0) / (pads.length || 1), cover: c.cover.value, t: Date.now() }); }
  }
  let saveT = 0;
  /** lay down a given state at once: d = 0..1 of medium snow, i = ice 0..1, p = load of the branches */
  function set(d, i = ice, p = d) { ice = clamp(i, 0, 1); for (let k = 0; k < N; k++) S[k] = MAX * hold[k] * clamp(d * take[k], 0, 1); pads.forEach((q, n) => { q.L = clamp(p * q.open * rnd(.7, 1.1), 0, q.cap); padAt(n); q.shown = q.L; }); padDirty = true; crowns(); freeze(.001); lay(.001); up(); }
  if (!c.test) try { const o = JSON.parse(localStorage["snow_" + c.kind] || "null"); if (o) { const h = (Date.now() - o.t) / 36e5, f = Math.exp(-h / 10); if (f > .05) { set(o.d * f, o.ice * f, o.pad * f); c.cover.value = Math.max(c.cover.value, o.cover * f); } } } catch { }
  // a cold tank is never bare: some snow lies there already, and the lake is frozen but for the drinking hole
  if (c.always) { let d = 0; for (let k = 0; k < N; k += 97) d += S[k]; d /= N / 97 * MAX; if (d < .34 || ice < .78) set(Math.max(d, .42), Math.max(ice, .85), Math.max(.55, d)); c.cover.value = Math.max(c.cover.value, .6); }
  lay(.001); up();
  return { lift, depth, step, set, tx, press: (x, z, r, d) => { if (depth(x, z) < .003) return false; count.prints++; press(x, z, r * 1.25, clamp(.75 + d * .5, 0, 1)); return true; }, kick: (...a) => { const ok = kick(...a); if (ok) count.kicks++; return ok; }, crack, thump, release, pads, count, hole, broken, S, get ice() { return ice; }, set ice(v) { ice = v; iceT = 9; }, get phase() { return phase; }, onIce };
}
window.Snow = { make, dress, soft };
})();
