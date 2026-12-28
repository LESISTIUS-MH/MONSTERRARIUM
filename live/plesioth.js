/* Plesioth (MHO em016) for the paludarium. Model and movements: data_plesioth.js; behaviour: brain/flybrain.js in predator mode (a small stand-in when it is missing).
   const pl = await Plesioth.make(THREE, api);  pl.step(dt, t) every frame.
   api: {scene, gh, WL, walk, cell, cx, cz, clear, GX, GY, solid, inside, prey, fish, removeFish, seize, drag, sink, peel, chomp, kill, alongP, gone, splash, puff, stamp, light, rain() 0..1, level() extra water height, minds, bright}
   The clips supply the pose around the hips; this file decides where the hips are. It swims, waits, leaps on to the beach, grabs, slides back and eats in the water. */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt)), smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), img = u => new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = u; });

async function model(T, b64, o) {   // one glb -> shared shapes, materials and clips; build() gives a new animated copy
  const buf = bytes(b64).buffer, dv = new DataView(buf), jl = dv.getUint32(12, true), G = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl;
  const acc = i => { const a = G.accessors[i], v = G.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type] * a.count, C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new C(buf.slice(bin + v.byteOffset, bin + v.byteOffset + n * C.BYTES_PER_ELEMENT)); };
  const tex = (im, srgb) => { const t = new T.Texture(im); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; }, mats = [];
  for (const m of G.materials) {
    let map = o.map;
    if (!map) { const v = G.bufferViews[G.images[G.textures[m.pbrMetallicRoughness.baseColorTexture.index].source].bufferView], u = URL.createObjectURL(new Blob([new Uint8Array(buf, bin + v.byteOffset, v.byteLength)], { type: "image/png" })); map = tex(await img(u), true); URL.revokeObjectURL(u); }
    const nu = o.nrms && o.nrms[m.name], M = new T.MeshStandardMaterial({ map, normalMap: o.nrm || (nu ? tex(await img(nu)) : null), roughness: o.rough, side: T.DoubleSide, alphaTest: /_(arm|head)$/.test(m.name) ? .5 : 0 }), t = o.tint || [1, 1, 1];
    M.color.setRGB(t[0] * o.bright, t[1] * o.bright, t[2] * o.bright);
    if (o.water) M.onBeforeCompile = h => { h.uniforms.wl = o.water; h.uniforms.bu = o.bulge; h.vertexShader = "uniform vec4 bu;\n" + h.vertexShader; h.vertexShader = "varying float vWY;\n" + h.vertexShader.replace("#include <skinning_vertex>", "#include <skinning_vertex>\n{vec3 bw=(modelMatrix*vec4(transformed,1.)).xyz-bu.xyz;transformed+=normalize(objectNormal)*bu.w*exp(-dot(bw,bw)/.0072);}\nvWY=(modelMatrix*vec4(transformed,1.)).y;"); h.fragmentShader = "varying float vWY;uniform float wl;\n" + h.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb*=mix(vec3(1.),exp(-vec3(.58,.17,.14)*.30*max(0.,vViewPosition.z-7.6))*.92,smoothstep(wl+.01,wl-.03,vWY));"); };   // under water: red is swallowed with distance, as in the picture
    mats.push(M);
  }
  const J = G.skins[0].joints, ibm = acc(G.skins[0].inverseBindMatrices), clips = {};
  for (const a of G.animations) {
    const tr = []; let dur = 0;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler], t = acc(s.input), v = acc(s.output), n = G.nodes[c.target.node].name; dur = Math.max(dur, t[t.length - 1]);
      if (n === "MH_ROOT" && c.target.path === "translation") for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; }   // the page moves it, the clip only goes up and down
      tr.push(c.target.path === "rotation" ? new T.QuaternionKeyframeTrack(n + ".quaternion", t, v) : new T.VectorKeyframeTrack(n + ".position", t, v));
    }
    clips[a.name] = new T.AnimationClip(a.name, dur, tr);
  }
  const geos = G.meshes.map(m => { const p = m.primitives[0], g = new T.BufferGeometry; for (const [k, n, q] of [["POSITION", "position", 3], ["NORMAL", "normal", 3], ["TEXCOORD_0", "uv", 2], ["JOINTS_0", "skinIndex", 4], ["WEIGHTS_0", "skinWeight", 4]]) g.setAttribute(n, new T.BufferAttribute(acc(p.attributes[k]), q)); g.setIndex(new T.BufferAttribute(acc(p.indices), 1)); return [g, mats[p.material]]; });
  return { clips, build(scale) {
    const g = new T.Group, body = new T.Group, by = {}, bones = J.map(i => { const n = G.nodes[i], b = new T.Bone; b.name = n.name; b.position.fromArray(n.translation); b.quaternion.fromArray(n.rotation); by[n.name] = b; return b; });
    J.forEach((i, k) => (G.nodes[i].children || []).forEach(c => { const q = J.indexOf(c); if (q >= 0) bones[k].add(bones[q]); })); body.add(bones[0]); body.scale.setScalar(scale); g.add(body);
    const sk = new T.Skeleton(bones, J.map((_, k) => new T.Matrix4().fromArray(ibm, k * 16)));
    for (const [q, m] of geos) { const s = new T.SkinnedMesh(q, m); s.bind(sk, new T.Matrix4); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; body.add(s); }
    const mx = new T.AnimationMixer(body), act = {}; for (const n in clips) { act[n] = mx.clipAction(clips[n]); act[n].setEffectiveWeight(0); act[n].play(); }
    return { g, body, by, mx, act, w: {} };
  } };
}

/** Same outputs as FlyBrain.Mind, for when the wiring file is not there. */
class StandIn {
  constructor() { this.energy = .5; this.water = 1; this.tired = .2; this.asleep = false; this.w = 0; this.wait = 0; this.t = 0; }
  get hunger() { return 1 - this.energy; }
  step(dt, s) {
    this.t += dt; this.wait -= dt; this.w += (-this.w / 3) * dt + (Math.random() - .5) * 1.6 * Math.sqrt(dt); const p = Math.max(s.preyL || 0, s.preyR || 0), dark = 1 - (s.light || 0), eat = s.food ? 1 : 0;
    this.energy = clamp(this.energy - dt * .7 / 280 + eat * dt / 18, 0, 1); this.tired = clamp(this.tired + (this.asleep ? -dt / 60 : dt / 540), 0, 1);
    if (this.asleep ? this.tired < .05 || (s.light || 0) > .8 && this.tired < .5 : this.tired * (.35 + .65 * dark) > .55 || this.tired > .92) this.asleep = !this.asleep;
    const chase = this.asleep ? 0 : clamp(p * clamp((this.hunger - .06) * 2.4, 0, 1.45), 0, 1), jump = chase > .45 && p > .55 && this.wait < 0 ? 1 : 0; if (jump) this.wait = 1.95;
    return { forward: this.asleep ? 0 : .4 + .4 * chase, turn: clamp(this.w, -1, 1), flee: 0, eat, drink: 0, rest: this.asleep ? 1 : 0, chase, jump, stop: this.asleep || eat ? 1 : 0 };
  }
}

async function make(T, api) {
  const B = window.BEASTS.plesioth, len = 1.66, S = len / 15.48, R_ = len / 1.45, { gh } = api, WL0 = api.WL || api.WS, wlU = { value: WL0 }, bulge = { value: new T.Vector4 }, V = () => new T.Vector3;
  let WL = WL0;
  // The numbers below were made for the paludarium: water at 1.72 on the left, bottom at .28. In another tank: SX = -1 when the pool is on the right, dW and dF = how much higher its surface and its bottom are
  const own_ = !!api.WL, SX = own_ || api.pool[1] + api.pool[2] < 0 ? 1 : -1, dW = WL0 - (own_ ? WL0 : 1.72), dF = own_ ? 0 : (() => { let m = 9; for (let c = 0; c < api.GX * api.GY; c++) m = Math.min(m, gh(api.cx(c), api.cz(c))); return m - .28; })(), dM = (dW + dF) / 2;
  let foes = [];   // another main monster in the same tank: round pieces [x, z, radius]
  const a = (await model(T, B.glb, { nrms: B.nrms, rough: .5, bright: api.bright || 1.9, water: wlU, bulge })).build(S), root = a.g; root.rotation.order = "YXZ"; api.scene.add(root); root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  for (const n of ["jump", "belly_slide", "jump_getup", "look", "idle_shift", "death"]) { a.act[n].setLoop(T.LoopOnce); a.act[n].clampWhenFinished = true; }
  const F = api.minds || window.FlyBrain, mind = F && F.Mind ? new F.Mind({ predator: true, seed: Math.random() * 1e4 | 0, energy: .5, water: 1, tired: .1 }) : new StandIn;

  // ---- room around the scenery: distance to the nearest rock or wood on a grid
  const Q = .08, NX = 64, NY = 40, NZ = 39, sd = new Float32Array(NX * NY * NZ).fill(.45), at = (i, j, k) => (k * NY + j) * NX + i;
  function wood(S) { sd.fill(.45); for (let n = 0; n < S.length; n += 3) { const x = S[n] * .08, y = S[n + 2] * .08, z = -S[n + 1] * .08, ci = Math.round((x + 2.52) / Q), cj = Math.round((y - .1) / Q), ck = Math.round(-z / Q);
    for (let k = Math.max(0, ck - 6); k <= Math.min(NZ - 1, ck + 6); k++) for (let j = Math.max(0, cj - 6); j <= Math.min(NY - 1, cj + 6); j++) for (let i = Math.max(0, ci - 6); i <= Math.min(NX - 1, ci + 6); i++) { const d = Math.hypot(i * Q - 2.52 - x, j * Q + .1 - y, -k * Q - z) - .045, q = at(i, j, k); if (d < sd[q]) sd[q] = d; } } } wood(api.solid);
  function rock(x, y, z) { const u = clamp((x + 2.52) / Q, 0, NX - 1.01), v = clamp((y - .1) / Q, 0, NY - 1.01), w = clamp(-z / Q, 0, NZ - 1.01), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, q = at(i, j, k), r = q + NX * NY;
    return mix(mix(mix(sd[q], sd[q + 1], a), mix(sd[q + NX], sd[q + NX + 1], a), b), mix(mix(sd[r], sd[r + 1], a), mix(sd[r + NX], sd[r + NX + 1], a), b), c); }
  // the body as balls, seen from the hips: along, sideways, up, radius (positions *1.09, radii *1.08 keeps Paludarium & Field nCore healthy at len=1.66)
  const BALL = [[.47, 0, -.06, .07], [.28, 0, -.03, .12], [.02, 0, 0, .12], [-.08, .2, -.01, .08], [-.08, -.2, -.01, .08], [-.12, 0, .24, .07], [-.38, 0, .02, .1], [-.6, 0, 0, .08], [-.8, 0, -.05, .09]].map(([f, l, u, r]) => [+(f * 1.09).toFixed(3), +(l * 1.09).toFixed(3), +(u * 1.09).toFixed(3), +(r * 1.08).toFixed(3)]);
  function room(x, y, z, yaw, pi, bend, air) { const s = Math.sin(yaw), c = Math.cos(yaw), cp = Math.cos(pi), sp = Math.sin(pi); let m = 9;
    for (const [f, l0, u, r] of BALL) { const l = l0 + bend * f * f * .5, h = f * cp - u * sp, X = x + s * h + c * l, Y = y + f * sp + u * cp, Z = z + c * h - s * l, d = Math.min(rock(X, Y, Z), 2.47 - Math.abs(X), -.03 - Z, Z + 2.96, air ? 9 : Y - gh(X, Z)) - r; if (d < m) m = d; for (const q of foes) { const e = Math.hypot(q[0] - X, q[1] - Z) - q[2] - r; if (e < m) m = e; } } return m; }
  let TOP = WL - .38; const LOW = .24 + dF;

  // ---- the routes through the pool: place, depth and heading, joined only by swimming forwards and turning. What cannot be left that way is never entered.
  const map0 = performance.now(), NG = .1, nx_ = 48, nz_ = 29, nl_ = 8, nk_ = 16, NN = nx_ * nz_ * nl_ * nk_, NTOP = TOP, STEP = [[0, 1], [1, 2], [1, 1], [2, 1], [1, 0], [2, -1], [1, -1], [1, -2], [0, -1], [-1, -2], [-1, -1], [-2, -1], [-1, 0], [-2, 1], [-1, 1], [-1, 2]], free_ = new Uint8Array(NN), SC = k => k % 2 ? 4 : k % 4 ? 3 : 2;
  const nid = (i, j, l, k) => ((l * nz_ + j) * nx_ + i) * nk_ + k, npos = n => { const k = n % nk_, m = n / nk_ | 0, i = m % nx_, q = m / nx_ | 0; return [i, q % nz_, q / nz_ | 0, k]; }, nX = i => -2.35 + i * NG, nZ = j => -.08 - j * NG, nY = l => NTOP - l * .13;
  for (let l = 0; l < nl_; l++) for (let j = 0; j < nz_; j++) for (let i = 0; i < nx_; i++) { const x = nX(i), z = nZ(j), y = nY(l); if (gh(x, z) > y - .1 || rock(x, y, z) < .1) continue; for (let k = 0; k < nk_; k++) if (room(x, y, z, k * Math.PI / 8, 0, 0) > .006) free_[nid(i, j, l, k)] = 1; }
  /** costs to (rev) or from the given places along the routes; only over places marked in `on` */
  function routes(seeds, rev, on, D = new Int16Array(NN)) { D.fill(-1); const B = [[]]; for (const n of seeds) { D[n] = 0; B[0].push(n); } for (let c = 0; c < B.length; c++) { const b = B[c]; if (!b) continue; for (let h = 0; h < b.length; h++) { const n = b[h]; if (D[n] !== c) continue; const [i, j, l, k] = npos(n), put = (I, J, L, K, w) => { if (I < 0 || J < 0 || L < 0 || I >= nx_ || J >= nz_ || L >= nl_) return; const e = nid(I, J, L, K); if (!on[e]) return; const v = c + w; if (D[e] < 0 || v < D[e]) { D[e] = v; (B[v] = B[v] || []).push(e); } };
      put(i, j, l, (k + 1) % nk_, 3); put(i, j, l, (k + 15) % nk_, 3); const g = rev ? -1 : 1, a = i + STEP[k][0] * g, q = j - STEP[k][1] * g; put(a, q, l, k, SC(k)); put(a, q, l + 1, k, SC(k) + 2); put(a, q, l - 1, k, SC(k) + 2); } } return D; }
  let core = free_, nCore = 0; { const cand = []; for (let n = 0; n < NN; n += nk_) { let c = 0; for (let k = 0; k < nk_; k++) c += free_[n + k]; if (c >= 9) cand.push([c, n]); } cand.sort((a, b) => b[0] - a[0]); let bn = 0; const seen = new Uint8Array(NN); let tries = 0; for (const [, n] of cand) { if (++tries > 25) break; let k = 0; while (!free_[n + k]) k++; if (seen[n + k]) { tries--; continue; } const a = routes([n + k], false, free_), b = routes([n + k], true, free_), o = new Uint8Array(NN); let m = 0; for (let e = 0; e < NN; e++) if (a[e] >= 0 && b[e] >= 0) { o[e] = seen[e] = 1; m++; } if (m > bn) { bn = m; core = o; } if (bn > NN / 40) break; } nCore = bn; }
  const coreAt = []; for (let n = 0; n < NN; n++) if (core[n]) coreAt.push(n);
  /** the nearest place on the routes: [node, how far off] */
  function nearNode(x, y, z, a, D, wide = 2) { const i = Math.round((x + 2.35) / NG), j = Math.round((-.08 - z) / NG), l = Math.round((NTOP - y) / .13), k0 = a === undefined ? 0 : Math.round(wrap(a) / (Math.PI / 8)) + 16; let b = -1, bs = 1e9; for (let L = Math.max(0, l - 2); L <= Math.min(nl_ - 1, Math.max(0, l + 2)); L++) for (let v = -wide; v <= wide; v++) for (let u = -wide; u <= wide; u++) { const I = i + u, J = j + v; if (I < 0 || J < 0 || I >= nx_ || J >= nz_) continue; const e0 = Math.hypot(nX(I) - x, nZ(J) - z) * 10 + Math.abs(nY(L) - y) * 5; if (e0 >= bs) continue; for (let q = a === undefined ? 0 : -3; q < (a === undefined ? 16 : 4); q++) { const n = nid(I, J, L, (k0 + q + 16) % nk_); if (!core[n] || D && D[n] < 0) continue; const e = e0 + (a === undefined ? 0 : Math.abs(wrap(((k0 + q) % nk_) * Math.PI / 8 - a)) * 2.2); if (e < bs) { bs = e; b = n; } } } return [b, bs]; }
  const reach = (x, y, z, h) => { const [n, e] = nearNode(x, y, z, h, null, 1); return n >= 0 && e < 2.2; };
  const mapMs = performance.now() - map0 | 0;
  let field = null, fGoal = null, fT = -9, buf = [new Int16Array(NN), new Int16Array(NN)], airField = null;
  let rail = 0, nextN = -1, routed = false, lift = 0;
  function way(g, ymax) {   // the next piece of the route to g; g itself when it is close
    pivot = 0; nextN = -1; routed = false; const d = Math.hypot(g.x - p.x, g.z - p.z); if (d < .3 && Math.abs(g.y - p.y) < .3 && (g.yaw === undefined || Math.abs(wrap(g.yaw - yaw)) < .5) && !g.air) return g; let D;
    if (g.air) D = airField; else { if (!fGoal || (Math.hypot(g.x - fGoal.x, g.y - fGoal.y, g.z - fGoal.z) > .12 || Math.abs((g.yaw ?? 9) - (fGoal.yaw ?? 9)) > .3) && time - fT > .7) { fT = time; fGoal = { x: g.x, y: g.y, z: g.z, yaw: g.yaw }; const y = clamp(g.y, nY(nl_ - 1), NTOP); let S = []; for (const w of [1, 3, 6, 12]) { const [n, e] = nearNode(g.x, y, g.z, g.yaw, null, w); if (n < 0) continue; if (g.yaw !== undefined) S = [n]; else { const m = n - n % nk_; for (let k = 0; k < nk_; k++) if (core[m + k]) S.push(m + k); } break; } if (S.length) { buf.reverse(); field = routes(S, true, core, buf[0]); } else field = null; } D = field; }
    if (!D) return g; let [n] = nearNode(p.x, p.y, p.z, yaw, D); if (n < 0) { [n] = nearNode(p.x, p.y, p.z, undefined, D, 4); if (n < 0) return g; const [i, j, l] = npos(n); stats.off = (stats.off || 0) + 1; return { x: nX(i), y: nY(l), z: nZ(j) }; }
    let run = 0, turn = 0, lead = 0; for (let q = 0; q < 14 && D[n] > 0; q++) { const [i, j, l, k] = npos(n); let b = -1, bv = 1e9, kind = 0; const at_ = (I, J, L, K, w, t) => { if (I < 0 || J < 0 || L < 0 || I >= nx_ || J >= nz_ || L >= nl_) return; const e = nid(I, J, L, K); if (D[e] < 0) return; const v = D[e] + w - (t === lead ? .1 : 0); if (v < bv) { bv = v; b = e; kind = t; } }; const a = i + STEP[k][0], c_ = j - STEP[k][1]; at_(a, c_, l, k, SC(k), 0); at_(a, c_, l + 1, k, SC(k) + 2, 0); at_(a, c_, l - 1, k, SC(k) + 2, 0); at_(i, j, l, (k + 1) % nk_, 3, 1); at_(i, j, l, (k + 15) % nk_, 3, -1); if (b < 0) break; n = b; if (nextN < 0) nextN = b; if (kind) { turn += kind; lead = kind; if (!run && Math.abs(turn) >= 2) { pivot = Math.sign(turn); } if (Math.abs(turn) >= 4 && run) break; } else if ((run += SC(k) / 2 * NG) > .42) break; }
    const [i, j, l, k] = npos(n); if (D[n] <= 0 && !g.air) return g; routed = true; return { x: nX(i), y: Math.min(ymax, nY(l)), z: nZ(j), yaw: run < .25 ? k * Math.PI / 8 : undefined }; }

  // ---- open water to wander through
  const spots = []; for (let i = 0; i < 6000 && spots.length < 260; i++) { const x = SX * rnd(-1.9, .9), z = rnd(-2.6, -.3), y = rnd(.5 + dF, TOP); let n = 0; for (let k = 0; k < 8; k++) if (room(x, y, z, k * .785, 0, 0) > .03) n++; if (n > 3) spots.push([x, y, z]); }
  if (coreAt.length > 200) { spots.length = 0; for (let i = 0; i < 4000 && spots.length < 260; i++) { const [a, b, l] = npos(coreAt[Math.random() * coreAt.length | 0]); spots.push([nX(a), nY(l), nZ(b)]); } }
  const beds = spots.filter(s => gh(s[0], s[2]) < .42 + dF && s[0] * SX < .1);
  if (api.rivals) for (const o of api.rivals()) if (o.lumps && !(o.g && !o.g.visible)) for (const q of o.lumps()) foes.push(q);
  const st0 = spots.find(s => room(s[0], s[1], s[2], 0, 0, 0) > .03) || spots[0] || [SX * -1.2, 1 + dM, -.9];
  const p = V().set(...st0), vel = V(), c = V(), ax = V(), mouth = V(), prev = V(), tmp = V(), tmp2 = V(), q0 = new T.Quaternion, q1 = new T.Quaternion, qi = new T.Quaternion;
  let yaw = 0; { let b = -9; for (let k = 0; k < 16; k++) { const r = room(p.x, p.y, p.z, k * .39, 0, 0); if (r > b) { b = r; yaw = wrap(k * .39); } } }
  let pi = 0, ro = 0, v = 0, wy = 0, wp = 0, bend = 0, cmd = { w: 0, p: 0, v: .1 }, planT = 0, goal = null, goalT = 0, state = "swim", stT = 0, time = 0, target = null, arc = null, L = null, look = null, aim = 0, jaw = 0, jawTo = 0, catchT = 0, food = null, meal = 0, fin = 0, dead = false, hunger0 = rnd(.14, .24), out = {}, scan = 0, cool = rnd(1.5, 3.0), fcool = 30, miss = 0, wake = 0;
  const stats = { hunts: 0, leaps: 0, misses: 0, fish: 0, fix: 0, best: 0 };
  function play(n, speed, dt, k = 5) { for (const m in a.act) { const g = m === n ? 1 : 0; if (!g && !a.w[m]) continue; a.w[m] = damp(a.w[m] || 0, g, k, dt); if (a.w[m] < .004) a.w[m] = 0; a.act[m].enabled = a.w[m] > 0; a.act[m].setEffectiveWeight(a.w[m]); } a.act[n].setEffectiveTimeScale(speed); a.clip = n; }
  const set = s => { state = s; stT = 0; strike = 0; me.state = s; }, wander = () => { let b = null, bs = -9; for (let i = 0; i < 14; i++) { const s = spots[Math.random() * spots.length | 0] || st0, dx = s[0] - p.x, dz = s[2] - p.z, d = Math.hypot(dx, dz), off = wrap(Math.atan2(dx, dz) - yaw), k = -Math.abs(d - 1.5) * .6 - Math.abs(off + (out.turn || 0) * 1.2) * .35 + rnd(0, .5); if (k > bs) { bs = k; b = s; } } goal = { x: b[0], y: b[1], z: b[2] }; if (airs.length && Math.random() < .2 + .45 * rain) { const q = airs[Math.random() * airs.length | 0]; goal = { x: q[0], y: WL - .2, z: q[1], up: true }; } goalT = 16; };

  // ---- drops thrown up when it breaks the surface
  const ND = 260, dp = new Float32Array(ND * 3).fill(-9), dv = new Float32Array(ND * 3), dl = new Float32Array(ND), dg = new T.BufferGeometry; let dn = 0; dg.setAttribute("position", new T.BufferAttribute(dp, 3)); dg.setAttribute("a", new T.BufferAttribute(dl, 1));
  const drops = new T.Points(dg, new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: "attribute float a;varying float v;void main(){v=a;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=(2.2+4.*fract(position.x*91.))*8./-p.z;}", fragmentShader: "varying float v;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.86,.93,.95),min(1.,v*2.)*.5*smoothstep(1.,.3,d));}" })); drops.frustumCulled = false; api.scene.add(drops);
  function spray(x, z, n, f, fx = 0, fz = 0) {
    if (api.skim3D && f < .82) { api.skim3D(x, z, f, n, fx, fz); return; }
    if (api.splash3D) { api.splash3D(x, z, clamp(f * 2.4, .85, 7.5), clamp(n / 18, .28, 1.45), clamp(.07 + f * .06, .06, .22)); return; }
    for (let i = 0; i < n; i++) { const k = dn = (dn + 1) % ND, r = rnd(0, 6.28), m = f * Math.sqrt(Math.random()); dp.set([x + Math.cos(r) * .09, WL + .01, z + Math.sin(r) * .09], k * 3); dv.set([Math.cos(r) * m * .55 + fx * rnd(.1, .5), m * rnd(.6, 1.5), Math.sin(r) * m * .55 + fz * rnd(.1, .5)], k * 3); dl[k] = rnd(.5, 1); }
  }
  function dropStep(dt) { let any = false; for (let i = 0; i < ND; i++) { if (dl[i] <= 0) continue; any = true; const k = i * 3; dv[k + 1] -= 5 * dt; for (let j = 0; j < 3; j++) dp[k + j] += dv[k + j] * dt; dl[i] -= dt * .8; const g = Math.max(WL, gh(dp[k], dp[k + 2])); if (dv[k + 1] < 0 && dp[k + 1] < g) { dl[i] = 0; dp[k + 1] = -9; } } if (any) dg.attributes.position.needsUpdate = dg.attributes.a.needsUpdate = true; }

  // ---- steering: look a few seconds ahead along a fan of gentle curves and take the best one
  let goalY = 1 + dM, pivot = 0, blkT = 0, freeB = 0, freeQ = null, boxed = 0, back = 0, hovering = false, noHover = 0; const FW = [1, .45, .06], BW = [-.45];   // nose against a rock: it backs out with its fins, then tries again
  const WS = [-.62, -.34, -.14, 0, .14, .34, .62];
  function plan(cruise, ymax) {
    const g = way(goal, ymax), gy = goalY = clamp(g.y, LOW + .2, ymax), d0 = Math.hypot(g.x - p.x, (gy - p.y) * 1.2, g.z - p.z), pg = clamp((gy - p.y) / Math.max(.5, Math.hypot(g.x - p.x, g.z - p.z)), -.32, .32), c0 = room(p.x, p.y, p.z, yaw, pi, bend); let best = null, bs = -1e9;
    for (const w of WS) for (const pt of [pg, .22, -.22]) for (const sp of back > 0 ? BW : FW) {
      let x = p.x, y = p.y, z = p.z, a = yaw, pp = pi, vv = v, ww = wy, lo = 9; const h = .42;
      for (let i = 0; i < (routed ? sp < .1 ? 3 : 5 : 7); i++) { ww = damp(ww, w * (sp < .1 ? .85 : 1), 2, h); a += ww * h; pp = damp(pp, pt, 1.3, h); vv = damp(vv, cruise * sp, 1.1, h); x += Math.sin(a) * Math.cos(pp) * vv * h; z += Math.cos(a) * Math.cos(pp) * vv * h; y += Math.sin(pp) * vv * h + clamp((gy - y) * .6, -.09, .09) * h; const r = room(x, y, z, a, pp, clamp(ww / Math.max(.25, vv), -.8, .8)) + (y > ymax + .02 ? (ymax - y) : 0); for (const q of turtles) for (const f of [.4, 0, -.6]) lo = Math.min(lo, Math.hypot(q.x - x - Math.sin(a) * f, q.y - y, q.z - z - Math.cos(a) * f) - .14 - (q.len || .3) * .5); lo = Math.min(lo, r + (i > 4 ? .03 : 0)); if (lo < Math.min(-.05, c0 - .05)) break; }
      const d = Math.hypot(g.x - x, (gy - y) * 1.2, g.z - z), off = wrap(Math.atan2(g.x - x, g.z - z) - a), near = d < .35 ? 1 : 0;
      let s = (d0 - d) * 1.3 + (g.yaw === undefined || d > .5 ? Math.cos(off) * .32 * Math.min(1, d * 2) : Math.cos(wrap(g.yaw - a)) * .7 * (1 - d)) - Math.abs(w - cmd.w) * .1 - Math.abs(w + (out.turn || 0) * .35) * (g.yaw === undefined && !target ? .12 : 0);
      if (back > 0) s = Math.min(lo, .12) * 8 + (.5 - .5 * Math.cos(off)) * -.3 - Math.abs(pt) * .3;
      if (pivot && back <= 0 && sp < .1) s += .5 * Math.sign(w) * pivot * Math.min(1, Math.abs(w) * 2);
      if (lo < .06) s -= (.06 - lo) * 4; if (lo < 0) s -= lo < c0 - .005 ? 3 - lo * 20 : .4 - lo * 6;
      if (s > bs) { bs = s; best = { w: w * (sp < .1 ? .85 : 1), p: pt, v: cruise * sp }; }
    } cmd = best; back -= .22; const lost = d0 > .3 || g.yaw !== undefined && Math.abs(wrap(g.yaw - yaw)) > .2; if (back <= 0 && lost && Math.abs(best.v) < .04 && Math.abs(best.w) < .2) { if ((boxed += .22) > .5) { boxed = 0; if (nextN >= 0) { rail = 2.5; stats.rails = (stats.rails || 0) + 1; } else if (state === "swim" && !(room(p.x, p.y, p.z, yaw, pi, bend) < 0)) goalT = -1; else back = rnd(1, 1.6); if (rail <= 0 && back > 0) { stats.backs = (stats.backs || 0) + 1; (stats.backAt = stats.backAt || []).length < 30 && stats.backAt.push([state, p.x, p.y, p.z, yaw, c0, g.x, g.y, g.z].map(q => q.toFixed ? +q.toFixed(2) : q).join()); } } } else boxed = 0;
  }
  function swim(dt, cruise, ymax) {
    planT -= dt; if (planT <= 0) { planT = .19; plan(cruise, ymax); }
    { const w_ = goal && back <= 0 ? clamp((clamp(goalY, LOW + .2, ymax) - p.y) * .6, -.09, .09) : 0; lift = damp(lift, w_, 1.5, dt); }
    if ((rail -= dt) > 0 && nextN >= 0) {   // tight spot: exactly along the route, step by step
      const [i, j, l, k] = npos(nextN), dx = nX(i) - p.x, dz = nZ(j) - p.z, m = Math.hypot(dx, dz), da = wrap(k * Math.PI / 8 - yaw); if (planT > .12) planT = .12; const fw = dx * Math.sin(yaw) + dz * Math.cos(yaw); wy = damp(wy, clamp(da * 1.6, -.55, .55), 2.2, dt); v = damp(v, m > .03 && fw > -.02 ? .13 : 0, 1.5, dt); const u = m > .01 && fw > -.02 ? Math.min(1, v * dt / m) : 0, X = p.x + dx * u, Z = p.z + dz * u, Y = p.y + clamp(nY(l) - p.y, -.07 * dt, .07 * dt), A = yaw + wy * dt, np = damp(pi, 0, 1, dt), nb = damp(bend, clamp(wy * .8, -.4, .4), 1.5, dt), c_ = room(p.x, p.y, p.z, yaw, pi, bend), ok = (x, y, z, a) => { const q = room(x, y, z, a, np, nb); return q > -.018 || q >= c_ - 1e-5; };
      if (ok(X, Y, Z, A)) { p.set(X, Y, Z); yaw = wrap(A); pi = np; bend = nb; } else if (ok(p.x, Y, p.z, A)) { yaw = wrap(A); p.y = Y; pi = np; bend = nb; } else if (ok(X, Y, Z, yaw)) { p.set(X, Y, Z); pi = np; } else { stats.railStop = (stats.railStop || 0) + 1; rail = 0; blkT += .3; } ro = damp(ro, clamp(-wy * .42, -.3, .3), 1.8, dt); return; }
    wy = damp(wy, cmd.w, 1.9, dt); wp = damp(pi, cmd.p, 1.2, dt); v = damp(v, cmd.v, cmd.v < v ? 1.1 : .9, dt); const nb = damp(bend, clamp(wy / Math.max(.3, v), -.8, .8), 1.8, dt);
    const c0 = room(p.x, p.y, p.z, yaw, pi, bend), n = (x, y, z, a, b, e) => { const r = room(x, y, z, a, b, e); return r > 0 || r >= c0 - 1e-5; }, X = p.x + Math.sin(yaw) * Math.cos(wp) * v * dt, Y = p.y + (Math.sin(wp) * v + lift) * dt, Z = p.z + Math.cos(yaw) * Math.cos(wp) * v * dt, A = yaw + wy * dt;
    blkT = Math.max(0, blkT - dt * .5); if (n(X, Y, Z, A, wp, nb)) { p.set(X, Y, Z); yaw = wrap(A); pi = wp; bend = nb; }
    else if (n(X, Y, Z, yaw, pi, bend)) { p.set(X, Y, Z); wy *= Math.exp(-4 * dt); planT = Math.min(planT, .05); }
    else if (n(p.x, p.y, p.z, A, pi, nb)) { yaw = wrap(A); bend = nb; v *= Math.exp(-3 * dt); planT = Math.min(planT, .05); }
    else { v *= Math.exp(-3 * dt); wy *= Math.exp(-3 * dt); planT = Math.min(planT, .05); blkT += dt * 1.5; stats.fix++; (stats.by = stats.by || {})[state] = (stats.by[state] || 0) + 1; stats.at = [p.x, p.y, p.z, yaw, pi, bend, c0].map(q => +q.toFixed(2)).join(); }
    if (blkT > .8 && freeB <= 0) { blkT = 0; freeB = 3; let bd = 9; freeQ = null; for (const q of spots) { const e = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (e < bd && e > .05 && room(q[0], q[1], q[2], yaw, 0, 0) > .02) { bd = e; freeQ = q; } } stats.loose = (stats.loose || 0) + 1; }
    if (freeB > 0) { freeB -= dt; if (freeQ) { const bd = Math.hypot(freeQ[0] - p.x, freeQ[1] - p.y, freeQ[2] - p.z), k = Math.min(1, .14 * dt / (bd || 1)); p.x += (freeQ[0] - p.x) * k; p.y += (freeQ[1] - p.y) * k; p.z += (freeQ[2] - p.z) * k; } pi = damp(pi, 0, 1.5, dt); bend = damp(bend, 0, 1.5, dt); if (room(p.x, p.y, p.z, yaw, pi, bend) > .03) freeB = Math.min(freeB, .3); }
    if (c0 < -.004) { if ((wedge += dt) > 1.5) { let b = null, bd = 9; for (const q of spots) { const e = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (e < bd) { bd = e; b = q; } } if (b && bd > .02) { const k = Math.min(1, .14 * dt / bd); p.x += (b[0] - p.x) * k; p.y += (b[1] - p.y) * k; p.z += (b[2] - p.z) * k; pi = damp(pi, 0, 1.5, dt); bend = damp(bend, 0, 1.5, dt); stats.freed = (stats.freed || 0) + dt; } } } else wedge = 0;
    if (room(p.x, p.y, p.z, yaw, pi, bend) < .015) { let b = -9, bx; for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const r = room(p.x + x * .03, p.y + y * .03, p.z + z * .03, yaw, pi, bend); if (r > b) { b = r; bx = [x, y, z]; } } p.x += bx[0] * .05 * dt; p.y += bx[1] * .05 * dt; p.z += bx[2] * .05 * dt; }
    if (p.y > ymax) p.y -= Math.min(p.y - ymax, .1 * dt);
    ro = damp(ro, clamp(-wy * .42, -.3, .3), 1.8, dt);
  }

  const hv3 = V(); function hover(dt, A) {   // the last bit: it holds itself with its fins and turns into line (+10% snappier predator tracking)
    const hot = state === "stalk" || state === "ready", mv = hot ? .38 : .14; tmp.set(A.x0, A.tab[0][2], A.z0).sub(p).multiplyScalar(hot ? 2.15 : .95); const m = tmp.length(); if (m > mv) tmp.multiplyScalar(mv / m); if (!hovering) hv3.set(Math.sin(yaw) * Math.cos(pi), Math.sin(pi), Math.cos(yaw) * Math.cos(pi)).multiplyScalar(v); hovering = true; hv3.lerp(tmp, 1 - Math.exp(-(hot ? 2.7 : 1.7) * dt));
    wy = damp(wy, clamp(wrap(A.h - yaw) * (hot ? 2.35 : 1.15), hot ? -1.06 : -.55, hot ? 1.06 : .55), hot ? 2.7 : 2.0, dt); const np = damp(pi, 0, .95, dt), nb = damp(bend, clamp(wy * .9, -.5, .5), 1.9, dt), X = p.x + hv3.x * dt, Y = p.y + hv3.y * dt, Z = p.z + hv3.z * dt, c0 = room(p.x, p.y, p.z, yaw, pi, bend), n = (x, y, z, a) => { const r = room(x, y, z, a, np, nb); return r > 0 || r >= c0 - 1e-5; };
    if (n(X, Y, Z, yaw + wy * dt)) { p.set(X, Y, Z); yaw = wrap(yaw + wy * dt); } else if (n(p.x, p.y, p.z, yaw + wy * dt)) { yaw = wrap(yaw + wy * dt); hv3.multiplyScalar(Math.exp(-4 * dt)); } else if (n(X, Y, Z, yaw)) { p.set(X, Y, Z); wy *= Math.exp(-4 * dt); } else { stats.fix++; hovering = false; return false; }
    pi = np; bend = nb; ro = damp(ro, clamp(-wy * .3, -.2, .2), 1.8, dt); v = hv3.x * Math.sin(yaw) + hv3.z * Math.cos(yaw); return true; }
  function dock(dt, cruise) {   // to the launch place; true when it lies in line and still
    const d = L ? Math.hypot(L.x0 - p.x, L.tab[0][2] - p.y, L.z0 - p.z) : 9, hot = state === "stalk" || state === "ready"; noHover -= dt; if (L) { goal = { x: L.x0, y: L.tab[0][2], z: L.z0, yaw: L.h }; goalT = 9; }
    if (!(L && d < (hot ? .68 : .58) && noHover < 0 && (hover(dt, L) || (noHover = 2, false)))) { hovering = false; swim(dt, d < .5 ? Math.min(cruise, .12 + d * .42) : cruise, TOP); }
    return L && d < (hot ? .17 : .12) && Math.abs(wrap(L.h - yaw)) < (hot ? .21 : .15) && Math.abs(v) < (hot ? .22 : .15) && Math.abs(pi) < (hot ? .24 : .18); }
  // ---- out of the water at a drinking animal, like a crocodile: up the bank on its belly, and back down along the very same way
  let trail = null, undo = null, surgeT = 0, undoT = 0;
  function surge(dt, n, off) {
    if (!trail) { trail = []; surgeT = 0; stats.surges = (stats.surges || 0) + 1; hv3.set(Math.sin(yaw) * Math.cos(pi), Math.sin(pi), Math.cos(yaw) * Math.cos(pi)).multiplyScalar(v); } surgeT += dt; trail.push([p.x, p.y, p.z, yaw, pi, dt]);
    tmp.copy(n).sub(mouth); const m = tmp.length(); if (m > .35) tmp.y += .12; tmp.normalize().multiplyScalar(Math.min(1.35, m * 4 + .25)); hv3.lerp(tmp, 1 - Math.exp(-5 * dt)); wy = damp(wy, clamp(off * 2, -.9, .9), 5, dt);
    const A = yaw + wy * dt, np = damp(pi, m > .4 ? .5 : .2, 3, dt), s = Math.sin(A), c = Math.cos(A); let X = p.x + hv3.x * dt, Z = p.z + hv3.z * dt, g = 0; for (const o of [.28 * R_, .02 * R_, -.38 * R_]) g = Math.max(g, gh(X + s * o, Z + c * o) - Math.max(0, o * Math.sin(np))); const up = g + BELLY - p.y; if (up > 1.3 * dt) { X = p.x + hv3.x * dt * .35; Z = p.z + hv3.z * dt * .35; }
    const Y = Math.max(Math.min(p.y + hv3.y * dt, Math.max(p.y, WL - .1)), p.y + Math.min(up, 1.3 * dt)), c0 = room(p.x, p.y, p.z, yaw, pi, bend, true), r = room(X, Y, Z, A, np, bend, true);
    if (r > -.045 || r >= c0 - 1e-5) { p.set(X, Y, Z); yaw = wrap(A); pi = np; } else { hv3.multiplyScalar(Math.exp(-6 * dt)); p.y = Math.min(p.y + .2 * dt, Math.max(p.y, WL - .1)); } v = hv3.length(); bend = damp(bend, 0, 3, dt); ro = damp(ro, 0, 3, dt); planT = 0; if (p.y > WL - .32 && gh(p.x, p.z) < WL && (fin -= dt) < 0) { fin = .07; spray(p.x + Math.sin(yaw) * .3 * R_, p.z + Math.cos(yaw) * .3 * R_, 7, 1, Math.sin(yaw), Math.cos(yaw)); api.splash && api.splash(p.x, .05); }
  }
  function slip(dt) { undoT += dt * .7; while (undo.length && undoT > 0) { const q = undo.pop(); undoT -= q[5]; p.set(q[0], q[1], q[2]); yaw = q[3]; pi = q[4]; } v = 0; wy = 0; if (!undo.length) { undo = null; undoT = 0; planT = 0; } }
  // ---- the meal: it holds its catch under water until that has drowned, lets it sink, and tears it apart on the bottom until only bones are left
  const BITES = 6, BT = 2.3, nk = V(), bq = V(), bt = V(); let lie = 0, full = 0, bite = 0, bu = 0, held_ = 0, piece = null;
  function noseTo(q, sp, dt) {   // nose down, straight to a place with its mouth
    const off = wrap(Math.atan2(q.x - p.x, q.z - p.z) - yaw); tmp.copy(q).sub(mouth); const m = tmp.length(); tmp.multiplyScalar(Math.min(sp, m * 1.6 + .02) / (m || 1)); hv3.lerp(tmp, 1 - Math.exp(-3 * dt)); wy = damp(wy, clamp(off * 1.4, -.6, .6), 3, dt); const np = damp(pi, -clamp(.25 + (mouth.y - q.y) * 1.6, .1, .8), 1.4, dt), X = p.x + hv3.x * dt, Y = p.y + hv3.y * dt, Z = p.z + hv3.z * dt, A = yaw + wy * dt, c0 = room(p.x, p.y, p.z, yaw, pi, bend), ok = (x, y, z, a) => { const k = room(x, y, z, a, np, bend); return k > -.03 || k >= c0 - 1e-5; };
    if (ok(X, Y, Z, A)) { p.set(X, Y, Z); yaw = wrap(A); pi = np; } else if (ok(p.x, Y, p.z, yaw)) { p.y = Y; pi = np; } else if (ok(X, p.y, Z, A)) { p.x = X; p.z = Z; yaw = wrap(A); } else hv3.multiplyScalar(Math.exp(-3 * dt));
    if (room(p.x, p.y, p.z, yaw, pi, bend) < .015) { const cx_ = Math.cos(yaw) * .09 * dt, cz_ = -Math.sin(yaw) * .09 * dt, a_ = room(p.x + cx_ * 30, p.y, p.z + cz_ * 30, yaw, pi, bend), b_ = room(p.x - cx_ * 30, p.y, p.z - cz_ * 30, yaw, pi, bend), k = a_ > b_ ? 1 : -1; if (Math.max(a_, b_) > c0 - .002) { p.x += cx_ * k; p.z += cz_ * k; } }
    v = hv3.length(); ro = damp(ro, 0, 2, dt); planT = 0; }
  function eating(dt) {
    const F = food; meal += dt; rate = .55; jawTo = .22; if (!F) { bulge.value.w = 0; goal = null; set("swim"); return; }
    if (undo) return slip(dt);
    if (F.SP && F.SP.tinyMeal) {   // Tiny insects: 2 quick crunches right in the jaws — no drowning wait, no dropping to the floor
      if (!goal || goalT < 0) { goal = { x: p.x, y: Math.min(TOP, Math.max(p.y, .85 + dM)), z: p.z }; goalT = 6; }
      swim(dt, .14, TOP);
      jawTo = meal < .35 ? .55 : meal < .55 ? .08 : meal < .90 ? .50 : .08;
      if (!F.c1 && meal >= .42) { F.c1 = 1; F.body.scale.multiplyScalar(.62); api.kill && api.kill(F); api.bleed && api.bleed(mouth, .35, 3, 0, 0, F.SP.hem || 0, F.bloodVol ?? .22); }
      if (meal >= 1.05) { api.bleed && api.bleed(mouth, .30, 2, 0, 0, F.SP.hem || 0, F.bloodVol ?? .22); api.gone(F); food = null; piece = null; look = null; stats.tinyMeals = (stats.tinyMeals || 0) + 1; mind.energy = Math.min(1, mind.energy + .18); hunger0 = rnd(.12, .20); cool = rnd(8, 16); set("swim"); }
      return;
    }
    if (F.sinks === 1) {   // teeth in its neck, down into open water; it fights until it has drowned
      if (!goal || goalT < 0) { const b = spots.slice(0, 80).sort((m, n) => Math.hypot(m[0] - p.x, m[2] - p.z) - Math.hypot(n[0] - p.x, n[2] - p.z))[12] || st0; goal = { x: SX * Math.min(b[0] * SX, -.5), y: .85 + dM, z: b[2] }; goalT = 12; }
      swim(dt, F.live ? .14 : .22, TOP); if (F.live) bend += .35 * F.vg * Math.sin(F.tp * .5) * dt * 2; if (meal > 14) api.kill(F); const free_ = p.x * SX < -.35 && gh(F.x, F.z) < .62 + dF && gh(p.x, p.z) < .62 + dF && spots.some(q => Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) < .22); if (!F.live && F.dead > .9 && (free_ || meal > 13)) { stats.drown = +F.uw.toFixed(1); F.sinks = 2; lie = 0; goal = null; } return; }
    const down = api.sink(F, dt); if (down) lie += dt;
    if (F.sinks === 2) {
      look = nk.set(F.x, F.y, F.z).clone(); jawTo = 0; const e = Math.max(.01, Math.hypot(F.x - p.x, F.z - p.z)), k = Math.max(0, e - .42 * R_) / e, near_ = api.alongP(F, .08, bt).distanceTo(mouth);
      goal = { x: mix(p.x, F.x, k), y: Math.max(F.y + .22, .5 + dF), z: mix(p.z, F.z, k) }; goalT = 3; const off = wrap(Math.atan2(F.x - p.x, F.z - p.z) - yaw);
      if (down && e < 1.05 && Math.abs(off) < .9) noseTo(bt, .26, dt); else { hv3.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(v); planT = Math.min(planT, .2); swim(dt, .17, TOP); }
      if (down && lie > 9 && near_ > .3) { const tg = dt * (lie > 14 ? .5 : .2), X = F.x + (mouth.x - F.x) * tg, Z = F.z + (mouth.z - F.z) * tg; if (rock(X, gh(X, Z) + .08, Z) > .06) { F.x = X; F.z = Z; stats.tug = (stats.tug || 0) + dt; } }   // out of reach: it tugs the body free
      if (down && near_ < .4) jawTo = .9; if (down && lie > .6 && (near_ < .22 || lie > 9 && near_ < .38 || lie > 60)) { F.sinks = 3; if (!F.begun) { F.begun = 1; F.f = F.tgt = 0; bite = 0; } bu = held_ = 0; piece = null; stats.fetched = (stats.fetched || 0) + 1; } return;
    }
    // bite, tear loose, back off a little, get it down, again
    const u0 = bu; api.alongP(F, Math.min(.94, F.tgt + .06), bt); const d = bt.distanceTo(mouth); look = bt.clone(); if (bu < .46 && d > .42 && held_ > 1) { F.sinks = 2; lie = 0; bu = 0; stats.again = (stats.again || 0) + 1; return; } if (bu < .40 || bu >= .46 || d < .11 || held_ > 2.6) bu += dt / BT; else held_ += dt;
    if (bite < BITES && u0 < .46 && bu >= .46) { bite++; held_ = 0; piece = { f0: F.tgt, f1: bite / BITES, p: V(), sc: .8 }; F.tgt = bite / BITES; stats.bites = (stats.bites || 0) + 1; stats.biteD = +Math.max(stats.biteD || 0, d).toFixed(3); tmp.copy(mouth).sub(bt).setLength(1); api.chomp(F, bt, tmp.x * .8, .8, tmp.z * .8); }
    const back = bu > .5 ? smooth((bu - .5) / .25) : 0; bq.copy(bt); if (back) { bq.y += .15 * back; bq.x -= Math.sin(yaw) * .13 * back; bq.z -= Math.cos(yaw) * .13 * back; } noseTo(bq, .30, dt); bend = damp(bend, bu > .46 && bu < .72 ? .30 * Math.sin((bu - .46) * 48) : 0, 7, dt);
    jawTo = bu < .43 ? smooth((bu - .08) / .2) : bu < .62 ? .12 : bu < .9 ? .16 + .16 * Math.sin(bu * 60) : .1; F.f = Math.min(F.tgt, F.f + dt * .8);
    if (piece) { piece.p.copy(mouth); piece.sc = .8 * (1 - smooth((bu - .6) / .28)); if (bu > .9) piece = null; } api.peel(F, Math.min(F.f, .999), piece);
    const w = bite && (bu > .72 || bu < .2) ? (bu > .72 ? bu - .72 : bu + .28) / .48 : -1; if (w >= 0) { const P = ["NK02", "NK01", "NK00_root_1", "BD00"], s = .15 + w * (P.length - 1.2), i = Math.min(P.length - 2, Math.floor(s)); a.by[P[i]].getWorldPosition(bq); a.by[P[i + 1]].getWorldPosition(nk); bq.lerp(nk, s - i); bulge.value.set(bq.x, bq.y, bq.z, .024 * R_ * Math.sin(Math.PI * w)); } else bulge.value.w = damp(bulge.value.w, 0, 5, dt);
    full = F.f; if (bu >= 1) { bu = 0; if (bite >= BITES) { api.gone(F); food = null; piece = null; look = null; mind.energy = Math.min(1, mind.energy + .3); hunger0 = rnd(.14, .24); cool = rnd(22, 40); } }
  }
  // ---- breath: real air. It runs out under water, comes back as long as the snout is above it
  const AIR = 390, airs = []; let o2 = 1, thirsty = false, back_ = "swim", up_ = 0, ab = null, abT = 0, puffT = 0, jam = 0;
  for (let i = 0; i < 5000 && airs.length < 70; i++) { const x = SX * rnd(-1.9, .4), z = rnd(-2.5, -.35); let n = 0; for (let k = 0; k < 8; k++) if (room(x, WL - .2, z, k * .785, .5, 0) > .02 && room(x, TOP, z, k * .785, 0, 0) > .02) n++; if (n > 5) airs.push([x, z]); }
  { const S = coreAt.filter(n => { const [i, j, l, k] = npos(n); return l === 0 && room(nX(i), WL - .12, nZ(j), k * Math.PI / 8, .4, 0) > .012 && room(nX(i), WL - .25, nZ(j), k * Math.PI / 8, .3, 0) > .008; }); if (S.length) airField = routes(S, true, core); stats.map = [nCore, S.length, mapMs]; }
  // the way up from everywhere: steps to open surface, counted through the free water between the rocks
  const GS = .16, gx = 30, gy = 10, gz = 18, up3 = new Int16Array(gx * gy * gz).fill(-1), gp = c => [(c % gx) * GS - 2.32, (c / gx % gy | 0) * GS + .2, -(c / gx / gy | 0) * GS - .16], gc = (x, y, z) => clamp(Math.round((x + 2.32) / GS), 0, gx - 1) + gx * (clamp(Math.round((y - .2) / GS), 0, gy - 1) + gy * clamp(Math.round((-z - .16) / GS), 0, gz - 1));
  { const free = c => { const [x, y, z] = gp(c); return y < WL - .3 && Math.min(rock(x, y, z), 2.47 - Math.abs(x), z + 2.96, -.03 - z, y - gh(x, z)) > .13; }, open_ = new Uint8Array(up3.length); for (let c = 0; c < up3.length; c++) open_[c] = free(c) ? 1 : 0; let q = [];
    for (const [x, z] of airs) for (const y of [TOP, TOP - GS]) { const c = gc(x, y, z); if (open_[c] && up3[c] < 0) { up3[c] = 0; q.push(c); } }
    for (let h = 0; h < q.length; h++) { const c = q[h], i = c % gx, j = c / gx % gy | 0, k = c / gx / gy | 0; for (const [a, b, e] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const I = i + a, J = j + b, K = k + e; if (I < 0 || J < 0 || K < 0 || I >= gx || J >= gy || K >= gz) continue; const n = I + gx * (J + gy * K); if (open_[n] && up3[n] < 0) { up3[n] = up3[c] + 1; q.push(n); } } } }
  const wayUp = () => { let c = -1, m = 9; for (let n = 0; n < up3.length; n++) if (up3[n] >= 0) { const [x, y, z] = gp(n), e = Math.hypot(x - p.x, y - p.y, z - p.z); if (e < m) { m = e; c = n; } } if (c < 0) return null; for (let k = 0; k < 4 && up3[c] > 0; k++) { const i = c % gx, j = c / gx % gy | 0, l = c / gx / gy | 0; let b = c; for (const [a, d, e] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const I = i + a, J = j + d, K = l + e; if (I < 0 || J < 0 || K < 0 || I >= gx || J >= gy || K >= gz) continue; const n = I + gx * (J + gy * K); if (up3[n] >= 0 && up3[n] < up3[b]) { b = n; break; } } c = b; } return up3[c] === 0 ? null : gp(c); };
  let wayT = 0, wayP = null, stuckT = 0, freeT = 0; const lastP = V();
  const airSpot = () => { let b = airs[0], bd = 9; for (const q of airs) { const d = Math.abs(Math.hypot(q[0] - p.x, q[1] - p.z) - .35) + rnd(0, .25); if (d < bd && q !== ab) { bd = d; b = q; } } ab = b; abT = 0; goal = null; };
  function breath(dt) {
    const wet = mouth.y < WL - .004; o2 = clamp(o2 + (wet ? -dt / (AIR * (state === "rest" ? 2 : 1)) : dt / 4.5), 0, 1); me.o2 = o2; me.wet = wet; if (state === "breathe") stats.airMax = Math.max(stats.airMax || 0, +stT.toFixed(1)); stats.o2min = Math.min(stats.o2min ?? 1, +o2.toFixed(3));
    const free = ["swim", "rest", "lurk", "stalk", "ready"].includes(state) || state === "fish" && !food || state === "rise" && !food, meal_ = state === "eat" && food && food.sinks > 1 && (bu < .05 || food.sinks === 2);
    if (airs.length && (free && o2 < .3 || meal_ && o2 < .10)) { back_ = meal_ ? "eat" : state === "rest" ? "rest" : "swim"; if (!meal_) target = null; if (state === "fish") prey = null; L = null; up_ = 0; airSpot(); set("breathe"); }
  }
  let vyB = 0, pvB = 0, snout = null, wasOutB = false, dripB = 0; const surf = () => { for (const q of [.3, .4, .5]) for (const h of [.06, .12, .18]) if (-h + .55 * R_ * Math.sin(q) - .06 * R_ * Math.cos(q) > .03 && room(p.x, WL - h, p.z, yaw, q, 0) > .005 && column(WL - h, q)) return [q, h]; return null; }, column = (y, q) => { const n = Math.max(2, Math.ceil((y - p.y) / .12)); for (let i = 1; i < n; i++) if (room(p.x, p.y + (y - p.y) * i / n, p.z, yaw, mix(pi, q, Math.min(1, i / n * 1.3)), 0) < .002) return false; return true; }; let surfT = 0;
  function breathe(dt) {   // to the surface, snout & cranial crest break water with real surface boil, cascading jaw runoff & exhalation spray, then dive back down
    if (food && food.sinks > 1) api.sink(food, dt); abT += dt;
    if (up_ === 0) {
      wasOutB = false;
      if ((wayT -= dt) < 0) { wayT = .5; wayP = stT > 14 && stT % 16 < 8 ? null : wayUp(); } goal = airField && stT % 24 < 16 ? { x: ab[0], y: TOP, z: ab[1], air: true } : wayP ? { x: wayP[0], y: wayP[1], z: wayP[2] } : { x: ab[0], y: TOP - .02, z: ab[1] }; goalT = 5;
      if ((stuckT += dt) > 3.5) { if (lastP.distanceTo(p) < .12) { freeT = 3; stats.stuck = (stats.stuck || 0) + 1; } lastP.copy(p); stuckT = 0; }
      if (freeT > 0) {   // wedged: it lets itself drift to the open water next to it and turns to where there is room
        freeT -= dt; let b = null, bd = 9; for (const q of spots) { const e = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (e > .05 && e < bd) { bd = e; b = q; } } if (b) { const k = Math.min(1, .16 * dt / bd); p.x += (b[0] - p.x) * k; p.y += (b[1] - p.y) * k; p.z += (b[2] - p.z) * k; }
        const l = room(p.x, p.y, p.z, yaw + .35, 0, 0), g = room(p.x, p.y, p.z, yaw - .35, 0, 0); wy = damp(wy, l > g ? .5 : -.5, 2, dt); yaw = wrap(yaw + wy * dt); pi = damp(pi, 0, 1.5, dt); bend = damp(bend, 0, 1.5, dt); ro = damp(ro, 0, 1.5, dt); v = damp(v, 0, 2, dt); planT = 0; if (room(p.x, p.y, p.z, yaw, pi, bend) > .04) freeT = Math.min(freeT, .4);
      } else swim(dt, .26, TOP); rate = .7; if ((surfT -= dt) < 0 && (surfT = .2, snout = surf())) { up_ = 1; abT = 0; vyB = Math.sin(pi) * v; pvB = 0; hv3.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(v); } else if (abT > 8) airSpot(); return; }
    const out_ = mouth.y > WL + .010, rise = up_ === 1; v = damp(v, rise ? 0 : .17, rise ? 3 : .9, dt); if (rise && !out_ && abT > 4 && (surfT -= dt) < 0) { surfT = 1; snout = surf() || snout; } wy = damp(wy, 0, 2, dt); bend = damp(bend, (rise && !out_ ? .04 : .20) * Math.sin(time * .62), 1.2, dt); ro = damp(ro, .07 * Math.sin(time * .85), 1.5, dt);
    const np = pi + (pvB = damp(pvB, clamp(((rise ? snout[0] + (abT > 9 && !out_ ? .12 : 0) + (out_ ? .035 * Math.sin(time * 1.15) : 0) : clamp(vyB * 3.2, -.36, 0)) - pi) * 1.1, -.30, .30), 2.2, dt)) * dt, ty = rise ? Math.min(WL - (abT > 9 ? .04 : snout[1]), out_ ? p.y : p.y + .5) : TOP - .06, Y = p.y + (vyB = damp(vyB, clamp((ty - p.y) * 1.0, -.13, .15), 1.5, dt)) * dt + (rise && out_ ? .004 * Math.sin(time * 1.6) * dt : 0), X = p.x + Math.sin(yaw) * v * dt, Z = p.z + Math.cos(yaw) * v * dt, c0 = room(p.x, p.y, p.z, yaw, pi, bend), ok = (x, y, z, q) => { const k = room(x, y, z, yaw, q, bend); return k > -.01 || k >= c0 - 1e-5; };
    if (ok(X, Y, Z, np)) { p.set(X, Y, Z); pi = np; } else if (ok(p.x, Y, p.z, pi)) p.y = Y; else if (ok(p.x, p.y, p.z, np)) pi = np;
    // Physical water-surface breach boil, cascading snout/gill runoff streams, and exhalation spray!
    if (out_ && !wasOutB) {
      wasOutB = true; puffT = .18; dripB = 0;
      if (api.breatheSplash) api.breatheSplash(me, mouth.x, mouth.y, mouth.z, Math.sin(yaw), Math.cos(yaw), 1);
      else { spray(mouth.x, mouth.z, 9, .58, Math.sin(yaw) * .4, Math.cos(yaw) * .4); api.sip && api.sip(mouth.x, mouth.z, 2.2); }
    } else if (!out_ && wasOutB) {
      wasOutB = false;
      if (api.breatheSplash) api.breatheSplash(me, mouth.x, WL, mouth.z, Math.sin(yaw), Math.cos(yaw), -1);
      else api.sip && api.sip(mouth.x, mouth.z, 1.8);
    }
    if (rise) {
      if (out_) {
        jawTo = .16 + .12 * Math.sin(time * 2.2);
        if ((dripB -= dt) < 0) {
          dripB = .085;
          if (api.breatheDrip) api.breatheDrip(me, mouth.x, mouth.y, mouth.z, Math.sin(yaw), Math.cos(yaw));
        }
        if ((puffT -= dt) < 0) {
          puffT = rnd(.75, 1.25);
          if (api.breatheSplash) api.breatheSplash(me, mouth.x, mouth.y, mouth.z, Math.sin(yaw), Math.cos(yaw), 0);
          else api.sip && api.sip(mouth.x, mouth.z, 1.3);
        }
      }
      if (o2 > .985) { up_ = 2; abT = 0; stats.breaths = (stats.breaths || 0) + 1; } else if (!out_ && abT > 8) { up_ = 0; airSpot(); }
    } else if (p.y < TOP + .02 && pi < .12 || abT > 5) { wasOutB = false; goal = null; planT = 0; set(back_ === "eat" && !food ? "swim" : back_); }
  }
  let under = 0, pull = 0, lastM = 9, wedge = 0, load = 0, av = 0, avT = 0, rate = .7;   // how fast its own clip runs
  const steer = V(); function jumpOff() { hovering = false; arc = L; L = null; set("leap"); arc.wet = true; arc.o = [p.x - arc.x0, p.y - arc.tab[0][2], p.z - arc.z0]; }

  const BELLY = .125 * R_, STAND = 3.02 * S;
  // ---- the way back to open water from every place on the bank, worked out once: place and heading, only where its whole body fits
  const HG = .08, HX = 62, HZ = 37, HN = HX * HZ, hc = new Float32Array(HN * 8).fill(1e9), hn = new Int32Array(HN * 8).fill(-1), hx = i => -2.44 + i * HG, hz = j => -.04 - j * HG;
  const backY = (x, z) => { const g = gh(x, z), up = 1 - smooth((WL + .02 - g) / .34), w = smooth((WL - .25 - g) / .5); return [mix(g + mix(BELLY + .03, STAND, up), Math.max(g + .26, .98 + dW), w), w]; };
  { const ok = new Uint8Array(HN * 8), q = []; for (let n = 0; n < HN; n++) { const x = hx(n % HX), z = hz(n / HX | 0), [y, w] = backY(x, z); for (let k = 0; k < 8; k++) { const r = room(x, y, z, k * Math.PI / 4, 0, 0, true); if (r < -.006) continue; ok[k * HN + n] = 1; if (w >= 1 && r > .015) { hc[k * HN + n] = 0; q.push(k * HN + n); } } }
    const DX = [0, 1, 1, 1, 0, -1, -1, -1], DZ = [-1, -1, 0, 1, 1, 1, 0, -1];   // heading k runs along +z at 0; rows run along -z
    for (let a = 0; a < q.length; a++) { const v = q[a], n = v % HN, k = v / HN | 0, i = n % HX, j = n / HX | 0, c = hc[v]; for (const kk of [(k + 1) % 8, (k + 7) % 8]) { const e = kk * HN + n; if (ok[e] && c + 2.4 < hc[e]) { hc[e] = c + 2.4; hn[e] = v; q.push(e); } } const I = i - DX[k], J = j - DZ[k]; if (I < 0 || J < 0 || I >= HX || J >= HZ) continue; const e = k * HN + J * HX + I, w = k % 2 ? 1.41 : 1; if (ok[e] && c + w < hc[e]) { hc[e] = c + w; hn[e] = v; q.push(e); } if (q.length > 4e5) break; } }
  function homeOf(x, z, a) { let b = -1, bs = 1e9; const i = Math.round((x + 2.44) / HG), j = Math.round((-.04 - z) / HG); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const I = i + u, J = j + v; if (I < 0 || J < 0 || I >= HX || J >= HZ) continue; for (let k = 0; k < 8; k++) { const e = k * HN + J * HX + I; if (hc[e] > 1e8) continue; const s = hc[e] + Math.hypot(hx(I) - x, hz(J) - z) * 22 + Math.abs(wrap(k * Math.PI / 4 - a)) * 3; if (s < bs) { bs = s; b = e; } } } return { cost: bs, node: b, yaw: b < 0 ? a : (b / HN | 0) * Math.PI / 4 }; }
  /** the heading to take from here, a few steps ahead on the way back */
  function homeward() { const h = homeOf(p.x, p.z, yaw); if (h.node < 0) return null; let e = h.node; for (let n = 0; n < 5 && hn[e] >= 0; n++) e = hn[e]; const X = hx(e % HN % HX), Z = hz(e % HN / HX | 0), d = Math.hypot(X - p.x, Z - p.z), k = (e / HN | 0) * Math.PI / 4; return d < .1 ? k : Math.atan2(X - p.x, Z - p.z); }

  /** turning round on the spot, or while stepping back or aside: the roomiest way that ends on a way home */
  function sweep(x0, z0, a0, enough) { let b = null, bs = -99; for (const [f, l] of [[0, 0], [-.14, 0], [-.28, 0], [-.42, 0], [0, .16], [0, -.16], [-.2, .16], [-.2, -.16], [.12, 0]]) { const bx = -(Math.sin(a0) * f + Math.cos(a0) * l), bz = -(Math.cos(a0) * f - Math.sin(a0) * l), X = x0 - bx, Z = z0 - bz, h = homeOf(X, Z, a0 + Math.PI); if (h.node < 0) continue; for (const dir of [1, -1]) { const to = wrap(h.yaw - a0), turn = dir > 0 ? (to < 0 ? to + 2 * Math.PI : to) : (to > 0 ? to - 2 * Math.PI : to); let m = 9; for (let i = 1; i <= 12; i++) { const u = i / 12, x = x0 - bx * u, z = z0 - bz * u; m = Math.min(m, room(x, gh(x, z) + STAND, z, a0 + turn * u, 0, 0, true)); if (m < bs / 10 - .02) break; } const q = Math.min(m, .02) * 10 - Math.hypot(f, l) * .5 - Math.abs(turn) * .04; if (q > bs) { bs = q; b = { k: 0, bx, bz, dir, turn, m }; } } if (enough && b && b.m > -enough) return b; }
    return b || { k: 0, bx: 0, bz: 0, dir: 1, turn: Math.PI, m: -9 }; }

  // ---- the leap: under water it gathers speed along a curve, then it is a thrown body until it lands on its belly
  const GR = 5, REACH = .43 * R_, rej = {}, no_ = (k, x, z) => { const q = rej[k] || (rej[k] = { n: 0, at: {} }); q.n++; if (x !== undefined) { const e = x.toFixed(1) + "," + z.toFixed(1); q.at[e] = (q.at[e] || 0) + 1; } };
  function throwTo(x0, y0, z0, h, n) {
    const s = Math.sin(h), c = Math.cos(h), D = (n.x - x0) * s + (n.z - z0) * c - REACH, side = Math.abs((n.x - x0) * c - (n.z - z0) * s); if (D < .95 || D > 2.6 || side > .2) { no_("dist"); return null; }
    const Dl = D - .2, lx = x0 + s * Dl, lz = z0 + c * Dl, yl = gh(lx, lz) + BELLY + .02; if (yl < WL - .36) { no_("low"); return null; }
    for (const vy of [1.75, 2.1, 2.5]) { const disc = vy * vy - 2 * GR * (yl - WL); if (disc < .3) { no_("high"); continue; } const Ta = (vy + Math.sqrt(disc)) / GR;
      for (const e of [.42, .55, .3]) { const vx = Dl * (1 - e) / Ta; if (vx < .7 || vx > 2.3) { no_("speed"); continue; } const E = Dl * e, k = .55 * E, vv = Math.hypot(vx, vy), P = [[0, y0], [k, y0 - .06], [E - vx / vv * k * .8, WL - vy / vv * k * .8], [E, WL]];
        const bz = u => { const w = 1 - u, f = i => w * w * w * P[0][i] + 3 * w * w * u * P[1][i] + 3 * w * u * u * P[2][i] + u * u * u * P[3][i], g = i => 3 * w * w * (P[1][i] - P[0][i]) + 6 * w * u * (P[2][i] - P[1][i]) + 3 * u * u * (P[3][i] - P[2][i]); return [f(0), f(1), Math.atan2(g(1), g(0))]; };
        const tab = []; let l = 0, o = bz(0); tab.push([0, ...o]); for (let i = 1; i <= 24; i++) { const q = bz(i / 24); l += Math.hypot(q[0] - o[0], q[1] - o[1]); tab.push([l, ...q]); o = q; }
        const A = { x0, z0, s, c, h, vx, vy, vv, Ta, E, l, tab, Tw: 2 * l / (vv + .12), yl, Dl, at(t) { if (t < this.Tw) { const L = .12 * t + (this.vv - .12) / (2 * this.Tw) * t * t; let i = 1; while (i < 24 && tab[i][0] < L) i++; const a = tab[i - 1], b = tab[i], u = clamp((L - a[0]) / (b[0] - a[0] || 1), 0, 1); return [mix(a[1], b[1], u), mix(a[2], b[2], u), mix(a[3], b[3], u)]; } const q = t - this.Tw; return [E + vx * q, WL + vy * q - GR * q * q / 2, Math.atan2(vy - GR * q, vx)]; } };
        let ok = true; const N = 16; for (let i = 0; i <= N && ok; i++) { const t = (A.Tw + Ta) * i / N, [d, y, pt] = A.at(t), air = t > A.Tw + Ta * .55, w = t < A.Tw ? 1 : .55; if (room(x0 + s * d, y, z0 + c * d, h, pt * w, 0, air) < (air ? -.02 : -.045)) { ok = false; no_(air ? "air" : "path", x0 + s * d, z0 + c * d); } }
        // the way back: on its belly, tail first, down the same line
        for (let d = Dl + .16; d > E - .25 && ok; d -= .12) { const x = x0 + s * d, z = z0 + c * d; if (rock(x, Math.max(gh(x, z) + BELLY, .8 + dW), z) < .075 || Math.abs(x) > 2.3) { ok = false; no_("back", x, z); } }
        for (const e of [0, .5, 1]) if (ok && sweep(x0 + s * (Dl + e * vx / 6.5), z0 + c * (Dl + e * vx / 6.5), h, .03).m < -.03) { ok = false; no_("lie", x0 + s * Dl, z0 + c * Dl); } if (ok) return A; } }
    return null;
  }
  const alive = q => q && !["held", "fall", "caught"].includes(q.state), nape = q => api.gripOf ? api.gripOf(q, tmp2) : tmp2.copy(q.c).addScaledVector(q.ax, .2 * q.len);
  // every leap that fits between the rocks and the wood, worked out once: a bit while loading, the rest a little every frame
  const arcs = [], todo = []; for (let x = .15; x < 2.35; x += .07) for (let z = -.5; z > -2.5; z -= .07) if (api.inside(x * SX, z) || Math.abs(gh(x * SX, z) - WL + .03) < .1) for (let k = 35; k <= 170; k += 7) todo.push([x * SX, z, SX * k * Math.PI / 180]);
  for (let i = todo.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0, o = todo[i]; todo[i] = todo[j]; todo[j] = o; }
  // the waterline, and how far a place is from it; the leaps along the water are worked out first
  const line = []; for (let x = -2.4; x < 2.4; x += .07) for (let z = -.1; z > -2.9; z -= .07) if (gh(x, z) >= WL && [[.07, 0], [-.07, 0], [0, .07], [0, -.07]].some(([a, b]) => gh(x + a, z + b) < WL)) line.push([x, z]);
  const edge = (x, z) => { let m = 9; for (const q of line) { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
  { const e = new Map, k = q => q[0] + "," + q[1]; for (const q of todo) if (!e.has(k(q))) e.set(k(q), edge(q[0], q[1]) < .3 ? 1 : 0); todo.sort((a, b) => e.get(k(a)) - e.get(k(b))); }
  function work(ms) { const t0 = performance.now(), n = V(); foes = []; while (todo.length && performance.now() - t0 < ms) { const [mx, mz, h] = todo.pop(), s = Math.sin(h), c = Math.cos(h); n.set(mx, gh(mx, mz) + .3, mz); let best = null, bs = -9;
    for (const D of [1.1, 1.35, 1.6, 1.85, 2.1, 2.3]) for (const y of [WL0 - 1.02, WL0 - .82, WL0 - .62]) { const x = mx - s * (D + REACH), z = mz - c * (D + REACH); if (x * SX < -2 || z > -.16 || z < -2.75 || gh(x, z) > y - .2) continue; const r = room(x, y, z, h, 0, 0); if (r < .012 || r <= bs || !reach(x, y, z, h)) continue; const A = throwTo(x, y, z, h, n); if (A) { bs = r; best = A; A.mx = mx; A.mz = mz; A.r = r; } } if (best) { best.edge = edge(best.mx, best.mz); arcs.push(best); } } }
  work(900);
  function arcFor(mx, mz) {
    const key = Math.round(mx * 12) + "," + Math.round(mz * 12);
    if (arcTried.has(key)) return arcTried.get(key);
    const n = V().set(mx, gh(mx, mz) + .3, mz);
    let best = null, bs = -9;
    for (let deg = 25; deg <= 175; deg += 7) {
      const h = SX * deg * Math.PI / 180, s = Math.sin(h), c = Math.cos(h);
      for (const D of [1.05, 1.3, 1.55, 1.8, 2.05, 2.3, 2.5]) for (const y of [WL0 - 1.02, WL0 - .82, WL0 - .62]) {
        const x = mx - s * (D + REACH), z = mz - c * (D + REACH);
        if (x * SX < -2.15 || z > -.16 || z < -2.78 || gh(x, z) > y - .18) continue;
        const r = room(x, y, z, h, 0, 0); if (r < .009 || r <= bs || !reach(x, y, z, h)) continue;
        const A = throwTo(x, y, z, h, n); if (A) { bs = r; best = A; A.mx = mx; A.mz = mz; A.r = r; }
      }
    }
    if (best) { best.edge = edge(mx, mz); arcs.push(best); }
    arcTried.set(key, best);
    return best;
  }
  const arcTried = new Map;
  function pickAt(nx, nz, tight) { let b = null, bs = -99; for (const A of arcs) { const dx = nx - A.mx, dz = nz - A.mz; const m = A === L && !tight ? 1.25 : 1; if (dx * dx + dz * dz > .13 * m * m) continue; const f = dx * A.s + dz * A.c, l = Math.abs(dx * A.c - dz * A.s); if (l > .24 * m || f > .18 * m || f < -.34 * m) continue; const k = -l * 3 - Math.abs(f) * 2 - Math.hypot(A.x0 - p.x, A.z0 - p.z) * .4 - Math.abs(wrap(A.h - yaw)) * .15 + (A === L ? 1.5 : 0) + Math.min(.3, (A.yl - WL) * 1.5); if (k > bs) { bs = k; b = A; } } return b || (!tight ? arcFor(nx, nz) : null); }
  function pick(q, tight) { const n = belief(q), nx = n.x, nz = n.z, lead = clamp(Math.hypot(nx - p.x, nz - p.z) * .45, .45, 1.15), lp = leadOf(q, lead, tmp, true); return pickAt(lp.x, lp.z, tight) || pickAt(nx, nz, tight); }

  // ---- back to the water: round on the side with the most room, if need be a bit closer to the shore
  let ret = null; function goBack(standing) { const b = sweep(p.x, p.z, yaw, 0);
    ret = { ...b, x: p.x, z: p.z, yaw, t: 0, g: 0, up: standing ? 1 : 0, T: 1.4 + Math.abs(b.turn) * .65 }; stats.turnRoom = Math.min(stats.turnRoom ?? 9, b.m); (stats.turns = stats.turns || []).push(+b.m.toFixed(3)); v = 0; if (!standing) a.act.jump_getup.reset(); set("turn"); }

  // ---- what it notices. It lies in ambush under water and cannot see the land: it only knows of an animal that moves the water, or one at the edge when it is there itself.
  // It remembers for a few seconds where that was, and that is where it leaps.
  const known = new Map, haunts = []; let senseT = 0, lurkT = 5, lurkL = 30; const felt = (x, z) => { const h = haunts.find(h => Math.hypot(h[0] - x, h[1] - z) < .3); if (h) h[2] = time; else { haunts.push([x, z, time]); if (haunts.length > 6) haunts.shift(); } };
  function belief(q) { const k = known.get(q); return k ? tmp2.copy(k.n) : nape(q); }
  function leadOf(q, sec, o = tmp2, landOnly = false) {
    const k = known.get(q); o.copy(k ? k.n : nape(q));
    if ((q.cornered || 0) > 0 || (+q.sp || 0) < .02 || sec <= 0) return o;
    const sp = +q.sp || 0, hasW = isFinite(q.wvx) && isFinite(q.wvz) && Math.abs(q.wvx) + Math.abs(q.wvz) > 1e-4;
    const vx = hasW ? q.wvx : k && k.t < 1.5 ? k.vx : sp > .01 && q.yaw !== undefined ? Math.sin(q.yaw) * sp : 0;
    const vz = hasW ? q.wvz : k && k.t < 1.5 ? k.vz : sp > .01 && q.yaw !== undefined ? Math.cos(q.yaw) * sp : 0;
    if (Math.hypot(vx, vz) <= .025) return o;
    const x0 = o.x, z0 = o.z;
    for (const f of [1, .65, .35, 0]) {
      const X = clamp(x0 + vx * sec * f, -2.35, 2.35), Z = clamp(z0 + vz * sec * f, -2.85, -.15);
      if (!f || !landOnly || api.inside(X, Z) || Math.abs(gh(X, Z) - WL + .03) < .15) { o.x = X; o.z = Z; return o; }
    }
    return o;
  }
  // a drinking (or just-finished-drinking / lifting) animal right at the edge can still be lunged from below; otherwise Plesioth evaluates a land leap!
  const neckAt = (q, o) => api.gripOf ? api.gripOf(q, o) : ((q.state === "drink" || q.state === "lift") && q.by && q.by.NK01 ? q.by.NK01.getWorldPosition(o) : o.copy(nape(q))), brink = q => { const k = known.get(q); if (!k || k.t > 5 || !["drink", "lift", "look"].includes(q.state) && edge(q.x, q.z) > .38 || edge(k.n.x, k.n.z) > .92) return false; if (!k.lane || time - k.laneT > 1.1) { k.lane = lungeFrom(k.n); k.laneT = time; } return !!k.lane; };
  function lane(x, y, z, h, D) { const s = Math.sin(h), c = Math.cos(h); for (let d = 0; d <= D - .5; d += .1) { const X = x + s * d, Z = z + c * d, u = d / Math.max(.1, D - .5); if (room(X, Math.max(y + .2 * u, gh(X, Z) + BELLY), Z, h, .3 * Math.min(1, u * 2), 0, true) < -.04) return false; } return true; }
  function lungeFrom(n) { let b = null, bs = -99; for (let k = 0; k < 24; k++) { const h = k * Math.PI / 12, s = Math.sin(h), c = Math.cos(h); for (const D of [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2]) { const x = n.x - s * D, z = n.z - c * D, y = Math.min(TOP - .03, WL - .42); if (Math.abs(x) > 2.3 || z > -.12 || z < -2.85 || gh(x, z) > y - .16) continue; const q = room(x, y, z, h, 0, 0); if (q < .008) continue; const v_ = Math.min(q, .06) * 4 - D * .35 - Math.hypot(x - p.x, z - p.z) * .35 - Math.abs(wrap(h - yaw)) * .12; if (v_ <= bs || !reach(x, y, z, h) || !lane(x, y, z, h, D)) continue; bs = v_; b = { x, y, z, h, D }; } } return b; }
  const starving = () => mind.energy < .02; let wasFed = true; let snaps = 0, snapT = 0;
  function lungeWhy(n) { const o = { deep: 0, room: 0, reach: 0, lane: 0, ok: 0 }; for (let k = 0; k < 24; k++) for (const D of [1, 1.2, 1.4, 1.6, 1.8, 2, 2.2]) { const h = k * Math.PI / 12, x = n.x - Math.sin(h) * D, z = n.z - Math.cos(h) * D, y = Math.min(TOP - .03, WL - .42); if (Math.abs(x) > 2.3 || z > -.12 || z < -2.85 || gh(x, z) > y - .16) o.deep++; else if (room(x, y, z, h, 0, 0) < .008) o.room++; else if (!reach(x, y, z, h)) o.reach++; else if (!lane(x, y, z, h, D)) o.lane++; else o.ok++; } return o; }
  function ambush() { for (const h of [...haunts].sort((a, b) => b[2] - a[2]).slice(0, 3)) { if (time - h[2] > 400 || Math.random() < .25) continue; const q = lungeFrom(tmp2.set(h[0], WL, h[1])); if (q) { stats.lairs = (stats.lairs || 0) + 1; return { x0: q.x, z0: q.z, h: q.h, tab: [[0, 0, q.y]], lair: true }; } } let b = null, bs = -99; for (const A of arcs) { let k = -Math.hypot(A.x0 - p.x, A.z0 - p.z) * .15 - (A.edge > .3 ? 1.5 : 0) + rnd(0, .8); for (const h of haunts) if (time - h[2] < 400 && Math.hypot(h[0] - A.mx, h[1] - A.mz) < .42) k += 1.2; if (k > bs) { bs = k; b = A; } } return b; }
  function sense() {
    const s = { night: api.night ? api.night() : undefined, light: api.light ? api.light() : 1, preyL: 0, preyR: 0, foodL: 0, foodR: 0, food: food && state === "eat" ? 1 : 0 }; let b = null, bs = 0; if (state === "leap" || state === "beach" || state === "turn" || state === "enter" || state === "ashore") return s;
    const dt = Math.min(.1, time - senseT), now = api.time ? api.time() : 0, own = edge(p.x, p.z); senseT = time;
    for (const q of known.keys()) if (!alive(q) || !api.prey().includes(q)) known.delete(q);
    for (const q of api.prey ? api.prey() : []) { if (!alive(q)) continue; let cue = 0; const r = q.rip, d = Math.hypot(q.x - p.x, q.z - p.z);
      if (r && now - r.t < 1) cue = clamp(1.4 * (1 - Math.hypot(r.x - p.x, r.z - p.z) / (1.6 + 1.3 * r.f)), 0, 1) * (1 - .5 * rain);   // the water moves; rain hides it
      const wet_ = (q.SP && q.SP.aqua || q.dive > 0 && !q.wading) && q.state === "swim"; if (wet_ && d < 2.6) cue = Math.max(cue, Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - yaw)) < 1.9 ? .8 : d < 1.2 ? .5 : 0);   // it lives in the same water: Plesioth simply sees it
      const air_ = !!(q.SP && q.SP.fly && q.y > WL + .05 && q.y < WL + 1.4 && gh(q.x, q.z) < WL - .35); if (air_ && d < 2.6) cue = Math.max(cue, .82);   // flying prey over deep water: prime target for vertical water-to-air breach snatch!
      const qNp = nape(q), qEdge = Math.min(edge(q.x, q.z), edge(qNp.x, qNp.z));
      if (cue > .05 && r && !wet_) felt(r.x, r.z); if (own < 1.15 && d < 1.85 && qEdge < .58) { cue = Math.max(cue, .88); if (!known.has(q)) stats.sawEdge = (stats.sawEdge || 0) + 1; }   // both right at the edge
      else if (own < 1.18 && d < (q === target ? 3.45 : 2.95) && qEdge < (q === target ? 1.75 : 1.42)) { cue = Math.max(cue, (q === target ? .80 : .64) * (1 - .42 * rain)); if (Math.random() < dt * .5) felt(q.x, q.z); }   // lying under the bank it watches the strip of land it can leap to, and keeps its eye on the one it has chosen
      // Smart predator memory: once Plesioth has spotted prey (e.g. while drinking), it does NOT go blind when it stops drinking or walks away — it keeps tracking it across the leapable beach!
      const prevK = known.get(q);
      if (prevK && d < 3.45 && edge(q.x, q.z) < 1.75 && (q === target || prevK.t < 7)) { cue = Math.max(cue, (q === target ? .76 : .58) * (1 - .35 * rain)); }
      let k = prevK; if (cue > .05) { if (!k) known.set(q, k = { v: 0, n: V(), vx: 0, vz: 0 }); const nn = nape(q), sp = +q.sp || 0; if (sp > .01 && q.yaw !== undefined) { k.vx = Math.sin(q.yaw) * sp; k.vz = Math.cos(q.yaw) * sp; } else if (dt > .005 && k.t < .25) { k.vx = damp(k.vx, clamp((nn.x - k.n.x) / dt, -1, 1), 6, dt); k.vz = damp(k.vz, clamp((nn.z - k.n.z) / dt, -1, 1), 6, dt); } else { k.vx = k.vz = 0; } k.v = Math.max(k.v, cue); k.t = 0; k.n.copy(nn); } else if (k) { k.t += dt; k.v *= Math.exp(-dt / 9.5); const vd = Math.exp(-dt * 1.4); k.vx *= vd; k.vz *= vd; if (k.v < .10 || k.t > 16) { known.delete(q); k = null; } } if (!k) continue;
      const off = wrap(Math.atan2(k.n.x - p.x, k.n.z - p.z) - yaw), S_ = off > 0 ? "L" : "R"; s["prey" + S_] = Math.max(s["prey" + S_], k.v); s["food" + S_] = Math.max(s["food" + S_], .35 * k.v); const val = k.v + (q === target ? .25 : 0) - k.t * .03; if (q.state === "swim" && gh(q.x, q.z) > WL - (wet_ ? .42 : .62)) continue; /* paddling where it is too shallow to come up from below */ if (val > bs) { bs = val; b = q; } }
    if (target && state === "ready") s.preyL = s.preyR = 1; near = b; return s;
  } let near = null, prey = null, turtles = [], rain = 0, haulT = rnd(150, 300), hauled = false, still = 0, strike = 0, shoreT = 20, shoreRain = false, sub = 0, subT = 0, act = "idle", far = 0;
  /** no other main monster stands along this leap or where it lands */
  const freeLine = A => { for (let d = A.E; foes.length && d < A.Dl + .5; d += .15) for (const [f, l, , r] of BALL) { const X = A.x0 + A.s * (d + f) + A.c * l, Z = A.z0 + A.c * (d + f) - A.s * l; if (f > -.4 * R_ && foes.some(q => Math.hypot(q[0] - X, q[1] - Z) < q[2] + r + .03)) { stats.foeWait = (stats.foeWait || 0) + 1; return false; } } return true; };
  const clearOf = r => !turtles.some(q => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < r);
  let lain = false, badL = null, wait = 0; function quiet() { let b = null, bs = -99; for (const A of arcs) { let k = (badL && Math.hypot(A.x0 - badL.x0, A.z0 - badL.z0) < .3 ? -2 : 0) - A.vy * .8 - Math.hypot(A.x0 - p.x, A.z0 - p.z) * .3 + rnd(0, .5) + (gh(A.x0 + A.s * A.Dl, A.z0 + A.c * A.Dl) > WL + .02 ? .6 : 0); for (const q of api.prey ? api.prey() : []) { const f = (q.x - A.x0) * A.s + (q.z - A.z0) * A.c, l = Math.abs((q.x - A.x0) * A.c - (q.z - A.z0) * A.s); if (l < .35 && f > A.Dl - .7 && f < A.Dl + .9) k -= 2; } if (k > bs) { bs = k; b = A; } } return bs > -2.5 ? b : null; }
  const fishy = (bd = .95) => { let b = null; for (const f of api.fish ? api.fish() : []) { if (f.held || f.kind && f.kind !== "fish") continue; const d = Math.hypot(f.x - mouth.x, f.y - mouth.y, f.z - mouth.z), o = Math.abs(wrap(Math.atan2(f.x - p.x, f.z - p.z) - yaw)); if (d + o * .5 < bd) { bd = d + o * .5; b = f; } } return b; };

  // ---- one step
  let airJ = null;
  function tryAirSnatch(q) {
    if (!alive(q) || food || !["swim", "lurk", "stalk", "ready", "rest"].includes(state)) return false;
    if (!(q.SP && q.SP.fly && q.y > WL + .05 && q.y < WL + 1.4 && gh(q.x, q.z) < WL - .35)) return false;
    target = q; L = null; goal = null; airJ = { phase: 0, t: 0, caught: false }; set("airsnatch"); return true;
  }
  const me = { SWIM: true, headBones: [a.by.NK05, a.by.HD00, a.by.NK02, a.by.NK01].filter(Boolean), get x() { return p.x; }, get y() { return p.y; }, get z() { return p.z; }, get yaw() { return yaw; }, vx: 0, vz: 0, far: +(1.15 * R_).toFixed(2), lumps: () => { const s = Math.sin(yaw), c_ = Math.cos(yaw); return BALL.map(([f, l0, , r]) => { const l = l0 + bend * f * f * .5; return [p.x + s * f + c_ * l, p.z + c_ * f - s * l, r]; }); }, foeHit: () => { let m = -9; for (const [x, z, r] of me.lumps()) for (const q of foes) m = Math.max(m, r + q[2] - Math.hypot(q[0] - x, q[1] - z)); return m; }, get meals() { return stats.hunts; },
    /** its catch is taken away by the user */
    forget(q) { known.delete(q); if (near === q) near = null; if (prey === q) prey = null; if (target === q) { target = null; L = null; goal = null; airJ = null; if (["stalk", "ready", "rise", "airsnatch"].includes(state)) { if (trail) { undo = trail; trail = null; undoT = 0; } if (!undo) set("swim"); } } if (food === q) { food = null; piece = null; look = null; bulge.value.w = 0; goal = null; if (state === "eat" && !undo) set("swim"); } }, step, pos: c, ax, len, state, mind, g: root, stats, get mouth() { return mouth; }, threats() { return dead || me.corpse ? [] : [{ x: c.x, y: c.y, z: c.z, r: state === "leap" || state === "beach" || state === "airsnatch" ? .85 : state === "fish" ? (mind.energy < .02 ? .35 : .85) : .5, s: state === "leap" ? (stT > arc.Tw ? .8 : 0) : state === "beach" || state === "airsnatch" ? 1 : ["stalk", "ready", "lurk", "haul", "rise", "eat", "rest", "fish"].includes(state) ? 0 : state === "swim" ? .15 : .7, big: true, hunting: ["stalk", "ready", "leap", "beach", "rise", "airsnatch", "fish"].includes(state) && !hauled }]; }, remove() { dead = true; root.removeFromParent(); drops.removeFromParent(); }, debug: { get surging() { return !!trail; }, get clip() { return a.clip; }, roomAt: (x, y, z, h) => room(x, y, z, h, 0, 0), room: () => room(p.x, p.y, p.z, yaw, pi, bend, ["leap", "beach", "turn", "enter", "airsnatch"].includes(state)), get p() { return p; }, get yaw() { return yaw; }, get goal() { return goal; }, get cmd() { return cmd; }, get out() { return out; }, get L() { return L; }, get target() { return target; }, known, haunts, edge, line, spots, beds, go(s) { set(s); }, arcs, todo, rock, work, pick, lungeWhy, throwTo, tryAirSnatch, reach, sweep, room3: room, free_, core, nid, dims: [nx_, nz_, nl_, nk_], get way() { return goal && way(goal, TOP); }, get feet() { return feet; }, get miss() { return miss; }, get tail() { return tailUp; }, rej, wood, solid: api.solid } };
  // only with its head above the water, or on land, can it be seen from the bank
  me.parts = () => { if (dead || me.corpse || !(["ashore", "turn", "enter"].includes(state) || state === "beach" && stT > .4)) return []; const s = Math.sin(yaw), c = Math.cos(yaw); return BALL.map(([f, l0, , r]) => { const l = l0 + bend * f * f * .5; return [p.x + s * f + c * l, p.z + c * f - s * l, r]; }).filter(q => gh(q[0], q[1]) > WL - .08); };   // where its body lies on the bank: the food walks round it
  me.seen = () => { const up = ["beach", "turn", "ashore"].includes(state) || state === "leap" && stT > arc.Tw || mouth.y > WL + .01 || p.y > WL; return !up ? [] : me.threats().map(q => state === "breathe" ? { ...q, r: .9, s: .45 } : state === "rise" ? { ...q, r: .7, s: .8 } : q); };
  // the end: its own death movement from the game, the last frame is the dead pose; it sinks to the bottom while that plays
  me.set_o2 = v => { o2 = v; }; let grave = null; me.die = () => { if (food || !["swim", "rest", "lurk", "stalk", "ready", "breathe", "fish"].includes(state)) return false; target = prey = L = goal = null; me.corpse = true; a.act.death.reset(); let bd = 9; for (const q of beds.length ? beds : [st0]) { const d = Math.hypot(q[0] - p.x, q[2] - p.z); if (d < bd) { bd = d; grave = q; } } set("dead"); return true; };
  me.revive = () => { const q = spots[Math.random() * spots.length | 0] || st0; p.set(...q); let b = -9; for (let k = 0; k < 16; k++) { const r = room(p.x, p.y, p.z, k * .39, 0, 0); if (r > b) { b = r; yaw = wrap(k * .39); } } pi = ro = bend = v = wy = 0; o2 = 1; goal = null; cool = 25; fcool = 30; known.clear(); me.corpse = false; set("swim"); };
  function drift(dt) { let g = 0; for (const [f] of BALL) g = Math.max(g, gh(p.x + Math.sin(yaw) * f, p.z + Math.cos(yaw) * f)); const ty = g + .15 * R_, dx = grave[0] - p.x, dz = grave[2] - p.z, d = Math.hypot(dx, dz) || 1, m = Math.min(d, .07 * dt); if (d > .02) { p.x += dx / d * m; p.z += dz / d * m; } if (p.y > ty) p.y -= Math.min(p.y - ty, .10 * dt); else p.y = Math.min(ty, p.y + .1 * dt); v = 0; wy = 0; pi = damp(pi, 0, .5, dt); ro = damp(ro, 0, .5, dt); bend = damp(bend, 0, .8, dt); look = null; jawTo = 0; return finish(dt, "death", .9, 4); }
  function step(dt, t) {
    if (dead) return; dt = Math.min(dt, .06); time += dt; stT += dt; cool -= dt; fcool -= dt; prev.copy(p); rain = api.rain ? clamp(+api.rain() || 0, 0, 1) : 0; wlU.value = WL = WL0 + (api.level ? +api.level() || 0 : 0); TOP = WL - .38; if (todo.length) work(1.2); foes = []; me.vx = vel.x; me.vz = vel.z; if (api.rivals) for (const o of api.rivals()) if (o.lumps && !(o.g && !o.g.visible) && Math.hypot(o.x - p.x, o.z - p.z) < o.far + 2.9) for (const q of o.lumps()) foes.push(q); turtles = api.fish ? api.fish().filter(f => f.kind === "turtle") : []; if (me.corpse) return drift(dt); const s = sense(); if (mind.water < .6) thirsty = true; else if (mind.water > .95) thirsty = false; s.water = thirsty && mouth.y < WL + .02 && (state === "swim" || state === "breathe") ? 1 : 0; out = mind.step(dt, s); breath(dt); const hungry = 1 - mind.energy; let clip = "swim", cut = 5; rate = .7; look = null; jawTo = 0; goalT -= dt; if ((snapT -= dt) > 0) jawTo = snapT > .16 ? 1 : 0; if (out.drink) jawTo = .10 + .10 * Math.sin(time * 5);
    if (state === "swim") {
      if (!goal || goalT < 0 || Math.hypot(goal.x - p.x, goal.z - p.z) < .28 && Math.abs(goal.y - p.y) < (goal.up && !goal.done ? .05 : .2)) { if (goal && goal.up && !goal.done && goalT > 0) { goal.done = true; goalT = 3; goal.x = p.x + Math.sin(yaw) * .5; goal.z = p.z + Math.cos(yaw) * .5; goal.y = TOP; goal.up = false; } else wander(); }
      swim(dt, .13 + .2 * clamp(out.forward, 0, 1), goal.up ? WL - .2 : TOP);
      haulT -= rain > .1 ? dt * 6 : 0;
      if (out.rest) { set("rest"); goal = null; L = null; lain = false; }
      else if (haulT < 0 && rain > .1 && stT > 3) { if (L = quiet()) { goal = null; set("haul"); } else haulT = 40; }   // it rains: out of the water for a while
      else if (hungry > hunger0 && cool < 0 && out.chase > .12) { if (near) { if (near.SP && near.SP.fly && near.y > WL + .05 && gh(near.x, near.z) < WL - .35) { tryAirSnatch(near); } else { target = near; L = null; set(near.state === "swim" ? "rise" : "stalk"); if (state === "rise") goal = null; } } }
      else if (starving() && (wasFed && (wasFed = false, fcool = 2), fcool < 0) && stT > .8 && (prey = fishy(2.6))) set("fish");   // starving: it cannot leave the fish alone
      else if (hungry > hunger0 && cool < 0 && api.prey().length && (lurkT -= dt) < 0 && (L = ambush())) { lurkL = rnd(35, 70); stats.lurks = (stats.lurks || 0) + 1; set("lurk"); }   // hungry: to a quiet place under the bank, and wait
      else if (hungry > hunger0 * .72 && (fcool < 0 && stT > 8)) { const f = fishy(); if (f) { prey = f; set("fish"); } }
     if (!starving()) wasFed = true; } else if (state === "rest") {   // sinks to the bottom and lies still
      if (!L && api.bed && api.bed.water) { const q = api.bed.water, hang = q.length > 3, h = hang ? 0 : gh(q[0], q[1]) + .2; let n = -1, bs = 9; for (const c_ of coreAt) { const [i, j, l, k] = npos(c_), u = 7.6 / (7.6 - nZ(j)), e = (hang ? Math.hypot(nX(i) * u - q[3], 2 + (nY(l) - 2) * u - q[4]) + .05 * Math.abs(nZ(j) + 1.3) : Math.hypot(nX(i) - q[0], nZ(j) - q[1]) + .35 * Math.abs(nY(l) - h)) + .3 * Math.abs(wrap(k * Math.PI / 8 - q[2])); /* hang: it sleeps hanging in the water, at that place in the picture */ if (e < bs) { bs = e; n = c_; } } if (n >= 0) { const [i, j, l, k] = npos(n); L = { x0: nX(i), z0: nZ(j), h: wrap(k * Math.PI / 8), tab: [[0, 0, nY(l)]] }; me.ownBed = [L.x0, L.z0, L.h, nY(l)]; } }   // its own sleeping place, head the way the user drew it
      if (L && !lain) { if (dock(dt, .14) || stT > 60) { lain = true; stT = 0; } else rate = .5; }
      if (!goal) { let b = beds[0] || st0, bd = 9; for (const q of beds) { const d = Math.hypot(q[0] - p.x, q[2] - p.z) + rnd(0, .4); if (d < bd) { bd = d; b = q; } } goal = { x: b[0], y: .3 + dF, z: b[2] }; goalT = 25; }
      if (L && !lain) {} else if (!lain && (Math.hypot(goal.x - p.x, goal.z - p.z) > .3 && goalT > 0)) { swim(dt, .14, TOP); rate = .5; }
      else { let g = 0; for (const [f] of BALL) g = Math.max(g, gh(p.x + Math.sin(yaw) * f, p.z + Math.cos(yaw) * f)); v = damp(v, 0, 1.2, dt); wy = damp(wy, 0, 2, dt); bend = damp(bend, 0, .6, dt); pi = damp(pi, 0, .8, dt); ro = damp(ro, 0, .8, dt); const ty = g + .185 * R_; if (p.y > ty && !(L && api.bed && api.bed.water && api.bed.water.length > 3)) p.y -= Math.min(p.y - ty, .055) * Math.min(1, stT * .4) * dt * 1.6; clip = "float"; rate = .45; cut = 1.5; }
      if (!out.rest && stT > 4) { set("swim"); goal = null; L = null; lain = false; }
    } else if (state === "lurk") {   // hangs still below the edge until the water tells it something
      dock(dt, .26); rate = .45; clip = Math.abs(v) < .06 ? "float" : "swim";
      if (out.rest || hungry < hunger0 * .8 || stT > lurkL) { L = null; goal = null; lurkT = rnd(4, 12); set("swim"); }
      else if (near && out.chase > .12) { if (near.SP && near.SP.fly && near.y > WL + .05 && gh(near.x, near.z) < WL - .35) { tryAirSnatch(near); } else { target = near; set(near.state === "swim" ? "rise" : "stalk"); if (state === "rise") { L = null; goal = null; } } }
    } else if (state === "stalk" || state === "ready") {
      if (!alive(target) || !known.has(target) || out.chase < .05 && stT > 2 && !near || stT > 60 || miss > 8) { target = null; L = null; miss = 0; cool = rnd(3, 6); goal = null; set("swim"); }
      else { const n = belief(target).clone(), nl = leadOf(target, L && L.Tw ? Math.min(1.1, (L.Tw + L.Ta) * .65) : .7, tmp, true), nlx = nl.x, nlz = nl.z;
        if ((scan -= dt) < 0) { scan = .18; const was = L, keepWas = was && !was.lair && Math.min(Math.hypot(n.x - was.mx, n.z - was.mz), Math.hypot(nlx - was.mx, nlz - was.mz)) < .42; L = keepWas ? was : pick(target); if (!L) for (const q of known.keys()) if (q !== target && alive(q) && q.state !== "swim" && (L = pick(q))) { target = q; break; } if (L) miss = wait = 0; else if (was && !was.lair && (wait += .18) < 7 && !brink(target)) L = was; else miss += .18;   /* patient: it stays where it lies, somebody may walk into reach */ if (brink(target) && (!L || Math.hypot(L.x0 - p.x, L.z0 - p.z) > .45)) { L = null; goal = null; stats.brink = (stats.brink || 0) + 1; set("rise"); } }
        if (!L && (!goal || goalT < 0)) { goal = { x: SX * clamp(nlx * SX - 1.7, -1.6, .2), y: .95 + dM, z: clamp(nlz + .1, -1.6, -.6) }; goalT = 9; }
        const fit = dock(dt, .56); rate = .52; clip = Math.abs(v) < .06 ? "float" : "swim"; look = n;
        if (state === "rise") {} else if (target.state === "swim") { L = null; goal = null; set("rise"); }
        else if (fit && state === "stalk") set("ready"); else if (!fit && state === "ready") set("stalk");
        else if (state === "ready" && stT > .08 && clearOf(.6) && out.chase > .1 && known.has(target) && known.get(target).t < 5 && freeLine(L)) { if (Math.min(Math.hypot(n.x - L.mx, n.z - L.mz), Math.hypot(nlx - L.mx, nlz - L.mz)) < .52) { stats.leaps++; steer.set(0, 0, 0); jumpOff(); } else L = pick(target) || L; }
      }
    } else if (state === "haul") {   // on to the beach without a hunt: only in the rain
      if (!L || stT > 32) { (stats.haulFail = stats.haulFail || []).push(L ? [Math.hypot(L.x0 - p.x, L.tab[0][2] - p.y, L.z0 - p.z), wrap(L.h - yaw), v, pi, clearOf(.6) ? 1 : 0].map(q => +q.toFixed(2)).join() : 'none'); badL = L; L = null; goal = null; haulT = rnd(10, 25); set("swim"); }
      else { rate = .45; if (dock(dt, .22)) { if ((still += dt) > 1 && clearOf(.6) && freeLine(L)) { still = 0; target = null; hauled = true; steer.set(0, 0, 0); jumpOff(); } } else still = 0; clip = Math.abs(v) < .06 ? "float" : "swim"; }
    } else if (state === "rise") {   // an animal paddling above it: it comes up from below and takes it by the neck
      const wet_ = target && (target.SP && target.SP.aqua || target.dive > 0) && target.state === "swim", deep = target && gh(target.x, target.z) < WL - (wet_ ? .36 : .62);
      if (undo) { slip(dt); clip = "float"; if (!undo) { goal = null; set("swim"); } }
      else if (trail && (!alive(target) || surgeT > 2.8)) { undo = trail; trail = null; undoT = 0; target = null; stats.misses++; cool = Math.max(cool, rnd(6, 12)); api.splash && api.splash(p.x, .06); }
      else if (!food && !trail && (!alive(target) || (target.state === "swim" ? !deep : !brink(target)) || stT > (target.state === "drink" || wet_ ? 30 : 18))) {
        // Even if the prey just stopped drinking and walked back onto land, Plesioth keeps its lock and evaluates whether it can STILL make a beach leap to catch it!
        const canLeap = alive(target) && target.state !== "swim" && known.has(target) ? (pick(target) || pickAt(target.x, target.z, false)) : null;
        if (canLeap) { L = canLeap; goal = null; stats.postDrinkLeap = (stats.postDrinkLeap || 0) + 1; set("stalk"); }
        else { const w = target && target.state === "swim"; target = null; goal = null; cool = Math.max(cool, w ? rnd(5, 10) : rnd(2.5, 5)); set("swim"); }
      }
      else if (!food) { const n = look = neckAt(target, V()), dry_ = target.state === "drink" || target.state === "lift" || edge(target.x, target.z) < .35 && target.state !== "swim", e = Math.max(.01, Math.hypot(n.x - p.x, n.z - p.z)), d = n.distanceTo(mouth);
        let ix = n.x, iz = n.z;
        if (!dry_ && e > .24) { const sp = +target.sp || 0, lt = clamp(e / 1.05, 0, .75) * clamp((e - .24) / .35, 0, 1); if (sp > .02 && lt > .02 && target.yaw !== undefined) { const vx = Math.sin(target.yaw) * sp, vz = Math.cos(target.yaw) * sp; for (const f of [1, .6, .3, 0]) { const X = clamp(n.x + vx * lt * f, -2.35, 2.35), Z = clamp(n.z + vz * lt * f, -2.85, -.15); if (!f || gh(X, Z) < WL - (wet_ ? .32 : .52)) { ix = X; iz = Z; break; } } } }
        const ei = Math.max(.01, Math.hypot(ix - p.x, iz - p.z)), k = Math.max(0, ei - .34) / ei, off = wrap(Math.atan2((dry_ ? n.x : ix) - p.x, (dry_ ? n.z : iz) - p.z) - yaw); jawTo = d < .44 ? 1 : 0; rate = clamp(.66 + v * 1.1, .66, 1.55);
        if (trail || dry_ && e < 2.40 && e > .48 && Math.abs(off) < .40 && p.y < WL - .3 && stT > .28 && lane(p.x, p.y, p.z, Math.atan2(n.x - p.x, n.z - p.z), e)) { if (!trail) { api.splash && api.splash(n.x, .05); } surge(dt, n, off); jawTo = 1; rate = 1.72; }
        else if (strike > 0 || e < (dry_ ? .68 : .94) && (e > .24 || wet_ && e > .1) && Math.abs(off) < (wet_ ? .78 : .62) && (wet_ || p.y < WL - .3)) {   // the last half metre: straight up at it
          if (strike <= 0) { strike = 2.2; hv3.set(Math.sin(yaw) * Math.cos(pi), Math.sin(pi), Math.cos(yaw) * Math.cos(pi)).multiplyScalar(v); } strike -= dt; if (strike <= 0) strike = -1;
          tmp.set(d > .28 ? ix : n.x, n.y, d > .28 ? iz : n.z).sub(mouth); const m = tmp.length(); tmp.multiplyScalar(Math.min(.75, m * 3.0 + .16) / (m || 1)); hv3.lerp(tmp, 1 - Math.exp(-3.8 * dt)); wy = damp(wy, clamp(off * 1.9, -.82, .82), 3.6, dt); const np = damp(pi, wet_ ? clamp(Math.atan2(n.y - mouth.y, Math.max(.2, e)), -.5, .5) : .5, 2.0, dt), X = p.x + hv3.x * dt, Y = Math.min(p.y + hv3.y * dt, Math.max(p.y, WL - .16)), Z = p.z + hv3.z * dt, A = yaw + wy * dt, r = room(X, Y, Z, A, np, bend), c0 = room(p.x, p.y, p.z, yaw, pi, bend);
          if (r > 0 || r >= c0 - 1e-5) { p.set(X, Y, Z); yaw = wrap(A); pi = np; v = hv3.length(); bend = damp(bend, 0, 2, dt); ro = damp(ro, 0, 2, dt); } else { hv3.multiplyScalar(Math.exp(-5 * dt)); wy *= Math.exp(-5 * dt); }
        } else if (dry_ && known.get(target) && known.get(target).lane) { const q = known.get(target).lane; goal = { x: q.x, y: q.y, z: q.z, yaw: q.h }; goalT = 3; planT = Math.min(planT, .12); swim(dt, Math.hypot(q.x - p.x, q.z - p.z) < .4 ? .18 : .58, TOP); }
        else { goal = { x: mix(p.x, ix, k), y: wet_ ? Math.min(WL - .35, n.y) : WL - .55, z: mix(p.z, iz, k) }; goalT = 3; planT = Math.min(planT, .09); swim(dt, dry_ ? .66 : .53, TOP); }
        if (d < (dry_ ? .25 : .21)) { if (dry_) stats.fromShore = (stats.fromShore || 0) + 1; food = target; catchT = 0; food.from = n; api.seize(food); target = null; stats.hunts++; stats.under = (stats.under || 0) + 1; if (!wet_) { spray(n.x, n.z, 22, .9); api.splash && api.splash(n.x, .16); } goal = null; meal = 0; food.sinks = 1; if (trail) { undo = trail; trail = null; undoT = 0; } set("eat"); } }
    } else if (state === "ashore") {   // stands up, looks around, takes a few steps, lies down again and slides back
      const stay = stT < shoreT && !(rain < .05 && shoreRain && stT > 6); let up = 1;
      if (sub === 0) { clip = "jump_getup"; rate = .6; cut = 3; up = smooth((stT - .7) / 2.3); if (stT > 3.3) { sub = 1; subT = rnd(2, 5); act = "idle"; } }
      else if (sub === 1) { subT -= dt; const f = v + (act === "walk" ? .5 : 0); let x, z; v = damp(v, act === "walk" ? 3.25 * S : 0, 4, dt); x = p.x + arc.s * v * dt; z = p.z + arc.c * v * dt; if (v > .002 && api.inside(x, z) && far < .4 && room(x, gh(x, z) + STAND, z, yaw, 0, 0, true) > .01) { p.x = x; p.z = z; far += v * dt; } else { v = 0; if (act === "walk") { act = "idle"; subT = rnd(3, 6); } }
        if (subT < 0) { act = act !== "idle" ? "idle" : Math.random() < .4 ? "look" : Math.random() < .4 && far < .15 ? "walk" : Math.random() < .5 ? "idle_shift" : "idle"; subT = act === "look" ? 6.5 : act === "idle_shift" ? 7.3 : act === "walk" ? 1.1 : rnd(4, 9); if (act === "look" || act === "idle_shift") a.act[act].reset(); }
        clip = act; rate = act === "walk" ? clamp(v / (3.25 * S), .15, 1) : 1; cut = 3; if (!stay && act !== "walk") { goBack(true); return finish(dt, clip, rate, cut); } }
      else { subT += dt; up = 1 - smooth(subT / 1.5); clip = "belly_slide"; rate = 0; a.act.belly_slide.time = .85; cut = 2.6; v = 0; if (subT > 1.6) goBack(false); }
      if (state === "ashore") { p.y = damp(p.y, foot() + mix(BELLY, STAND, up), 8, dt); pi = damp(pi, slope(p.x, p.z) * mix(1, .35, up), 4, dt); ro = damp(ro, lean(mix(1, .5, up)), 4, dt); bend = damp(bend, act === "walk" || sub !== 1 ? 0 : .22 * Math.sin(time * .35), 1, dt); }
    } else if (state === "leap") {
      const end = arc.Tw + arc.Ta, [d, y, pt] = arc.at(Math.min(stT, end)), air = clamp((stT - arc.Tw) / arc.Ta, 0, 1); const of = 1 - smooth(stT / arc.Tw); p.set(arc.x0 + arc.s * d + arc.o[0] * of, y + arc.o[1] * of, arc.z0 + arc.c * d + arc.o[2] * of); v = arc.vv;
      if (target && alive(target) && !hauled) { const n = nape(target), rest_ = Math.max(0, end - stT), sp = +target.sp || 0; tmp.set(n.x + Math.sin(target.yaw) * sp * rest_ - arc.mx, 0, n.z + Math.cos(target.yaw) * sp * rest_ - arc.mz); if (tmp.length() > .40) tmp.setLength(.40); for (const f of [1, .6, .3, 0]) { const D_ = arc.Dl + arc.vx / 6.5, X = arc.x0 + arc.s * D_ + tmp.x * f, Z = arc.z0 + arc.c * D_ + tmp.z * f; if (!f || room(X, gh(X, Z) + BELLY, Z, arc.h, 0, 0, true) > -.03 && sweep(X, Z, arc.h, .03).m > -.03 && sweep(X - arc.s * arc.vx / 6.5, Z - arc.c * arc.vx / 6.5, arc.h, .03).m > -.03) { tmp.multiplyScalar(f); break; } } steer.lerp(tmp, 1 - Math.exp(-7 * dt)); } p.x += steer.x * smooth(air); p.z += steer.z * smooth(air); wy = damp(wy, 0, 4, dt); bend = damp(bend, 0, 4, dt); ro = damp(ro, 0, 4, dt); yaw = wrap(yaw + wrap(arc.h - yaw) * (1 - Math.exp(-3 * dt)));
      let k = stT < arc.Tw ? pt * smooth(stT / arc.Tw * 2.2) : pt * mix(1, .3, smooth(air * 1.4)); if (air > .55) k = mix(k, Math.max(slope(p.x, p.z), nose()), smooth((air - .55) / .45)); pi = damp(pi, k, 11, dt);
      if (stT < arc.Tw - .06) { clip = "swim"; rate = clamp(.8 + stT * 2, .8, 2.4); } else { clip = "jump"; cut = 9; rate = 0; if (!a.jump) { a.jump = true; a.act.jump.reset(); } a.act.jump.time = mix(.44, .86, smooth(air)); }
      const noseY = p.y + Math.sin(pi) * .5 * R_; if (arc.wet && noseY > WL) { arc.wet = false; fin = .5; } fin -= dt; if (!arc.wet && fin > 0) { spray(p.x, p.z, 5, 1.5, arc.s * .8, arc.c * .8); api.splash && api.splash(p.x, .10 * dt * 30); }
      if (target && alive(target)) { look = nape(target).clone(); if (air > .15) jawTo = 1; }
      if (stT >= end) { set("beach"); v = arc.vx; a.act.belly_slide.reset(); a.jump = false; for (const f of [-.1, .15]) api.puff && api.puff(p.x + arc.s * f, gh(p.x, p.z), p.z + arc.c * f, 9, .22); if (gh(p.x, p.z) < WL + .03) { spray(p.x, p.z, 26, 1.1); api.splash && api.splash(p.x, .22); } }
    } else if (state === "beach") {   // on the sand: slides out, grabs or misses
      v = damp(v, 0, 6.5, dt); const x = p.x + arc.s * v * dt, z = p.z + arc.c * v * dt; if (room(x, gh(x, z) + BELLY, z, yaw, pi, 0, true) > -.02) { p.x = x; p.z = z; } else v = 0; p.y = damp(p.y, gh(p.x, p.z) + BELLY, 14, dt); ro = damp(ro, lean(1), 6, dt); pi = damp(pi, Math.max(slope(p.x, p.z), nose()), 9, dt); clip = "belly_slide"; rate = .8; cut = 7;
      if (!food && target && alive(target)) { look = nape(target).clone(); jawTo = stT < .55 ? 1 : 0; const d = look.distanceTo(mouth); stats.best = d; if (d > .09 && stT < .78) { const k = Math.min(.70 * dt, d) / d, X = p.x + (look.x - mouth.x) * k, Z = p.z + (look.z - mouth.z) * k; if (room(X, gh(X, Z) + BELLY, Z, yaw, pi, 0, true) > -.03 && sweep(X, Z, yaw, .04).m > -.04) { p.x = X; p.z = Z; } } if (d < .25 && stT > .04) { food = target; catchT = 0; food.from = look.clone(); api.seize(food); stats.hunts++; jawTo = .35; } }
      if (stT > (food ? 1 : 1.3)) { if (hauled) { hauled = false; sub = 0; far = 0; act = "idle"; shoreRain = rain > .1; shoreT = shoreRain ? rnd(45, 110) : rnd(14, 26); haulT = shoreRain ? rnd(25, 60) : rnd(240, 480); a.act.jump_getup.reset(); stats.ashore = (stats.ashore || 0) + 1; set("ashore"); return finish(dt, clip, rate, cut); }
        if (!food) { stats.misses++; cool = rnd(6, 12); } target = null; goBack(false); }
    } else if (state === "turn") {   // gets on its feet and steps round until it faces the water
      if (ret.up < 1) { ret.g += dt; clip = "jump_getup"; rate = .9; cut = 3; ret.up = ret.g > 2.1 ? 1 : Math.min(.999, smooth((ret.g - .4) / 1.7)); v = 0; bend = damp(bend, 0, 3, dt); }
      else { ret.t += dt * (1 - .35 * load); const u = smooth(ret.t / ret.T); yaw = wrap(ret.yaw + ret.turn * u); p.x = ret.x - ret.bx * u; p.z = ret.z - ret.bz * u; clip = ret.dir > 0 ? "turn_left" : "turn_right"; rate = 1 - .35 * load; cut = 4; bend = damp(bend, ret.dir * .55 * Math.sin(Math.PI * Math.min(1, ret.t / ret.T)), 3, dt); if (ret.t >= ret.T) { set("enter"); v = .05; av = yaw; avT = under = jam = stk = push = 0; stX = p.x; stZ = p.z; } }
      p.y = damp(p.y, foot() + mix(BELLY, STAND, ret.up), 8, dt); pi = damp(pi, slope(p.x, p.z) * mix(1, .35, ret.up), 4, dt); ro = damp(ro, lean(mix(1, .5, ret.up)), 4, dt);
    } else if (state === "enter") {   // walks in head first and lets the water carry it
      const g = gh(p.x, p.z), up = 1 - smooth((WL + .02 - g) / .34), w = smooth((WL - .25 - g) / .5); v = damp(v, mix(.5, 3.25 * S, up) * (1 - .42 * load * up), 2.2, dt); { const at_ = (x, z, a) => room(x, Math.max(gh(x, z) + mix(BELLY + .03, STAND, up), mix(0, Math.max(gh(x, z) + .26, .98 + dW), w)), z, a, 0, 0, true), c0 = at_(p.x, p.z, yaw), hm = homeward() ?? Math.atan2(arc.x0 - p.x, arc.z0 - p.z); if ((avT -= dt) < 0) { avT = .2; let bs = -9; for (const o of [0, .3, -.3, .6, -.6, .95, -.95, 1.4, -1.4]) { const a = hm + o; let m = 9; for (const q of [.12, .26, .42]) m = Math.min(m, at_(p.x + Math.sin(a) * q, p.z + Math.cos(a) * q, a)); const sc = Math.min(m, .0) * 10 - Math.abs(o) * .9 - Math.abs(wrap(a - av)) * .12; if (sc > bs) { bs = sc; av = a; } } }
        const off = wrap(av - yaw), ny = wrap(yaw + clamp(off * 3, -.9, .9) * dt), sp = v * clamp(1.15 - Math.abs(off) * .9, .15, 1), X = p.x + Math.sin(yaw) * sp * dt, Z = p.z + Math.cos(yaw) * sp * dt, ok = (x, z, a) => { const r = at_(x, z, a); return r > -.035 || r >= c0 - 1e-5; }; if (ok(X, Z, ny)) { p.x = X; p.z = Z; yaw = ny; } else if (ok(X, Z, yaw)) { p.x = X; p.z = Z; } else if (ok(p.x, p.z, ny)) yaw = ny; else { stats.block = (stats.block || 0) + 1; v *= Math.exp(-6 * dt); jam += dt; if (stT > 8) { p.x = X; p.z = Z; yaw = ny; } } // turning left and right in front of a log is no progress either: after a second it slides past it towards open water
        if (Math.hypot(p.x - stX, p.z - stZ) > .05) { stX = p.x; stZ = p.z; stk = 0; } else stk += dt; if (stk > 1.1 && push <= 0) { push = 1.6; stk = 0; stats.pushed = (stats.pushed || 0) + 1; } if (push > 0) { push -= dt; let b = null, bd = 9; for (const q of spots) { const e = Math.hypot(q[0] - p.x, q[2] - p.z); if (e < bd) { bd = e; b = q; } } if (b && bd > .02) { const k = Math.min(1, .16 * dt / bd); p.x += (b[0] - p.x) * k; p.z += (b[2] - p.z) * k; } }
        stats.enterAt = [p.x, p.y, p.z, yaw, av, hm, w, stT].map(q => +q.toFixed(2)).join(); stats.inWood = Math.min(stats.inWood ?? 9, at_(p.x, p.z, yaw)); }
      p.y = damp(p.y, mix(Math.max(g, mix(g, foot(), up)) + mix(BELLY + .03, STAND, up), Math.max(g + .26, .98 + dW), w), mix(8, 2.5, w), dt);
      pi = damp(pi, Math.max(slope(p.x, p.z) * mix(1, .5, up) * (1 - w * .6), up > .5 ? -.35 : nose()) * (1 - .9 * w), 4, dt); wy = damp(wy, 0, 2, dt); ro = damp(ro, lean(.5) * up, 4, dt); bend = damp(bend, 0, 2, dt); if (up > .4) { clip = "walk"; rate = clamp(v / (3.25 * S), .35, 1.6); cut = 4; } else { clip = "swim"; rate = 1.1; cut = 3; }
      if (w >= 1) under += dt; if ((fin -= dt) < 0 && g < WL + .02 && w < 1) { fin = .14; spray(p.x - arc.s * .25, p.z - arc.c * .25, 6, .6); api.splash && api.splash(p.x, .035); }
      if (w >= 1 && (room(p.x, p.y, p.z, yaw, pi, bend) > -.004 || hc[homeOf(p.x, p.z, yaw).node] === 0 && room(p.x, p.y, p.z, yaw, 0, 0) > -.03 || under > 1.5) && p.y < TOP + .05 || w > .45 && jam > .5 && p.y < TOP + .05 || stT > 24 && (stats.late = (stats.late || 0) + 1)) { goal = null; meal = 0; if (food) food.sinks = 1; set(food ? "eat" : "swim"); }
    } else if (state === "breathe") {
      breathe(dt); clip = up_ === 0 || Math.abs(vyB) > .03 ? "swim" : "float"; rate = up_ === 0 ? .7 : .62 + 2.6 * Math.abs(vyB); cut = 1.6;
    } else if (state === "eat") {   // drowns it and eats it on the bottom
      eating(dt);
    } else if (state === "airsnatch") {   // vertical water-to-air breach snatch of flying prey overhead
      if (!airJ || (!food && (!alive(target) || stT > 12))) { airJ = null; target = null; goal = null; cool = rnd(4, 9); set("swim"); }
      else if (airJ.phase === 0) {
        const tx = clamp(target.x + Math.sin(target.yaw) * (target.sp || 0) * .35, -2.1, 2.1), tz = clamp(target.z + Math.cos(target.yaw) * (target.sp || 0) * .35, -2.65, -.28);
        const dh = Math.hypot(tx - p.x, tz - p.z); look = nape(target).clone();
        if (gh(tx, tz) > WL - .32 || target.y < WL + .02 || target.y > WL + 1.45) { airJ = null; target = null; goal = null; set("swim"); }
        else if (dh < .62 && p.y < WL - .22) {
          const G_ = 6.6, y0 = p.y, y1 = Math.max(gh(tx, tz) + .35, WL - .55), top = clamp(target.y + .06, WL + .42, WL + 1.35);
          const up = Math.sqrt(2 * G_ * Math.max(.25, top - y0)), T1 = (up + Math.sqrt(Math.max(.04, up * up + 2 * G_ * (y0 - y1)))) / G_;
          airJ = { phase: 1, t: 0, T: T1, x0: p.x, z0: p.z, x1: tx, z1: tz, y0, y1, up, G: G_, yaw: dh > .05 ? Math.atan2(tx - p.x, tz - p.z) : yaw, wet: true, caught: false };
          a.act.jump.reset(); stats.leaps++; spray(p.x, p.z, 20, 1.4); api.splash && api.splash(p.x, .14);
        } else { goal = { x: tx, y: Math.min(TOP, WL - .52), z: tz }; goalT = 2; planT = Math.min(planT, .1); swim(dt, .65, TOP); rate = 1.25; }
      } else {
        airJ.t += dt; const u = Math.min(1, airJ.t / airJ.T), q = Math.min(airJ.t, airJ.T);
        p.x = mix(airJ.x0, airJ.x1, u); p.z = mix(airJ.z0, airJ.z1, u); p.y = airJ.y0 + airJ.up * q - airJ.G * q * q / 2;
        yaw = wrap(yaw + wrap(airJ.yaw - yaw) * Math.min(1, 6 * dt));
        const vyNow = airJ.up - airJ.G * q, vhNow = Math.max(.45, Math.hypot(airJ.x1 - airJ.x0, airJ.z1 - airJ.z0) / airJ.T);
        pi = damp(pi, clamp(Math.atan2(vyNow, vhNow), -.95, 1.08), 11, dt); ro = damp(ro, 0, 5, dt); bend = damp(bend, 0, 5, dt);
        clip = "jump"; rate = 0; cut = 9; a.act.jump.time = mix(.40, .92, smooth(u));
        if (airJ.wet && p.y > WL - .1) { airJ.wet = false; spray(p.x, p.z, 18, 1.45); api.splash && api.splash(p.x, .16); }
        if (!airJ.caught && target && alive(target)) { look = nape(target).clone(); jawTo = u > .18 && u < .72 ? 1 : 0; if (u > .18 && u < .75 && look.distanceTo(mouth) < .50) { airJ.caught = true; food = target; catchT = 0; food.from = look.clone(); api.seize(food); stats.hunts++; stats.airSnatches = (stats.airSnatches || 0) + 1; jawTo = .25; } }
        if (u >= 1) { spray(p.x, p.z, 22, 1.1); api.splash && api.splash(p.x, .18); p.y = Math.min(p.y, TOP); airJ = null; target = null; goal = null; meal = 0; if (food) { food.sinks = 1; set("eat"); } else { stats.misses++; cool = rnd(5, 10); set("swim"); } }
      }
    } else if (state === "fish") {   // a quick snap at a small fish
      if (!prey || prey.held || stT > 9 || !api.fish().includes(prey) || starving() && near && cool < 0) { prey = null; goal = null; fcool = starving() ? rnd(1, 3) : rnd(25, 50); set("swim"); }
      else { const d = Math.hypot(prey.x - mouth.x, prey.y - mouth.y, prey.z - mouth.z), e = Math.max(.01, Math.hypot(prey.x - p.x, prey.z - p.z)), k = Math.max(0, e - .3) / e; goal = { x: mix(p.x, prey.x, k), y: prey.y + .05, z: mix(p.z, prey.z, k) }; goalT = 3; planT = Math.min(planT, .1); swim(dt, d < .7 ? .62 : .36, TOP); rate = clamp(.7 + v, .7, 1.6); look = tmp2.set(prey.x, prey.y, prey.z).clone(); jawTo = d < .42 ? 1 : 0;
        if (d < .24 || d < .5 && stT > 1.8 || d < .8 && stT > 4) { for (const f of api.fish()) if (f.kind === "fish" && Math.hypot(f.x - prey.x, f.y - prey.y, f.z - prey.z) < .7) f.dart = rnd(1.5, 2.1); stats.snaps = (stats.snaps || 0) + 1; prey = null; goal = null; snapT = .3; fcool = !starving() ? rnd(40, 80) : api.prey().length && ++snaps % 3 === 0 ? 45 : rnd(2.5, 5); set("swim"); } }   // the fish are always just too quick
    }
    finish(dt, clip, rate, cut); }
  let fwd = 0, pr = 0, pl = 0; function finish(dt, clip, rate, cut) {
    // backwards through the water: the strokes of swimming, played the other way round and as fast as it goes
    fwd = damp(fwd, ((p.x - prev.x) * Math.sin(yaw) + (p.z - prev.z) * Math.cos(yaw)) / dt, 5, dt); if ((clip === "swim" || clip === "float") && fwd < -.025 && p.y < WL) { clip = "swim"; rate = -clamp(.35 + Math.abs(fwd) * 3.2, .4, 1.3); cut = 2.5; stats.backT = (stats.backT || 0) + dt; }
    pr = damp(pr, clamp((pi - pl) / dt, -1.2, 1.2), 3, dt); pl = pi;
    load = damp(load, food && !food.kind && !(food.sinks > 1) && !food.f && (state !== "eat" || food.sinks) ? .55 + .45 * (food.k || .8) : 0, 3, dt);
    if (food && !food.kind && state !== "eat") jawTo = .22;   // teeth closed on the neck, as far as the neck lets them
    if (state !== "eat") bulge.value.w = damp(bulge.value.w, 0, 5, dt);
    if (state !== "eat") a.gulp = damp(a.gulp || 0, 0, 4, dt);
    // fins cutting the surface
    if (state === "swim" && p.y > WL - .33 && (fin -= dt) < 0) { fin = rnd(.12, .3); spray(p.x - Math.sin(yaw) * .12, p.z - Math.cos(yaw) * .12, 2, .28); api.splash && api.splash(p.x, .012); }
    if (state !== "leap") a.jump = false;
    play(clip, rate, dt, cut); pose(dt); catchT += dt;
    if (food && !food.kind && !(food.sinks > 1)) { api.drag(food, tmp2.copy(food.from).lerp(mouth, smooth(catchT / .3)), yaw, 2.0, dt, true, a.by.NK05.getWorldQuaternion(jq)); }
    if (food === null && prey && !prey.held && state !== "fish") prey = null; dropStep(dt); me.state = state; vel.copy(p).sub(prev).divideScalar(dt); }
  let stk = 0, push = 0, stX = 0, stZ = 0; const jq = new T.Quaternion, side = (x, z, r) => { const c = Math.cos(yaw) * r, s = -Math.sin(yaw) * r; return [gh(x + c, z + s), gh(x - c, z - s)]; }, lean = k => { const [l, r] = side(p.x, p.z, .3 * R_); return clamp(Math.atan2(l - r, .6 * R_), -.45, .45) * k; }, foot = () => { const [l, r] = side(p.x, p.z, .13 * R_); return Math.max(gh(p.x, p.z), Math.max(l, r) - .05 * R_); };
  function nose() { let m = -1; for (const f of [.3 * R_, .42 * R_, .54 * R_]) m = Math.max(m, Math.atan2(gh(p.x + Math.sin(yaw) * f, p.z + Math.cos(yaw) * f) + .14 * R_ - p.y, f)); return Math.min(m, .75); }   // the least it must lift its front to keep the head out of the sand
  function slope(x, z) { const s = Math.sin(yaw), c = Math.cos(yaw), q = Math.max(gh(x + s * .4 * R_, z + c * .4 * R_), WL - .5), w = Math.max(gh(x - s * .5 * R_, z - c * .5 * R_), WL - .55); return clamp(Math.atan2(q - w, .9 * R_), -.5, .5); }

  // ---- pose: clip around the hips, then neck and tail follow the curve, the head follows its target
  const pw = new T.Quaternion, UP = V(), LEFT = V(); function twist(b, x, r) { b.parent.getWorldQuaternion(pw); qi.copy(pw).invert(); q0.setFromAxisAngle(x, r); b.quaternion.premultiply(pw).premultiply(q0).premultiply(qi); b.updateMatrixWorld(true); }
  // on land a foot stands on the sand: it stays where it was put, and the leg bends to reach it
  const feet = ["L", "R"].map(s => { const n = "F" + s, b = a.by[n + "03"], sg = s === "L" ? 1 : -1; return { b, s, chain: [a.by[n + "02"], a.by[n + "01"], a.by[n + "00"]], pts: [[sg * .52, -.05, -.05], [sg * 1.16, -.03, 1.07], [sg * .13, -.02, .54]], w: [V(), V(), V()], ox: 0, oy: 0, oz: 0, ax: 0, az: 0, on: false, down: false }; });
  let upToothLocal = V(), loToothLocal = V(), openDirLocal = V().set(0, 1, 0);
  const _plJawAx = V().set(1, 0, 0), _plOpenDirW = V(), _plSideW = V();
  { let sk = null; root.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o.skeleton; }); for (const f of feet) { const im = sk.boneInverses[sk.bones.indexOf(f.b)]; f.p = f.pts.map(q => V().fromArray(q).applyMatrix4(im)); }
    // Exact closed-mouth front canine tooth point on NK05 (upper skull) & HD00 (lower jaw, hinge z=4.73..tip z=5.66 -> front fang station z=5.58!)
    upToothLocal.set(0, 2.86, 5.58).applyMatrix4(sk.boneInverses[sk.bones.indexOf(a.by.NK05)]);
    loToothLocal.set(0, 2.86, 5.58).applyMatrix4(sk.boneInverses[sk.bones.indexOf(a.by.HD00)]);
    root.updateMatrixWorld(true);
    const pU0 = upToothLocal.clone().applyMatrix4(a.by.NK05.matrixWorld);
    const qS0 = a.by.HD00.quaternion.clone();
    // Empirical GLB track axis on Plesioth HD00: local -X (-1) opens the lower jaw!
    a.by.HD00.quaternion.copy(qS0).multiply(q0.setFromAxisAngle(_plJawAx, -.45));
    root.updateMatrixWorld(true);
    const pL0 = loToothLocal.clone().applyMatrix4(a.by.HD00.matrixWorld);
    const invUp3 = new T.Matrix3().setFromMatrix4(a.by.NK05.matrixWorld).invert();
    openDirLocal.copy(pU0).sub(pL0).normalize().applyMatrix3(invUp3).normalize();
    a.by.HD00.quaternion.copy(qS0); root.updateMatrixWorld(true);
  }
  const LAND = ["ashore", "turn", "enter"], fs = V(), f0 = V(), f1 = V(), fq = new T.Quaternion, fa = new T.Quaternion, legB = feet.flatMap(f => [...f.chain, f.b]), legQ = legB.map(b => b.quaternion.clone()); let bent = false, landK = 0;
  const sole = f => { let lo = 9, k = 0; f.w.forEach((w, i) => { w.copy(f.p[i]).applyMatrix4(f.b.matrixWorld); const h = w.y - gh(w.x, w.z); if (h < lo) { lo = h; k = i; } }); fs.set(0, 0, 0); for (const w of f.w) fs.addScaledVector(w, 1 / 3); return lo; };
  function plant(dt) {
    const want = LAND.includes(state) && !(state === "turn" && ret.up < .5) && !(state === "ashore" && sub === 2) ? 1 : 0; landK = damp(landK, want, 6, dt); if (landK < .02) { for (const f of feet) f.on = f.down = false; return; }
    legB.forEach((b, i) => legQ[i].copy(b.quaternion)); bent = true; const S0 = p.y - STAND;
    for (const f of feet) {
      const lo = sole(f); let base = 9; for (const w of f.w) base = Math.min(base, w.y - S0); const down = base < (f.on ? .040 * R_ : .026 * R_); if (down && !f.on) { f.ax = fs.x + f.ox; f.az = fs.z + f.oz; } f.on = down; let tx = 0, tz = 0;
      if (down) { tx = f.ax - fs.x; tz = f.az - fs.z; const m = Math.hypot(tx, tz), lim = .09 * R_; if (m > lim) { tx *= lim / m; tz *= lim / m; f.ax = fs.x + tx; f.az = fs.z + tz; } f.ox = damp(f.ox, tx, 25, dt); f.oz = damp(f.oz, tz, 25, dt); } else { f.ox = damp(f.ox, 0, 8, dt); f.oz = damp(f.oz, 0, 8, dt); }
      let hi = -9; for (const w of f.w) hi = Math.max(hi, gh(w.x + f.ox, w.z + f.oz) - w.y); const ty = clamp(down ? hi + .002 : Math.max(0, hi + .004), -.14 * R_, .30 * R_); f.oy = damp(f.oy, ty, ty > f.oy ? 40 : 14, dt);
      f0.setFromMatrixPosition(f.b.matrixWorld); f.b.getWorldQuaternion(fa); const gx = f0.x + f.ox * landK, gy = f0.y + f.oy * landK, gz = f0.z + f.oz * landK;
      for (let it = 0; it < 18; it++) { f1.setFromMatrixPosition(f.b.matrixWorld); if (Math.hypot(f1.x - gx, f1.y - gy, f1.z - gz) < .002) break; for (const b of f.chain) { f1.setFromMatrixPosition(b.matrixWorld); e1.setFromMatrixPosition(f.b.matrixWorld).sub(f1).normalize(); e2.set(gx, gy, gz).sub(f1).normalize(); fq.setFromUnitVectors(e1, e2); b.parent.getWorldQuaternion(pw); qi.copy(pw).invert(); b.quaternion.premultiply(pw).premultiply(fq).premultiply(qi); b.updateMatrixWorld(true); } }
      f.b.parent.getWorldQuaternion(pw); f.b.quaternion.copy(pw.invert().multiply(fa)); f.b.updateMatrixWorld(true);   // the sole keeps the angle it had
      const end = sole(f); f.gap = end; if (down && landK > .6 && end < (stats.sunk ?? 9)) { stats.sunk = end; stats.sunkAt = [state, a.clip, stT.toFixed(2), f.s, f.oy.toFixed(3), ty.toFixed(3), (sole(f), f1.setFromMatrixPosition(f.b.matrixWorld), f1.y - gy).toFixed(3)].join(' '); } if (down && landK > .6) stats.float = Math.max(stats.float ?? -9, end);
      if (down && !f.down) { if (fs.y > WL) { api.stamp && api.stamp(fs.x, fs.z, .026, .5); api.puff && api.puff(fs.x, gh(fs.x, fs.z), fs.z, 3, .09); } else if (state !== "ashore") api.splash && api.splash(fs.x, .02); } f.down = down;
    }
  }
  // between two movements the head may not flip round in one frame, and with something heavy in its mouth it swings slower
  const calmB = ["NK00_root_1", "NK01", "NK02", "HD00"].map(n => ({ b: a.by[n], q: null })); function steady(dt) { const lim = mix(state === "leap" || state === "beach" || state === "fish" ? 14 : 6.5, 1.1, clamp(load * 1.6, 0, 1)) * dt; for (const o of calmB) { if (!o.q) { o.q = o.b.quaternion.clone(); continue; } const an = o.q.angleTo(o.b.quaternion); if (an > lim) o.q.slerp(o.b.quaternion, lim / an); else o.q.copy(o.b.quaternion); o.b.quaternion.copy(o.q); } }
  const hip = V(), e1 = V(), e2 = V(), hd00BaseQ = a.by.HD00.quaternion.clone(); let tailUp = 0, hv = 0, hd = V(), hl = V().set(0, 0, 1), jawBent = false;
  function pose(dt) {
    if (bent) { legB.forEach((b, i) => b.quaternion.copy(legQ[i])); bent = false; } if (jawBent) { a.by.HD00.quaternion.copy(hd00BaseQ); jawBent = false; } a.mx.update(dt); steady(dt); root.position.copy(p); root.rotation.set(-pi, yaw, ro); a.body.position.set(0, 0, 0); root.updateMatrixWorld(true); a.by.BD00.getWorldPosition(hip); root.worldToLocal(hip); a.body.position.copy(hip).negate(); root.updateMatrixWorld(true);
    UP.set(0, 1, 0).applyQuaternion(root.quaternion); LEFT.set(1, 0, 0).applyQuaternion(root.quaternion); const w = Math.sin(time * 1.1) * .02;
    twist(a.by.NK00_root_1, UP, bend * .16 + w); twist(a.by.NK01, UP, bend * .16); twist(a.by.NK02, UP, bend * .12); twist(a.by.TL00_root_2, UP, -bend * .2); twist(a.by.TL01, UP, -bend * .24); twist(a.by.TL02, UP, -bend * .24);
    if (p.y < WL + .05 && Math.abs(pr) > .002) { const k = clamp(pr, -.7, .7); twist(a.by.NK00_root_1, LEFT, -k * .22); twist(a.by.NK01, LEFT, -k * .18); twist(a.by.TL00_root_2, LEFT, k * .26); twist(a.by.TL01, LEFT, k * .30); twist(a.by.TL02, LEFT, k * .30); }   // going up or down: the neck leads, the tail comes after
    if (load > .01) { const tug = load * (1 + .16 * Math.sin(time * 5.2) * Math.min(1, v * 6)); const land = state === "turn" && ret.up >= 1 || state === "enter" && gh(p.x, p.z) > WL - .12; a.by.HD01.getWorldPosition(e1); pull = clamp(pull + (land ? clamp((lastM - gh(e1.x, e1.z) - .15 * R_) * 9, -1.2, 1.2) : -.8) * dt, 0, 1.1); twist(a.by.NK00_root_1, LEFT, .10 * tug + pull * .45); twist(a.by.NK01, LEFT, pull * .3); twist(a.by.NK02, LEFT, .12 * tug + pull * .25); } else pull = 0;
    { let need = -9; if (["leap", "beach", "turn", "ashore", "enter"].includes(state) && gh(p.x, p.z) > WL - .3) { a.by.TL02.getWorldPosition(e1); a.by.TL03.getWorldPosition(e2); for (const k of [0, 1, 1.9]) need = Math.max(need, gh(mix(e1.x, e2.x, k), mix(e1.z, e2.z, k)) + .045 * R_ - mix(e1.y, e2.y, k)); } tailUp = clamp(tailUp + clamp(need * 14, -.9, 2.6) * dt, 0, 1.1); if (tailUp > .002) { twist(a.by.TL00_root_2, LEFT, tailUp * .40); twist(a.by.TL01, LEFT, tailUp * .38); twist(a.by.TL02, LEFT, tailUp * .34); } }
    const g = a.gulp || 0; if (g > .01) { twist(a.by.NK00_root_1, LEFT, -.22 * g); twist(a.by.NK02, LEFT, -.18 * g); }
    // turn the head towards what it is after, never further than a neck allows
    if (look) { root.worldToLocal(tmp.copy(look)); tmp.z = Math.max(tmp.z - .2 * R_, .35 * Math.hypot(tmp.x, tmp.y), .05); tmp.normalize(); if (aim < .01) hl.copy(tmp); else hl.lerp(tmp, 1 - Math.exp(-(state === "leap" || state === "beach" ? 9 : 2) * dt)); } hd.copy(hl).normalize().multiplyScalar(look ? Math.max(.4, look.distanceTo(root.position) - .2 * R_) : 1); hd.z += .2 * R_; root.localToWorld(hd); aim = damp(aim, look ? (state === "leap" || state === "beach" ? 1 : state === "fish" || state === "rise" ? .85 : .55) : 0, look && state !== "stalk" && state !== "ready" ? (state === "fish" || state === "rise" ? 2.5 : 6) : 1.8, dt);
    if (aim > .01) for (const [n, m] of [["NK00_root_1", .4], ["NK01", .45], ["NK02", .5], ["NK00_root_1", .3], ["NK02", .4]]) { const b = a.by[n]; b.getWorldPosition(e1); a.by.HD01.getWorldPosition(e2).sub(e1).normalize(); tmp.copy(hd).sub(e1).normalize(); let r = e2.angleTo(tmp); if (r < .004) continue; e2.cross(tmp); if (e2.lengthSq() < 1e-8) continue; e2.normalize(); r = Math.min(r * m, .3) * aim; twist(b, e2, r); }
    hd00BaseQ.copy(a.by.HD00.quaternion);
    jawBent = true;
    const holdingPrey = !!(food && !food.kind && !(food.sinks > 1));
    const bitingBottom = !!(state === "eat" && food && !food.kind && food.sinks === 3 && bu >= .40 && bu < .66);
    if (holdingPrey || bitingBottom) {
      const rFood = clamp(api.gripRadius ? api.gripRadius(food) : (food.h || .25) * .22, .010, .24);
      const foodDiam = 2 * rFood;
      const crunchK = (food.SP && food.SP.tinyMeal && state === "eat") ? (meal < .38 ? .94 : meal < .60 ? .56 : meal < .90 ? .82 : .48) : (bitingBottom ? clamp(.58 * (1 - (food.f || 0) * .35), .28, .58) : .86);
      const wantGap = clamp(foodDiam * crunchK, .014, .28);
      const qJawSave = a.by.HD00.quaternion.clone();
      _plOpenDirW.copy(openDirLocal).transformDirection(a.by.NK05.matrixWorld).normalize();
      e1.copy(upToothLocal).applyMatrix4(a.by.NK05.matrixWorld);
      const signedGapAt = ang => {
        a.by.HD00.quaternion.copy(qJawSave).multiply(q0.setFromAxisAngle(_plJawAx, -ang));
        a.by.HD00.updateMatrixWorld(true);
        e2.copy(loToothLocal).applyMatrix4(a.by.HD00.matrixWorld);
        return (e1.x - e2.x) * _plOpenDirW.x + (e1.y - e2.y) * _plOpenDirW.y + (e1.z - e2.z) * _plOpenDirW.z;
      };
      const curG = signedGapAt(0);
      if (bitingBottom && curG >= wantGap) {
        a.by.HD00.quaternion.copy(qJawSave);
        jaw = damp(jaw, jawTo, 9, dt); if (jaw > .01) { a.by.HD00.quaternion.multiply(q0.setFromAxisAngle(_plJawAx, -jaw * .55)); a.by.HD00.updateMatrixWorld(true); }
      } else {
        let loA = bitingBottom ? 0 : -.95, hiA = 1.45;
        let gLo = signedGapAt(loA), gHi = signedGapAt(hiA);
        let bestA;
        if (wantGap <= gLo) bestA = loA;
        else if (wantGap >= gHi) bestA = hiA;
        else {
          bestA = loA + (wantGap - gLo) / Math.max(1e-4, gHi - gLo) * (hiA - loA);
          for (let it = 0; it < 7; it++) {
            const gMid = signedGapAt(bestA);
            if (Math.abs(gMid - wantGap) < .0004) break;
            if (gMid < wantGap) { loA = bestA; gLo = gMid; } else { hiA = bestA; gHi = gMid; }
            bestA = .5 * (loA + hiA);
          }
        }
        signedGapAt(bitingBottom ? Math.max(0, bestA) : bestA);
        const fg = e1.distanceTo(e2);
        if (holdingPrey) {
          _plSideW.set(1, 0, 0).transformDirection(a.by.NK05.matrixWorld).normalize();
          food.jawGrip = { mode: "jaw", upPos: e1.clone(), loPos: e2.clone(), sideDir: _plSideW.clone(), gap: fg };
          me.gripMetrics = { mode: "jaw", foodDiam: +foodDiam.toFixed(4), wantGap: +wantGap.toFixed(4), actualGap: +fg.toFixed(4), ratio: +(fg / Math.max(1e-4, foodDiam)).toFixed(3) };
        }
      }
    } else {
      me.gripMetrics = null;
      jaw = damp(jaw, jawTo, 9, dt); if (jaw > .01) { a.by.HD00.quaternion.multiply(q0.setFromAxisAngle(_plJawAx, -jaw * .55)); a.by.HD00.updateMatrixWorld(true); }
    }
    plant(dt);
    e1.copy(upToothLocal).applyMatrix4(a.by.NK05.matrixWorld);
    e2.copy(loToothLocal).applyMatrix4(a.by.HD00.matrixWorld);
    mouth.copy(e1).add(e2).multiplyScalar(.5); lastM = mouth.y; ax.set(0, 0, 1).applyQuaternion(root.quaternion); c.copy(p).addScaledVector(ax, -.12 * R_);
  }
  play("float", .6, 10); wander(); pose(.01); return me;
}
window.Plesioth = { make };
})();
