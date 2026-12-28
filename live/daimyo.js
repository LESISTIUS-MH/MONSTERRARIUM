/* Daimyo Hermitaur, the hunter of the desert tank. Needs data_daimyo.js (and brain/flybrain_data.js + flybrain.js for its mind).
   const d = await Daimyo.make(THREE, api);  d.step(dt, time) every frame;  d.touch(0..1) when a hand or something falling bumps it.
   Moves only over places where its whole body fits (feet, claws and shell are checked for 16 headings), so it cannot stand in rock, plants or glass. */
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
    mats.push(M);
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
  return { clips, geos, build(scale) {
    const g = new T.Group, body = new T.Group, by = {}, bones = J.map(i => { const n = G.nodes[i], b = new T.Bone; b.name = n.name; b.position.fromArray(n.translation); b.quaternion.fromArray(n.rotation); by[n.name] = b; return b; });
    J.forEach((i, k) => (G.nodes[i].children || []).forEach(c => { const q = J.indexOf(c); if (q >= 0) bones[k].add(bones[q]); })); body.add(bones[0]); body.scale.setScalar(scale); g.add(body);
    const sk = new T.Skeleton(bones, J.map((_, k) => new T.Matrix4().fromArray(ibm, k * 16)));
    for (const [q, m] of geos) { const s = new T.SkinnedMesh(q, m); s.bind(sk, new T.Matrix4); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; body.add(s); }
    const mx = new T.AnimationMixer(body), act = {}; for (const n in clips) { act[n] = mx.clipAction(clips[n]); act[n].setEffectiveWeight(0); act[n].play(); }
    return { g, body, by, bones, sk, mx, act, w: {} };
  } };
}

// used only when the fly brain files are missing: the same outputs from a few plain rules
class SmallMind {
  constructor() { this.energy = rnd(.4, .7); this.water = rnd(.5, .8); this.tired = rnd(0, .3); this.asleep = false; this.n = 0; this.out = { forward: 0, turn: 0, flee: 0, eat: 0, drink: 0, rest: 0, chase: 0, jump: 0, stop: 0 }; }
  get hunger() { return 1 - this.energy; } get thirst() { return 1 - this.water; }
  step(dt, s) {
    const o = this.out, prey = Math.max(s.preyL, s.preyR), q = Math.sqrt(dt); this.n += -this.n * dt / 3 + .5 * q * rnd(-1, 1) * 1.7;
    o.eat = s.food ? 1 : 0; o.drink = s.water && this.thirst > .04 ? 1 : 0; o.chase = this.asleep ? 0 : clamp(prey * clamp((this.hunger - .06) * 2.4, 0, 1.45), 0, 1); o.jump = o.chase > .45 && prey > .55 ? 1 : 0;
    this.energy = clamp(this.energy - dt / (o.chase > .15 ? 380 : 520) + o.eat * dt / 24, 0, 1); this.water = clamp(this.water - dt / 700 + o.drink * dt / 16, 0, 1); this.tired = clamp(this.tired + (this.asleep ? -dt / 60 : dt / 540), 0, 1);
    if (this.asleep ? this.tired < .04 || s.touch > .4 || s.light > .6 && this.tired < .5 : s.light < .4 && this.tired > .4 || this.tired > .92) this.asleep = !this.asleep;
    o.rest = this.asleep ? 1 : 0; o.forward = this.asleep ? 0 : clamp(.3 + .4 * this.n, 0, 1); o.turn = clamp(this.n + (s.preyR - s.preyL), -1, 1); return o;
  }
}

const LEN = .85, RAW = 15.49, K = LEN / RAW, NA = 16;          // ~1:15 canonical scale matching 0.52 m Apceros
// the body on the ground, raw units (+x left, +z forward): legs, then claws, then shell
const LEGS = [[0, 0], [3.4, .2], [-3.4, .2], [3.2, -1], [-3.2, -1]], CLAWS = [[1.6, 3.4], [-1.6, 3.4]], SHELL = [[1.6, -2.8], [-1.6, -2.8], [0, -4.5]];

async function make(T, api) {
  const B = window.BEASTS.daimyo, C = B.meta.clips, GX = api.GX, GY = api.GY, N = GX * GY, cell = api.cell, gh = api.gh, P = api.pool, V = () => new T.Vector3;
  const M = await model(T, B.glb, { nrms: B.nrms, rough: .62, bright: api.bright || 1.25 }), D = M.build(K), by = D.by, mats = [...new Set(M.geos.map(g => g[1]))];
  D.g.rotation.order = "YXZ"; api.scene.add(D.g);
  // what is under the pool water takes the colour of the water, more with depth
  const wet = { value: new T.Vector4(-9, 0, 0, 0) }; if (P) for (const m of mats) m.onBeforeCompile = h => { h.uniforms.uWet = wet; h.vertexShader = h.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <project_vertex>", "#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;"); h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;uniform vec4 uWet;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif(vWp.y<uWet.x&&vWp.x>uWet.y&&vWp.x<uWet.z&&vWp.z>uWet.w){float q=uWet.x-vWp.y;gl_FragColor.rgb=mix(gl_FragColor.rgb*vec3(.80,.78,.55),vec3(.20,.15,.055),1.-exp(-(.35+q*3.2)));}"); };

  // ---- the glass. HULL: the outermost points of the skin on every bone, with their real weights: enough to know how far the whole body reaches, every frame
  const HULL = (() => { const dirs = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push([x, y, z].map(v => v / Math.hypot(x, y, z)));
    const o = [], v = V(), bones = D.sk.bones, inv = D.sk.boneInverses; for (const [q, m] of M.geos) { if (m.userData.light) continue; const A = q.attributes, P0 = A.position, best = {}; for (let i = 0; i < P0.count; i++) { let e = 0; for (let r = 1; r < 4; r++) if (A.skinWeight.getComponent(i, r) > A.skinWeight.getComponent(i, e)) e = r; const n = A.skinIndex.getComponent(i, e), b = best[n] ||= dirs.map(() => [-1e9, 0]), x = P0.getX(i), y = P0.getY(i), z = P0.getZ(i); for (let k = 0; k < 26; k++) { const t = dirs[k][0] * x + dirs[k][1] * y + dirs[k][2] * z; if (t > b[k][0]) { b[k][0] = t; b[k][1] = i; } } }
      for (const i of new Set(Object.values(best).flat().map(b => b[1]))) { const l = []; for (let r = 0; r < 4; r++) { const w = A.skinWeight.getComponent(i, r); if (w < .004) continue; const n = A.skinIndex.getComponent(i, r); v.fromBufferAttribute(P0, i).applyMatrix4(inv[n]); l.push([bones[n], w, v.x, v.y, v.z]); } const S = l.reduce((a, b) => a + b[1], 0); for (const b of l) b[1] /= S; o.push(l); } } return o; })();
  const skinAt = (l, o) => { let x = 0, z = 0; for (const [b, w, a, c, d] of l) { const e = b.matrixWorld.elements; x += w * (e[0] * a + e[4] * c + e[8] * d + e[12]); z += w * (e[2] * a + e[6] * c + e[10] * d + e[14]); } o[0] = x; o[1] = z; return o; };
  // SPAN: how far it reaches out in these clips at each of 64 headings, travel of the clip included where it is a strike or a meal
  const SPAN = {}, span = (k, clips, travel) => { const S = SPAN[k] = new Float32Array(64).fill(-9), o = [0, 0], pos = D.g.position.clone(), rot = D.g.rotation.clone(); D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0); for (const n of clips) { if (!C[n]) continue; const w = travel && M.clips[n].way; for (let u = 0; u < 1; u += .1) for (const calm of D.fold ? [1, 0] : [1]) { for (const c in D.act) { D.act[c].enabled = c === n; D.act[c].setEffectiveWeight(c === n ? 1 : 0); } D.act[n].reset(); D.act[n].time = u * Math.min(C[n].sec, D.act[n].getClip().duration); D.mx.update(0); if (D.fold) D.fold(calm); D.g.updateMatrixWorld(true); let tx = 0, tz = 0; if (w) { let i = 0; while (i < w.t.length - 1 && w.t[i] < D.act[n].time) i++; tx = (w.v[i * 3] - w.v[0]) * K; tz = (w.v[i * 3 + 2] - w.v[2]) * K; }
      for (const l of HULL) { skinAt(l, o); for (let a = 0; a < 64; a++) { const r = a * Math.PI / 32, f = (o[1] + tz) * Math.cos(r) - (o[0] + tx) * Math.sin(r); if (f > S[a]) S[a] = f; } } } } D.g.position.copy(pos); D.g.rotation.copy(rot); };
  /** how many metres it would be through the front or side glass there (below 0: it stays inside) */
  const over = (x, z, yaw, k) => { const S = SPAN[k]; if (!S) return -9; const q = y => S[(Math.round(y * 32 / Math.PI) % 64 + 64) % 64]; return Math.max(z + q(yaw), x + q(yaw - Math.PI / 2) - 2.5, q(yaw + Math.PI / 2) - x - 2.5); }, pokes = (x, z, yaw, k) => over(x, z, yaw, k) > -.02;
  span("stand", ["idle", "idle_ready", "walk", "walk_back", "side_left", "side_right", "turn_left", "turn_right"]); span("lie", ["sleep_start", "sleep", "sleep_end"]); span("hit", ["grab_open"]); span("eat", ["eat", "idle_ready"]); const out = (x, z, yaw) => pokes(x, z, yaw, "stand");

  // ---- where it fits. Low stones can be stepped on, rock and trunks cannot
  const high = new Float32Array(N).fill(-1), seen = new Uint16Array(N), depth = api.depthUrl || window.TANKS && window.TANKS.desert && window.TANKS.desert.z;
  if (depth) { const im = await img(depth), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(im, 0, 0); const p = q.getImageData(0, 0, c.width, c.height).data;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const k = (j * c.width + i) * 4, d = 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; if (d > 10.55 || d < 7.62) continue; const x = ((i + .5) / c.width * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / c.height * 2) * 2 * d / 7.6, e = cell(x, 7.6 - d); if (e < 0) continue; seen[e]++; high[e] = Math.max(high[e], y - gh(x, 7.6 - d)); } }
  // ---- the exact top of every stone, root and bone (live/surface_desert.js, made by build/surface.py): 2.5 cm apart, 99 = no room to stand there
  const TOP = window.SURF_NOW ? Float32Array.from(atob(SURF_NOW), q => { const v = q.charCodeAt(0); return v === 255 ? 99 : v * .004; }) : null, TX = 200, TY = 120;
  const rock = (x, z) => { const u = clamp((x + 2.5) / 5 * TX - .5, 0, TX - 1.001), v = clamp(-z / 3 * TY - .5, 0, TY - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j; let h = 0, w = 0; for (const [p, q, k] of [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]]) { const t = TOP[q * TX + p]; if (t < 9) { h += t * k; w += k; } } return w > .01 ? h / w : 0; };
  if (TOP) for (let c = 0; c < N; c++) { const i = c % GX * 2, j = (c / GX | 0) * 2; let m = 0; for (const k of [j * TX + i, j * TX + i + 1, (j + 1) * TX + i, (j + 1) * TX + i + 1]) m = Math.max(m, TOP[k]); high[c] = Math.min(9, m); }
  // how high it can step and how far its belly hangs above the ground, both measured while it stands
  for (const c in D.act) D.act[c].setEffectiveWeight(c === "idle" ? 1 : 0); D.act.idle.reset(); D.mx.update(0); D.g.updateMatrixWorld(true);
  const LEG = (() => { const v = V(); let hi = 0; for (const n in by) if (/^F[LR][0-9]/.test(n)) hi = Math.max(hi, v.setFromMatrixPosition(by[n].matrixWorld).y - D.g.position.y); return clamp(hi, .10, .8); })(), RISE = TOP ? clamp(LEG * .55, .10, .32) : .12, FLEX = TOP ? Math.max(.10, LEG * .6) : .06, KNOWN = c => TOP || seen[c] > 2;
  const BELLY = (() => { const v = V(), q = D.sk.bones, m = []; for (const [G] of M.geos) { const P0 = G.attributes.position, I = G.attributes.skinIndex, X = G.attributes.skinWeight; for (let i = 0; i < P0.count; i += 3) { let e = 0; for (let r = 1; r < 4; r++) if (X.getComponent(i, r) > X.getComponent(i, e)) e = r; const n = I.getComponent(i, e); if (/^BD/.test(q[n].name)) m.push(v.fromBufferAttribute(P0, i).applyMatrix4(D.sk.boneInverses[n]).applyMatrix4(q[n].matrixWorld).y - D.g.position.y); } } m.sort((a, b) => a - b); return m.length ? clamp(m[m.length * .03 | 0], .01, .8) : LEG * .5; })();
  const tall = new Uint8Array(N), S = api.solid || [], Gc = new Float32Array(N); for (let c = 0; c < N; c++) Gc[c] = gh(api.cx(c), api.cz(c));
  const maxH = Math.max(.68, LEG + BELLY + .32);
  for (let i = 0; i < S.length; i += 3) { const c = cell(S[i] * .08, -S[i + 1] * .08); if (c < 0 || S[i + 2] * .08 - Gc[c] > maxH) continue; const a = c % GX, b = c / GX | 0; for (let v = Math.max(0, b - 1); v <= Math.min(GY - 1, b + 1); v++) for (let u = Math.max(0, a - 1); u <= Math.min(GX - 1, a + 1); u++) tall[v * GX + u] = 1; }
  if (api.obs && api.obs.sampleClearance) for (let c = 0; c < N; c++) if (!tall[c] && api.obs.sampleClearance(api.cx(c), api.cz(c)) < LEG + BELLY * .75) tall[c] = 1;
  const WL = P ? P[0] : -9, inPool = (x, z) => P && x > P[1] && x < P[2] && -z < P[3], WADE = .60, level = () => WL + (api.level ? api.level() || 0 : 0), deep = Float32Array.from({ length: N }, (_, c) => inPool(api.cx(c), api.cz(c)) ? Math.max(0, WL - Gc[c]) : 0), map = (st, dp, any) => { const m = new Uint8Array(N); for (let c = 0; c < N; c++) { const i = c % GX, j = c / GX | 0, h = KNOWN(c) && !deep[c] ? high[c] : 0; m[c] = i > 1 && j > 1 && i < GX - 2 && j < GY - 2 && !tall[c] && (dp || !(inPool(api.cx(c), api.cz(c)) && Gc[c] < WL - WADE)) && (any || h < st) && (api.walk[c] || seen[c] > 2 || TOP && high[c] > .02 && high[c] < 9 || inPool(api.cx(c), api.cz(c)) && Gc[c] < WL + .04) ? 1 : 0; } return m; };
  const bodyOf = (cl, sh) => { const o = []; for (const [l, m, st] of [[LEGS, map(.12 * LEN, false, !!TOP), 0], [CLAWS, map(cl, true, !!TOP), cl], [SHELL, map(sh, true, !!TOP), sh]]) for (const p of l) o.push([p[0] * K, p[1] * K, m, st || (p[0] ? RISE : Math.max(.04, BELLY + LEG * .3))]); return o; }, BODY = bodyOf(.15 * LEN, .25 * LEN), WIDE = bodyOf(.11 * LEN, .15 * LEN);
  // what its feet stand on at every place: sand, or the top of a stone (99: no room). It climbs on what its legs can step up to, as long as it does not tilt too far
  const Rk = new Float32Array(N), Sc = new Float32Array(N); for (let c = 0; c < N; c++) { const r = !TOP || deep[c] > .02 ? 0 : high[c]; Rk[c] = r > 8 ? 99 : r; Sc[c] = r > 8 ? 99 : Gc[c] + r; }
  const FOOT4 = [[3.7, 1], [-3.7, 1], [3.4, -1.9], [-3.4, -1.9]];
  function level4(x, z, s, c) { const h = [0, 0, 0, 0]; let r = 0; for (let i = 0; i < 4; i++) { const l = FOOT4[i][0] * K, f = FOOT4[i][1] * K, e = cell(x + l * c + f * s, z - l * s + f * c); if (e < 0 || Sc[e] > 9) return null; h[i] = Sc[e]; r = Math.max(r, Rk[e]); }
    const f = (h[0] + h[1] - h[2] - h[3]) / 2 / (2.9 * K), l = (h[0] + h[2] - h[1] - h[3]) / 2 / (7.1 * K), m = (h[0] + h[1] + h[2] + h[3]) / 4; if (r > .03 && (Math.abs(f) > .55 || Math.abs(l) > .42 || Math.abs(h[0] - h[1] - h[2] + h[3]) / 4 > RISE * .6)) return null; return [m, f, l]; }
  function fits(x, z, yaw, B_ = BODY) { const s = Math.sin(yaw), c = Math.cos(yaw); if (TOP) { const L = level4(x, z, s, c); if (!L) return false; let n = 0; for (const [px, pz, m, st] of B_) { const e = cell(x + px * c + pz * s, z - px * s + pz * c); if (e < 0 || !m[e]) return false; if (Rk[e] > .03 && Sc[e] - (L[0] + L[1] * (pz + .45 * K) + L[2] * px) > st) return false; if (Rk[e] > .06) n++; } return B_ === BODY || n < 2; } for (const [px, pz, m] of B_) { const e = cell(x + px * c + pz * s, z - px * s + pz * c); if (e < 0 || !m[e]) return false; } return true; }
  const ANG = a => a * 2 * Math.PI / NA, F = new Uint8Array(N * NA); for (let a = 0; a < NA; a++) for (let c = 0; c < N; c++) F[a * N + c] = fits(api.cx(c), api.cz(c), ANG(a)) ? 1 : 0;
  let home = []; { const lab = new Uint8Array(N * NA); for (let s = 0; s < F.length; s++) if (F[s] && !lab[s]) { const q = [s]; lab[s] = 1; for (let n = 0; n < q.length; n++) { const v = q[n], c = v % N, a = v / N | 0, i = c % GX; for (const e of [i ? v - 1 : -1, i < GX - 1 ? v + 1 : -1, c >= GX ? v - GX : -1, c < N - GX ? v + GX : -1, (a + 1) % NA * N + c, (a + NA - 1) % NA * N + c]) if (e >= 0 && F[e] && !lab[e]) { lab[e] = 1; q.push(e); } } if (q.length > home.length) home = q; } F.fill(0); for (const v of home) F[v] = 1; }
  if (!home.length) throw new Error("no room for the Daimyo");
  // roomy: also claws and shell stay clear of low wood and stones. Tight places are only used to get through, never to stay
  const roomy = new Uint8Array(N * NA); for (const v of home) roomy[v] = !out(api.cx(v % N), api.cz(v % N), ANG(v / N | 0)) && fits(api.cx(v % N), api.cz(v % N), ANG(v / N | 0), WIDE) ? 1 : 0; const isRoomy = (x, z, yaw) => !out(x, z, yaw) && fits(x, z, yaw, WIDE), stay = home.filter(v => roomy[v]), spots = stay.length > 200 ? stay : home;
  const stone = (x, z) => { const c = cell(x, z); if (TOP) return gh(x, z) + (c < 0 || deep[c] > .02 ? 0 : rock(x, z)); return gh(x, z) + (c >= 0 && !deep[c] && seen[c] > 2 && high[c] > .035 && high[c] < .15 ? high[c] * .8 : 0); };
  const pad = (x, z) => TOP ? (stone(x, z) * 2 + stone(x + .03, z) + stone(x - .03, z) + stone(x, z + .03) + stone(x, z - .03)) / 6 : stone(x, z);
  const open = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .05); for (let i = 1; i < n; i++) { const c = cell(mix(x0, x1, i / n), mix(z0, z1, i / n)); if (c >= 0 && tall[c] && Gc[c] + (KNOWN(c) ? high[c] : 1) > .9) return false; } return true; };

  // ---- the way there: a search over place and heading, a little per frame so the picture never waits for it
  let tow = false; const MV = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], price = rel => { const c = Math.cos(rel); return (1 + .55 * Math.sin(2 * rel) ** 2) * (tow ? 1.6 + 1.2 * c : c < -.4 ? 3.2 : 1); }, costs = () => MV.map(([i, j]) => Array.from({ length: NA }, (_, a) => Math.hypot(i, j) * price(Math.atan2(i, -j) - ANG(a)))), COST = costs(), COSTB = (tow = true, costs()); tow = false;   // with a catch it goes backwards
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
      const tailFlank = d.state === "stalk" && prey && prey.SP && prey.SP.tailGrab ? [prey.x + Math.sin(prey.yaw) * prey.len * .22, prey.z + Math.cos(prey.yaw) * prey.len * .22, .22] : null;
      const go = (e, w) => { if (!F[e] || mark[e] === -gen) return; const ex = api.cx(e % N), ez = api.cz(e % N), ea = ANG(e / N | 0); const k = g[v] + w + (roomy[e] ? 0 : out(ex, ez, ea) ? 30 : 3) + (lies(ex, ez, ea) ? 45 : 0) + (tailFlank && Math.hypot(ex - tailFlank[0], ez - tailFlank[1]) < tailFlank[2] ? 42 : 0); if (mark[e] !== gen || k < g[e]) { mark[e] = gen; g[e] = k; from[e] = v; push(k + J.far(ex, ez) * 20, e); } };
      for (let m = 0; m < 8; m++) { const u = i + MV[m][0], w = j + MV[m][1]; if (u < 0 || w < 0 || u >= GX || w >= GY) continue; if (m > 3 && !(F[a * N + j * GX + u] && F[a * N + w * GX + i])) continue; go(a * N + w * GX + u, (tow ? COSTB : COST)[m][a]); }
      go((a + 1) % NA * N + c, 2); go((a + NA - 1) % NA * N + c, 2);
    }
  }
  const lineCost = (p, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z), dy = q.yaw - p.yaw, n = Math.max(1, Math.ceil(d / .05)), h = Math.atan2(q.x - p.x, q.z - p.z); let s = 0; for (let i = 0; i < n; i++) s += price(h - p.yaw - dy * (i + .5) / n); return s / n * d * 20 + Math.abs(dy) / ANG(1) * 2; };
  // animals that lie, eat or stand their ground do not step aside: the way goes round them
  const STILL = new Set(["sleep", "getup", "cower", "graze", "drink"]), lies = (x, z, yaw) => !!crowded(x, z, yaw, prey, true);
  const lineOpen = (p, q) => { const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / .08); for (let i = 1; i < n; i++) if (lies(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  const roomyLine = (p, q) => { const n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .04, Math.abs(q.yaw - p.yaw) / .15)); for (let i = 1; i < n; i++) if (!isRoomy(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  const lineFree = (p, q) => { const n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .025, Math.abs(q.yaw - p.yaw) / .08)); for (let i = 1; i <= n; i++) if (!fits(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  const PACE = { calm: { f: .246, s: .246, b: .246, w: .92 }, stalk: { f: .295, s: .320, b: .246, w: 1.12 }, fast: { f: .520, s: .640, b: .280, w: 1.50 }, drag: { f: .125, s: .125, b: .14, w: .48 } };
  /** rounds the corners and gives every bit of the way its own time, so speed follows from heading and turning */
  function lay(l, pace) {
    for (let i = 1; i < l.length; i++) l[i].yaw = l[i - 1].yaw + wrap(l[i].yaw - l[i - 1].yaw);
    const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + lineCost(l[i - 1], l[i])); const out = [l[0]]; for (let i = 0; i < l.length - 1;) { let j = i + 1; for (const s of [48, 32, 20, 12, 7, 4, 2]) { const e = Math.min(l.length - 1, i + s); if (e > i + 1 && lineCost(l[i], l[e]) <= (cum[e] - cum[i]) * 1.03 && lineFree(l[i], l[e]) && (l.slice(i, e + 1).some(q => !isRoomy(q.x, q.z, q.yaw)) || roomyLine(l[i], l[e])) && lineOpen(l[i], l[e])) { j = e; break; } } out.push(l[j]); i = j; }
    const r = [out[0]]; for (let i = 1; i < out.length; i++) { const p = out[i - 1], q = out[i], n = Math.max(1, Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .02, Math.abs(q.yaw - p.yaw) / .06))); for (let k = 1; k <= n; k++) r.push({ x: mix(p.x, q.x, k / n), z: mix(p.z, q.z, k / n), yaw: mix(p.yaw, q.yaw, k / n) }); }
    let best = r; for (const w of [7, 4, 2]) { let a = r; for (let it = 0; it < 2; it++) a = a.map((p, i) => { const m = Math.min(w, i, a.length - 1 - i); let x = 0, z = 0, y = 0; for (let k = i - m; k <= i + m; k++) { x += a[k].x; z += a[k].z; y += a[k].yaw; } const n = 2 * m + 1; return { x: x / n, z: z / n, yaw: y / n }; }); if (a.every((p, i) => !i || fits(p.x, p.z, p.yaw))) { best = a; break; } }
    const Q = PACE[pace], tm = [0]; for (let i = 1; i < best.length; i++) { const p = best[i - 1], q = best[i], d = Math.hypot(q.x - p.x, q.z - p.z), h = Math.atan2(q.x - p.x, q.z - p.z) - p.yaw, c = Math.cos(h), s = Math.sin(h); const u = d * Math.hypot(c / (c > 0 ? Q.f : Q.b), s / Q.s), t = Math.abs(q.yaw - p.yaw) / Q.w; const e = cell(q.x, q.z); tm.push(Math.max(.004, Math.hypot(u, t) * (1 + (e < 0 ? 0 : Math.min(.5, deep[e] * 1.8))))); }
    const sm = tm.map((_, i) => { if (!i) return 0; let s = 0, n = 0; for (let k = Math.max(1, i - 4); k <= Math.min(tm.length - 1, i + 4); k++) { s += tm[k]; n++; } return Math.max(s / n, tm[i]); }), at = [0]; for (let i = 1; i < sm.length; i++) at.push(at[i - 1] + sm[i]);
    return { p: best, at, end: at[at.length - 1], i: 1, t: 0 };
  }
  const along = (w, t, o = {}) => { t = clamp(t, 0, w.end); while (w.i < w.at.length - 1 && w.at[w.i] < t) w.i++; while (w.i > 1 && w.at[w.i - 1] > t) w.i--; if (w.p.length < 2) return Object.assign(o, w.p[0]); const p = w.p[w.i - 1], q = w.p[w.i], f = (t - w.at[w.i - 1]) / (w.at[w.i] - w.at[w.i - 1]); o.x = mix(p.x, q.x, f); o.z = mix(p.z, q.z, f); o.yaw = mix(p.yaw, q.yaw, f); return o; };

  // ---- the animal
  // ---- another main monster in the same tank (the test field). LUMPS: its outline from above while it stands, measured in the skin, as round pieces [left, ahead, radius]
  const LUMPS = (() => { const o = [0, 0], pos = D.g.position.clone(), rot = D.g.rotation.clone(), row = {}, l = [], R = .13 * LEN; D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0); for (const c in D.act) { D.act[c].enabled = c === "idle"; D.act[c].setEffectiveWeight(c === "idle" ? 1 : 0); } D.act.idle.reset(); D.mx.update(0); if (D.fold) D.fold(1); D.g.updateMatrixWorld(true);
    for (const p of HULL) { skinAt(p, o); const i = Math.floor(o[1] / .2), q = row[i] ||= [9, -9]; q[0] = Math.min(q[0], o[0]); q[1] = Math.max(q[1], o[0]); } for (const i in row) { const [a, b] = row[i], w = b - a, f = (+i + .5) * .2; if (w <= 2 * R) { l.push([(a + b) / 2, f, Math.max(.05, w / 2)]); continue; } const n = Math.ceil((w - 2 * R) / .24); for (let k = 0; k <= n; k++) l.push([a + R + (w - 2 * R) * k / n, f, R]); }
    D.g.position.copy(pos); D.g.rotation.copy(rot); return l; })(), LFAR = Math.max(...LUMPS.map(([l, f, r]) => Math.hypot(l, f) + r));
  const lumpsAt = (x, z, yaw, b = 0) => { const s = Math.sin(yaw), c = Math.cos(yaw); return LUMPS.map(([l, f, r]) => { return [x + l * c + f * s, z - l * s + f * c, r]; }); }, foe = { x: 0, z: 0, state: "stand" };
  /** how deep it would stand in the other one there (below 0: clear of it) */
  const foeHit = (x, z, yaw, b = 0, still) => { let m = -9; for (const o of api.rivals ? api.rivals() : []) { if (!o.lumps || o.g && !o.g.visible || still && Math.hypot(o.vx, o.vz) > .05 || Math.hypot(o.x - x, o.z - z) > LFAR + o.far + .06) continue; const L = o.lumps(); for (const [X, Z, R] of lumpsAt(x, z, yaw, b)) for (const q of L) { const e = R + q[2] - Math.hypot(q[0] - X, q[1] - Z); if (e > m) { m = e; foe.x = q[0]; foe.z = q[1]; } } } return m; };
  const foeRub = (x, z, yaw) => { if (!api.rivals) return false; const h = foeHit(x, z, yaw, d.bend || 0); return h > 0 && h > foeHit(d.x, d.z, d.yaw, d.bend || 0) + 1e-4; }, okMove = (x, z, yaw) => fits(x, z, yaw) && !foeRub(x, z, yaw), apart = l => { let v, n = 0; do v = l[Math.random() * l.length | 0]; while (++n < 400 && foeHit(api.cx(v % N), api.cz(v % N), ANG(v / N | 0)) > -.12); return v; };
  const st0 = api.start || (() => { const v = apart(home); return { x: api.cx(v % N), z: api.cz(v % N), yaw: ANG(v / N | 0) }; })();
  const d = { g: D.g, len: LEN, pos: V(), ax: V(), x: st0.x, z: st0.z, y: gh(st0.x, st0.z), yaw: st0.yaw, state: "idle", clip: "idle", vx: 0, vz: 0, w: 0, meals: 0, tries: 0, drinks: 0, naps: 0, jumps: 0 };
  let pi = 0, ro = 0, air = 0, way = null, rate = 0, pace = "calm", timer = rnd(1, 3), touched = 0, prey = null, food = 0, water = 0, ready = 0, act = null, after = null, wait = 0, huntRest = rnd(1.5, 3.0), lift = 0, liftV = 0, jump = null, lunge = null, grabbed = null, thirstRest = 0, boredom = 0, time = 0, hop = 0, missed = 0, clipAge = 9, leap = 0, drip = 0;
  const mind = d.mind = api.minds && api.minds.Mind ? new api.minds.Mind({ predator: true, nocturnal: false, energy: .5, seed: api.seed ?? (Math.random() * 1e6 | 0) }) : new SmallMind;
  for (const n in D.act) if (!C[n].loop && !n.startsWith("turn_")) { D.act[n].setLoop(T.LoopOnce); D.act[n].clampWhenFinished = true; }
  D.w.idle = 1; D.act.idle.setEffectiveWeight(1);
  // the clip that is wanted fades in, all others fade out; together they always add up to one
  function play(n, sp, dt, k = 7) { if (n !== d.clip) { d.clip = n; clipAge = 0; } clipAge += dt; let sum = 0; for (const c in D.act) { const t = c === n ? 1 : 0; if (!t && !D.w[c]) continue; let w = damp(D.w[c] || 0, t, k, dt); if (w < .003) w = 0; D.w[c] = w; sum += w; } for (const c in D.act) { const w = D.w[c] || 0; D.act[c].enabled = w > 0; D.act[c].setEffectiveWeight(w / sum); } D.act[n].setEffectiveTimeScale(sp); }
  const start = (n, at = 0) => { const a = D.act[n]; a.reset(); a.play(); a.time = at; a.setEffectiveWeight(D.w[n] || 0); };
  const wayAt = (n, t) => { const w = M.clips[n].way; if (!w) return [0, 0]; const L = w.t.length; let i = 0; while (i < L - 2 && w.t[i + 1] < t) i++; const f = clamp((t - w.t[i]) / (w.t[i + 1] - w.t[i] || 1), 0, 1), o = i * 3; return [mix(w.v[o], w.v[o + 3], f) - w.v[0], mix(w.v[o + 2], w.v[o + 5], f) - w.v[2]]; };
  /** one movement from the file, start to end; the body goes where the clip takes it, as long as there is room */
  function once(n, o = {}) { act = { n, t: o.at || 0, sp: o.sp || 1, end: o.end || C[n].sec, k: o.k || 6, scale: o.scale ?? 1, tick: o.tick, last: null }; act.last = wayAt(n, act.t); start(n, act.t); after = o.then || null; way = null; rate = 0; d.state = o.state || n; }

  // places to touch: the tips of the feet, the inside of both pincer claws (AL02/AL03 & AR02/AR03), the mouth
  const inv = {}; D.sk.bones.forEach((b, i) => inv[b.name] = D.sk.boneInverses[i]);
  const grip = s => ({
    s,
    b: by["A" + s + "02"],
    dactyl: by["A" + s + "03"],
    p: new T.Vector3(s === "L" ? .62 : -.62, 1.62, 5.65).applyMatrix4(inv["A" + s + "02"]),
    dp: by["A" + s + "03"] ? new T.Vector3(s === "L" ? .56 : -.56, 1.60, 5.65).applyMatrix4(inv["A" + s + "03"]) : null,
    fw: V(), dw: V(), w: V(), openSign: s === "L" ? -1 : 1, ang: 0
  }), GL = grip("L"), GR = grip("R"), mouth = V();
  // Auto-calibrate exact local Z opening sign of each movable pincer dactyl (AL03 & AR03) in closed idle pose!
  {
    D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0);
    for (const c in D.act) { D.act[c].enabled = c === "idle"; D.act[c].setEffectiveWeight(c === "idle" ? 1 : 0); }
    D.act.idle.reset(); D.mx.update(0); D.g.updateMatrixWorld(true);
    const zAx = V().set(0, 0, 1), qT = new T.Quaternion;
    for (const Cw of [GL, GR]) {
      if (!Cw.dactyl || !Cw.dp) continue;
      const qs = Cw.dactyl.quaternion.clone();
      const testG = a => {
        Cw.dactyl.quaternion.copy(qs).multiply(qT.setFromAxisAngle(zAx, a));
        D.g.updateMatrixWorld(true);
        return Cw.fw.copy(Cw.p).applyMatrix4(Cw.b.matrixWorld).distanceTo(Cw.dw.copy(Cw.dp).applyMatrix4(Cw.dactyl.matrixWorld));
      };
      const gp = testG(.35), gm = testG(-.35);
      Cw.openSign = gp >= gm ? 1 : -1;
      Cw.dactyl.quaternion.copy(qs); D.g.updateMatrixWorld(true);
    }
  }
  const feet = ["FL04", "FL08", "FR04", "FR08"].map(n => { const k = D.sk.bones.findIndex(b => b.name === n), o = V().setFromMatrixPosition(inv[n].clone().invert()); let far = 0; const p = V(), v = V(); for (const [q] of M.geos) { const P0 = q.attributes.position, I = q.attributes.skinIndex, W = q.attributes.skinWeight; for (let i = 0; i < P0.count; i++) for (let e = 0; e < 4; e++) if (I.array[i * 4 + e] === k && W.array[i * 4 + e] > .6) { v.fromBufferAttribute(P0, i); const r = v.distanceTo(o); if (r > far) { far = r; p.copy(v); } } } return { n, b: by[n], p: p.applyMatrix4(inv[n]), w: V(), x: 0, z: 0, down: false, on: false, ax: 0, az: 0, ox: 0, oy: 0, oz: 0 }; }); for (const f of feet) f.chain = [1, 2, 3].map(q => by[f.n.slice(0, 3) + (+f.n[3] - q)]); d.feet = feet;
  const spot = o => {
    if (o.dactyl && o.dp) {
      o.fw.copy(o.p).applyMatrix4(o.b.matrixWorld);
      o.dw.copy(o.dp).applyMatrix4(o.dactyl.matrixWorld);
      return o.w.copy(o.fw).add(o.dw).multiplyScalar(.5);
    }
    return o.w.copy(o.p).applyMatrix4(o.b.matrixWorld);
  };
  const clawQ = [], _cAx = V().set(0, 0, 1), _cQ = new T.Quaternion, _cSave = new T.Quaternion;
  /** Exact 3D Food-Boundary Pincer-Claw Clamping Solver:
   *  Solves movable dactyl (AR03 / AL03) aperture around local Z so fixed chela & movable dactyl press onto
   *  the outer 3D boundary of the gripped food bone (NK01 or Larinoth TL01) and NEVER close shut through the prey! */
  function clampPincers(dt) {
    const G = grabbed;
    if (!G || !G.a || G.laid || G.fling || d.corpse) { d.gripMetrics = null; return; }
    const a = G.a;
    const rFood = clamp(api.gripRadius ? api.gripRadius(a) : (a.h || .25) * .22, .010, .22);
    const foodDiam = 2 * rFood;
    const ratio = G.crunch ? (act && act.t > 7.1 ? .52 : .84) : .86;
    const wantGap = clamp(foodDiam * ratio, .016, LEN * .28);
    const activeClaws = (G.t < .9 && !G.crunch || d.state === "throw") ? [GR, GL] : [GR];
    let repGap = 0;
    for (const Cw of activeClaws) {
      if (!Cw.dactyl || !Cw.dp) continue;
      clawQ.push([Cw.dactyl, Cw.dactyl.quaternion.clone()]);
      _cSave.copy(Cw.dactyl.quaternion);
      const gapAt = ang => {
        Cw.dactyl.quaternion.copy(_cSave).multiply(_cQ.setFromAxisAngle(_cAx, Cw.openSign * ang));
        Cw.dactyl.updateMatrixWorld(true);
        Cw.fw.copy(Cw.p).applyMatrix4(Cw.b.matrixWorld);
        Cw.dw.copy(Cw.dp).applyMatrix4(Cw.dactyl.matrixWorld);
        return Cw.fw.distanceTo(Cw.dw);
      };
      let loA = -.35, hiA = 1.25;
      let gLo = gapAt(loA), gHi = gapAt(hiA);
      let bestA = wantGap <= gLo ? loA : wantGap >= gHi ? hiA : loA + (wantGap - gLo) / Math.max(1e-4, gHi - gLo) * (hiA - loA);
      for (let it = 0; it < 5; it++) {
        const gMid = gapAt(bestA);
        if (Math.abs(gMid - wantGap) < .0006) break;
        if (gMid < wantGap) { loA = bestA; gLo = gMid; } else { hiA = bestA; gHi = gMid; }
        bestA = loA + clamp((wantGap - gLo) / Math.max(1e-4, gHi - gLo), .15, .85) * (hiA - loA);
      }
      Cw.ang = damp(Cw.ang || bestA, bestA, 18, dt);
      const fg = gapAt(Cw.ang);
      Cw.w.copy(Cw.fw).add(Cw.dw).multiplyScalar(.5);
      if (Cw === GR) {
        repGap = fg;
        a.jawGrip = { mode: "claws", upPos: Cw.fw.clone(), loPos: Cw.dw.clone(), sideDir: V().subVectors(Cw.fw, Cw.dw).normalize(), gap: fg };
      }
    }
    d.gripMetrics = { mode: "claws", foodDiam: +foodDiam.toFixed(4), wantGap: +wantGap.toFixed(4), actualGap: +repGap.toFixed(4), ratio: +(repGap / Math.max(1e-4, foodDiam)).toFixed(3) };
  }
  const neckOf = (a, o) => api.gripOf ? api.gripOf(a, o) : (a.by && a.by.NK01 ? a.by.NK01.getWorldPosition(o) : o.copy(a.c).addScaledVector(a.ax, a.len * .27));
  const tv = V(), tn = V(), hv = V(), local = (x, z) => { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), dx = x - d.x, dz = z - d.z; return [dx * c - dz * s, dx * s + dz * c]; };   // [to its left, ahead]
  const alive = a => a && !["held", "fall", "caught", "gone"].includes(a.state);

  // ---- senses for the fly brain (keen apex desert/underwater predator awareness)
  const sn = {}; let looms = 0, falling = new Set;
  function senses() {
    for (const k of ["loomL", "loomR", "preyL", "preyR", "foodL", "foodR", "waterL", "waterR"]) sn[k] = 0; sn.food = food; sn.water = water; sn.touch = touched; sn.light = api.light ? api.light() : 1; sn.night = api.night ? api.night() : undefined;
    const side = (x, z, v, l, r) => { const q = Math.sin(Math.atan2(x - d.x, z - d.z) - d.yaw); sn[l] = Math.max(sn[l], v * (.5 + .5 * q)); sn[r] = Math.max(sn[r], v * (.5 - .5 * q)); };
    d.look = null; let bv = 0;
    for (const a of api.prey()) { const r = Math.hypot(a.x - d.x, a.z - d.z); if (a.state === "fall") { falling.add(a.id); if (r < .9) side(a.x, a.z, 1 - r / .9, "loomL", "loomR"); } else if (falling.delete(a.id) && a.state !== "held" && r < .85) touched = Math.max(touched, 1.2 - r);
      if (!alive(a)) continue; const ahead = Math.cos(Math.atan2(a.x - d.x, a.z - d.z) - d.yaw), los = open(d.x, d.z, a.x, a.z);
      if (r > 4.0 || ahead < -.55 && r > 1.45 || !los && r > 2.3) continue;
      const vuln = a.state === "sleep" || (a.cornered || 0) > 0 || a.state === "drink" || a.state === "graze" ? 1.0 : .72 + .28 * clamp((a.sp || 0) / .1, 0, 1);
      const v = clamp(1.30 - r / 3.6, .12, 1) * vuln * (los ? 1 : .72);
      side(a.x, a.z, v, "preyL", "preyR"); if (v > bv) { bv = v; d.look = a; } }
    if (P) { const x = clamp(d.x, P[1] + .2, P[2] - .2), z = Math.max(d.z, -P[3] + .5), r = Math.hypot(x - d.x, z - d.z); side(x, z, Math.exp(-r / 1.1), "waterL", "waterR"); }
    return sn;
  }

  // ---- going places
  const REACH = [2.5 * K + .05 * LEN, 2.5 * K + .40 * LEN];                                                   // how far ahead a neck may be when the claws close
  const crowded = (x, z, yaw, but, still) => { if (api.rivals && foeHit(x, z, yaw, 0, still) > -.05) return foe; const s = Math.sin(yaw), c = Math.cos(yaw); for (const a of api.prey()) { if (!alive(a) || a === but || still && !STILL.has(a.state) && !(a.inWay > time)) continue; const dx = a.x - x, dz = a.z - z, l = dx * c - dz * s, f = dx * s + dz * c, r = a.len * .3; if (Math.abs(l) < .27 * LEN + r && f > -.42 * LEN - r && f < .33 * LEN + r) return a; } return null; };
  function walkTo(goal, far, how, st, ok, no) { if (job) return; const from_ = way ? along(way, way.t + .35) : { x: d.x, z: d.z, yaw: d.yaw }, cut = way ? way.t + .35 : 0, old = way; plan(from_, goal, far, l => { if (!l) { no && no(); return; } const w = lay(l, how); if (old && way === old && old.t <= cut) { const k = old.i, pre = [], at = []; for (let q = old.t; q < cut; q += .05) { pre.push(along(old, q)); at.push(q - old.t); } const sh = cut - old.t, y0 = pre.length ? Math.round((pre[pre.length - 1].yaw - w.p[0].yaw) / (2 * Math.PI)) * 2 * Math.PI : 0; for (const q of w.p) q.yaw += y0; way = { p: pre.concat(w.p), at: at.concat(w.at.map(q => q + sh)), end: w.end + sh, i: 1, t: 0 }; } else if (old && way !== old) return; else if (old) { return; } else { way = w; rate = 0; } pace = how; d.state = st; after = ok; wait = 0; }); }
  const toNode = v => { const x = api.cx(v % N), z = api.cz(v % N); return [(a, b, c, n) => n === v, (a, b) => Math.hypot(a - x, b - z)]; };
  function wander(turn) { let b = -1, bs = -9; for (let i = 0; i < 40; i++) { const v = spots[Math.random() * spots.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(x - d.x, z - d.z); if (r < .25 || crowded(x, z, ANG(v / N | 0))) continue; const an = wrap(Math.atan2(x - d.x, z - d.z) - d.yaw), s = -Math.abs(r - 1.1) * .5 + Math.sin(-turn * 1.4) * Math.sin(an) * .6 + rnd(0, .8) - Math.abs(wrap(ANG(v / N | 0) - d.yaw)) * .12; if (s > bs) { bs = s; b = v; } } if (b < 0) { timer = 1; return; } walkTo(...toNode(b), "calm", "walk", () => rest(rnd(1, 3)), () => timer = 1); }
  // it drinks standing in the deepest part of the pool it can get to, not from the edge
  let deepest = 0; if (P) for (const v of home) deepest = Math.max(deepest, deep[v % N]); let banks = deepest > .05 ? home.filter(v => deep[v % N] > deepest - .035) : []; { const q = banks.filter(v => !out(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))); if (q.length > 5) banks = q; }
  const isBank = new Uint8Array(N * NA); for (const v of banks) isBank[v] = 1;
  const wade = home.filter(v => deep[v % N] > .07), dry = spots.filter(v => !deep[v % N]), cov = api.cover || window.TANKS && window.TANKS.desert && window.TANKS.desert.cover || "";
  // places to sit out the rain: as much of the body as possible under rock, else close to a big one
  let dens = []; { let top = 0; const sc = dry.map(v => { const c = v % N, x = api.cx(c), z = api.cz(c), a = ANG(v / N | 0), s = Math.sin(a), k = Math.cos(a), i = c % GX, j = c / GX | 0; let n = 0, r = 0; for (const [px, pz] of BODY) { const e = cell(x + px * k + pz * s, z - px * s + pz * k); if (e >= 0 && cov[e] === "1") n++; } for (let q = -8; q <= 8; q += 2) for (let p = -8; p <= 8; p += 2) if (i + p >= 0 && i + p < GX && j + q >= 0 && j + q < GY && tall[(j + q) * GX + i + p]) r++; const t = n * 2 + r * .12; if (t > top) top = t; return t; }); dens = dry.filter((_, i) => sc[i] > top * .85); }
  let raining = false, fled = false, inDen = false;
  function goNearest(list, st, then) { const ok = new Uint8Array(N * NA); for (const v of list) ok[v] = 1; walkTo((x, z, y, v) => ok[v] && !crowded(x, z, y), () => 0, "calm", st, then, () => { timer = 2; d.state = "idle"; }); }
  const paddle = () => { const v = wade[Math.random() * wade.length | 0]; walkTo(...toNode(v), "calm", "wade", () => { d.wades = (d.wades || 0) + 1; rest(rnd(5, 14)); }, () => { timer = 2; d.state = "idle"; }); };
  const rest = t => { d.state = "idle"; timer = t; way = null; after = null; };
  function goDrink() { if (!banks.length) return; walkTo((x, z, y, v) => isBank[v] && !crowded(x, z, y), (x, z) => P ? Math.max(0, Math.hypot(Math.max(P[1] - x, 0, x - P[2]), Math.max(0, -z - P[3])) - .4) : 0, "calm", "to_water", () => drink(), () => { thirstRest = 15; timer = 1; }); }
  function drink(round = 1) { let wet = 0, sips = 0; once("forage", { state: "drink", tick: (t, dt) => { water = t > .6 && t < 5.4 ? 1 : 0; if (mind.out.drink > 0) sips += dt; wet -= dt; if (water && wet < 0) for (const q of [GR, GL]) if (q.w.y < WL + .03 && inPool(q.w.x, q.w.z)) { wet = rnd(.5, .9); api.sip ? api.sip(q.w.x, q.w.z, 1.2) : api.splash && api.splash(q.w.x, .012); } }, then: () => { water = 0; if (sips > 1 && round < 4 && o2 > .4 && mind.thirst > .12 && !raining && !(touched > .3)) drink(round + 1); else { d.drinks++; thirstRest = 40; rest(rnd(1, 3)); } } }); }

  // ---- hunting: creep up, open the claws, snap
  function pick() {
    let b = null, bs = -99;
    for (const a of api.prey()) {
      if (!alive(a) || a.noGo > time) continue;
      const agl = (a.y || stone(a.x, a.z)) - stone(a.x, a.z);
      if (agl > .80) continue;
      neckOf(a, tn);
      const r = Math.hypot(tn.x - d.x, tn.z - d.z); if (r > 4.4) continue;
      const los = open(d.x, d.z, tn.x, tn.z);
      const vuln = ((a.cornered || 0) > 0 ? .42 : 0) + (a.state === "sleep" || a.state === "drink" || a.state === "graze" ? .32 : 0);
      const s = -r * .85 + (los ? 0 : -.35) + vuln - (a === d.bad ? 1.4 : 0) + (a === prey ? .42 : 0) - Math.max(0, agl - .30) * .9;
      if (s > bs) { bs = s; b = a; }
    }
    return b;
  }
  function room(x, z, yaw, l) { for (let q = .06; q <= l; q += .06) if (!fits(x + Math.sin(yaw) * q, z + Math.cos(yaw) * q, yaw)) return false; return true; }
  const clawRoom = (x, z, yaw) => { const s = Math.sin(yaw), c = Math.cos(yaw), mX = prey && (prey.cornered || 0) > 0 ? 2.485 : 2.46, mZ0 = prey && (prey.cornered || 0) > 0 ? -2.975 : -2.96, mZ1 = prey && (prey.cornered || 0) > 0 ? -.025 : -.04; for (const [l, f] of [[.38 * LEN, .06 * LEN], [-.38 * LEN, .06 * LEN], [.26 * LEN, .34 * LEN], [-.26 * LEN, .34 * LEN]]) { const X = x + l * c + f * s, Z = z - l * s + f * c; if (Math.abs(X) > mX || Z > mZ1 || Z < mZ0) return false; } return true; };
  function aimAt(a, cap = .85) {
    neckOf(a, tn); const r0 = Math.hypot(tn.x - d.x, tn.z - d.z), sp = a.sp || 0;
    if ((a.cornered || 0) > 0 || sp <= .025 || r0 < .26) return [tn.x, tn.z];
    const lt = clamp(r0 / 1.15, .24, cap);
    const hasW = isFinite(a.wvx) && isFinite(a.wvz) && Math.abs(a.wvx) + Math.abs(a.wvz) > 1e-4;
    const vx = hasW ? a.wvx : Math.sin(a.yaw || 0) * sp, vz = hasW ? a.wvz : Math.cos(a.yaw || 0) * sp;
    for (const f of [1, .7, .4, .2, 0]) {
      const px = clamp(tn.x + vx * lt * f, -2.35, 2.35), pz = clamp(tn.z + vz * lt * f, -2.85, -.15), e = cell(px, pz);
      if (!f || e >= 0 && !tall[e] && (!api.inside || api.inside(px, pz) || inPool(px, pz) && deep[e] <= WADE) && open(tn.x, tn.z, px, pz)) return [px, pz];
    }
    return [tn.x, tn.z];
  }
  function stalk() {
    const a = prey; if (!alive(a)) { giveUp(3); return; }
    if (hop <= 0 && !act && Math.random() < .48 && tryJump()) return;
    const [px, pz] = aimAt(a, .85); d.aim = [px, pz]; const r = Math.hypot(px - d.x, pz - d.z), quick = r <= 1.55 || (a.sp || 0) > .04 || (a.cornered || 0) > 0 || d.chaseT >= 1.8;
    const isTail = !!(a.SP && a.SP.tailGrab), fx = isTail ? a.x + Math.sin(a.yaw) * a.len * .22 : 0, fz = isTail ? a.z + Math.cos(a.yaw) * a.len * .22 : 0;
    const chestClear = (x0, z0) => { if (!isTail) return true; const ux = px - x0, uz = pz - z0, L2 = ux * ux + uz * uz; if (L2 < 1e-5) return true; const t = clamp(((fx - x0) * ux + (fz - z0) * uz) / L2, 0, 1); return Math.hypot(x0 + ux * t - fx, z0 + uz * t - fz) > .16; };
    walkTo((x, z, y) => { const dx = px - x, dz = pz - z, r2 = dx * dx + dz * dz; if (r2 > (REACH[1] + .08) * (REACH[1] + .08) || r2 < .025 || !chestClear(x, z)) return false; const s = Math.sin(y), c = Math.cos(y), f = dx * s + dz * c, l = dx * c - dz * s; return Math.abs(l) < .15 && f > REACH[0] + .02 * LEN && f < REACH[1] + .02 * LEN && clawRoom(x, z, y) && over(x, z, y, "hit") < .05 && room(x, z, y, Math.max(0, f - 2.5 * K)); }, (x, z) => Math.max(0, Math.hypot(px - x, pz - z) - REACH[1]), quick ? "fast" : "stalk", "stalk", reachOut, () => { d.noWay = (d.noWay || 0) + 1; if (!alive(a)) { giveUp(1); return; } const other = api.prey().length > 1 ? pick() : null; if ((a.hard = (a.hard || 0) + 1) > (other && other !== a ? 5 : 9) || d.chaseT > 34) { a.hard = 0; d.bad = a; a.noGo = time + (other ? 5 : 1.5); giveUp(other ? .5 : rnd(1.0, 2.2)); if (!other) lurk(a); return; } closeIn(a); });
  }
  function closeIn(a) {
    neckOf(a, tn); const gx = tn.x, gz = tn.z;
    let b = -1, bs = 9; const r0 = Math.hypot(gx - d.x, gz - d.z); for (let i = 0; i < 300; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(gx - x, gz - z); if (r < .26 || r > 1.45 || crowded(x, z, ANG(v / N | 0), a)) continue; const s = r + Math.abs(wrap(Math.atan2(gx - x, gz - z) - ANG(v / N | 0))) * .28 + Math.hypot(x - d.x, z - d.z) * .22 + (out(x, z, ANG(v / N | 0)) ? .6 : 0); if (s < bs) { bs = s; b = v; } }
    const again = () => { if (alive(a) && !act) { prey = a; d.state = "stalk"; d.replan = 0; way = null; if (r0 < .75 && inReach(.14)) reachOut(); else stalk(); } else if (!alive(a)) giveUp(1); };
    if (b < 0) { d.bad = a; giveUp(rnd(1, 2)); return; } d.closes = (d.closes || 0) + 1; prey = a; walkTo(...toNode(b), r0 <= 1.35 || (a.sp || 0) > .06 || d.chaseT >= 2 ? "fast" : "stalk", "stalk", again, () => { d.bad = a; giveUp(rnd(1, 2)); });
  }
  /** out of reach: go to the open place nearest to it, turn that way and wait there */
  function lurk(a) { let b = -1, bs = 9; for (let i = 0; i < 160; i++) { const v = spots[Math.random() * spots.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(a.x - x, a.z - z); if (r < .45 || crowded(x, z, ANG(v / N | 0))) continue; const s = r + Math.abs(wrap(Math.atan2(a.x - x, a.z - z) - ANG(v / N | 0))) * .25 + Math.hypot(x - d.x, z - d.z) * .2; if (s < bs) { bs = s; b = v; } } if (b >= 0) walkTo(...toNode(b), "calm", "walk", () => rest(rnd(2, 6)), () => timer = 1); }
  // starving: it goes after whatever flies by. That is always just too quick, goes up out of reach and comes back
  let bug = null, bugRest = 0, bugT = 0; const starving = () => mind.energy < .02, bugEnd = () => { bug = null; bugRest = rnd(1.5, 3.5); rest(rnd(.4, 1)); };
  function chaseBug() { if (!bug || time - bugT > 22 || !starving()) { bugEnd(); return; } bug.bait = 8; const X = bug.x, Z = bug.z, [l, f] = local(X, Z), r = Math.hypot(l, f);
    if (r < .72 && f > .1 && Math.abs(l) < f * .8 + .06 && bug.y < d.y + 1.25) { const b = bug; let done = false; d.snaps = (d.snaps || 0) + 1; once("grab_open", { at: .35, sp: 1.5, end: 1.15, state: "snatch", tick: (t, dt) => { const [l, f] = local(b.x, b.z), q = d.yaw + clamp(Math.atan2(l, Math.max(.1, f)) * 3, -1, 1) * dt; if (okMove(d.x, d.z, q)) d.yaw = q; }, then: () => once("grab_snap", { state: "snatch", k: 14, scale: 0, sp: 1.1, tick: t => { if (t > .22 && !done) { done = true; b.shoo && b.shoo(); } }, then: bugEnd }) }); return; }
    walkTo((x, z, y) => { const dx = X - x, dz = Z - z, r2 = Math.hypot(dx, dz); return r2 > .2 && r2 < .5 && Math.abs(wrap(Math.atan2(dx, dz) - y)) < .4 && !crowded(x, z, y); }, (x, z) => Math.max(0, Math.hypot(X - x, Z - z) - .5), "fast", "chase", chaseBug, () => { bug.noGo = time + 12; bug.bait = 0; bug = null; bugRest = rnd(2, 4); rest(.5); }); }
  const giveUp = t => { prey = null; huntRest = t; rest(Math.min(t, rnd(.6, 1.6))); };
  const inReach = (m = 0) => { if (!alive(prey)) return false; neckOf(prey, tn); const [l, f] = local(tn.x, tn.z); return Math.abs(l) < .14 + m && f > REACH[0] - m && f < REACH[1] + m && clawRoom(d.x, d.z, d.yaw) && room(d.x, d.z, d.yaw, Math.max(0, f - 2.5 * K)); };
  function reachOut() { if (!inReach(.16)) { if (d.chaseT > 28) { giveUp(rnd(8, 13)); return; } d.state = "stalk"; way = null; stalk(); return; }
    if (inReach(.05)) { snap(); return; }
    let bad = 0; once("grab_open", { at: .30, sp: 1.45, end: 1.8, state: "reach", tick: (t, dt) => { if (!alive(prey)) { bad = 1; act.t = 9; return; } neckOf(prey, tn); const [l, f] = local(tn.x, tn.z), ny = d.yaw + clamp(Math.atan2(l, Math.max(.08, f)), -3.0 * dt, 3.0 * dt); if (okMove(d.x, d.z, ny)) d.yaw = ny; if (t > .38 && inReach(.07)) { snap(); return; } if (!inReach(.20)) { bad += dt; if (bad > .30) act.t = 9; } }, then: () => { if (!alive(prey) || d.chaseT > 30) giveUp(rnd(8, 13)); else { d.state = "stalk"; stalk(); } } }); }
  const CARRY_CAP = .58, tooHeavy = a => !!(a && !(a.SP && a.SP.tinyMeal) && a.len > CARRY_CAP);
  function feast(off = .09) {
    const G = grabbed; if (!G) { rest(1); return; } job = null; const X = G.M.x, Z = G.M.z;
    const go = () => { if (grabbed) layDown(true); else rest(1); };
    walkTo((x, z, y) => { const dx = X - x, dz = Z - z, s = Math.sin(y), c = Math.cos(y); return Math.abs(dx * c - dz * s) < off && Math.abs(dx * s + dz * c - AHEAD) < off; }, (x, z) => Math.max(0, Math.abs(Math.hypot(X - x, Z - z) - AHEAD) - off), "calm", "to_food", go, () => off < .25 ? feast(off + .08) : go());
  }
  function throwHeavy(optA) {
    if (!grabbed && optA) { api.seize(optA); grabbed = { a: optA, f: 0, k: 1, m: 0, off: V(), yaw: optA.yaw, vy: 0 }; }
    const G = grabbed; tow = false; if (!G) { rest(1); return; }
    const a = G.a; way = null; job = null; rate = 0; G.tow = false; G.laid = false;
    const mass = clamp(a.mass ?? .8, .35, 2.2);
    const P3 = window.Physics3D;
    const strKg = P3 && P3.predatorStrength ? P3.predatorStrength("daimyo") : 3800;
    const massKg = a.massKg || (P3 && P3.speciesPhysics ? P3.speciesPhysics(a.SP && a.SP.name, a.len, a.h, a.SP && a.SP.tinyMeal).massKg : mass * 1200);
    const prof = P3 && P3.throwProfile ? P3.throwProfile(massKg, strKg) : { mode: "throw", distScale: 1, arcHeight: .42, maxSpin: 1.4, gravScale: 1 };
    const aSpan = (a.exactBounds && a.exactBounds.radius) ? Math.max(a.exactBounds.radius, a.len * .48) : clamp(a.len * .52, .20, .82);
    const gMinX = -2.44 + aSpan, gMaxX = 2.44 - aSpan, gMinZ = -2.92 + aSpan, gMaxZ = -.08 - aSpan;
    const minD = (prof.mode === "topple" ? .18 : .40) * prof.distScale, maxD = (prof.mode === "topple" ? .42 : 1.18) * prof.distScale;
    let tx = clamp(d.x + Math.sin(d.yaw) * ((minD + maxD) * .5), gMinX, gMaxX), tz = clamp(d.z + Math.cos(d.yaw) * ((minD + maxD) * .5), gMinZ, gMaxZ), bestS = -99;
    for (let i = 0; i < 72; i++) {
      const ang = d.yaw + (i < 42 ? rnd(-1.25, 1.25) : rnd(-Math.PI, Math.PI)), dist = rnd(minD, maxD), x = d.x + Math.sin(ang) * dist, z = d.z + Math.cos(ang) * dist, e = cell(x, z);
      if (e < 0 || !api.inside(x, z) || tall[e] || deep[e] > .04 || x < gMinX || x > gMaxX || z < gMinZ || z > gMaxZ) continue;
      const sc = dist - Math.abs(wrap(ang - d.yaw)) * .28; if (sc > bestS) { bestS = sc; tx = x; tz = z; }
    }
    tx = clamp(tx, gMinX, gMaxX); tz = clamp(tz, gMinZ, gMaxZ);
    const tyaw = Math.atan2(tx - d.x, tz - d.z); let launched = false; d.throws = (d.throws || 0) + 1;
    once("grab_snap", { state: "throw", k: 10, scale: 0, sp: clamp(1.30 - (prof.ratio || .4) * .22, .88, 1.4), end: .88, tick: t => {
      if (!launched && t > .32) {
        launched = true; spot(GL); spot(GR); hv.copy(GL.w).add(GR.w).multiplyScalar(.5);
        const cSrc = a.c && isFinite(a.c.x) ? a.c : hv;
        const x0 = clamp(cSrc.x, -2.38, 2.38), z0 = clamp(cSrc.z, -2.88, -.12), y0 = Math.max(cSrc.y + .02, stone(x0, z0) + .14), y1 = stone(tx, tz) + .04;
        const horiz = Math.hypot(tx - x0, tz - z0);
        const peak = Math.min(3.55 - aSpan * .4, Math.max(y0, y1) + clamp(prof.arcHeight + horiz * (prof.mode === "topple" ? .06 : .18), .08, .70));
        const Grav = 9.8 * prof.gravScale;
        const up = Math.sqrt(2 * Grav * Math.max(.05, peak - y0));
        const T1 = (up + Math.sqrt(Math.max(.03, up * up + 2 * Grav * (y0 - y1)))) / Grav;
        const curDir = a.ax && a.ax.lengthSq() > .01 ? V().set(a.ax.x, 0, a.ax.z).normalize() : V().set(Math.sin(tyaw), 0, Math.cos(tyaw));
        const spinSign = (Math.random() < .5 ? 1 : -1);
        G.fling = { t: 0, T: T1, x: x0, y: y0, z: z0, vx: (tx - x0) / Math.max(.18, T1), vy: up, vz: (tz - z0) / Math.max(.18, T1), x0, y0, z0, x1: tx, y1, z1: tz, up, G: Grav, mass, massKg, mode: prof.mode, span: aSpan, dir: curDir, roll0: a.side || 1.25, spin: spinSign * rnd(prof.maxSpin * .45, prof.maxSpin) };
        api.puff && api.puff(x0, stone(x0, z0), z0, 6, .16);
      }
    }, then: () => {
      const waitLand = () => { if (!grabbed) { rest(1); return; } if (grabbed.fling) once("idle_ready", { state: "watch", end: .25, then: waitLand }); else feast(); };
      waitLand();
    } });
  }
  function snap() {
    d.tries++; const a = prey, [ax0, az0] = aimAt(a, .32), f0 = local(ax0, az0)[1], L = clamp(f0 - 2.45 * K, .03, (REACH[1] + .12) - 2.45 * K); let hit = false, done = false; lunge = 1;
    once("grab_snap", { state: "grab", k: 14, scale: L / (4.73 * K), sp: 1.25, tick: (t, dt) => { if (t < .44 && !done && alive(a)) { const [lx, lz] = aimAt(a, Math.max(0, (.44 - t) * .6)); const [l, f] = local(lx, lz), ny = d.yaw + clamp(Math.atan2(l, Math.max(.08, f)), -3.4 * dt, 3.4 * dt); if (okMove(d.x, d.z, ny)) d.yaw = ny; act.scale = clamp((f - 2.45 * K) / (4.73 * K), .05, 1.35); } if (t > .34 && !done && alive(a)) { spot(GL); spot(GR); hv.copy(GL.w).add(GR.w).multiplyScalar(.5); neckOf(a, tn); const dMid = Math.hypot(hv.x - tn.x, hv.z - tn.z), dL = Math.hypot(GL.w.x - tn.x, GL.w.z - tn.z) * 1.05, dR = Math.hypot(GR.w.x - tn.x, GR.w.z - tn.z) * 1.05; if (Math.min(dMid, dL, dR) < .24 && Math.abs(hv.y - tn.y) < Math.max(.38, (a.h || .3) * .70)) { hit = done = true; grabbed = { a, f: 0, k: 0, m: 0, off: tn.clone().sub(hv), yaw: a.yaw, vy: 0 }; api.seize(a); if ((a.mass ?? .5) > .2) api.puff && api.puff(tn.x, d.y, tn.z, 10, .14); } } if (t > .62 && !done) { done = true; } if (t > .75) act.scale = Math.min(act.scale, 1); }, then: () => { lunge = null; if (hit) { missed = 0; d.meals++; if (grabbed && grabbed.a.SP && grabbed.a.SP.tinyMeal) crunchTiny(); else if (grabbed && tooHeavy(grabbed.a)) throwHeavy(); else once("idle_ready", { state: "carry", end: rnd(.8, 1.4), then: haul }); } else { missed++; if (missed > 2) { missed = 0; d.bad = a; touched = 0; prey = null; huntRest = rnd(6, 10); ready = 1.2; rest(.8); } else if (alive(a)) { prey = a; d.replan = 0; d.state = "stalk"; stalk(); } else { prey = null; huntRest = rnd(.6, 1.4); rest(.6); } } } });
  }
  // it drags its catch backwards to a quiet place, lays it down and picks it apart: one claw down, one claw at the mouth
  const N_BITES = 8, AHEAD = .25 * LEN;
  function crunchTiny(optA) {
    if (!grabbed && optA) { api.seize(optA); grabbed = { a: optA, f: 0, k: 1, m: 0, off: V(), yaw: optA.yaw, vy: 0 }; }
    const G = grabbed; tow = false; if (!G) { rest(1); return; } way = null; job = null; rate = 0; G.tow = false; G.laid = false; G.crunch = 1;
    const a = G.a, hem = a.SP && a.SP.hem || 0, vol = a.bloodVol ?? .22; let b1 = false, b2 = false; d.tinyMeals = (d.tinyMeals || 0) + 1;
    once("eat", { at: 6.0, sp: 1.05, end: 8.35, state: "eat", k: 8, tick: t => {
      food = 1;
      if (!b1 && t >= 6.45) { b1 = true; a.body.scale.multiplyScalar(.58); api.kill && api.kill(a); api.bleed && api.bleed(mouth, .35, 3, 0, 0, hem, vol); api.smear && api.smear(0, .12 * vol); }
      if (!b2 && t >= 7.65) { b2 = true; api.bleed && api.bleed(mouth, .30, 2, 0, 0, hem, vol); api.gone(a); grabbed = null; mind.energy = clamp(mind.energy + .18, 0, 1); }
    }, then: () => { if (grabbed === G) { api.gone(a); grabbed = null; } food = 0; prey = null; huntRest = rnd(8, 16); rest(rnd(1, 2.5)); } });
  }
  function haul() {
    const G = grabbed; if (!G) { rest(1); return; } if (G.a && G.a.SP && G.a.SP.tinyMeal) { crunchTiny(); return; } if (G.a && tooHeavy(G.a)) { throwHeavy(); return; } G.tow = true; d.state = "idle"; let b = -1, bs = -9; const L = G.a.len;
    for (let i = 0; i < 700; i++) { const v = spots[Math.random() * spots.length | 0], x = api.cx(v % N), z = api.cz(v % N), y = ANG(v / N | 0), r = Math.hypot(x - d.x, z - d.z), s = Math.sin(y), c = Math.cos(y); if (r < .4 || r > 2.2 || deep[v % N] > .02 || crowded(x, z, y)) continue;
      let ok = true; for (const q of [AHEAD, AHEAD + L * .5, AHEAD + L]) { const X = x + s * q, Z = z + c * q, e = cell(X, Z); if (e < 0 || !api.inside(X, Z) || tall[e] || deep[e] > .02) { ok = false; break; } } if (!ok) continue;
      let far = 1.5; for (const a of api.prey()) if (alive(a)) far = Math.min(far, Math.hypot(a.x - x, a.z - z)); const back = -Math.cos(Math.atan2(x - d.x, z - d.z) - y), t = far * .8 - Math.abs(r - 1) * .7 + back * .5 - Math.abs(wrap(y - d.yaw)) * .2 + rnd(0, .3) - (over(x, z, y, "eat") > .02 ? 2 : 0); if (t > bs) { bs = t; b = v; } }
    if (b < 0) { layDown(); return; } tow = true; walkTo(...toNode(b), "drag", "drag", layDown, layDown);
  }
  function layDown(here) {
    const G = grabbed; tow = false; if (!G) { rest(1); return; } if (G.a && G.a.SP && G.a.SP.tinyMeal) { crunchTiny(); return; } way = null; G.tow = false; G.laid = true; G.f = G.tgt = 0; G.n = 0; G.arm = [0, 0]; if (here !== true) { G.D = V().set(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)); G.M = V().set(d.x - G.D.x * AHEAD, 0, d.z - G.D.z * AHEAD); } d.laid = (d.laid || 0) + 1;
    const done = () => { food = 0; prey = null; huntRest = rnd(24, 42); rest(rnd(2, 5)); }, pause = t => once("idle_ready", { state: "eat", end: t, tick: () => { food = grabbed && grabbed.n ? 1 : 0; }, then: () => grabbed ? pick_() : done() }),
      pick_ = () => (grabbed && (grabbed.last = 0), once("eat", { at: 5.75, sp: .85, end: 9.35, state: "eat", k: 6, tick: (t, dt) => { food = 1; if (!grabbed) return; const hem = G.a.SP && G.a.SP.hem || 0, vol = G.a.bloodVol ?? 1; [[6.35, GR], [7.6, GL], [8.2, GR]].forEach(([at, q]) => { if (t >= at && G.last < at && G.n < N_BITES) { G.n++; G.c = { q, t: 0, f0: G.tgt, f1: G.n / N_BITES, p: V(), sc: 1 }; G.tgt = G.c.f1; api.smear && api.smear(q === GR ? 0 : 1, .4 * vol); api.bleed && api.bleed(q.w, .4, 6, 0, 0, hem, vol); api.puff && !d.depth && api.puff(G.M.x, gh(G.M.x, G.M.z), G.M.z, 2, .05); } }); G.last = t; }, then: () => grabbed ? pause(rnd(.9, 2)) : done() }));
    pause(1.5);
  }
  const jq = new T.Quaternion;
  function carry(dt) {
    const G = grabbed; if (!G) return; const a = G.a; G.t = (G.t || 0) + dt; by.HD03.getWorldPosition(mouth); mouth.x += Math.sin(d.yaw) * .035 * LEN; mouth.z += Math.cos(d.yaw) * .035 * LEN; mouth.y -= .015 * LEN;
    if (G.fling) {
      const F = G.fling; F.t += dt;
      F.vy -= F.G * dt;
      F.x += F.vx * dt; F.y += F.vy * dt; F.z += F.vz * dt;
      const mG = clamp(F.span || a.len * .50, .18, .85);
      const xLo = -2.44 + mG, xHi = 2.44 - mG, zLo = -2.92 + mG, zHi = -.08 - mG, yHi = 3.78 - mG * .35;
      if (F.x < xLo) { F.x = xLo; F.vx = Math.abs(F.vx) * .42; F.dir.x = Math.abs(F.dir.x); }
      else if (F.x > xHi) { F.x = xHi; F.vx = -Math.abs(F.vx) * .42; F.dir.x = -Math.abs(F.dir.x); }
      if (F.z < zLo) { F.z = zLo; F.vz = Math.abs(F.vz) * .42; F.dir.z = Math.abs(F.dir.z); }
      else if (F.z > zHi) { F.z = zHi; F.vz = -Math.abs(F.vz) * .42; F.dir.z = -Math.abs(F.dir.z); }
      if (F.y > yHi) { F.y = yHi; F.vy = -Math.abs(F.vy) * .35; }
      const gNow = stone(F.x, F.z) + .045, landed = F.t > .12 && F.y <= gNow;
      if (landed) F.y = gNow;
      if (api.toss) api.toss(a, hv.set(F.x, F.y, F.z), F.dir, clamp((F.roll0 ?? 1.45) + F.spin * F.t, -2.6, 2.6), dt);
      if (window.Bounds3D && a.exactBounds) {
        Bounds3D.update(a.exactBounds);
        const gc = Bounds3D.glassCorrection(a.exactBounds, .03);
        if (gc.hit) { F.x += gc.dx; F.y += gc.dy; F.z += gc.dz; }
      }
      if (landed || F.t > F.T + .6) {
        const lx = clamp(F.x, xLo, xHi), lz = clamp(F.z, zLo, zHi);
        G.fling = null; G.laid = true; G.f = G.tgt = 0; G.n = 0; G.arm = [0, 0]; G.c = null;
        const gY = stone(lx, lz), hem = a.SP && a.SP.hem || 0, vol = a.bloodVol ?? 1, mk = clamp(F.mass || a.mass || 1, .5, 1.8);
        G.M = V().set(lx, 0, lz); G.D = V().set(F.dir.x, 0, F.dir.z);
        G.skid = { vx: F.vx * .30, vz: F.vz * .30, span: mG, t: 0 };
        api.kill && api.kill(a, true);
        api.bleed && api.bleed(V().set(lx, gY + .06, lz), .95 * clamp(mk, .7, 1.3), Math.round(14 * clamp(mk, .7, 1.4)), F.dir.x * .6, F.dir.z * .6, hem, vol);
        if (api.puff) for (let i = 0; i < Math.round(7 * clamp(mk, .8, 1.5)); i++) api.puff(lx + Math.sin(i * .9) * .16 * mk, gY, lz + Math.cos(i * .9) * .16 * mk, Math.round(6 * mk), .22 * mk);
        api.stamp && api.stamp(lx, lz, .06 * mk, clamp(mk, .8, 1.4)); api.thump && api.thump(lx, lz);
        d.throwKills = (d.throwKills || 0) + 1;
      }
      return;
    }
    if (!G.laid) { G.k = Math.min(1, G.k + dt / .28); if (G.crunch) hv.copy(GR.w).lerp(mouth, .65); else { hv.lerpVectors(tv.copy(GL.w).add(GR.w).multiplyScalar(.5), GR.w, ease(G.t / .9)); hv.addScaledVector(G.off, 1 - ease(G.k)); } hv.y = Math.max(hv.y, stone(hv.x, hv.z) + Math.max(.07, (a.h || .25) * .24)); api.drag(a, hv, d.yaw, 1.1, dt, false, GR.b.getWorldQuaternion(jq)); return; }
    if (G.skid) {
      G.skid.t = (G.skid.t || 0) + dt;
      const P3 = window.Physics3D;
      if (P3 && P3.terrainNormal) {
        const [nxS, nyS, nzS] = P3.terrainNormal(stone, G.M.x, G.M.z, .08);
        const slopeMag = Math.hypot(nxS, nzS);
        if (slopeMag > .24) {
          const gSlope = 5.4 * (slopeMag - .20);
          G.skid.vx += (nxS / slopeMag) * gSlope * dt;
          G.skid.vz += (nzS / slopeMag) * gSlope * dt;
        }
      }
      const sp = Math.hypot(G.skid.vx, G.skid.vz);
      if (sp > .02 && G.skid.t < 2.2) {
        const mG = clamp(G.skid.span || a.len * .50, .18, .85);
        const xLo = -2.44 + mG, xHi = 2.44 - mG, zLo = -2.92 + mG, zHi = -.08 - mG;
        let nx = G.M.x + G.skid.vx * dt, nz = G.M.z + G.skid.vz * dt;
        if (nx < xLo || nx > xHi) { nx = clamp(nx, xLo, xHi); G.skid.vx *= -.3; }
        if (nz < zLo || nz > zHi) { nz = clamp(nz, zLo, zHi); G.skid.vz *= -.3; }
        if (api.inside(nx, nz)) { G.M.x = nx; G.M.z = nz; }
        const dec = Math.exp(-5.4 * dt); G.skid.vx *= dec; G.skid.vz *= dec;
      } else G.skid = null;
    }
    G.f = Math.min(G.tgt, G.f + dt * .45); const c = G.c; if (c) { c.t += dt; c.p.copy(c.q.w).lerp(mouth, ease((c.t - .3) / .5)); c.sc = 1 - ease((c.t - .75) / .5); if (c.t > 1.25) G.c = null; }
    api.lay(a, G.M, G.D, G.f, dt, G.c); if (G.f >= .999 && !G.c) { api.gone(a); grabbed = null; }
  }

  // ---- the jump: a real throw, only when the whole arc and the landing are free
  function tryJump() {
    if (hop > 0 || !prey || !alive(prey)) return false; const [tx, tz] = aimAt(prey, .85), r = Math.hypot(tx - d.x, tz - d.z); if (r < .62 * LEN || r > 1.8) return false; const yaw = Math.atan2(tx - d.x, tz - d.z); if (Math.abs(wrap(yaw - d.yaw)) > .55 || !fits(d.x, d.z, yaw)) return false;
    for (const back of [.36 * LEN, .42 * LEN, .3 * LEN]) { const e = r - back, x = d.x + Math.sin(yaw) * e, z = d.z + Math.cos(yaw) * e; if (!fits(x, z, yaw) || over(x, z, yaw, "stand") > .03 || near({ x, z, yaw }) < 0 || crowded(x, z, yaw, prey)) continue; const G = 8.5, H = .2 + .16 * e, y0 = d.y, y1 = gh(x, z), up = Math.sqrt(2 * G * H), T1 = (up + Math.sqrt(Math.max(.01, up * up + 2 * G * (y0 - y1)))) / G; if (y1 - y0 > H * .6) continue;
      let clearWay = true; const s = Math.sin(yaw), c = Math.cos(yaw); for (let u = 0; u <= 1.001 && clearWay; u += .1) { const t = u * T1, X = mix(d.x, x, u), Z = mix(d.z, z, u), Y = y0 + up * t - G * t * t / 2; if (foeRub(X, Z, yaw)) { clearWay = false; break; } for (let i = 0; i < S.length; i += 3) { const dx = S[i] * .08 - X, dz = -S[i + 1] * .08 - Z; if (dx * dx + dz * dz > .3) continue; const l = dx * c - dz * s, f = dx * s + dz * c, y = S[i + 2] * .08 - Y; if (Math.abs(l) < .33 * LEN && f > -.45 * LEN && f < .36 * LEN && y > -.02 && y < .72 * LEN) { clearWay = false; break; } } if (Math.abs(X) > 2.15 || Z > -.35 || Z < -2.6) clearWay = false; for (const q of [[0, 0], [.27 * LEN, 0], [-.27 * LEN, 0], [0, .3 * LEN], [0, -.4 * LEN]]) if (stone(X + q[0] * c + q[1] * s, Z - q[0] * s + q[1] * c) > Y + .06 && u > .15 && u < .85) clearWay = false; }
      if (!clearWay) continue; hop = rnd(16, 24); d.jumps++; const y00 = d.yaw; once("jump_takeoff", { state: "crouch", at: .45, sp: 1.1, end: 1.56, scale: 0, k: 9, tick: t => { const u = ease((t - .45) / 1.0); const q = y00 + wrap(yaw - y00) * u; if (okMove(d.x, d.z, q)) d.yaw = q; }, then: () => { for (const f of feet) api.puff && api.puff(f.w.x, f.w.y, f.w.z, 5, .2); jump = { t: 0, T: T1, x0: d.x, z0: d.z, x1: x, z1: z, y0: d.y, y1, up, G }; air = d.y; d.state = "jump"; } }); return true; }
    return false;
  }
  function land() { jump = null; air = 0; for (const f of feet) { spot(f); api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, 12, .26); api.stamp && api.stamp(f.w.x, f.w.z, .022, .8); } for (let i = 0; i < 6; i++) { const a = i * 1.05; api.puff && api.puff(d.x + Math.sin(a) * .24, d.y, d.z + Math.cos(a) * .24, 5, .22); } api.thump && api.thump(d.x, d.z); hop = rnd(16, 24);
    once("jump_land", { state: "land", at: .2, k: 16, tick: t => { if (t > .35 && t < 1.2 && !grabbed && inReach(.10)) snap(); }, then: () => { if (grabbed) haul(); else if (alive(prey)) { d.state = "stalk"; stalk(); } else giveUp(rnd(2, 4)); } }); }

  // ---- choosing what to do, from what the brain asks for
  // never sleep where the face would lie in the water
  let beds = null, bedT = 0; const soaks = (x, z, yaw) => { if (pokes(x, z, yaw, "lie")) return true; for (const f of [.2 * LEN, .35 * LEN, .5 * LEN]) { const X = x + Math.sin(yaw) * f, Z = z + Math.cos(yaw) * f; if (inPool(X, Z) && gh(X, Z) < level() + .01) return true; } return false; };
  let o2 = 1, airWait = 0; const nose_ = V();
  /** real air: under water it runs out, with its mouth above it comes back */
  function breath(dt) { airWait -= dt; by.HD03.getWorldPosition(nose_); const wet = inPool(nose_.x, nose_.z) && nose_.y < level() - .004; o2 = clamp(o2 + (wet ? -dt / 45 : dt / 4), 0, 1); d.o2 = o2; d.wet = wet; d.o2min = Math.min(d.o2min ?? 1, o2); }
  // its own sleeping place in this tank (beds.js), the way the user drew it: the reachable spot whose body lies closest to it, head the same way
  let ownFor = null, ownV = -1, ownT = 0; const own = () => { const q = api.bed && api.bed.land; if (!q) return -1; if (ownFor !== dry) { ownFor = dry; ownV = -1; let bs = 9; const zs = BODY.map(b => b[1]), m = (Math.min(...zs) + Math.max(...zs)) / 2; for (const v of dry) { const a = ANG(v / N | 0), x = api.cx(v % N), z = api.cz(v % N), e = Math.hypot(x + Math.sin(a) * m - q[0], z + Math.cos(a) * m - q[1]) + .3 * Math.abs(wrap(a - q[2])); if (e < bs && !soaks(x, z, a)) { bs = e; ownV = v; } } d.ownBed = ownV < 0 ? null : [api.cx(ownV % N), api.cz(ownV % N), wrap(ANG(ownV / N | 0)), bs]; } return ownV; };
  function decide(o, dt) {
    const wetSky = api.rain ? api.rain() || 0 : 0; if (wetSky > .04) raining = true; else if (wetSky < .015) raining = false;
    const T0 = mind.thirst, free = d.state === "idle" && !act && !way && !job;
    if (d.state === "sleep") touched = 0; if (touched > .45 && !act && !jump && !grabbed) { const hard = touched > .9; touched = 0; way = null; job = null; rate = 0; if (d.state === "sleep") { once("sleep_end", { sp: 1.6, then: guard }); return; } prey = null; huntRest = Math.max(huntRest, 8); if (hard && Math.random() < .35) once("flinch", { sp: 1.2, end: 1.6, state: "flinch", then: guard }); else guard(); return; }
    if (d.state === "sleep") { if (!o.rest) once("sleep_end", { then: () => once("look", { then: () => rest(1) }) }); return; }
    if (o.rest && !act && !jump && !grabbed && d.state !== "stalk") { if (way && d.state !== "to_bed") { slow = true; return; } if (way || job) return; const v = own(), there = v >= 0 && Math.hypot(api.cx(v % N) - d.x, api.cz(v % N) - d.z) < .22 && Math.abs(wrap(ANG(v / N | 0) - d.yaw)) < .4; if (v >= 0 && !there && ownT < 6) { ownT++; walkTo(...toNode(v), "calm", "to_bed", () => rest(.1), () => { timer = 2; d.state = "idle"; }); return; } if (!there && (d.depth > .02 || soaks(d.x, d.z, d.yaw))) { if (!beds) beds = dry.filter(v => !soaks(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))); if ((bedT = (bedT || 0) + 1) < 6 && beds.length) { goNearest(beds, "to_bed", () => rest(.1)); return; } if (soaks(d.x, d.z, d.yaw)) { bedT = 0; rest(4); return; } } bedT = 0; ownT = 0; d.naps++; once("sleep_start", { state: "settle", then: () => { d.state = "sleep"; } }); return; }
    if (d.state === "stalk" && !act && !raining) { d.chaseT += dt; if (!alive(prey)) { slow = true; if (!way) giveUp(rnd(2, 4)); return; } if (way) { const [ax, az] = aimAt(prey, .85), rNow = Math.hypot(ax - d.x, az - d.z), wantFast = rNow <= 1.15 || (prey.sp || 0) > .07; d.replan = (d.replan || 0) - dt; const mv = Math.hypot(ax - d.aim[0], az - d.aim[1]); if (inReach(-.012)) { way = null; job = null; reachOut(); return; } if (o.jump) leap = 4; if ((leap -= dt) > 0 && tryJump()) { job = null; return; } if ((mv > .08 || wantFast && pace !== "fast") && !job && d.replan < 0 && way.end - way.t > .4) { d.replan = .22; stalk(); } if (d.chaseT > 34) { job = null; giveUp(rnd(10, 16)); } } else if (!job) stalk(); return; }
    if (raining && way && !fled && !job && !grabbed) { slow = true; prey = null; if (rate < .06) rest(0); return; }
    if ((d.state === "walk" || d.state === "to_water" && T0 < .85) && !raining && way && !job && rate > .16 && (o.chase > .15 || mind.hunger > .62) && huntRest <= 0) { const a = pick(); if (a && a !== d.bad && Math.hypot(a.x - d.x, a.z - d.z) < 3.6) { prey = a; d.chaseT = 1; d.replan = 0; stalk(); return; } huntRest = 1.4; }
    if (o2 < .3 && d.depth > .02 && !act && !jump && !grabbed && d.state !== "surface" && airWait < 0) { airWait = 4; way = null; job = null; prey = null; d.airs = (d.airs || 0) + 1; goNearest(dry, "surface", () => rest(rnd(2, 4))); return; } if (d.state === "surface") return; if (free && grabbed) { layDown(); return; } if (!free) return; timer -= dt; boredom += dt;
    if (raining) {
      if (!fled) { fled = true; inDen = false; prey = null; if (dens.length && (!wade.length || Math.random() < .75)) goNearest(dens, "shelter", () => { inDen = true; d.shelters = (d.shelters || 0) + 1; rest(rnd(4, 9)); }); else paddle(); return; }
      if (timer > 0) return; const q = Math.random(); if (!inDen && dens.length && q < .4) fled = false; else if (q < .3) once("look", { then: () => rest(rnd(4, 10)) }); else if (q < .5) once("look_side", { then: () => rest(rnd(4, 10)) }); else timer = rnd(4, 10); return;
    }
    if (fled) { fled = inDen = false; once("look", { then: () => rest(rnd(1, 3)) }); return; }
    if (o.chase > .14 && huntRest <= 0) { prey = pick(); if (prey) { d.chaseT = 0; d.replan = 0; d.state = "stalk"; stalk(); return; } huntRest = 1.4; }
    if (starving() && (bugRest -= dt) <= 0 && api.flies) { let bd = 6, up = false; for (const q of api.flies()) { const r = Math.hypot(q.x - d.x, q.z - d.z) + (q.noGo > time ? 4 : 0) + Math.max(0, q.y - d.y - 1.2); if (q.upT > 0) up = true; else if (r < bd) { bd = r; bug = q; } } if (!bug && up) { ready = .5; return; } if (bug) { bugT = time; d.chases = (d.chases || 0) + 1; chaseBug(); return; } bugRest = 1; } else if (starving() && bugRest > 0 && bugRest < 4) return;
    if (timer > 0) return;
    if (T0 > .4 && thirstRest <= 0 && T0 > mind.hunger - .15) { timer = 1.5; goDrink(); return; }
    if (wade.length && Math.random() < .07) { boredom = 0; paddle(); return; }
    if (o.forward > .3 && Math.random() < .7 || boredom > 25) { boredom = 0; timer = 1; wander(o.turn); return; }
    const q = Math.random(); if (q < .3) once("look", { then: () => rest(rnd(1, 4)) }); else if (q < .5) once("look_side", { then: () => rest(rnd(1, 4)) }); else if (q < .72) once("forage", { tick: sift, then: () => rest(rnd(1, 4)) }); else timer = rnd(2, 6);
  }
  let siftT = 0, slow = false; function sift(t, dt) { siftT -= dt; if (siftT < 0) for (const q of [GR, GL]) if (q.w.y < gh(q.w.x, q.w.z) + .022) { siftT = .35; api.puff && api.puff(q.w.x, gh(q.w.x, q.w.z), q.w.z, 3, .07); api.stamp && api.stamp(q.w.x, q.w.z, .016, .35); } }
  function guard() { once("guard_start", { sp: 1.25, state: "guard", then: () => { let t = rnd(1.5, 4); act = { n: "guard_start", t: C.guard_start.sec, sp: 0, end: 1e9, k: 6, scale: 0, last: [0, 0], tick: (q, dt) => { t -= dt; if (t < 0 && touched < .2) act.t = 2e9; } }; d.state = "guard"; after = () => once("guard_end", { state: "guard", then: () => { ready = 2; rest(rnd(1.5, 3)); } }); } }); }

  // ---- every frame
  /** the last word: what would still go through the glass in this very pose keeps the whole body back; the feet that stand stay where they are as far as the legs reach. It comes back gently */
  let gx = 0, gz = 0; const skO = [0, 0]; function keepIn(dt) { if (dt) { gx = damp(gx, 0, 1.2, dt); gz = damp(gz, 0, 1.2, dt); if (Math.abs(gx) + Math.abs(gz) < 1e-4) gx = gz = 0; else { D.g.position.x += gx; D.g.position.z += gz; D.g.updateMatrixWorld(true); } }
    let f = -9, bMin = 9, l = 9, r = -9; for (const h of HULL) { skinAt(h, skO); if (skO[1] > f) f = skO[1]; if (skO[1] < bMin) bMin = skO[1]; if (skO[0] < l) l = skO[0]; if (skO[0] > r) r = skO[0]; } const m = .006, dz = Math.min(0, -m - f) + Math.max(0, -2.954 - bMin), dx = Math.min(0, 2.5 - m - r) + Math.max(0, m - 2.5 - l); if (dx || dz) { gx += dx; gz += dz; D.g.position.x += dx; D.g.position.z += dz; D.g.updateMatrixWorld(true); } d.push = [gx, gz]; }
  /** and where it has the time, it really steps back that far, so that nothing pulls it to the glass or another monster again */
  function giveWay(dt) {
    if (d.corpse || jump) return;
    if (api.rivals && !way && !job) {
      const fh = foeHit(d.x, d.z, d.yaw, d.bend || 0);
      if (fh > .005) { const dx = d.x - foe.x, dz = d.z - foe.z, dl = Math.hypot(dx, dz) || 1, step = Math.min(fh, .35 * dt), nx = d.x + dx / dl * step, nz = d.z + dz / dl * step; if (fits(nx, nz, d.yaw)) { d.x = nx; d.z = nz; } }
    }
    if (way || job || Math.abs(gx) + Math.abs(gz) < .002) return;
    const q = Math.min(1, 3 * dt), X = d.x + gx * q, Z = d.z + gz * q; if (okMove(X, Z, d.yaw)) { d.x = X; d.z = Z; gx -= gx * q; gz -= gz * q; }
  }
  const baseL = new T.Quaternion, baseR = new T.Quaternion, q1 = new T.Quaternion, q2 = new T.Quaternion, sideAx = V(); let raised = false, tilt = 0;
  const legs = feet.flatMap(f => f.chain), legQ = legs.map(b => b.quaternion.clone()), jv = V(), ev = V(), gv = V(), q3 = new T.Quaternion; let bent = false; d.legs = { LEG, BELLY, STEP: RISE, FLEX, stone, Rk, N, home: () => home, go: v => { if (act || jump || grabbed) return false; way = null; walkTo(...toNode(v), 'calm', 'walk', () => rest(.6)); return true; } };
  /** a foot that carries weight stays where it was put, at the height of the sand under it: the leg bends to reach it */
  function plant(dt) {
    legs.forEach((b, i) => legQ[i].copy(b.quaternion)); bent = true; const flying = jump || act && act.n === "jump_takeoff" && act.t > 1.5;
    for (const f of feet) {
      spot(f); const lf = gv.copy(f.w).applyMatrix4(hold_.copy(D.g.matrixWorld).invert()).y + .1 * K, on = !flying && lf < (f.on ? .016 : .009);
      if (on && !f.on) { f.ax = f.w.x + f.ox; f.az = f.w.z + f.oz; } f.on = on; if (!on) f.re = 0; let tx = 0, ty = 0, tz = 0, up = 0;   // too far behind: it is picked up and put down again, never dragged
      if (on) { tx = f.ax - f.w.x; tz = f.az - f.w.z; const m = Math.hypot(tx, tz), lim = .11; if (!f.re && m > .06 && feet.filter(q => q.re).length < 2) { f.re = .001; f.sx = tx; f.sz = tz; } if (f.re) { f.re = Math.min(1, f.re + dt / .2); const u = 1 - 1.4 * ease(f.re); tx = f.sx * u; tz = f.sz * u; f.ax = f.w.x + tx; f.az = f.w.z + tz; up = .035 * Math.sin(Math.PI * f.re); if (f.re >= 1) { f.re = 0; f.down = false; } } else if (m > lim) { f.ax = f.w.x + tx * lim / m; f.az = f.w.z + tz * lim / m; tx = f.ax - f.w.x; tz = f.az - f.w.z; } f.ox = tx; f.oz = tz; }
      else { f.ox = damp(f.ox, 0, 9, dt); f.oz = damp(f.oz, 0, 9, dt); }
      const FX = f.w.x + f.ox, FZ = f.w.z + f.oz, top = on || !TOP ? stone(FX, FZ) : Math.max(stone(FX, FZ), stone(FX + d.vx * .16, FZ + d.vz * .16)); f.top = top; ty = flying ? 0 : clamp(top + Math.max(0, lf) - f.w.y, -FLEX, FLEX);   // a foot in the air rises before it reaches the stone
      f.oy = damp(f.oy, ty, 20, dt); if (!up && Math.abs(f.ox) + Math.abs(f.oy) + Math.abs(f.oz) < .0012) continue;
      gv.set(f.w.x + f.ox, f.w.y + f.oy + up, f.w.z + f.oz);
      for (let it = 0; it < 4; it++) for (const b of f.chain) { jv.setFromMatrixPosition(b.matrixWorld); ev.copy(spot(f)).sub(jv).normalize(); jv.subVectors(gv, jv).normalize(); q3.setFromUnitVectors(ev, jv); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2); b.updateMatrixWorld(true); }
      f.miss = spot(f).distanceTo(gv);
    }
  }
  const hold_ = new T.Matrix4;
  function raise(b, an, keep) { keep.copy(b.quaternion); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); sideAx.set(Math.cos(d.yaw), 0, -Math.sin(d.yaw)); b.quaternion.premultiply(q1).premultiply(new T.Quaternion().setFromAxisAngle(sideAx, -an)).premultiply(q2); }
  function step(dt, t) {
    dt = clamp(dt, .001, .06); time += dt; touched = Math.max(0, touched - dt * .35); huntRest -= dt; thirstRest -= dt; hop -= dt; ready -= dt; slow = false;
    if (P) wet.value.set(level(), P[1], P[2], -P[3]); if (!d.corpse) { const o = mind.step(dt, senses()); breath(dt); decide(o, dt); } search(500);
    const ox = d.x, oz = d.z, oy = d.yaw; let clip = "idle", sp = 1, k = 6;
    if (jump) { const J = jump; J.t += dt; const u = Math.min(1, J.t / J.T), q = Math.min(J.t, J.T); d.x = mix(J.x0, J.x1, u); d.z = mix(J.z0, J.z1, u); air = J.y0 + J.up * q - J.G * q * q / 2; clip = "jump_air"; k = 14; if (u >= 1) { d.y = J.y1; land(); clip = "jump_land"; k = 16; } }
    else if (act) { const A = act; A.t += dt * A.sp; if (A.tick) A.tick(A.t, dt); if (act === A) { const p = wayAt(A.n, Math.min(A.t, C[A.n].sec)), s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = (p[0] - A.last[0]) * K * A.scale, f = (p[1] - A.last[1]) * K * A.scale; A.last = p; const nx = d.x + l * c + f * s, nz = d.z - l * s + f * c; if (okMove(nx, nz, d.yaw)) { d.x = nx; d.z = nz; } clip = A.n; sp = A.sp; k = A.k; if (A.t >= A.end) { act = null; const fn = after; after = null; if (fn) fn(); else rest(1); if (act) { clip = act.n; sp = act.sp; k = act.k; } else if (jump) { clip = "jump_air"; k = 14; } } } else if (act) { clip = act.n; sp = act.sp; k = act.k; } }
    else if (way) {
      const left = way.end - way.t, p = along(way, way.t + .5), inWay = d.state === "stalk" ? crowded(p.x, p.z, p.yaw, prey) : crowded(p.x, p.z, p.yaw), blk = inWay && Math.hypot(inWay.x - p.x, inWay.z - p.z) < Math.hypot(inWay.x - d.x, inWay.z - d.z) - .004; let want = slow || blk ? 0 : Math.min(1, Math.sqrt(Math.max(0, left) * 4) + .06); if (blk) { wait += dt; if (wait > 1 && inWay.state === "sleep" && api.wake) { d.woke = (d.woke || 0) + 1; api.wake(inWay); } if (wait > 4 && rate < .05) { wait = 0; inWay.inWay = time + 20; d.blocks = (d.blocks || 0) + 1; d.blockBy = [inWay.state, +inWay.x.toFixed(2), +inWay.z.toFixed(2)]; way = null; d.state === "stalk" ? giveUp(5) : rest(2); } } else wait = Math.max(0, wait - dt);
      if (slow && rate < .04) way = null;
      if (way) { const ac = pace === "fast" ? 3.6 : 2.6; rate = clamp(want, rate - ac * 1.6 * dt, rate + ac * dt); const q = along(way, way.t + rate * dt); if (foeRub(q.x, q.z, q.yaw)) { rate = 0; d.rubT = (d.rubT || 0) + dt; if (d.rubT > 2) { d.rubT = 0; d.blocks = (d.blocks || 0) + 1; way = null; d.state === "stalk" ? giveUp(5) : rest(1.5); } } else { way.t += rate * dt; d.rubT = 0; d.x = q.x; d.z = q.z; d.yaw = q.yaw; } if (way && way.t >= way.end - .002) { way = null; rate = 0; const fn = after; after = null; fn ? fn() : rest(1); } } else rate = 0;
      if (act) { clip = act.n; k = act.k; sp = act.sp; }
    }
    // the movement that belongs to this speed and direction
    const ivx = (d.x - ox) / dt, ivz = (d.z - oz) / dt, iw = wrap(d.yaw - oy) / dt; d.vx = damp(d.vx, ivx, 12, dt); d.vz = damp(d.vz, ivz, 12, dt); d.w = damp(d.w, iw, 12, dt);
    if (!act && !jump) { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = d.vx * c - d.vz * s, f = d.vx * s + d.vz * c, v = Math.hypot(l, f), fast = pace === "fast" && way; let n;
      if (d.state === "sleep") { n = "sleep"; k = 4; } else if (v < .02 && Math.abs(d.w) < .05) n = ready > 0 || d.state === "stalk" ? "idle_ready" : "idle"; else if (Math.abs(d.w) * .28 > v * 1.3) n = d.w > 0 ? "turn_left" : "turn_right"; else n = Math.abs(l) > Math.abs(f) * (/side|scuttle/.test(d.clip) ? .8 : 1.2) ? (fast && v > .24 * LEN ? l > 0 ? "scuttle_left" : "scuttle_right" : l > 0 ? "side_left" : "side_right") : f > 0 ? fast && v > .23 * LEN ? "run" : "walk" : "walk_back";
      if (n !== d.clip && clipAge < .22 && !["idle", "idle_ready"].includes(d.clip) && C[d.clip].loop) n = d.clip; clip = n; if (n.startsWith("turn")) sp = clamp(Math.abs(d.w) * C[n].sec / 1.571, .4, 1.5); else if (C[n].travel.speed && n !== "idle") sp = clamp(v / (C[n].travel.speed * K), .25, 1.5); }
    if (clawQ.length) { for (let i = clawQ.length - 1; i >= 0; i--) clawQ[i][0].quaternion.copy(clawQ[i][1]); clawQ.length = 0; }
    if (raised) { by.AL00.quaternion.copy(baseL); by.AR00.quaternion.copy(baseR); raised = false; } if (bent) { legs.forEach((b, i) => b.quaternion.copy(legQ[i])); bent = false; }
    if (d.corpse) { clip = "death"; sp = 1; k = 4; } play(clip, sp, dt, k); D.mx.update(dt);
    // stand on the ground with all four feet
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), at = (l, f) => pad(d.x + (l * c + f * s) * K, d.z + (-l * s + f * c) * K), a1 = at(3.7, 1), a2 = at(-3.7, 1), a3 = at(3.4, -1.9), a4 = at(-3.4, -1.9), a0 = at(0, 0); const gm = (a1 + a2 + a3 + a4) / 4; let hump = 0; if (TOP) for (const f of [-1.6, -.4, .8]) for (const l of [0, 1.2, -1.2]) hump = Math.max(hump, at(l, f) - gm - BELLY + .012); const gy = gm * .8 + a0 * .2 - (TOP ? .3 * Math.max(0, gm - Math.min(a1, a2, a3, a4)) : 0) + Math.min(hump, FLEX * .8);   // higher over a stone under the belly, a little lower where one foot has to reach down
    pi = damp(pi, -Math.atan2((a1 + a2 - a3 - a4) / 2, 2.9 * K), 5, dt); ro = damp(ro, Math.atan2((a1 + a3 - a2 - a4) / 2, 7.1 * K), 5, dt);
    const lean = clamp(((d.vx - (d.lvx || 0)) * s + (d.vz - (d.lvz || 0)) * c) / dt * .02, -.05, .05); d.lvx = d.vx; d.lvz = d.vz; tilt = damp(tilt, jump ? .10 - .28 * jump.t / jump.T : -lean, jump ? 6 : 4, dt);   // the heavy shell lags a little behind
    if (jump) d.y = air; else d.y = damp(d.y, gy, d.state === "land" ? 14 : 9, dt);
    D.g.position.set(d.x, d.y, d.z); D.g.rotation.set(pi + tilt, d.yaw, ro); D.g.updateMatrixWorld(true); keepIn(dt); if (!d.corpse) plant(dt);
    // carrying: the arm lifts until the feet of its catch are off the sand
    if (grabbed && !grabbed.laid && !grabbed.tow) { const a = grabbed.a, low = a.feet ? Math.min(...a.feet.map(f => f.b.getWorldPosition(tv).y)) : a.y - a.len * .4, drop = clamp(a.y - low, 0, .5) + .03; spot(GR); const need = gh(GR.w.x, GR.w.z) + drop - GR.w.y; if (grabbed.t > .35) liftV = damp(liftV, clamp((lift * 3.6 * K + need) / (3.6 * K), 0, .95), 2.2, dt); } else liftV = damp(liftV, 0, 3, dt); lift = damp(lift, liftV, 5, dt);
    if (lift > .004) { baseL.copy(by.AL00.quaternion); baseR.copy(by.AR00.quaternion); raise(by.AL00, lift, baseL); raise(by.AR00, lift, baseR); raised = true; D.g.updateMatrixWorld(true); }
    keepIn(0); clampPincers(dt); spot(GL); spot(GR); carry(dt);
    // tracks and dust where a foot comes down
    const v = Math.hypot(d.vx, d.vz); for (const f of feet) { spot(f); const m = Math.hypot(f.w.x - f.x, f.w.z - f.z) / dt; f.slide = m; f.x = f.w.x; f.z = f.w.z; const h = f.w.y - gh(f.w.x, f.w.z); f.h = h; if (f.on) { if (!f.down && !jump) { f.down = true; if (inPool(f.w.x, f.w.z) && gh(f.w.x, f.w.z) < level()) api.splash && api.splash(f.w.x, .010 + v * .03); else { api.stamp && api.stamp(f.w.x, f.w.z, .017, .5); if (v > .08) api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, v > .25 ? 3 : 1, .05 + v * .12); } } } else f.down = false; }
    d.depth = inPool(d.x, d.z) ? Math.max(0, level() - gh(d.x, d.z)) : 0; drip -= dt; if (d.depth > .03 && drip < 0) { drip = rnd(.35, .7) / (1 + v * 6); const f = feet[Math.random() * 4 | 0]; if (v > .03) { api.sip ? api.sip(f.w.x, f.w.z, .8 + v * 4) : api.splash && api.splash(f.w.x, .008 + v * .05); } }
    giveWay(dt); d.pos.set(d.x, d.y + 3.1 * K, d.z); d.ax.set(s * Math.cos(pi), -Math.sin(pi), c * Math.cos(pi)); d.target = prey;
  }
  /** how frightening it is right now: asleep or grazing hardly, creeping a little, lunging and landing very much */
  function threats() { if (d.corpse) return []; const q = d.state, baseR = clamp(LEN * .75 + .42, .98, 1.45); if (wait > .8 && way) return [{ x: d.x, y: d.y + .2, z: d.z, r: baseR, s: 1, big: true }]; const sp = Math.hypot(d.vx, d.vz), s = q === "grab" || q === "land" ? 1 : q === "jump" ? .85 : q === "stalk" || q === "reach" ? clamp(.55 + sp * .4, .55, 1) : q === "sleep" ? .45 : q === "eat" ? .55 : .75 + sp, r = q === "sleep" ? baseR * .75 : baseR; return [{ x: d.x, y: d.y + .2, z: d.z, r, s, big: true }]; }
  /** round parts of the body on the ground [x, z, radius], so others can walk around it; empty while it is in the air */
  function parts() { if (jump) return []; const s = Math.sin(d.yaw), c = Math.cos(d.yaw); return [[0, 0, .16 * LEN], [.17 * LEN, -.02 * LEN, .10 * LEN], [-.17 * LEN, -.02 * LEN, .10 * LEN], [0, -.24 * LEN, .15 * LEN]].map(([l, f, r]) => [d.x + l * c + f * s, d.z - l * s + f * c, r]); }
  /** the end: its legs give way and it stays down */
  d.die = () => { if (act || jump || grabbed || d.depth > .02) return false; way = job = prey = bug = null; rate = 0; d.corpse = true; d.state = "dead"; D.act.death.reset(); return true; };
  d.revive = () => { const v = apart(dry); d.x = api.cx(v % N); d.z = api.cz(v % N); d.yaw = ANG(v / N | 0); d.y = gh(d.x, d.z); act = null; o2 = 1; touched = 0; huntRest = 20; d.corpse = false; rest(2); };
  function touch(v = 1) { touched = Math.max(touched, v); }
  function lookAt(x, y, z) { if (!act && !jump && !grabbed && d.state === "idle") { const off = wrap(Math.atan2(x - d.x, z - d.z) - d.yaw); d.yaw = wrap(d.yaw + clamp(off, -.05, .05)); } }
  /** its catch is taken away by the user */
  function forget(a) { if (prey === a) prey = null; if (grabbed && grabbed.a === a) { grabbed = null; act = null; lunge = null; way = null; job = null; rate = 0; food = 0; rest(1); } }
  function remove() { if (grabbed) { api.gone(grabbed.a); grabbed = null; } D.mx.stopAllAction(); D.g.removeFromParent(); D.g.traverse(m => m.skeleton && m.skeleton.dispose()); }
  step(.01, 0);
  return Object.assign(d, { wets: [GR.w, GL.w], step, threats, parts, touch, lookAt, remove, forget, far: LFAR, lumps: () => lumpsAt(d.x, d.z, d.yaw, d.bend || 0), foeHit: () => foeHit(d.x, d.z, d.yaw, d.bend || 0), mats, fits, home, banks, deepest, K, actions: D.act, mixer: D.mx, debug: { wander, walkTo, once, haul, layDown, crunchTiny, throwHeavy, tooHeavy, carryCap: CARRY_CAP, drink, goDrink, stalk, guard, tryJump, paddle, dens, wade, set prey(a) { prey = a; }, get prey() { return prey; }, get way() { return way; }, get act() { return act; }, get grabbed() { return grabbed; }, get GR() { return GR.w; }, get GL() { return GL.w; }, set huntRest(v) { huntRest = v; } } });
}
window.Daimyo = { make };
})();