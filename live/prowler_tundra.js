/* Land hunters that bite: Nargacuga and the monsters after it. Needs data_<name>.js (and brain/flybrain_data.js + flybrain.js for its mind).
   const d = await Prowler.make(THREE, api, "nargacuga");  d.step(dt, time) every frame;  d.touch(0..1) when a hand or something falling bumps it.
   Where the feet and the mouth are, and when a bite strikes, is measured in the model and its own clips. The way-finding is the same as the Daimyo's (daimyo.js). */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt)), ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), img = u => new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = u; });
async function model(T, b64, o) {   // one glb -> shared shapes, materials and clips; build() gives a new animated copy
  const buf = bytes(b64).buffer, dv = new DataView(buf), jl = dv.getUint32(12, true), G = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl;
  const acc = i => { const a = G.accessors[i], v = G.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type] * a.count, C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new C(buf.slice(bin + v.byteOffset, bin + v.byteOffset + n * C.BYTES_PER_ELEMENT)); };
  const tex = (im, srgb) => { const t = new T.Texture(im); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; }, mats = [];
  for (const m of G.materials) {
    let map = o.map;
    if (!map) { const v = G.bufferViews[G.images[G.textures[m.pbrMetallicRoughness.baseColorTexture.index].source].bufferView], u = URL.createObjectURL(new Blob([new Uint8Array(buf, bin + v.byteOffset, v.byteLength)], { type: "image/png" })); map = tex(await img(u), true); URL.revokeObjectURL(u); }
    const nu = o.nrms && o.nrms[m.name], M = new T.MeshStandardMaterial({ map, normalMap: o.nrm || (nu ? tex(await img(nu)) : null), roughness: o.rough, side: T.DoubleSide, alphaTest: o.cut || 0 }), t = o.tint || [1, 1, 1];
    M.color.setRGB(t[0] * o.bright, t[1] * o.bright, t[2] * o.bright);
    M.name = m.name; mats.push(M);
  }
  const J = G.skins[0].joints, ibm = acc(G.skins[0].inverseBindMatrices), clips = {};
  for (const a of G.animations) {
    const tr = []; let dur = 0, way = null;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler], t = acc(s.input), v = acc(s.output), n = G.nodes[c.target.node].name; dur = Math.max(dur, t[t.length - 1]);
      if (n === "MH_ROOT" && c.target.path === "translation") { way = { t, v: v.slice() }; for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; } }   // the page moves it, the clip only goes up and down
      tr.push(c.target.path === "rotation" ? new T.QuaternionKeyframeTrack(n + ".quaternion", t, v) : new T.VectorKeyframeTrack(n + ".position", t, v));
    }
    clips[a.name] = new T.AnimationClip(a.name, dur, tr); clips[a.name].way = way;
  }
  const geos = G.meshes.map(m => { const p = m.primitives[0], g = new T.BufferGeometry; for (const [k, n, q] of [["POSITION", "position", 3], ["NORMAL", "normal", 3], ["TEXCOORD_0", "uv", 2], ["JOINTS_0", "skinIndex", 4], ["WEIGHTS_0", "skinWeight", 4]]) g.setAttribute(n, new T.BufferAttribute(acc(p.attributes[k]), q)); g.setIndex(new T.BufferAttribute(acc(p.indices), 1)); return [g, mats[p.material]]; });
  // calm and angry are two shapes of the same body: the file holds the angry one plus how far each point moves when it calms down
  for (const c of o.calm || []) { const g = geos[c.mesh][0], i = new Uint32Array(bytes(c.i).buffer), d = new Float32Array(bytes(c.d).buffer), a = new Float32Array(g.attributes.position.count * 3); i.forEach((v, k) => { a[v * 3] = d[k * 3]; a[v * 3 + 1] = d[k * 3 + 1]; a[v * 3 + 2] = d[k * 3 + 2]; }); g.morphAttributes.position = [new T.BufferAttribute(a, 3)]; g.morphTargetsRelative = true; g.userData.hide = c.hide; }
  const eye = o.glow && mats.find(m => m.name === "eye"), glow = { value: 0 }, hi = J.map(i => G.nodes[i].name).indexOf(o.glow || "-");
  if (hi >= 0) for (const [g, m] of geos) if (m.name === "body") {
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, h = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (si.array[i * 4 + k] === hi) w += sw.array[i * 4 + k]; h[i] = w * ease((p.getY(i) - 3.25) / .2) * ease((Math.abs(p.getX(i)) - .12) / .12); }
    g.setAttribute("aHead", new T.BufferAttribute(h, 1)); m.userData.key = "glow"; m.customProgramCacheKey = () => "glow";
    m.onBeforeCompile = s => { s.uniforms.uGlow = glow; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aHead;varying float vHead;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHead=aHead;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uGlow;varying float vHead;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{vec3 q=texture2D(map,vMapUv).rgb;float r=smoothstep(1.9,3.4,q.r/(max(q.g,q.b)+.012))*smoothstep(.05,.22,q.r);totalEmissiveRadiance+=vec3(1.,.02,.02)*r*vHead*uGlow*(.35+q.r*1.6);}"); };
  }
  return { clips, geos, build(scale) {
    const g = new T.Group, body = new T.Group, by = {}, bones = J.map(i => { const n = G.nodes[i], b = new T.Bone; b.name = n.name; b.position.fromArray(n.translation); b.quaternion.fromArray(n.rotation); by[n.name] = b; return b; });
    J.forEach((i, k) => (G.nodes[i].children || []).forEach(c => { const q = J.indexOf(c); if (q >= 0) bones[k].add(bones[q]); })); body.add(bones[0]); body.scale.setScalar(scale); g.add(body);
    const sk = new T.Skeleton(bones, J.map((_, k) => new T.Matrix4().fromArray(ibm, k * 16)));
    for (const [q, m] of geos) { const s = new T.SkinnedMesh(q, m); s.bind(sk, new T.Matrix4); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; body.add(s); }
    const soft = body.children.filter(s => s.isSkinnedMesh && s.geometry.morphAttributes.position);
    /** 0 calm (back fur flat, tail spikes away) .. 1 angry (both up, eyes glow red: em092_eyeglow) */
    const rage = v => { for (const s of soft) { s.morphTargetInfluences[0] = 1 - v; if (s.geometry.userData.hide) s.visible = v > .03; } glow.value = 1.5 * v; if (eye) { eye.emissive.setRGB(1, .013, .013); eye.emissiveIntensity = 2.2 * v; } };
    const mx = new T.AnimationMixer(body), act = {}; for (const n in clips) { act[n] = mx.clipAction(clips[n]); act[n].setEffectiveWeight(0); act[n].play(); }
    // the long blades of the wings: the clips let them stick up; calm they lie back along the body, in anger they stay as in the clip
    const blades = Object.entries(o.blades || {}).map(([n, tip]) => { const b = by[n], k = bones.indexOf(b); return { b, tip: new T.Vector3().fromArray(tip).applyMatrix4(sk.boneInverses[k]), raw: b.quaternion.clone(), put: new T.Quaternion(9, 9, 9, 9) }; }), v1 = new T.Vector3, v2 = new T.Vector3, ax = new T.Vector3, q1 = new T.Quaternion, q2 = new T.Quaternion;
    const fold = calm => { if (!blades.length) return; g.updateMatrixWorld(true); for (const f of blades) { const b = f.b; if (!b.quaternion.equals(f.put)) f.raw.copy(b.quaternion); b.quaternion.copy(f.raw); b.updateMatrixWorld(true); v1.setFromMatrixPosition(b.matrixWorld); v2.copy(f.tip).applyMatrix4(b.matrixWorld).sub(v1).normalize(); const e = Math.asin(clamp(v2.y, -1, 1)), over = (e - .2) * calm; if (over > 0) { ax.set(-v2.z, 0, v2.x).normalize(); q1.setFromAxisAngle(ax, -over); b.parent.getWorldQuaternion(q2); b.quaternion.premultiply(q2).premultiply(q1).premultiply(q2.invert()); b.updateMatrixWorld(true); } f.put.copy(b.quaternion); } };
    return { g, body, by, bones, sk, mx, act, rage, fold, w: {} };
  } };
}

// used only when the fly brain files are missing: the same outputs from a few plain rules
class SmallMind {
  constructor() { this.energy = rnd(.4, .7); this.water = rnd(.5, .8); this.tired = rnd(0, .3); this.asleep = false; this.n = 0; this.out = { forward: 0, turn: 0, flee: 0, eat: 0, drink: 0, rest: 0, chase: 0, jump: 0, stop: 0 }; }
  get hunger() { return 1 - this.energy; } get thirst() { return 1 - this.water; }
  step(dt, s) {
    const o = this.out, prey = Math.max(s.preyL, s.preyR), q = Math.sqrt(dt); this.n += -this.n * dt / 3 + .5 * q * rnd(-1, 1) * 1.7;
    o.eat = s.food ? 1 : 0; o.drink = s.water && this.thirst > .04 ? 1 : 0; o.chase = this.asleep ? 0 : clamp(prey * this.hunger * 1.6, 0, 1); o.jump = o.chase > .7 && prey > .85 ? 1 : 0;
    this.energy = clamp(this.energy - dt / 800 + o.eat * dt / 24, 0, 1); this.water = clamp(this.water - dt / 700 + o.drink * dt / 16, 0, 1); this.tired = clamp(this.tired + (this.asleep ? -dt / 60 : dt / 540), 0, 1);
    if (this.asleep ? this.tired < .04 || s.touch > .4 || s.light > .6 && this.tired < .5 : s.light < .4 && this.tired > .4 || this.tired > .92) this.asleep = !this.asleep;
    o.rest = this.asleep ? 1 : 0; o.forward = this.asleep ? 0 : clamp(.3 + .4 * this.n, 0, 1); o.turn = clamp(this.n + (s.preyR - s.preyL), -1, 1); return o;
  }
}

const NA = 16;
/** per monster. k: metres per raw unit; body: [x, z, highest step, may be over deep water]; stance: feet for the tilt; pace: metres per second forward, sideways, back and turning (radians) */
const WHO = {
  nargacuga: { k: .078, len: 1.27, night: true, wade: .10, head: "NK05", limbs: [["FL"], ["FR"], ["AL", "AL05", "AL06", "AL08"], ["AR", "AR05", "AR06", "AR08"]],
    body: [[0, 0, .12], [3, 1.6, .12], [-3, 1.6, .12], [2, -3, .12], [-2, -3, .12], [0, 5, .32, 1], [0, -7, .30, 1], [0, -10, .34, 1]], stance: [3, 1.6, 2, -3], spring: .48,
    pace: { calm: { f: .165, s: .06, b: .07, w: .6 }, stalk: { f: .13, s: .05, b: .06, w: .6 }, fast: { f: .5, s: .15, b: .12, w: 1.6 }, drag: { f: .12, s: .05, b: .06, w: .45 } } },
};

async function make(T, api, who) {
  const W = WHO[who], K = W.k, LEN = W.len, PACE = W.pace;
  const B = window.BEASTS[who], C = B.meta.clips, GX = api.GX, GY = api.GY, N = GX * GY, cell = api.cell, gh = api.gh, P = api.pool, V = () => new T.Vector3;
  const M = await model(T, B.glb, { nrms: Object.fromEntries(Object.entries(B.nrms).filter(q => q[1])), rough: .62, bright: api.bright || 1.25, cut: .4, calm: B.calm, blades: B.meta.blades, glow: B.meta.glow }), D = M.build(K), by = D.by, mats = [...new Set(M.geos.map(g => g[1]))];
  D.g.rotation.order = "YXZ"; api.scene.add(D.g);
  // what is under the pool water takes the colour of the water, more with depth
  const wet = { value: new T.Vector4(-9, 0, 0, 0) }; if (P) for (const m of mats) { const was = m.onBeforeCompile; m.onBeforeCompile = h => { was.call(m, h); h.uniforms.uWet = wet; h.vertexShader = h.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <project_vertex>", "#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;"); h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;uniform vec4 uWet;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif(vWp.y<uWet.x&&vWp.x>uWet.y&&vWp.x<uWet.z&&vWp.z>uWet.w){float q=uWet.x-vWp.y;gl_FragColor.rgb=mix(gl_FragColor.rgb*vec3(.80,.78,.55),vec3(.20,.15,.055),1.-exp(-(.35+q*3.2)));}"); }; }

  // ---- where it fits. Low stones can be stepped on, rock and trunks cannot
  const high = new Float32Array(N).fill(-1), seen = new Uint16Array(N), depth = api.depthUrl;
  if (depth) { const im = await img(depth), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(im, 0, 0); const p = q.getImageData(0, 0, c.width, c.height).data;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const k = (j * c.width + i) * 4, d = 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; if (d > 10.55 || d < 7.62) continue; const x = ((i + .5) / c.width * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / c.height * 2) * 2 * d / 7.6, e = cell(x, 7.6 - d); if (e < 0) continue; seen[e]++; high[e] = Math.max(high[e], y - gh(x, 7.6 - d)); } }
  const tall = new Uint8Array(N), S = api.solid || [], Gc = new Float32Array(N), G0 = new Float32Array(N), iced = new Uint8Array(N); for (let c = 0; c < N; c++) Gc[c] = G0[c] = gh(api.cx(c), api.cz(c));
  const blocks = () => { tall.fill(0); for (let i = 0; i < S.length; i += 3) { const c = cell(S[i] * .08, -S[i + 1] * .08); if (c < 0 || S[i + 2] * .08 - Gc[c] > .68 || iced[c] && S[i + 2] * .08 < Gc[c] - .02) continue; const a = c % GX, b = c / GX | 0; for (let v = Math.max(0, b - 1); v <= Math.min(GY - 1, b + 1); v++) for (let u = Math.max(0, a - 1); u <= Math.min(GX - 1, a + 1); u++) tall[v * GX + u] = 1; } }; blocks();
  const WL = P ? P[0] : -9, inPool = (x, z) => P && x > P[1] && x < P[2] && -z < P[3], WADE = W.wade, level = () => WL + (api.level ? api.level() || 0 : 0), deep = Float32Array.from({ length: N }, (_, c) => inPool(api.cx(c), api.cz(c)) ? Math.max(0, WL - Gc[c]) : 0), map = (st, dp) => { const m = new Uint8Array(N); for (let c = 0; c < N; c++) { const i = c % GX, j = c / GX | 0, h = seen[c] > 2 && !deep[c] ? high[c] + G0[c] - Gc[c] : 0; m[c] = i > 1 && j > 1 && i < GX - 2 && j < GY - 2 && !tall[c] && (dp || !(inPool(api.cx(c), api.cz(c)) && Gc[c] < WL - WADE)) && h < st && (api.walk[c] || seen[c] > 2 || inPool(api.cx(c), api.cz(c)) && Gc[c] < WL + .04) ? 1 : 0; } return m; };
  const seenMap = {}, BODY = W.body.map(([x, z, st, dp]) => [x * K, z * K, seenMap[st + '|' + !!dp] ||= map(st, !!dp)]);
  function fits(x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [px, pz, m] of BODY) { const e = cell(x + px * c + pz * s, z - px * s + pz * c); if (e < 0 || !m[e]) return false; } return true; }
  const ANG = a => a * 2 * Math.PI / NA, F = new Uint8Array(N * NA); let home = []; const field = () => { F.fill(0); home = []; for (let a = 0; a < NA; a++) for (let c = 0; c < N; c++) F[a * N + c] = fits(api.cx(c), api.cz(c), ANG(a)) ? 1 : 0;
  { const lab = new Uint8Array(N * NA); for (let s = 0; s < F.length; s++) if (F[s] && !lab[s]) { const q = [s]; lab[s] = 1; for (let n = 0; n < q.length; n++) { const v = q[n], c = v % N, a = v / N | 0, i = c % GX; for (const e of [i ? v - 1 : -1, i < GX - 1 ? v + 1 : -1, c >= GX ? v - GX : -1, c < N - GX ? v + GX : -1, (a + 1) % NA * N + c, (a + NA - 1) % NA * N + c]) if (e >= 0 && F[e] && !lab[e]) { lab[e] = 1; q.push(e); } } if (q.length > home.length) home = q; } F.fill(0); for (const v of home) F[v] = 1; } }; field();
  if (!home.length) throw new Error("no room for " + who);
  const stone = (x, z) => { const c = cell(x, z); return gh(x, z) + (c >= 0 && !deep[c] && seen[c] > 2 && high[c] > .035 && high[c] < .15 ? high[c] * .8 : 0); };
  const open = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .05); for (let i = 1; i < n; i++) { const c = cell(mix(x0, x1, i / n), mix(z0, z1, i / n)); if (c >= 0 && tall[c] && Gc[c] + (seen[c] > 2 ? high[c] : 1) > .9) return false; } return true; };

  // ---- the way there: a search over place and heading, a little per frame so the picture never waits for it
  const MV = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], price = rel => { const c = Math.cos(rel); return 1 + 2.6 * Math.sin(rel) ** 2 + (c < 0 ? 1.8 * -c : 0); }, costs = () => MV.map(([i, j]) => Array.from({ length: NA }, (_, a) => Math.hypot(i, j) * price(Math.atan2(i, -j) - ANG(a)))), COST = costs();   // it walks nose first
  const g = new Float64Array(N * NA), from = new Int32Array(N * NA), mark = new Int32Array(N * NA); let gen = 0, job = null, HQ = [], HV = [];
  const push = (k, v) => { let i = HQ.length; HQ.push(k); HV.push(v); while (i) { const p = i - 1 >> 1; if (HQ[p] <= k) break; HQ[i] = HQ[p]; HV[i] = HV[p]; i = p; } HQ[i] = k; HV[i] = v; };
  const pop = () => { const r = HV[0], k = HQ.pop(), v = HV.pop(), n = HQ.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && HQ[c + 1] < HQ[c]) c++; if (HQ[c] >= k) break; HQ[i] = HQ[c]; HV[i] = HV[c]; i = c; } HQ[i] = k; HV[i] = v; } return r; };
  const near = p => { let b = -1, bd = 9; const c = cell(p.x, p.z), a0 = Math.round(p.yaw / ANG(1)); if (c < 0) return -1; for (let da = -1; da <= 1; da++) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = c % GX + i, w = (c / GX | 0) + j; if (u < 0 || w < 0 || u >= GX || w >= GY) continue; const v = ((a0 + da) % NA + NA) % NA * N + w * GX + u; if (!F[v]) continue; const d = Math.hypot(api.cx(v % N) - p.x, api.cz(v % N) - p.z) + Math.abs(wrap(ANG(v / N | 0) - p.yaw)) * .1; if (d < bd && lineFree(p, { x: api.cx(v % N), z: api.cz(v % N), yaw: p.yaw + wrap(ANG(v / N | 0) - p.yaw) })) { bd = d; b = v; } } return b; };
  /** goal(x,z,yaw,node) -> true at a good end, far(x,z) = metres still to go at least */
  function plan(p, goal, far, done) { const s = near(p); if (s < 0) { done(null); return; } gen++; HQ = []; HV = []; g[s] = 0; from[s] = -1; mark[s] = gen; push(0, s); job = { p: { ...p }, goal, far, done, n: 0 }; }
  function search(max) {
    if (!job) return; const J = job;
    for (let n = 0; n < max; n++) {
      if (!HQ.length || J.n++ > 30000) { job = null; J.done(null); return; }
      const v = pop(); if (mark[v] === -gen) continue; mark[v] = -gen; const c = v % N, a = v / N | 0, i = c % GX, j = c / GX | 0;
      if (J.goal(api.cx(c), api.cz(c), ANG(a), v)) { job = null; const l = []; for (let q = v; q >= 0; q = from[q]) l.push({ x: api.cx(q % N), z: api.cz(q % N), yaw: ANG(q / N | 0) }); l.push(J.p); l.reverse(); J.done(l); return; }
      const go = (e, w) => { if (!F[e] || mark[e] === -gen) return; const k = g[v] + w; if (mark[e] !== gen || k < g[e]) { mark[e] = gen; g[e] = k; from[e] = v; push(k + J.far(api.cx(e % N), api.cz(e % N)) * 20, e); } };
      for (let m = 0; m < 8; m++) { const u = i + MV[m][0], w = j + MV[m][1]; if (u < 0 || w < 0 || u >= GX || w >= GY) continue; if (m > 3 && !(F[a * N + j * GX + u] && F[a * N + w * GX + i])) continue; go(a * N + w * GX + u, COST[m][a]); }
      go((a + 1) % NA * N + c, 2); go((a + NA - 1) % NA * N + c, 2);
    }
  }
  const lineCost = (p, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z), dy = q.yaw - p.yaw, n = Math.max(1, Math.ceil(d / .05)), h = Math.atan2(q.x - p.x, q.z - p.z); let s = 0; for (let i = 0; i < n; i++) s += price(h - p.yaw - dy * (i + .5) / n); return s / n * d * 20 + Math.abs(dy) / ANG(1) * 2; };
  const lineFree = (p, q) => { const n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .025, Math.abs(q.yaw - p.yaw) / .08)); for (let i = 1; i <= n; i++) if (!fits(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  /** rounds the corners and gives every bit of the way its own time, so speed follows from heading and turning */
  function lay(l, pace) {
    for (let i = 1; i < l.length; i++) l[i].yaw = l[i - 1].yaw + wrap(l[i].yaw - l[i - 1].yaw);
    const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + lineCost(l[i - 1], l[i])); const out = [l[0]]; for (let i = 0; i < l.length - 1;) { let j = i + 1; for (const s of [48, 32, 20, 12, 7, 4, 2]) { const e = Math.min(l.length - 1, i + s); if (e > i + 1 && lineCost(l[i], l[e]) <= (cum[e] - cum[i]) * 1.03 && lineFree(l[i], l[e])) { j = e; break; } } out.push(l[j]); i = j; }
    const r = [out[0]]; for (let i = 1; i < out.length; i++) { const p = out[i - 1], q = out[i], n = Math.max(1, Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .02, Math.abs(q.yaw - p.yaw) / .06))); for (let k = 1; k <= n; k++) r.push({ x: mix(p.x, q.x, k / n), z: mix(p.z, q.z, k / n), yaw: mix(p.yaw, q.yaw, k / n) }); }
    let best = r; for (const w of [7, 4, 2]) { let a = r; for (let it = 0; it < 2; it++) a = a.map((p, i) => { const m = Math.min(w, i, a.length - 1 - i); let x = 0, z = 0, y = 0; for (let k = i - m; k <= i + m; k++) { x += a[k].x; z += a[k].z; y += a[k].yaw; } const n = 2 * m + 1; return { x: x / n, z: z / n, yaw: y / n }; }); if (a.every((p, i) => !i || fits(p.x, p.z, p.yaw))) { best = a; break; } }
    const Q = PACE[pace], tm = [0]; for (let i = 1; i < best.length; i++) { const p = best[i - 1], q = best[i], d = Math.hypot(q.x - p.x, q.z - p.z), h = Math.atan2(q.x - p.x, q.z - p.z) - p.yaw, c = Math.cos(h), s = Math.sin(h); const u = d * Math.hypot(c / (c > 0 ? Q.f : Q.b), s / Q.s), t = Math.abs(q.yaw - p.yaw) / Q.w; const e = cell(q.x, q.z); tm.push(Math.max(.004, (Math.max(u, t) + .6 * Math.min(u, t)) * (1 + (e < 0 ? 0 : Math.min(.35, deep[e] * .9))))); }
    const sm = tm.map((_, i) => { if (!i) return 0; let s = 0, n = 0; for (let k = Math.max(1, i - 4); k <= Math.min(tm.length - 1, i + 4); k++) { s += tm[k]; n++; } return Math.max(s / n, tm[i]); }), at = [0]; for (let i = 1; i < sm.length; i++) at.push(at[i - 1] + sm[i]);
    return { p: best, at, end: at[at.length - 1], i: 1, t: 0 };
  }
  const along = (w, t, o = {}) => { t = clamp(t, 0, w.end); while (w.i < w.at.length - 1 && w.at[w.i] < t) w.i++; while (w.i > 1 && w.at[w.i - 1] > t) w.i--; if (w.p.length < 2) return Object.assign(o, w.p[0]); const p = w.p[w.i - 1], q = w.p[w.i], f = (t - w.at[w.i - 1]) / (w.at[w.i] - w.at[w.i - 1]); o.x = mix(p.x, q.x, f); o.z = mix(p.z, q.z, f); o.yaw = mix(p.yaw, q.yaw, f); return o; };

  // ---- the animal
  const st0 = api.start || (() => { const v = home[Math.random() * home.length | 0]; return { x: api.cx(v % N), z: api.cz(v % N), yaw: ANG(v / N | 0) }; })();
  const d = { g: D.g, len: LEN, pos: V(), ax: V(), x: st0.x, z: st0.z, y: gh(st0.x, st0.z), yaw: st0.yaw, state: "idle", clip: "idle", vx: 0, vz: 0, w: 0, meals: 0, tries: 0, drinks: 0, naps: 0, jumps: 0 };
  let pi = 0, ro = 0, air = 0, way = null, rate = 0, pace = "calm", timer = rnd(1, 3), touched = 0, prey = null, food = 0, water = 0, ready = 0, act = null, after = null, wait = 0, huntRest = 8, lift = 0, liftV = 0, jump = null, lunge = null, grabbed = null, thirstRest = 0, boredom = 0, time = 0, hop = 0, missed = 0, clipAge = 9, leap = 0, drip = 0;
  const mind = d.mind = api.minds && api.minds.Mind ? new api.minds.Mind({ predator: true, nocturnal: W.night, energy: .5, seed: api.seed ?? (Math.random() * 1e6 | 0) }) : new SmallMind;
  for (const n in D.act) if (!C[n].loop && !n.startsWith("turn_")) { D.act[n].setLoop(T.LoopOnce); D.act[n].clampWhenFinished = true; }
  D.w.idle = 1; D.act.idle.setEffectiveWeight(1);
  // the clip that is wanted fades in, all others fade out; together they always add up to one
  function play(n, sp, dt, k = 7) { if (n !== d.clip) { d.clip = n; clipAge = 0; } clipAge += dt; let sum = 0; for (const c in D.act) { const t = c === n ? 1 : 0; if (!t && !D.w[c]) continue; let w = damp(D.w[c] || 0, t, k, dt); if (w < .003) w = 0; D.w[c] = w; sum += w; } for (const c in D.act) { const w = D.w[c] || 0; D.act[c].enabled = w > 0; D.act[c].setEffectiveWeight(w / sum); } D.act[n].setEffectiveTimeScale(sp); }
  const start = (n, at = 0) => { const a = D.act[n]; a.reset(); a.play(); a.time = at; a.setEffectiveWeight(D.w[n] || 0); };
  const wayAt = (n, t) => { const w = M.clips[n].way; if (!w) return [0, 0]; const L = w.t.length; let i = 0; while (i < L - 2 && w.t[i + 1] < t) i++; const f = clamp((t - w.t[i]) / (w.t[i + 1] - w.t[i] || 1), 0, 1), o = i * 3; return [mix(w.v[o], w.v[o + 3], f) - w.v[0], mix(w.v[o + 2], w.v[o + 5], f) - w.v[2]]; };
  /** one movement from the file, start to end; the body goes where the clip takes it, as long as there is room */
  function once(n, o = {}) { act = { n, t: o.at || 0, sp: o.sp || 1, end: o.end || C[n].sec, k: o.k || 6, scale: o.scale ?? 1, tick: o.tick, last: null }; act.last = wayAt(n, act.t); start(n, act.t); after = o.then || null; way = null; rate = 0; d.state = o.state || n; }

  // ---- measured in the model: where the feet touch the ground, where the mouth is, and how a bite reaches
  const inv = {}; D.sk.bones.forEach((b, i) => inv[b.name] = D.sk.boneInverses[i]);
  const under = (b, n) => { for (let q = b; q; q = q.parent) if (q.name === n) return true; return false; };
  const strong = []; for (const [q] of M.geos) { const P0 = q.attributes.position, I = q.attributes.skinIndex, X = q.attributes.skinWeight; for (let i = 0; i < P0.count; i++) { let e = 0; for (let r = 1; r < 4; r++) if (X.array[i * 4 + r] > X.array[i * 4 + e]) e = r; if (X.array[i * 4 + e] > .55) strong.push([D.sk.bones[I.array[i * 4 + e]], P0.getX(i), P0.getY(i), P0.getZ(i)]); } }
  const spot = o => o.w.copy(o.p).applyMatrix4(o.b.matrixWorld);
  const snout = { b: by[W.head], p: V().set(0, 0, -99), w: V() }; for (const [b, x, y, z] of strong) if (z > snout.p.z && under(b, W.head)) snout.p.set(0, y, z); snout.p.z -= W.lip ?? .8; snout.raw = snout.p.clone(); snout.p.applyMatrix4(inv[W.head]); const mouth = snout.w;
  const still = (n, t) => { for (const c in D.act) { D.act[c].enabled = c === n; D.act[c].setEffectiveWeight(c === n ? 1 : 0); } D.act[n].reset(); D.act[n].time = Math.min(t, C[n].sec - .001); D.mx.update(0); D.g.updateMatrixWorld(true); };
  D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0); still("idle", 0);
  const feet = W.limbs.map(([pre, ...not]) => { let lo = 9, r = null; const v = V(); for (const [b, x, y, z] of strong) { if (!b.name.startsWith(pre) || not.includes(b.name)) continue; v.set(x, y, z).applyMatrix4(inv[b.name]).applyMatrix4(b.matrixWorld); if (v.y < lo) { lo = v.y; r = { b, p: V().set(x, y, z).applyMatrix4(inv[b.name]), at: v.toArray() }; } } const chain = []; for (let q = r.b.parent; q && q.name.startsWith(pre) && chain.length < 3; q = q.parent) chain.push(q); return { n: r.b.name, ...r, w: V(), x: 0, z: 0, down: false, on: false, ax: 0, az: 0, ox: 0, oy: 0, oz: 0, chain, lo }; }); d.feet = feet;
  const strike = { t: 0, z: -9, y: 0 }; for (let t = .1; t < C.bite.sec; t += 1 / 30) { still("bite", t); spot(snout); const z = mouth.z + wayAt("bite", t)[1] * K; if (z > strike.z) { strike.t = t; strike.z = z; strike.y = mouth.y; } } d.strike = strike;
  let AHEAD = 0, low_ = 9; for (let t = 1; t < C.eat.sec - .8; t += 1 / 15) { still("eat", t); spot(snout); if (mouth.y < low_) { low_ = mouth.y; AHEAD = mouth.z + wayAt("eat", t)[1] * K; } } AHEAD -= .05; d.ahead = AHEAD; d.low = low_;
  const SIP = C.drink ? "drink" : "eat"; let SIPA = AHEAD; if (C.drink) { let lo = 9; for (let t = .5; t < C.drink.sec; t += 1 / 15) { still("drink", t); spot(snout); if (mouth.y < lo) { lo = mouth.y; SIPA = mouth.z + wayAt("drink", t)[1] * K; } } SIPA -= .05; } d.sipAhead = SIPA;
  for (const n in D.act) { D.act[n].enabled = true; D.act[n].reset(); D.act[n].setEffectiveWeight(n === "idle" ? 1 : 0); }

  const neckOf = (a, o) => a.by && a.by.NK01 ? a.by.NK01.getWorldPosition(o) : o.copy(a.c).addScaledVector(a.ax, a.len * .27);
  const tv = V(), tn = V(), hv = V(), local = (x, z) => { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), dx = x - d.x, dz = z - d.z; return [dx * c - dz * s, dx * s + dz * c]; };   // [to its left, ahead]
  const alive = a => a && !["held", "fall", "caught", "gone"].includes(a.state);

  // ---- senses for the fly brain
  const sn = {}; let looms = 0, falling = new Set;
  function senses() {
    for (const k of ["loomL", "loomR", "preyL", "preyR", "foodL", "foodR", "waterL", "waterR"]) sn[k] = 0; sn.food = food; sn.water = water; sn.touch = touched; sn.light = api.light ? api.light() : 1; sn.night = api.night ? api.night() : undefined;
    const side = (x, z, v, l, r) => { const q = Math.sin(Math.atan2(x - d.x, z - d.z) - d.yaw); sn[l] = Math.max(sn[l], v * (.5 + .5 * q)); sn[r] = Math.max(sn[r], v * (.5 - .5 * q)); };
    d.look = null; let bv = 0;
    for (const a of api.prey()) { const r = Math.hypot(a.x - d.x, a.z - d.z); if (a.state === "fall") { falling.add(a.id); if (r < .9) side(a.x, a.z, 1 - r / .9, "loomL", "loomR"); } else if (falling.delete(a.id) && a.state !== "held" && r < .75) touched = Math.max(touched, 1.2 - r);
      if (!alive(a)) continue; const ahead = Math.cos(Math.atan2(a.x - d.x, a.z - d.z) - d.yaw); if (r > 2.6 || ahead < -.35 && r > .7 || !open(d.x, d.z, a.x, a.z)) continue; const v = clamp(1.25 - r / 2.4, 0, 1) * (.65 + .35 * clamp((a.sp || 0) / .1, 0, 1)); side(a.x, a.z, v, "preyL", "preyR"); if (v > bv) { bv = v; d.look = a; } }
    if (P) { const x = clamp(d.x, P[1] + .2, P[2] - .2), z = Math.max(d.z, -P[3] + .5), r = Math.hypot(x - d.x, z - d.z); side(x, z, Math.exp(-r / 1.1), "waterL", "waterR"); }
    return sn;
  }

  // ---- going places
  const REACH = [strike.z - .10, strike.z + .22];   // how far ahead a neck may be when the teeth close
  const crowded = (x, z, yaw, but) => { const s = Math.sin(yaw), c = Math.cos(yaw); for (const a of api.prey()) { if (!alive(a) || a === but) continue; const dx = a.x - x, dz = a.z - z, l = dx * c - dz * s, f = dx * s + dz * c, r = a.len * .3; if (Math.abs(l) < (f < -.3 ? .1 : .24) + r && f > W.body[W.body.length - 1][1] * K - r && f < strike.z - .05 + r) return a; } return null; };
  function walkTo(goal, far, how, st, ok, no) { if (job) return; const from_ = way ? along(way, way.t + .35) : { x: d.x, z: d.z, yaw: d.yaw }, cut = way ? way.t + .35 : 0, old = way; plan(from_, goal, far, l => { if (!l) { no && no(); return; } const w = lay(l, how); if (old && way === old && old.t <= cut) { const k = old.i, pre = [], at = []; for (let q = old.t; q < cut; q += .05) { pre.push(along(old, q)); at.push(q - old.t); } const sh = cut - old.t, y0 = pre.length ? Math.round((pre[pre.length - 1].yaw - w.p[0].yaw) / (2 * Math.PI)) * 2 * Math.PI : 0; for (const q of w.p) q.yaw += y0; way = { p: pre.concat(w.p), at: at.concat(w.at.map(q => q + sh)), end: w.end + sh, i: 1, t: 0 }; } else if (old && way !== old) return; else if (old) { rate = 0; way = null; no && no(); return; } else { way = w; rate = 0; } pace = how; d.state = st; after = ok; wait = 0; }); }
  const toNode = v => { const x = api.cx(v % N), z = api.cz(v % N); return [(a, b, c, n) => n === v, (a, b) => Math.hypot(a - x, b - z)]; };
  function wander(turn) { let b = -1, bs = -9; for (let i = 0; i < 40; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(x - d.x, z - d.z); if (r < .25 || crowded(x, z, ANG(v / N | 0))) continue; const an = wrap(Math.atan2(x - d.x, z - d.z) - d.yaw), s = -Math.abs(r - 1.1) * .5 + Math.sin(-turn * 1.4) * Math.sin(an) * .6 + rnd(0, .8) - Math.abs(wrap(ANG(v / N | 0) - d.yaw)) * .12; if (s > bs) { bs = s; b = v; } } if (b < 0) { timer = 1; return; } walkTo(...toNode(b), "calm", "walk", () => rest(rnd(1, 3)), () => timer = 1); }
  // it drinks with its feet on the bank and its mouth at the water
  const nose = (v, f) => { const a = ANG(v / N | 0), x = api.cx(v % N) + Math.sin(a) * f, z = api.cz(v % N) + Math.cos(a) * f, e = cell(x, z); return e >= 0 ? deep[e] : 0; };
  let banks, deepest, isBank, wade, dry, dens; const cov = api.cover || "", places = () => { banks = P ? home.filter(v => nose(v, SIPA) > .03 && nose(v, SIPA - .14) < .10 && nose(v, .2) < .02) : []; deepest = banks.length ? 1 : 0;
  isBank = new Uint8Array(N * NA); for (const v of banks) isBank[v] = 1;
  wade = home.filter(v => deep[v % N] > .07); dry = home.filter(v => !deep[v % N]);
  // places to sit out the rain: as much of the body as possible under rock, else close to a big one
  { let top = 0; const sc = dry.map(v => { const c = v % N, x = api.cx(c), z = api.cz(c), a = ANG(v / N | 0), s = Math.sin(a), k = Math.cos(a), i = c % GX, j = c / GX | 0; let n = 0, r = 0; for (const [px, pz] of BODY) { const e = cell(x + px * k + pz * s, z - px * s + pz * k); if (e >= 0 && cov[e] === "1") n++; } for (let q = -8; q <= 8; q += 2) for (let p = -8; p <= 8; p += 2) if (i + p >= 0 && i + p < GX && j + q >= 0 && j + q < GY && tall[(j + q) * GX + i + p]) r++; const t = n * 2 + r * .12; if (t > top) top = t; return t; }); dens = dry.filter((_, i) => sc[i] > top * .85); } }; places();
  /** the lake froze or opened: the same measuring again on the new ground */
  function survey() { for (let c = 0; c < N; c++) { const x = api.cx(c), z = api.cz(c), i = inPool(x, z) && G0[c] < WL && api.walk[c]; iced[c] = i ? 1 : 0; Gc[c] = i ? WL : G0[c]; deep[c] = inPool(x, z) ? Math.max(0, WL - Gc[c]) : 0; } blocks(); for (const k in seenMap) { const [st, dp] = k.split("|"); seenMap[k].set(map(+st, dp === "true")); } field(); places(); d.home = home; d.banks = banks; d.deepest = deepest; }
  /** where it holds its mouth when it drinks */
  const sips = () => banks.map(v => [api.cx(v % N) + Math.sin(ANG(v / N | 0)) * AHEAD, api.cz(v % N) + Math.cos(ANG(v / N | 0)) * AHEAD]);
  /** the ice gets thin: back to land */
  function ashore(ice) { if (job || act || jump || grabbed || d.state === "ashore" && way) return; const l = home.filter(v => { const x = api.cx(v % N), z = api.cz(v % N), a = ANG(v / N | 0), s = Math.sin(a), c = Math.cos(a); return !BODY.some(([px, pz]) => { const e = cell(x + px * c + pz * s, z - px * s + pz * c); return e >= 0 && ice(e); }); }); prey = null; if (l.length) goNearest(l, "ashore", () => rest(2)); }
  let raining = false, fled = false, inDen = false;
  function goNearest(list, st, then) { const ok = new Uint8Array(N * NA); for (const v of list) ok[v] = 1; walkTo((x, z, y, v) => ok[v] && !crowded(x, z, y), () => 0, "calm", st, then, () => { timer = 2; d.state = "idle"; }); }
  const paddle = () => { const v = wade[Math.random() * wade.length | 0]; walkTo(...toNode(v), "calm", "wade", () => { d.wades = (d.wades || 0) + 1; rest(rnd(5, 14)); }, () => { timer = 2; d.state = "idle"; }); };
  const rest = t => { d.state = "idle"; timer = t; way = null; after = null; };
  function goDrink() { if (!banks.length) return; walkTo((x, z, y, v) => isBank[v] && !crowded(x, z, y), (x, z) => P ? Math.max(0, Math.hypot(Math.max(P[1] - x, 0, x - P[2]), Math.max(0, -z - P[3])) - .4) : 0, "calm", "to_water", () => drink(), () => { thirstRest = 15; timer = 1; }); }
  function drink(round = 1) { let wet = 0, sips = 0; once(SIP, { state: "drink", at: .3, sp: C.drink ? .8 : .55, end: C[SIP].sec - (C.drink ? .05 : .8), tick: (t, dt) => { water = t > .8 && inPool(mouth.x, mouth.z) ? 1 : 0; if (mind.out.drink > 0) sips += dt; wet -= dt; dip = water && mouth.y < level() + .13 ? 1 : 0; if (water && wet < 0 && mouth.y < level() + .05) { wet = rnd(.5, .9); api.sip ? api.sip(mouth.x, mouth.z, 1.2) : api.splash && api.splash(mouth.x, .012); } }, then: () => { water = dip = 0; if (sips > 1 && round < 4 && o2 > .4 && mind.thirst > .12 && !raining && !(touched > .3)) drink(round + 1); else { d.drinks++; thirstRest = 40; rest(rnd(1, 3)); } } }); }

  // ---- hunting: creep up low, then a leap or a lunging bite
  let dip = 0;
  function pick() { let b = null, bs = -9; for (const a of api.prey()) { if (!alive(a) || a.noGo > time) continue; const r = Math.hypot(a.x - d.x, a.z - d.z); if (r > 3 || !open(d.x, d.z, a.x, a.z) && r > .7) continue; const s = -r - (a === d.bad ? 1.5 : 0) + (a === prey ? .3 : 0); if (s > bs) { bs = s; b = a; } } return b; }
  function room(x, z, yaw, l) { for (let q = .06; q <= l; q += .06) if (!fits(x + Math.sin(yaw) * q, z + Math.cos(yaw) * q, yaw)) return false; return true; }
  const clawRoom = (x, z, yaw) => { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [l, f] of [[.26, .08], [-.26, .08], [0, strike.z]]) { const X = x + l * c + f * s, Z = z - l * s + f * c; if (Math.abs(X) > 2.46 || Z > -.04 || Z < -2.96) return false; } return true; };
  function stalk() {
    const a = prey; if (!alive(a)) { giveUp(3); return; } neckOf(a, tn); const px = tn.x, pz = tn.z; d.aim = [px, pz]; const r = Math.hypot(px - d.x, pz - d.z), quick = r > .95 && mind.out.chase > .25 || (a.sp || 0) > .12;
    walkTo((x, z, y) => { const dx = px - x, dz = pz - z, r2 = dx * dx + dz * dz; if (r2 > .64 || r2 < .06) return false; const s = Math.sin(y), c = Math.cos(y), f = dx * s + dz * c, l = dx * c - dz * s; return Math.abs(l) < .07 && f > REACH[0] + .06 && f < REACH[1] - .04 && clawRoom(x, z, y) && room(x, z, y, f - strike.z); }, (x, z) => Math.max(0, Math.hypot(px - x, pz - z) - .7), quick ? "fast" : "stalk", "stalk", reachOut, () => { d.bad = a; a.noGo = time + 9; const other = pick(); giveUp(other ? .6 : rnd(2, 4)); if (!other && d.chaseT < 1) lurk(a); });
  }
  /** out of reach: go to the open place nearest to it, turn that way and wait there */
  function lurk(a) { let b = -1, bs = 9; for (let i = 0; i < 160; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(a.x - x, a.z - z); if (r < .45 || crowded(x, z, ANG(v / N | 0))) continue; const s = r + Math.abs(wrap(Math.atan2(a.x - x, a.z - z) - ANG(v / N | 0))) * .25 + Math.hypot(x - d.x, z - d.z) * .2; if (s < bs) { bs = s; b = v; } } if (b >= 0) walkTo(...toNode(b), "calm", "walk", () => rest(rnd(2, 6)), () => timer = 1); }
  // starving: it goes after whatever flies by. That is always just too quick, goes up out of reach and comes back
  let bug = null, bugRest = 0, bugT = 0; const starving = () => mind.energy < .02, bugEnd = () => { bug = null; bugRest = rnd(1.5, 3.5); rest(rnd(.4, 1)); };
  function chaseBug() { if (!bug || time - bugT > 22 || !starving()) { bugEnd(); return; } bug.bait = 8; const X = bug.x, Z = bug.z, [l, f] = local(X, Z), r = Math.hypot(l, f);
    if (r < strike.z + .25 && f > .1 && Math.abs(l) < f * .8 + .06 && bug.y < d.y + 1.25) { const b = bug; let done = false; d.snaps = (d.snaps || 0) + 1; once("bite", { sp: 1.25, scale: 0, state: "snatch", tick: (t, dt) => { if (t < strike.t) { const [l, f] = local(b.x, b.z), q = d.yaw + clamp(Math.atan2(l, Math.max(.1, f)) * 3, -1, 1) * dt; if (fits(d.x, d.z, q)) d.yaw = q; } if (t > strike.t - .08 && !done) { done = true; b.shoo && b.shoo(); } }, then: bugEnd }); return; }
    walkTo((x, z, y) => { const dx = X - x, dz = Z - z, r2 = Math.hypot(dx, dz); return r2 > .35 && r2 < strike.z + .2 && Math.abs(wrap(Math.atan2(dx, dz) - y)) < .4 && !crowded(x, z, y); }, (x, z) => Math.max(0, Math.hypot(X - x, Z - z) - .5), "fast", "chase", chaseBug, () => { bug.noGo = time + 12; bug.bait = 0; bug = null; bugRest = rnd(2, 4); rest(.5); }); }
  const giveUp = t => { prey = null; huntRest = t; rest(Math.min(t, rnd(.6, 1.6))); };
  const inReach = (m = 0) => { if (!alive(prey)) return false; neckOf(prey, tn); const [l, f] = local(tn.x, tn.z); return Math.abs(l) < .09 + m && f > REACH[0] - m && f < REACH[1] + m && clawRoom(d.x, d.z, d.yaw) && room(d.x, d.z, d.yaw, Math.max(0, f - strike.z)); };
  function reachOut() { if (!inReach(.12)) { if (d.chaseT > 26) { giveUp(25); return; } d.state = "stalk"; way = null; stalk(); return; } snap(); }
  /** the bite: the last bit of the way goes with the lunge, so that the teeth close where the neck is */
  function snap() {
    d.tries++; const a = prey; let done = false, hit = false; lunge = 1; neckOf(a, tn); let left = clamp(local(tn.x, tn.z)[1] - strike.z, -.08, .24);
    once("bite", { state: "grab", k: 12, scale: 1, sp: 1.35, tick: (t, dt) => {
      if (!done && t < strike.t) { if (alive(a)) { neckOf(a, tn); const [l, f] = local(tn.x, tn.z), y = d.yaw + clamp(Math.atan2(l, Math.max(.1, f)), -1.6 * dt, 1.6 * dt); if (fits(d.x, d.z, y)) d.yaw = y; }
        if (t > strike.t * .55) { const q = left * dt * 1.35 / (strike.t * .45), X = d.x + Math.sin(d.yaw) * q, Z = d.z + Math.cos(d.yaw) * q; if (fits(X, Z, d.yaw)) { d.x = X; d.z = Z; } } }
      if (!done && t > strike.t - .14 && alive(a)) { neckOf(a, tn); if (Math.hypot(mouth.x - tn.x, mouth.z - tn.z) < .17 && Math.abs(mouth.y - tn.y) < .3) { hit = done = true; grabbed = { a, f: 0, k: 0, off: tn.clone().sub(mouth) }; api.seize(a); api.puff && api.puff(tn.x, d.y, tn.z, 10, .14); api.smear && api.smear(0, .35); } }
      if (t > strike.t + .16) done = true; }, then: () => { lunge = null; if (hit) { missed = 0; d.meals++; once("ready", { state: "carry", end: rnd(.9, 1.6), then: haul }); } else { missed++; d.bad = a; touched = 0; prey = null; huntRest = missed > 2 ? (missed = 0, 30) : rnd(3, 7); ready = 1.5; rest(1.5); } } });
  }
  // it takes its catch to a quiet place in its jaws, lays it down and tears it apart
  const N_BITES = 8;
  function haul() {
    const G = grabbed; if (!G) { rest(1); return; } G.tow = true; d.state = "idle"; let b = -1, bs = -9; const L = G.a.len;
    for (let i = 0; i < 700; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), y = ANG(v / N | 0), r = Math.hypot(x - d.x, z - d.z), s = Math.sin(y), c = Math.cos(y); if (r < .4 || r > 2.2 || deep[v % N] > .02 || crowded(x, z, y)) continue;
      let ok = true; for (const q of [AHEAD, AHEAD + L * .5, AHEAD + L]) { const X = x + s * q, Z = z + c * q, e = cell(X, Z); if (e < 0 || !api.inside(X, Z) || tall[e] || deep[e] > .02) { ok = false; break; } } if (!ok) continue;
      let far = 1.5; for (const a of api.prey()) if (alive(a)) far = Math.min(far, Math.hypot(a.x - x, a.z - z)); const back = Math.cos(Math.atan2(x - d.x, z - d.z) - y), t = far * .8 - Math.abs(r - 1) * .7 + back * .5 - Math.abs(wrap(y - d.yaw)) * .2 + rnd(0, .3); if (t > bs) { bs = t; b = v; } }
    if (b < 0) { layDown(); return; } walkTo(...toNode(b), "drag", "drag", layDown, layDown);
  }
  function layDown() {
    const G = grabbed; if (!G) { rest(1); return; } way = null; G.tow = false; G.laid = true; G.f = G.tgt = 0; G.n = 0; G.arm = [0, 0]; G.D = V().set(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)); G.M = V().set(d.x - G.D.x * AHEAD, 0, d.z - G.D.z * AHEAD); d.laid = (d.laid || 0) + 1;
    const done = () => { food = 0; prey = null; huntRest = rnd(60, 110); rest(rnd(2, 5)); }, pause = t => once("ready", { state: "eat", end: t, tick: () => { food = grabbed && grabbed.n ? 1 : 0; }, then: () => grabbed ? pick_() : done() }),
      pick_ = () => { let since = .4, y0 = 9, falling = false; once("eat", { sp: .9, end: C.eat.sec - .05, state: "eat", k: 5, tick: (t, dt) => { food = 1; if (!grabbed) return; since += dt; const y = mouth.y - gh(mouth.x, mouth.z), up = y > y0 + .0008; if (y < y0 - .0008) falling = true;   // the teeth close at the lowest point of each tear
        if (G.n < N_BITES && !G.c && since > .9 && (falling && up && y < low_ + .10 || since > 2.6)) { since = 0; G.n++; G.c = { q: snout, t: 0, f0: G.tgt, f1: G.n / N_BITES, p: V(), sc: 1 }; G.tgt = G.c.f1; api.smear && api.smear(0, .4); api.bleed && api.bleed(mouth, .4, 6); api.puff && !d.depth && api.puff(G.M.x, gh(G.M.x, G.M.z), G.M.z, 2, .05); } if (up) falling = false; y0 = y; }, then: () => grabbed ? pause(rnd(.9, 2)) : done() }); };
    pause(1.5);
  }
  const jq = new T.Quaternion;
  function carry(dt) {
    const G = grabbed; if (!G) return; const a = G.a; G.t = (G.t || 0) + dt;
    if (!G.laid) { G.k = Math.min(1, G.k + dt / .22); hv.copy(mouth).addScaledVector(G.off, 1 - ease(G.k)); hv.y = Math.max(hv.y, gh(hv.x, hv.z) + .05); api.drag(a, hv, d.yaw, 2.0, dt, true, by[W.head].getWorldQuaternion(jq)); return; }
    G.f = Math.min(G.tgt, G.f + dt * .45); const c = G.c; if (c) { c.t += dt; c.p.copy(mouth); c.sc = 1 - ease((c.t - .55) / .5); if (c.t > 1.05) G.c = null; }
    api.lay(a, G.M, G.D, G.f, dt, G.c); if (G.f >= .999 && !G.c) { api.gone(a); grabbed = null; }
  }

  // ---- the jump: a real throw, only when the whole arc and the landing are free
  function tryJump() {
    if (hop > 0 || !prey || !alive(prey)) return false; neckOf(prey, tn); const r = Math.hypot(tn.x - d.x, tn.z - d.z); if (r < strike.z + .35 || r > 2.1) return false; const yaw = Math.atan2(tn.x - d.x, tn.z - d.z); if (Math.abs(wrap(yaw - d.yaw)) > .35 || !fits(d.x, d.z, yaw)) return false;
    for (const back of [strike.z + .02, strike.z + .1, strike.z - .06]) { const e = r - back, x = d.x + Math.sin(yaw) * e, z = d.z + Math.cos(yaw) * e; if (!fits(x, z, yaw) || near({ x, z, yaw }) < 0 || crowded(x, z, yaw, prey)) continue; const G = 8.5, H = .08 + .10 * e, y0 = d.y, y1 = gh(x, z), up = Math.sqrt(2 * G * H), T1 = (up + Math.sqrt(Math.max(.01, up * up + 2 * G * (y0 - y1)))) / G; if (y1 - y0 > H * .6) continue;
      let clearWay = true; const s = Math.sin(yaw), c = Math.cos(yaw); for (let u = 0; u <= 1.001 && clearWay; u += .1) { const t = u * T1, X = mix(d.x, x, u), Z = mix(d.z, z, u), Y = y0 + up * t - G * t * t / 2; for (let i = 0; i < S.length; i += 3) { const dx = S[i] * .08 - X, dz = -S[i + 1] * .08 - Z; if (dx * dx + dz * dz > .3) continue; const l = dx * c - dz * s, f = dx * s + dz * c, y = S[i + 2] * .08 - Y; if (Math.abs(l) < .33 && f > -.6 && f < .5 && y > -.02 && y < .72) { clearWay = false; break; } } if (Math.abs(X) > 2.15 || Z > -.35 || Z < -2.6) clearWay = false; for (const q of [[0, 0], [.27, 0], [-.27, 0], [0, .3], [0, -.4]]) if (stone(X + q[0] * c + q[1] * s, Z - q[0] * s + q[1] * c) > Y + .06 && u > .15 && u < .85) clearWay = false; }
      if (!clearWay) continue; hop = 90; d.jumps++; const y00 = d.yaw; once("leap", { state: "crouch", sp: 1.1, end: W.spring, scale: 0, k: 12, tick: t => { const u = ease(t / W.spring); const q = y00 + wrap(yaw - y00) * u; if (fits(d.x, d.z, q)) d.yaw = q; }, then: () => { for (const f of feet) api.puff && api.puff(f.w.x, f.w.y, f.w.z, 5, .2); jump = { t: 0, T: T1, x0: d.x, z0: d.z, x1: x, z1: z, y0: d.y, y1, up, G }; air = d.y; d.state = "jump"; } }); return true; }
    return false;
  }
  function land() { jump = null; air = 0; for (const f of feet) { spot(f); api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, 12, .26); api.stamp && api.stamp(f.w.x, f.w.z, .022, .8); } for (let i = 0; i < 6; i++) { const a = i * 1.05; api.puff && api.puff(d.x + Math.sin(a) * .24, d.y, d.z + Math.cos(a) * .24, 5, .22); } api.thump && api.thump(d.x, d.z); hop = 90;
    once("leap_land", { state: "land", scale: 0, sp: 1.2, k: 14, tick: t => { if (t > .25 && t < 1.2 && inReach(.05)) snap(); }, then: () => { if (alive(prey)) { d.state = "stalk"; stalk(); } else giveUp(8); } }); }

  // ---- choosing what to do, from what the brain asks for
  let o2 = 1, airWait = 0; const nose_ = V();
  /** real air: under water it runs out, with its mouth above it comes back */
  function breath(dt) { airWait -= dt; nose_.copy(mouth); const wet = inPool(nose_.x, nose_.z) && nose_.y < level() - .004; o2 = clamp(o2 + (wet ? -dt / 45 : dt / 4), 0, 1); d.o2 = o2; d.wet = wet; d.o2min = Math.min(d.o2min ?? 1, o2); }
  // its own sleeping place in this tank (beds.js), the way the user drew it: the reachable spot whose body lies closest to it, head the same way
  let ownFor = null, ownV = -1, ownT = 0; const own = () => { const q = api.bed && api.bed.land; if (!q) return -1; if (ownFor !== dry) { ownFor = dry; ownV = -1; let bs = 9; const zs = BODY.map(b => b[1]), m = (Math.min(...zs) + Math.max(...zs)) / 2; for (const v of dry) { const a = ANG(v / N | 0), x = api.cx(v % N), z = api.cz(v % N), e = Math.hypot(x + Math.sin(a) * m - q[0], z + Math.cos(a) * m - q[1]) + .3 * Math.abs(wrap(a - q[2])); if (e < bs && true) { bs = e; ownV = v; } } d.ownBed = ownV < 0 ? null : [api.cx(ownV % N), api.cz(ownV % N), wrap(ANG(ownV / N | 0)), bs]; } return ownV; };
  function decide(o, dt) {
    const wetSky = api.rain ? api.rain() || 0 : 0; if (wetSky > .04) raining = true; else if (wetSky < .015) raining = false;
    const T0 = mind.thirst, free = d.state === "idle" && !act && !way && !job;
    if (d.state === "sleep") touched = 0; if (touched > .45 && !act && !jump && !grabbed) { const hard = touched > .9; touched = 0; way = null; job = null; rate = 0; if (d.state === "sleep") { once("sleep_end", { sp: 1.4, k: W.soft || 6, then: guard }); return; } prey = null; huntRest = Math.max(huntRest, 8); if (hard && Math.random() < .35) once("flinch", { sp: 1.2, end: 1.6, state: "flinch", then: guard }); else guard(); return; }
    if (d.state === "sleep") { if (!o.rest) once("sleep_end", { k: W.soft || 6, then: () => once("look", { k: W.soft || 6, then: () => rest(1) }) }); return; }
    if (o.rest && !act && !jump && !grabbed && d.state !== "stalk") { if (way && d.state !== "to_bed") { slow = true; return; } if (way || job) return; const v = own(), there = v >= 0 && Math.hypot(api.cx(v % N) - d.x, api.cz(v % N) - d.z) < .22 && Math.abs(wrap(ANG(v / N | 0) - d.yaw)) < .4; if (v >= 0 && !there && ownT < 6) { ownT++; walkTo(...toNode(v), "calm", "to_bed", () => rest(.1), () => { timer = 2; d.state = "idle"; }); return; } if (!there && (d.depth > .02)) { goNearest(dry, "to_bed", () => rest(.1)); return; } ownT = 0; d.naps++; once("sleep_start", { state: "settle", then: () => { d.state = "sleep"; } }); return; }
    if (d.state === "stalk" && !act && !raining) { d.chaseT += dt; if (!alive(prey)) { slow = true; if (!way) giveUp(5); return; } if (way) { neckOf(prey, tn); d.replan = (d.replan || 0) - dt; const mv = Math.hypot(tn.x - d.aim[0], tn.z - d.aim[1]); if (inReach(-.012) && rate < .75) { way = null; job = null; reachOut(); return; } if (o.jump) leap = 4; if ((leap -= dt) > 0 && !job && rate < .8 && tryJump()) { job = null; return; } if (mv > .1 && !job && d.replan < 0 && way.end - way.t > .5) { d.replan = .45; stalk(); } if (d.chaseT > 34) { job = null; giveUp(30); } } else if (!job) stalk(); return; }
    if (raining && way && !fled && !job && !grabbed) { slow = true; prey = null; if (rate < .06) rest(0); return; }
    if (d.state === "walk" && !raining && way && !job && rate > .5 && o.chase > .45 && huntRest <= 0) { const a = pick(); if (a && a !== d.bad && Math.hypot(a.x - d.x, a.z - d.z) < 1.3) { prey = a; d.chaseT = 1; d.replan = 0; stalk(); return; } huntRest = 2; }
    if (o2 < .3 && d.depth > .02 && !act && !jump && !grabbed && d.state !== "surface" && airWait < 0) { airWait = 4; way = null; job = null; prey = null; d.airs = (d.airs || 0) + 1; goNearest(dry, "surface", () => rest(rnd(2, 4))); return; } if (d.state === "surface") return; if (free && grabbed) { layDown(); return; } if (!free) return; timer -= dt; boredom += dt;
    if (raining) {
      if (!fled) { fled = true; inDen = false; prey = null; if (dens.length && (!wade.length || Math.random() < .75)) goNearest(dens, "shelter", () => { inDen = true; d.shelters = (d.shelters || 0) + 1; rest(rnd(4, 9)); }); else paddle(); return; }
      if (timer > 0) return; const q = Math.random(); if (!inDen && dens.length && q < .4) fled = false; else if (q < .3) once("look", { then: () => rest(rnd(4, 10)) }); else timer = rnd(4, 10); return;
    }
    if (fled) { fled = inDen = false; once("look", { then: () => rest(rnd(1, 3)) }); return; }
    if (o.chase > .35 && huntRest <= 0) { prey = pick(); if (prey) { d.chaseT = 0; d.replan = 0; d.state = "stalk"; stalk(); return; } huntRest = 4; }
    if (starving() && (bugRest -= dt) <= 0 && api.flies) { let bd = 6, up = false; for (const q of api.flies()) { const r = Math.hypot(q.x - d.x, q.z - d.z) + (q.noGo > time ? 4 : 0) + Math.max(0, q.y - d.y - 1.2); if (q.upT > 0) up = true; else if (r < bd) { bd = r; bug = q; } } if (!bug && up) { ready = .5; return; } if (bug) { bugT = time; d.chases = (d.chases || 0) + 1; chaseBug(); return; } bugRest = 1; } else if (starving() && bugRest > 0 && bugRest < 4) return;
    if (timer > 0) return;
    if (T0 > .4 && thirstRest <= 0 && T0 > mind.hunger - .15) { timer = 1.5; goDrink(); return; }
    if (wade.length && Math.random() < .07) { boredom = 0; paddle(); return; }
    if (o.forward > .3 && Math.random() < .7 || boredom > 25) { boredom = 0; timer = 1; wander(o.turn); return; }
    const q = Math.random(); if (q < .3) once("look", { then: () => rest(rnd(1, 4)) }); else timer = rnd(2, 6);
  }
  let slow = false;
  function guard() { once("alert", { state: "guard", then: () => { ready = 2; rest(rnd(1.5, 3)); } }); }

  // ---- every frame
  const neckQ = [], q1 = new T.Quaternion, q2 = new T.Quaternion, sideAx = V(); let tilt = 0;
  const legs = feet.flatMap(f => f.chain), legQ = legs.map(b => b.quaternion.clone()), jv = V(), ev = V(), gv = V(), q3 = new T.Quaternion; let bent = false;
  /** a foot that carries weight stays where it was put, at the height of the sand under it: the leg bends to reach it */
  function plant(dt) {
    legs.forEach((b, i) => legQ[i].copy(b.quaternion)); bent = true; const flying = jump || act && act.n === "leap" && act.t > W.spring - .06;
    for (const f of feet) {
      spot(f); const lf = gv.copy(f.w).applyMatrix4(hold_.copy(D.g.matrixWorld).invert()).y + .1 * K, on = !flying && lf < (f.on ? .016 : .009);
      if (on && !f.on) { f.ax = f.w.x + f.ox; f.az = f.w.z + f.oz; } f.on = on; let tx = 0, ty = 0, tz = 0;
      if (on) { tx = f.ax - f.w.x; tz = f.az - f.w.z; const m = Math.hypot(tx, tz), lim = .07; if (m > lim) { f.ax = f.w.x + tx * lim / m; f.az = f.w.z + tz * lim / m; tx = f.ax - f.w.x; tz = f.az - f.w.z; } f.ox = tx; f.oz = tz; }
      else { f.ox = damp(f.ox, 0, 9, dt); f.oz = damp(f.oz, 0, 9, dt); }
      ty = flying ? 0 : clamp(stone(f.w.x + f.ox, f.w.z + f.oz) + Math.max(0, lf) - f.w.y, -.06, .06); f.oy = damp(f.oy, ty, 20, dt); if (Math.abs(f.ox) + Math.abs(f.oy) + Math.abs(f.oz) < .0012) continue;
      gv.set(f.w.x + f.ox, f.w.y + f.oy, f.w.z + f.oz);
      for (let it = 0; it < 4; it++) for (const b of f.chain) { jv.setFromMatrixPosition(b.matrixWorld); ev.copy(spot(f)).sub(jv).normalize(); jv.subVectors(gv, jv).normalize(); q3.setFromUnitVectors(ev, jv); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2); b.updateMatrixWorld(true); }
      f.miss = spot(f).distanceTo(gv);
    }
  }
  const hold_ = new T.Matrix4;
  /** bends the neck until the mouth is at the water */
  function reachWater() { for (let i = 0; i < 3; i++) { spot(snout); const e = mouth.y - level() - .012; if (Math.abs(e) < .006) return; const need = clamp(e / .30, -.25, .25) / B.meta.bones.neck.length; sideAx.set(Math.cos(d.yaw), 0, -Math.sin(d.yaw)); for (const n of B.meta.bones.neck) { const b = by[n]; if (!i) neckQ.push([b, b.quaternion.clone()]); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, need)).premultiply(q2); b.updateMatrixWorld(true); } } }
  // the angry look: as soon as it hunts, attacks or is startled; it calms down slowly
  const FURY = new Set(["stalk", "reach", "crouch", "jump", "land", "grab", "carry", "drag", "guard", "flinch"]); d.fury = 0; D.rage(0);
  function temper(dt) { const hot = !d.corpse && (FURY.has(d.state) || ready > 0 || !!(grabbed && d.state !== "eat")); d.fury = hot ? Math.min(1, d.fury + dt * 2.2) : Math.max(0, d.fury - dt / 5); D.rage(ease(d.fury)); }
  // the red streaks the eyes leave behind in anger: the game's Ribbon_eyeL/R_em092 (hung on NUS_HD03 and NUS_HD04, .6 wide, lives .36 s, red, added to the picture)
  const trails = []; if (B.streak) { const t = new T.Texture(await img(B.streak)); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; const NT = 26; for (const n of B.meta.eyes) { const q = new T.BufferGeometry, ix = []; for (let i = 0; i < NT - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); q.setIndex(ix); const p = new Float32Array(NT * 6), u = new Float32Array(NT * 4), c = new Float32Array(NT * 6); for (let i = 0; i < NT; i++) u.set([.5, 0, .5, 1], i * 4); q.setAttribute("position", new T.BufferAttribute(p, 3)); q.setAttribute("uv", new T.BufferAttribute(u, 2)); q.setAttribute("color", new T.BufferAttribute(c, 3)); const m = new T.Mesh(q, new T.MeshBasicMaterial({ map: t, vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 5; m.visible = false; api.scene.add(m); trails.push({ b: by[n], m, p, c, NT, h: [] }); } }
  function streak(dt) {
    for (const r of trails) { const e = r.b.matrixWorld.elements, h = r.h; for (const q of h) q[3] += dt; h.unshift([e[12], e[13], e[14] + .004, 0]); while (h.length > r.NT || h.length && h[h.length - 1][3] > .42) h.pop();
      const f = ease(d.fury) * (d.corpse ? 0 : 1) * mix(1, .4, clamp(api.light ? api.light() : 1, 0, 1)); let long = 0; for (let i = 1; i < h.length; i++) long += Math.hypot(h[i][0] - h[i - 1][0], h[i][1] - h[i - 1][1]);
      r.long = long; r.m.visible = f > .02 && long > .012; if (!r.m.visible) continue; let nx = 0, ny = 1;
      for (let i = 0; i < r.NT; i++) { const a = h[Math.min(i, h.length - 1)], q = h[Math.min(i + 1, h.length - 1)], o = h[Math.max(0, Math.min(i, h.length - 1) - 1)], x = q[0] - o[0], y = q[1] - o[1], l = Math.hypot(x, y); if (l > 1e-5) { nx = -y / l; ny = x / l; } const u = i < h.length ? a[3] / .42 : 1, w = .3 * K * (1 - .55 * u), g = i < h.length ? f * ease((1 - u) / .7) * ease(long / .08) * 2.6 : 0; r.p.set([a[0] + nx * w, a[1] + ny * w, a[2], a[0] - nx * w, a[1] - ny * w, a[2]], i * 6); r.c.set([g, g * .024, g * .024, g, g * .024, g * .024], i * 6); }
      r.m.geometry.attributes.position.needsUpdate = r.m.geometry.attributes.color.needsUpdate = true; } }
  d.trails = trails;
  const looks = W.looks ? await W.looks(T, { D, d, B, K, api, mats, who }) : null;   // what only this monster shows: {step(dt, fury 0..1, d)}
  function step(dt, t) { temper(dt);
    dt = clamp(dt, .001, .06); time += dt; touched = Math.max(0, touched - dt * .35); huntRest -= dt; thirstRest -= dt; hop -= dt; ready -= dt; slow = false;
    if (P) wet.value.set(level(), P[1], P[2], -P[3]); if (!d.corpse) { const o = mind.step(dt, senses()); breath(dt); decide(o, dt); } search(500);
    const ox = d.x, oz = d.z, oy = d.yaw; let clip = "idle", sp = 1, k = 6;
    if (jump) { const J = jump; J.t += dt; const u = Math.min(1, J.t / J.T), q = Math.min(J.t, J.T); d.x = mix(J.x0, J.x1, u); d.z = mix(J.z0, J.z1, u); air = J.y0 + J.up * q - J.G * q * q / 2; clip = "leap"; sp = clamp((C.leap.sec - W.spring) / J.T, .6, 2.2); k = 14; if (u >= 1) { d.y = J.y1; land(); clip = "leap_land"; k = 14; } }
    else if (act) { const A = act; A.t += dt * A.sp; if (A.tick) A.tick(A.t, dt); if (act === A) { const p = wayAt(A.n, Math.min(A.t, C[A.n].sec)), s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = (p[0] - A.last[0]) * K * A.scale, f = (p[1] - A.last[1]) * K * A.scale; A.last = p; const nx = d.x + l * c + f * s, nz = d.z - l * s + f * c; if (fits(nx, nz, d.yaw)) { d.x = nx; d.z = nz; } clip = A.n; sp = A.sp; k = A.k; if (A.t >= A.end) { act = null; const fn = after; after = null; if (fn) fn(); else rest(1); if (act) { clip = act.n; sp = act.sp; k = act.k; } else if (jump) { clip = "leap"; k = 14; } } } else if (act) { clip = act.n; sp = act.sp; k = act.k; } }
    else if (way) {
      const left = way.end - way.t, p = along(way, way.t + .5), inWay = d.state === "stalk" ? crowded(p.x, p.z, p.yaw, prey) : crowded(p.x, p.z, p.yaw), blk = inWay && Math.hypot(inWay.x - p.x, inWay.z - p.z) < Math.hypot(inWay.x - d.x, inWay.z - d.z) - .004; let want = slow || blk ? 0 : Math.min(1, Math.sqrt(Math.max(0, left) * 1.7) + .06); if (blk) { wait += dt; if (wait > 5 && rate < .05) { d.blocks = (d.blocks || 0) + 1; d.blockBy = [inWay.state, +inWay.x.toFixed(2), +inWay.z.toFixed(2)]; way = null; d.state === "stalk" ? giveUp(5) : rest(2); } } else wait = Math.max(0, wait - dt);
      if (slow && rate < .04) way = null;
      if (way) { const ac = pace === "fast" ? 2.4 : 1.3; rate = clamp(want, rate - ac * 1.6 * dt, rate + ac * dt); way.t += rate * dt; const q = along(way, way.t); d.x = q.x; d.z = q.z; d.yaw = q.yaw; if (way.t >= way.end - .002) { way = null; rate = 0; const fn = after; after = null; fn ? fn() : rest(1); } } else rate = 0;
      if (act) { clip = act.n; k = act.k; sp = act.sp; }
    }
    // the movement that belongs to this speed and direction
    const ivx = (d.x - ox) / dt, ivz = (d.z - oz) / dt, iw = wrap(d.yaw - oy) / dt; d.vx = damp(d.vx, ivx, 12, dt); d.vz = damp(d.vz, ivz, 12, dt); d.w = damp(d.w, iw, 12, dt);
    if (!act && !jump) { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = d.vx * c - d.vz * s, f = d.vx * s + d.vz * c, v = Math.hypot(l, f), fast = pace === "fast" && way; let n;
      if (d.state === "sleep") { n = "sleep"; k = 4; } else if (v < .02 && Math.abs(d.w) < .05) n = ready > 0 || d.state === "stalk" ? "ready" : "idle"; else if (Math.abs(d.w) * .28 > v * 1.3) n = d.w > 0 ? "turn_left" : "turn_right"; else n = f > 0 && fast && v > .3 ? "run" : "walk";
      if (n !== d.clip && clipAge < .22 && !["idle", "ready"].includes(d.clip) && C[d.clip].loop) n = d.clip; clip = n; if (n.startsWith("turn")) sp = clamp(Math.abs(d.w) / .72, .4, 1.8); else if (C[n].travel.speed && n !== "idle") sp = clamp(v / (C[n].travel.speed * K), .25, 1.5) * (n === "walk" && f < -.01 ? -1 : 1); }
    if (neckQ.length) { for (const [b, q] of neckQ) b.quaternion.copy(q); neckQ.length = 0; } if (bent) { legs.forEach((b, i) => b.quaternion.copy(legQ[i])); bent = false; }
    if (d.corpse) { clip = "death"; sp = 1; k = 4; } play(clip, sp, dt, k); D.mx.update(dt); D.fold(d.corpse ? 0 : 1 - ease(d.fury));
    // stand on the ground with all four feet
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), at = (l, f) => stone(d.x + (l * c + f * s) * K, d.z + (-l * s + f * c) * K), [Q1, Q2, Q3, Q4] = W.stance, a1 = at(Q1, Q2), a2 = at(-Q1, Q2), a3 = at(Q3, Q4), a4 = at(-Q3, Q4), a0 = at(0, 0); const gy = (a1 + a2 + a3 + a4) / 4 * .8 + a0 * .2;
    pi = damp(pi, -Math.atan2((a1 + a2 - a3 - a4) / 2, (Q2 - Q4) * K), 5, dt); ro = damp(ro, Math.atan2((a1 + a3 - a2 - a4) / 2, (Q1 + Q3) * K), 5, dt);
    const lean = clamp(((d.vx - (d.lvx || 0)) * s + (d.vz - (d.lvz || 0)) * c) / dt * .02, -.05, .05); d.lvx = d.vx; d.lvz = d.vz; tilt = damp(tilt, jump ? .10 - .28 * jump.t / jump.T : -lean, jump ? 6 : 4, dt);   // the heavy shell lags a little behind
    if (jump) d.y = air; else d.y = damp(d.y, gy, d.state === "land" ? 14 : 9, dt);
    D.g.position.set(d.x, d.y, d.z); D.g.rotation.set(pi + tilt, d.yaw, ro); D.g.updateMatrixWorld(true); if (!d.corpse) plant(dt);
    if (dip) reachWater(); spot(snout); carry(dt); streak(dt); if (looks) looks.step(dt, d.fury, d);
    // tracks and dust where a foot comes down
    const v = Math.hypot(d.vx, d.vz); for (const f of feet) { spot(f); const m = Math.hypot(f.w.x - f.x, f.w.z - f.z) / dt; f.slide = m; f.x = f.w.x; f.z = f.w.z; const h = f.w.y - gh(f.w.x, f.w.z); f.h = h; if (f.on) { if (!f.down && !jump) { f.down = true; if (inPool(f.w.x, f.w.z) && gh(f.w.x, f.w.z) < level()) api.splash && api.splash(f.w.x, .010 + v * .03); else { api.stamp && api.stamp(f.w.x, f.w.z, .017, .5); if (v > .08) api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, v > .25 ? 3 : 1, .05 + v * .12); } } } else f.down = false; }
    d.depth = inPool(d.x, d.z) ? Math.max(0, level() - gh(d.x, d.z)) : 0; drip -= dt; if (d.depth > .03 && drip < 0) { drip = rnd(.35, .7) / (1 + v * 6); const f = feet[Math.random() * 4 | 0]; if (v > .03) { api.sip ? api.sip(f.w.x, f.w.z, .8 + v * 4) : api.splash && api.splash(f.w.x, .008 + v * .05); } }
    d.pos.set(d.x, d.y + 3.1 * K, d.z); d.ax.set(s * Math.cos(pi), -Math.sin(pi), c * Math.cos(pi)); d.target = prey;
  }
  /** how frightening it is right now: asleep or grazing hardly, creeping a little, lunging and landing very much */
  function threats() { if (d.corpse) return []; const q = d.state; if (wait > .8 && way) return [{ x: d.x, y: d.y + .2, z: d.z, r: .85, s: 1, big: true }]; const sp = Math.hypot(d.vx, d.vz), s = q === "grab" || q === "land" ? 1 : q === "jump" ? .6 : q === "reach" ? .03 : q === "stalk" ? clamp(.02 + sp * .2, .02, .12) : q === "sleep" ? .35 : q === "eat" ? .3 : .7 + sp, r = q === "grab" || q === "land" ? .95 : q === "stalk" || q === "reach" ? .65 : .6; return [{ x: d.x, y: d.y + .2, z: d.z, r, s, big: true }]; }
  /** round parts of the body on the ground [x, z, radius], so others can walk around it; empty while it is in the air */
  function parts() { if (jump) return []; const s = Math.sin(d.yaw), c = Math.cos(d.yaw); return [[0, .10, .20], [0, -.19, .18], [0, .40, .10], [0, -.54, .07]].map(([l, f, r]) => [d.x + l * c + f * s, d.z - l * s + f * c, r]); }
  /** the end: its legs give way and it stays down */
  d.die = () => { if (act || jump || grabbed || d.depth > .02) return false; way = job = prey = bug = null; rate = 0; d.corpse = true; d.state = "dead"; D.act.death.reset(); return true; };
  d.revive = () => { const v = dry[Math.random() * dry.length | 0]; d.x = api.cx(v % N); d.z = api.cz(v % N); d.yaw = ANG(v / N | 0); d.y = gh(d.x, d.z); act = null; o2 = 1; touched = 0; huntRest = 20; d.corpse = false; rest(2); };
  function touch(v = 1) { touched = Math.max(touched, v); }
  function remove() { if (grabbed) { api.gone(grabbed.a); grabbed = null; } D.mx.stopAllAction(); for (const r of trails) r.m.removeFromParent(); D.g.removeFromParent(); D.g.traverse(m => m.skeleton && m.skeleton.dispose()); }
  step(.01, 0);
  return Object.assign(d, { survey, sips, ashore, step, threats, parts, touch, remove, mats, fits, home, banks, deepest, K, actions: D.act, mixer: D.mx, mouth, debug: { snap, reachOut, snout, wander, walkTo, once, haul, layDown, drink, goDrink, stalk, guard, tryJump, paddle, dens, wade, set prey(a) { prey = a; }, get prey() { return prey; }, get way() { return way; }, get act() { return act; }, get grabbed() { return grabbed; }, get GR() { return mouth; }, get GL() { return mouth; }, set huntRest(v) { huntRest = v; } } });
}
window.Prowler = { make, WHO };
})();
