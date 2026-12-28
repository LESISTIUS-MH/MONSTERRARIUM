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
    // layers of light: the game adds them to the picture (black = nothing), with a colour that swells and fades: [lowest, highest, seconds]
    const L = o.glows && o.glows[m.name]; if (L) { M.userData.light = L; M.color.setRGB(0, 0, 0); M.emissiveMap = map; M.emissive.setRGB(0, 0, 0); M.normalMap = null; M.roughness = 1; M.blending = T.CustomBlending; M.blendSrc = T.OneFactor; M.blendDst = T.OneMinusSrcAlphaFactor; M.transparent = true; M.depthWrite = false; M.alphaTest = 0; M.polygonOffset = true; M.polygonOffsetFactor = M.polygonOffsetUnits = -2;
      // the brighter it glows, the less of the skin below shows through; black stays invisible
      M.userData.key = "light" + (L[3] ?? ""); M.customProgramCacheKey = () => M.userData.key; M.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n{float q=max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b));gl_FragColor=vec4(gl_FragColor.rgb*smoothstep(.02,.12,q)," + (L[3] ?? .85) + "*q*smoothstep(.02,.12,q));}"); }; }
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
    for (const [q, m] of geos) { const s = new T.SkinnedMesh(q, m); s.bind(sk, new T.Matrix4); s.frustumCulled = false; s.castShadow = s.receiveShadow = !m.userData.light; if (m.userData.light) { s.visible = false; s.renderOrder = 2; } body.add(s); }
    const lights = body.children.filter(s => s.isSkinnedMesh && s.material.userData.light), part = n => body.children.find(s => s.isSkinnedMesh && s.material.name === n), lid = part("lid"), ball = part("eye"), shut = v => { if (lid) { lid.visible = v; ball.visible = !v; } }; shut(false);
    const soft = body.children.filter(s => s.isSkinnedMesh && s.geometry.morphAttributes.position);
    /** 0 calm (back fur flat, tail spikes away) .. 1 angry (both up, eyes glow red: em092_eyeglow) */
    const rage = v => { for (const s of soft) { s.morphTargetInfluences[0] = 1 - v; if (s.geometry.userData.hide) s.visible = v > .03; } glow.value = 1.5 * v; for (const s of lights) { const [lo, hi, sec] = s.material.userData.light, u = .5 - .5 * Math.cos(performance.now() / 1000 / sec * 2 * Math.PI), f = v * (o.lit || 1); s.visible = v > .01; s.material.emissive.setRGB(mix(lo[0], hi[0], u), mix(lo[1], hi[1], u), mix(lo[2], hi[2], u), T.SRGBColorSpace).multiplyScalar(f); } if (eye) { eye.emissive.setRGB(1, .013, .013); eye.emissiveIntensity = 2.2 * v; } };
    const mx = new T.AnimationMixer(body), act = {}; for (const n in clips) { act[n] = mx.clipAction(clips[n]); act[n].setEffectiveWeight(0); act[n].play(); }
    // the long blades of the wings: the clips let them stick up; calm they lie back along the body, in anger they stay as in the clip
    const blades = Object.entries(o.blades || {}).map(([n, tip]) => { const b = by[n], k = bones.indexOf(b); return { b, tip: new T.Vector3().fromArray(tip).applyMatrix4(sk.boneInverses[k]), raw: b.quaternion.clone(), put: new T.Quaternion(9, 9, 9, 9) }; }), v1 = new T.Vector3, v2 = new T.Vector3, ax = new T.Vector3, q1 = new T.Quaternion, q2 = new T.Quaternion;
    const fold = calm => { if (!blades.length) return; g.updateMatrixWorld(true); for (const f of blades) { const b = f.b; if (!b.quaternion.equals(f.put)) f.raw.copy(b.quaternion); b.quaternion.copy(f.raw); b.updateMatrixWorld(true); v1.setFromMatrixPosition(b.matrixWorld); v2.copy(f.tip).applyMatrix4(b.matrixWorld).sub(v1).normalize(); const e = Math.asin(clamp(v2.y, -1, 1)), over = (e - .2) * calm; if (over > 0) { ax.set(-v2.z, 0, v2.x).normalize(); q1.setFromAxisAngle(ax, -over); b.parent.getWorldQuaternion(q2); b.quaternion.premultiply(q2).premultiply(q1).premultiply(q2.invert()); b.updateMatrixWorld(true); } f.put.copy(b.quaternion); } };
    return { g, body, by, bones, sk, mx, act, rage, fold, shut, w: {} };
  } };
}

// used only when the fly brain files are missing: the same outputs from a few plain rules
class SmallMind {
  constructor() { this.energy = rnd(.4, .7); this.water = rnd(.5, .8); this.tired = rnd(0, .3); this.asleep = false; this.n = 0; this.out = { forward: 0, turn: 0, flee: 0, eat: 0, drink: 0, rest: 0, chase: 0, jump: 0, stop: 0 }; }
  get hunger() { return 1 - this.energy; } get thirst() { return 1 - this.water; }
  step(dt, s) {
    const o = this.out, prey = Math.max(s.preyL, s.preyR), q = Math.sqrt(dt); this.n += -this.n * dt / 3 + .5 * q * rnd(-1, 1) * 1.7;
    o.eat = s.food ? 1 : 0; o.drink = s.water && this.thirst > .04 ? 1 : 0; o.chase = this.asleep ? 0 : clamp(prey * (.35 + this.hunger * 1.4), 0, 1); o.jump = o.chase > .45 && prey > .55 ? 1 : 0;
    this.energy = clamp(this.energy - dt / 800 + o.eat * dt / 24, 0, 1); this.water = clamp(this.water - dt / 700 + o.drink * dt / 16, 0, 1); this.tired = clamp(this.tired + (this.asleep ? -dt / 60 : dt / 540), 0, 1);
    if (this.asleep ? this.tired < .04 || s.touch > .4 || s.light > .6 && this.tired < .5 : s.light < .4 && this.tired > .4 || this.tired > .92) this.asleep = !this.asleep;
    o.rest = this.asleep ? 1 : 0; o.forward = this.asleep ? 0 : clamp(.3 + .4 * this.n, 0, 1); o.turn = clamp(this.n + (s.preyR - s.preyL), -1, 1); return o;
  }
}

const NA = 16;
/** per monster. k: metres per raw unit; body: [x, z, highest step, may be over deep water]; stance: feet for the tilt; pace: metres per second forward, sideways, back and turning (radians) */
/* swim (only for monsters that swim): { from: depth in metres where its feet leave the ground, clear: hip above the bottom, top: hip under the surface, air: seconds under water, idle: how far the hanging pose is laid flat }.
   Then every body point may be over deep water, pace has swim and dash, and the clips swim, swim_fast, swim_idle, swim_bite, swim_look and swim_flinch are used. */
const WHO = {
  nargacuga: { k: .0798, len: 1.30, night: true, wade: .10, head: "NK05", hang: [["AL05"], ["AR05"]], limbs: [["FL"], ["FR"], ["AL", "AL05", "AL06", "AL08"], ["AR", "AR05", "AR06", "AR08"]],
    body: [[0, 0, .12], [3, 1.6, .12], [-3, 1.6, .12], [2, -3, .12], [-2, -3, .12], [0, 5, .32, 1], [0, 6.8, .32, 1], [0, -7, .30, 1], [0, -10, .34, 1]], hard: .20, stance: [3, 1.6, 2, -3], spring: .48,
    pace: { calm: { f: .202, s: .06, b: .07, w: 1.24 }, stalk: { f: .202, s: .05, b: .06, w: 1.24 }, fast: { f: .884, s: .15, b: .12, w: 1.6 }, drag: { f: .123, s: .05, b: .06, w: .45 } },
    glass: { stand: ["idle", "walk", "run", "ready", "turn_left", "turn_right"], lie: ["sleep_start", "sleep", "sleep_end"] },
    rouse: 2, back: 30, bored: 10, // it would rather walk a long way round than step back, and does not stand about for long at night
    /* the lamp light of the night is yellow and would make the black fur look brown: at night the skin takes less of the red and more of the blue */
    looks: (T, { mats, api }) => { const u = { value: new T.Color(1, 1, 1) }; for (const m of mats) { const was = m.onBeforeCompile, key = "moon" + (m.userData.key || m.name); m.userData.key = key; m.customProgramCacheKey = () => key; m.onBeforeCompile = function (h, r) { was.call(m, h, r); h.uniforms.uMoon = u; h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uMoon;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb*=uMoon;"); }; } return { step() { const k = ease((.60 - (api.light ? api.light() : 1)) / .18); u.value.setRGB(mix(1, .70, k), mix(1, .95, k), mix(1, 1.85, k)); } }; } },
};

async function make(T, api, who) {
  const W = WHO[who], K = W.k, LEN = W.len, PACE = W.pace, SZ = LEN / 1.3, JS = clamp(SZ, .75, 1.2), BW = clamp(.22 * SZ, .16, .28), CW = clamp(.24 * SZ, .18, .32);
  const B = window.BEASTS[who], C = B.meta.clips, GX = api.GX, GY = api.GY, N = GX * GY, cell = api.cell, gh = api.gh, P = api.pool, V = () => new T.Vector3;
  const M = await model(T, B.glb, { nrms: Object.fromEntries(Object.entries(B.nrms).filter(q => q[1])), rough: .62, bright: api.bright || 1.25, cut: .4, calm: B.calm, blades: B.meta.blades, glow: B.meta.glow, glows: B.meta.glows, lit: W.lit }), D = M.build(K), by = D.by, mats = [...new Set(M.geos.map(g => g[1]))].filter(m => !m.userData.light);
  D.g.rotation.order = "YXZ"; api.scene.add(D.g);
  // what is under the pool water takes the colour of the water, more with depth
  const wet = { value: new T.Vector4(-9, 0, 0, 0) }; if (P) for (const m of mats) { const was = m.onBeforeCompile; m.onBeforeCompile = h => { was.call(m, h); h.uniforms.uWet = wet; h.vertexShader = h.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <project_vertex>", "#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;"); h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;uniform vec4 uWet;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif(vWp.y<uWet.x&&vWp.x>uWet.y&&vWp.x<uWet.z&&vWp.z>uWet.w){float q=uWet.x-vWp.y;gl_FragColor.rgb=mix(gl_FragColor.rgb*vec3(" + (W.tint || [.80, .78, .55]) + "),vec3(" + (W.murk || [.20, .15, .055]) + "),1.-exp(-(" + (W.haze || [.35, 3.2]).map(v => v.toFixed(3)).join("+q*") + ")));}"); }; }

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
  span("stand", W.glass && W.glass.stand || ["idle", "walk", "ready", "turn_left", "turn_right"]); span("lie", W.glass && W.glass.lie || ["sleep_start", "sleep", "sleep_end"]); span("hit", W.smash ? W.smash.map(q => q.n) : ["bite"], true); span("eat", ["eat", "ready"], true);

  // ---- where it fits. Low stones can be stepped on, rock and trunks cannot
  const high = new Float32Array(N).fill(-1), seen = new Uint16Array(N), depth = api.depthUrl;
  if (depth) { const im = await img(depth), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(im, 0, 0); const p = q.getImageData(0, 0, c.width, c.height).data;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const k = (j * c.width + i) * 4, d = 7 + 20 * (p[k] * 256 + p[k + 1]) / 65535; if (d > 10.55 || d < 7.62) continue; const x = ((i + .5) / c.width * 2 - 1) * 2.5 * d / 7.6, y = 2 + (1 - (j + .5) / c.height * 2) * 2 * d / 7.6, e = cell(x, 7.6 - d); if (e < 0) continue; seen[e]++; high[e] = Math.max(high[e], y - gh(x, 7.6 - d)); } }
  // ---- the exact top of every stone, root and bone (live/surface_<tank>.js, made by build/surface.py): 2.5 cm apart, 99 = no room to stand there
  const TOP = window.SURF_NOW ? Float32Array.from(atob(SURF_NOW), q => { const v = q.charCodeAt(0); return v === 255 ? 99 : v * .004; }) : null, TX = 200, TY = 120;
  const rock = (x, z) => { const u = clamp((x + 2.5) / 5 * TX - .5, 0, TX - 1.001), v = clamp(-z / 3 * TY - .5, 0, TY - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j; let h = 0, w = 0; for (const [p, q, k] of [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]]) { const t = TOP[q * TX + p]; if (t < 9) { h += t * k; w += k; } } return w > .01 ? h / w : 0; };
  if (TOP) for (let c = 0; c < N; c++) { const i = c % GX * 2, j = (c / GX | 0) * 2; let m = 0; for (const k of [j * TX + i, j * TX + i + 1, (j + 1) * TX + i, (j + 1) * TX + i + 1]) m = Math.max(m, TOP[k]); high[c] = Math.min(9, m); }
  // how high it can step follows from its own legs: how high the top of its hind legs is while it stands
  const LEG = (() => { for (const c in D.act) { D.act[c].enabled = c === "idle"; D.act[c].setEffectiveWeight(c === "idle" ? 1 : 0); } D.act.idle.reset(); D.mx.update(0); D.g.updateMatrixWorld(true); let hi = -9; const v = V(), pt = []; for (const n in by) if (/^FL[0-9]/.test(n)) { pt.push(V().setFromMatrixPosition(by[n].matrixWorld)); hi = Math.max(hi, pt[pt.length - 1].y - D.g.position.y); } const top = pt.reduce((a, b) => b.y > a.y ? b : a, pt[0] || v); return clamp(Math.max(hi, .7 * Math.max(0, ...pt.map(p => p.distanceTo(top)))), .10, .8); })(), RISE = TOP ? W.climb || clamp(LEG * .55, .10, .32) : .12, KNOWN = c => TOP || seen[c] > 2;
  // how far its belly hangs above the ground while it stands (measured in the skin)
  const BELLY = (() => { const v = V(), q = D.sk.bones, m = []; for (const [G] of M.geos) { const P0 = G.attributes.position, I = G.attributes.skinIndex, X = G.attributes.skinWeight; for (let i = 0; i < P0.count; i += 3) { let e = 0; for (let r = 1; r < 4; r++) if (X.getComponent(i, r) > X.getComponent(i, e)) e = r; const n = I.getComponent(i, e); if (/^BD/.test(q[n].name)) m.push(v.fromBufferAttribute(P0, i).applyMatrix4(D.sk.boneInverses[n]).applyMatrix4(q[n].matrixWorld).y - D.g.position.y); } } m.sort((a, b) => a - b); return m.length ? clamp(m[m.length * .03 | 0], .01, .8) : LEG * .5; })();
  const tall = new Uint8Array(N), S = api.solid || [], Gc = new Float32Array(N), G0 = new Float32Array(N), iced = new Uint8Array(N); for (let c = 0; c < N; c++) Gc[c] = G0[c] = gh(api.cx(c), api.cz(c));
  const blocks = () => { tall.fill(0); const maxH = Math.max(.68, LEG + BELLY + .32); for (let i = 0; i < S.length; i += 3) { const c = cell(S[i] * .08, -S[i + 1] * .08); if (c < 0 || S[i + 2] * .08 - Gc[c] > maxH || iced[c] && S[i + 2] * .08 < Gc[c] - .02) continue; const a = c % GX, b = c / GX | 0; for (let v = Math.max(0, b - 1); v <= Math.min(GY - 1, b + 1); v++) for (let u = Math.max(0, a - 1); u <= Math.min(GX - 1, a + 1); u++) tall[v * GX + u] = 1; } if (api.obs && api.obs.sampleClearance) for (let c = 0; c < N; c++) { if (!tall[c] && api.obs.sampleClearance(api.cx(c), api.cz(c)) < LEG + BELLY * .75) tall[c] = 1; } }; blocks();
  const SWIM = P && W.swim || null; let afloat = false, sw = 0, csw = 0, swimW = 0, sy = 0, want_ = .8, wantT = 0, up = false, nib = 0, svy = 0;
  const WL = P ? P[0] : -9, inPool = (x, z) => P && x > P[1] && x < P[2] && -z < P[3], WADE = W.wade, level = () => WL + (api.level ? api.level() || 0 : 0), deep = Float32Array.from({ length: N }, (_, c) => inPool(api.cx(c), api.cz(c)) ? Math.max(0, WL - Gc[c]) : 0), depthAt = (x, z) => { const e = cell(x, z); return e >= 0 ? deep[e] : 0; }, map = (st, dp, any) => { const m = new Uint8Array(N); for (let c = 0; c < N; c++) { const i = c % GX, j = c / GX | 0, h = KNOWN(c) && !deep[c] ? high[c] + G0[c] - Gc[c] : 0; m[c] = i > 1 && j > 1 && i < GX - 2 && j < GY - 2 && !tall[c] && (dp || !(inPool(api.cx(c), api.cz(c)) && Gc[c] < WL - WADE)) && (any || h < (W.hard && !api.walk[c] ? Math.min(st, W.hard) : st)) && (api.walk[c] || seen[c] > 2 || TOP && high[c] > .02 && high[c] < 9 || inPool(api.cx(c), api.cz(c)) && Gc[c] < WL + .04) ? 1 : 0; } return m; };
  const seenMap = {}, BODY = W.body.map(([x, z, st, dp], i) => { const any = TOP && !(z < -2 && !x); return [x * K, z * K, seenMap[st + '|' + !!dp + '|' + !!any] ||= map(st, !!dp, any), z < -2 && !x ? st : Math.min(Math.max(st, RISE), Math.max(.04, BELLY + LEG * .3))]; });
  // the tail is no stick: where it would hit a trunk or a rock it bends round it. TAIL: the points behind the hips, BENDS: how far its end can swing aside (radians)
  const TAIL = BODY.filter((_, i) => W.body[i][1] < -2 && !W.body[i][0]), TRUNK = BODY.filter(b => !TAIL.includes(b)), HIP = -1.5 * K, TLEN = TAIL.length ? HIP - TAIL[TAIL.length - 1][1] : 1, BENDS = [0, .35, -.35, .7, -.7, 1.05, -1.05, 1.3, -1.3];
  // hanging arms: only stones that pass under them, measured while it stands
  const HANGS = []; if (TOP) for (const l of W.hang || []) { if (l.length < 2) continue; const v = V(), q = D.sk.bones, m = []; for (const [G] of M.geos) { const P0 = G.attributes.position, I = G.attributes.skinIndex, X = G.attributes.skinWeight; for (let i = 0; i < P0.count; i += 2) { let e = 0; for (let r = 1; r < 4; r++) if (X.getComponent(i, r) > X.getComponent(i, e)) e = r; const n = I.getComponent(i, e); if (l.includes(q[n].name)) m.push(v.fromBufferAttribute(P0, i).applyMatrix4(D.sk.boneInverses[n]).applyMatrix4(q[n].matrixWorld).sub(D.g.position).toArray()); } }
    m.sort((a, b) => a[1] - b[1]); const low = m.slice(0, Math.max(4, m.length * .25 | 0)), z = low.map(p => p[2]).sort((a, b) => a - b), x = low.reduce((s, p) => s + p[0], 0) / low.length; for (const u of [.1, .5, .9]) TRUNK.push([x, z[z.length * u | 0], BODY[BODY.length - 1][2], Math.max(.03, m[0][1] + .03)]); HANGS.push(...TRUNK.slice(-3).map(p => [p[0], p[1], p[3]].map(q => +q.toFixed(3)))); }
  const steep = (x, z, hx, hz, e, r) => { if (!SWIM || !SWIM.tail) return false; const c = cell(x, z), h = cell(hx, hz); return c >= 0 && h >= 0 && deep[c] > SWIM.from && (Gc[h] > WL + (SWIM.hips ?? 9) || Gc[e] - Math.max(Gc[h], WL - .1) > SWIM.tail * r + .03); };   // SWIM.tail: how steeply its tail can lie up the bank behind it while it swims (rise per metre), SWIM.hips: how far above the water the soil under its hips may be
  function tailFits(x, z, yaw, b) { const s = Math.sin(yaw), c = Math.cos(yaw), hx = x + HIP * s, hz = z + HIP * c; for (const [, pz, m] of TAIL) { const r = HIP - pz, a = yaw + b * (.35 + .65 * r / TLEN), e = cell(hx - Math.sin(a) * r, hz - Math.cos(a) * r); if (e < 0 || !m[e] || steep(x, z, hx, hz, e, r)) return false; } if (SPAN.stand) { const R = SPAN.stand[32] + HIP, a = yaw + b; if (hz - Math.cos(a) * R > -.02 || Math.abs(hx - Math.sin(a) * R) > 2.48) return false; } return true; }   // nor its tip through the glass
  function bendAt(x, z, yaw, now) { let b = null, bs = 99; for (const q of BENDS) { const s = Math.abs(q) + 1.2 * Math.abs(q - now); if (s < bs && tailFits(x, z, yaw, q)) { bs = s; b = q; } } return b; }
  const tailRoom = (x, z, yaw) => { for (const q of BENDS) if (tailFits(x, z, yaw, q)) return true; return false; };
  // what its feet and belly would stand on at every place: soil, ice, or the top of a stone (99: no room). It may climb on what its legs can step up to, as long as the body does not tilt too far
  const Sc = new Float32Array(N), Rk = new Float32Array(N), tops = () => { for (let c = 0; c < N; c++) { const r = !TOP || SWIM && deep[c] ? 0 : high[c]; Rk[c] = r > 8 ? 99 : r; Sc[c] = r > 8 ? 99 : Math.max(Gc[c], (iced[c] ? G0[c] : Gc[c]) + r); } };
  function level4(x, z, s, c) {   // [height of the body, slope forward, slope sideways, stones under it?] of the plane through its four feet, or null
    const [q1, q2, q3, q4] = W.stance, h = [0, 0, 0, 0]; let r = 0; for (let i = 0; i < 4; i++) { const l = (i < 2 ? q1 : q3) * (i % 2 ? -1 : 1) * K, f = (i < 2 ? q2 : q4) * K, e = cell(x + l * c + f * s, z - l * s + f * c); if (e < 0 || Sc[e] > 9) return null; h[i] = Sc[e]; r = Math.max(r, Rk[e]); }
    const f = (h[0] + h[1] - h[2] - h[3]) / 2 / ((q2 - q4) * K), l = (h[0] + h[2] - h[1] - h[3]) / 2 / ((q1 + q3) * K), m = (h[0] + h[1] + h[2] + h[3]) / 4; if (r > .03 && (Math.abs(f) > .55 || Math.abs(l) > .42 || Math.abs(h[0] - h[1] - h[2] + h[3]) / 4 > RISE * .6)) return null; return [m, f, l, r]; }
  function fits(x, z, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw); if (TOP) { const L = level4(x, z, s, c), mid = (W.stance[1] + W.stance[3]) / 2 * K; if (!L) return false; for (const [px, pz, m, st] of TRUNK) { const e = cell(x + px * c + pz * s, z - px * s + pz * c); if (e < 0 || !m[e] || Rk[e] > .03 && Sc[e] - (L[0] + L[1] * (pz - mid) + L[2] * px) > st) return false; } return tailRoom(x, z, yaw); } for (const [px, pz, m] of TRUNK) { const e = cell(x + px * c + pz * s, z - px * s + pz * c); if (e < 0 || !m[e]) return false; } return tailRoom(x, z, yaw); }
  const ANG = a => a * 2 * Math.PI / NA, F = new Uint8Array(N * NA); let home = []; const field = () => { tops(); F.fill(0); home = []; for (let a = 0; a < NA; a++) for (let c = 0; c < N; c++) F[a * N + c] = fits(api.cx(c), api.cz(c), ANG(a)) ? 1 : 0;
  { const lab = new Uint8Array(N * NA); for (let s = 0; s < F.length; s++) if (F[s] && !lab[s]) { const q = [s]; lab[s] = 1; for (let n = 0; n < q.length; n++) { const v = q[n], c = v % N, a = v / N | 0, i = c % GX; for (const e of [i ? v - 1 : -1, i < GX - 1 ? v + 1 : -1, c >= GX ? v - GX : -1, c < N - GX ? v + GX : -1, (a + 1) % NA * N + c, (a + NA - 1) % NA * N + c]) if (e >= 0 && F[e] && !lab[e]) { lab[e] = 1; q.push(e); } } if (q.length > home.length) home = q; } F.fill(0); for (const v of home) F[v] = 1; } }; field();
  if (!home.length) throw new Error("no room for " + who);
  const stone = (x, z) => { const c = cell(x, z); if (TOP) { if (c < 0) return gh(x, z); const r = SWIM && deep[c] ? 0 : rock(x, z); return iced[c] ? Math.max(gh(x, z), G0[c] + r) : gh(x, z) + r; } return gh(x, z) + (c >= 0 && !deep[c] && seen[c] > 2 && high[c] > .035 && high[c] < .15 ? high[c] * .8 : 0); };
  const pad = (x, z) => TOP ? (stone(x, z) * 2 + stone(x + .035, z) + stone(x - .035, z) + stone(x, z + .035) + stone(x, z - .035)) / 6 : stone(x, z);   // the height under a whole foot
  const open = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .05); for (let i = 1; i < n; i++) { const c = cell(mix(x0, x1, i / n), mix(z0, z1, i / n)); if (c >= 0 && tall[c] && Gc[c] + (KNOWN(c) ? high[c] : 1) > .9) return false; } return true; };

  // ---- the way there: a search over place and heading, a little per frame so the picture never waits for it
  const MV = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], price = rel => { const c = Math.cos(rel); return 1 + 2.6 * Math.sin(rel) ** 2 + (c < 0 ? (W.back || 9) * -c : 0); }, costs = () => MV.map(([i, j]) => Array.from({ length: NA }, (_, a) => Math.hypot(i, j) * price(Math.atan2(i, -j) - ANG(a)))), COST = costs();   // it walks nose first: a step back only where there is no room to turn
  const g = new Float64Array(N * NA), from = new Int32Array(N * NA), mark = new Int32Array(N * NA); let gen = 0, job = null, HQ = [], HV = [];
  const push = (k, v) => { let i = HQ.length; HQ.push(k); HV.push(v); while (i) { const p = i - 1 >> 1; if (HQ[p] <= k) break; HQ[i] = HQ[p]; HV[i] = HV[p]; i = p; } HQ[i] = k; HV[i] = v; };
  const pop = () => { const r = HV[0], k = HQ.pop(), v = HV.pop(), n = HQ.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && HQ[c + 1] < HQ[c]) c++; if (HQ[c] >= k) break; HQ[i] = HQ[c]; HV[i] = HV[c]; i = c; } HQ[i] = k; HV[i] = v; } return r; };
  const near = p => { let b = -1, bd = 9; const c = cell(p.x, p.z), a0 = Math.round(p.yaw / ANG(1)); if (c < 0) return -1; for (let da = -1; da <= 1; da++) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = c % GX + i, w = (c / GX | 0) + j; if (u < 0 || w < 0 || u >= GX || w >= GY) continue; const v = ((a0 + da) % NA + NA) % NA * N + w * GX + u; if (!F[v]) continue; const d = Math.hypot(api.cx(v % N) - p.x, api.cz(v % N) - p.z) + Math.abs(wrap(ANG(v / N | 0) - p.yaw)) * .1; if (d < bd && lineFree(p, { x: api.cx(v % N), z: api.cz(v % N), yaw: p.yaw + wrap(ANG(v / N | 0) - p.yaw) })) { bd = d; b = v; } } return b; };
  /** goal(x,z,yaw,node) -> true at a good end, far(x,z) = metres still to go at least */
  function plan(p, goal, far, done) { const s = near(p); if (s < 0) { done(null); return; } gen++; HQ = []; HV = []; g[s] = 0; from[s] = -1; mark[s] = gen; push(0, s); job = { p: { ...p }, goal, far, done, n: 0 }; }
  function search(max) {
    if (!job) return; const J = job;
    for (let n = 0; n < max; n++) {
      if (!HQ.length || J.n++ > (d.state === "to_bed" ? 120000 : 30000)) { d.noPlan = [HQ.length, J.n]; job = null; J.done(null); return; }
      const v = pop(); if (mark[v] === -gen) continue; mark[v] = -gen; const c = v % N, a = v / N | 0, i = c % GX, j = c / GX | 0;
      if (J.goal(api.cx(c), api.cz(c), ANG(a), v)) { job = null; const l = []; for (let q = v; q >= 0; q = from[q]) l.push({ x: api.cx(q % N), z: api.cz(q % N), yaw: ANG(q / N | 0) }); l.push(J.p); l.reverse(); J.done(l); return; }
      const tailFlank = d.state === "stalk" && prey && prey.SP && prey.SP.tailGrab ? [prey.x + Math.sin(prey.yaw) * prey.len * .22, prey.z + Math.cos(prey.yaw) * prey.len * .22, .22] : null;
      const go = (e, w) => { if (!F[e] || mark[e] === -gen) return; const ex = api.cx(e % N), ez = api.cz(e % N), ea = ANG(e / N | 0); const k = g[v] + w + (lies(ex, ez, ea) ? 45 : 0) + (tailFlank && Math.hypot(ex - tailFlank[0], ez - tailFlank[1]) < tailFlank[2] ? 42 : 0) + (out(ex, ez, ea) ? 30 : 0) + (TOP ? 20 * Math.abs(Sc[e % N] - Sc[c]) : 0); if (mark[e] !== gen || k < g[e]) { mark[e] = gen; g[e] = k; from[e] = v; push(k + J.far(ex, ez) * 20, e); } };
      for (let m = 0; m < 8; m++) { const u = i + MV[m][0], w = j + MV[m][1]; if (u < 0 || w < 0 || u >= GX || w >= GY) continue; if (m > 3 && !(F[a * N + j * GX + u] && F[a * N + w * GX + i])) continue; go(a * N + w * GX + u, COST[m][a]); }
      go((a + 1) % NA * N + c, 2); go((a + NA - 1) % NA * N + c, 2);
    }
  }
  const lineCost = (p, q) => { const d = Math.hypot(q.x - p.x, q.z - p.z), dy = q.yaw - p.yaw, n = Math.max(1, Math.ceil(d / .05)), h = Math.atan2(q.x - p.x, q.z - p.z); let s = 0; for (let i = 0; i < n; i++) s += price(h - p.yaw - dy * (i + .5) / n); return s / n * d * 20 + Math.abs(dy) / ANG(1) * 2; };
  // animals that lie, eat or stand their ground do not step aside: the way goes round them
  const STILL = new Set(["sleep", "getup", "cower", "graze", "drink"]), lies = (x, z, yaw) => !!crowded(x, z, yaw, prey, true);
  const out = (x, z, yaw) => pokes(x, z, yaw, "stand"), behind = l => { const q = l.filter(v => !out(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))); return q.length > 5 ? q : l; };   // a wing through the glass: walked only when there is no other way (hunting)
  const lineOpen = (p, q) => { if (!out(p.x, p.z, p.yaw) && !out(q.x, q.z, q.yaw)) for (let i = 1; i < 8; i++) if (out(mix(p.x, q.x, i / 8), mix(p.z, q.z, i / 8), mix(p.yaw, q.yaw, i / 8))) return false; const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / .08); for (let i = 1; i < n; i++) if (lies(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  const lineFree = (p, q) => { const n = Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .025, Math.abs(q.yaw - p.yaw) / .08)); for (let i = 1; i <= n; i++) if (!fits(mix(p.x, q.x, i / n), mix(p.z, q.z, i / n), mix(p.yaw, q.yaw, i / n))) return false; return true; };
  /** rounds the corners and gives every bit of the way its own time, so speed follows from heading and turning */
  function lay(l, pace) {
    for (let i = 1; i < l.length; i++) l[i].yaw = l[i - 1].yaw + wrap(l[i].yaw - l[i - 1].yaw);
    const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + lineCost(l[i - 1], l[i])); const out = [l[0]]; for (let i = 0; i < l.length - 1;) { let j = i + 1; for (const s of [48, 32, 20, 12, 7, 4, 2]) { const e = Math.min(l.length - 1, i + s); if (e > i + 1 && lineCost(l[i], l[e]) <= (cum[e] - cum[i]) * 1.03 && lineFree(l[i], l[e]) && lineOpen(l[i], l[e])) { j = e; break; } } out.push(l[j]); i = j; }
    const r = [out[0]]; for (let i = 1; i < out.length; i++) { const p = out[i - 1], q = out[i], n = Math.max(1, Math.ceil(Math.max(Math.hypot(q.x - p.x, q.z - p.z) / .02, Math.abs(q.yaw - p.yaw) / .06))); for (let k = 1; k <= n; k++) r.push({ x: mix(p.x, q.x, k / n), z: mix(p.z, q.z, k / n), yaw: mix(p.yaw, q.yaw, k / n) }); }
    let best = r; for (const w of [7, 4, 2]) { let a = r; for (let it = 0; it < 2; it++) a = a.map((p, i) => { const m = Math.min(w, i, a.length - 1 - i); let x = 0, z = 0, y = 0; for (let k = i - m; k <= i + m; k++) { x += a[k].x; z += a[k].z; y += a[k].yaw; } const n = 2 * m + 1; return { x: x / n, z: z / n, yaw: y / n }; }); if (a.every((p, i) => !i || fits(p.x, p.z, p.yaw))) { best = a; break; } }
    const tm = [0]; for (let i = 1; i < best.length; i++) { const p = best[i - 1], q = best[i], d = Math.hypot(q.x - p.x, q.z - p.z), h = Math.atan2(q.x - p.x, q.z - p.z) - p.yaw, c = Math.cos(h), s = Math.sin(h), e = cell(q.x, q.z), depQ = e >= 0 ? deep[e] : 0, wf = SWIM ? ease((depQ - (SWIM.from - .14)) / .28) : 0, QL = PACE[pace], QW = SWIM ? (pace === "fast" ? PACE.dash : PACE.swim) : QL, Qf = mix(QL.f, QW.f, wf), Qb = mix(QL.b, QW.b, wf), Qs = mix(QL.s, QW.s, wf), Qw = mix(QL.w, QW.w, wf); const u = d * Math.hypot(c / (c > 0 ? Qf : Qb), s / Qs), t = Math.abs(q.yaw - p.yaw) / Qw; tm.push(Math.max(.004, Math.hypot(u, t) * (1 + (e < 0 ? 0 : (1 - wf) * Math.min(.35, depQ * .9))))); }
    const sm = tm.map((_, i) => { if (!i) return 0; let s = 0, n = 0; for (let k = Math.max(1, i - 4); k <= Math.min(tm.length - 1, i + 4); k++) { s += tm[k]; n++; } return Math.max(s / n, tm[i]); }), at = [0]; for (let i = 1; i < sm.length; i++) at.push(at[i - 1] + sm[i]);
    return { p: best, at, end: at[at.length - 1], i: 1, t: 0 };
  }
  const along = (w, t, o = {}) => { t = clamp(t, 0, w.end); while (w.i < w.at.length - 1 && w.at[w.i] < t) w.i++; while (w.i > 1 && w.at[w.i - 1] > t) w.i--; if (w.p.length < 2) return Object.assign(o, w.p[0]); const p = w.p[w.i - 1], q = w.p[w.i], f = (t - w.at[w.i - 1]) / (w.at[w.i] - w.at[w.i - 1]); o.x = mix(p.x, q.x, f); o.z = mix(p.z, q.z, f); o.yaw = mix(p.yaw, q.yaw, f); return o; };

  // ---- the animal
  // ---- another main monster in the same tank (the test field). LUMPS: its outline from above while it stands, measured in the skin, as round pieces [left, ahead, radius]
  const LUMPS = (() => { const o = [0, 0], pos = D.g.position.clone(), rot = D.g.rotation.clone(), row = {}, l = [], R = clamp(.13 * SZ, .09, .15); D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0); for (const c in D.act) { D.act[c].enabled = c === "idle"; D.act[c].setEffectiveWeight(c === "idle" ? 1 : 0); } D.act.idle.reset(); D.mx.update(0); if (D.fold) D.fold(1); D.g.updateMatrixWorld(true);
    for (const p of HULL) { skinAt(p, o); const i = Math.floor(o[1] / .2), q = row[i] ||= [9, -9]; q[0] = Math.min(q[0], o[0]); q[1] = Math.max(q[1], o[0]); } for (const i in row) { const [a, b] = row[i], w = b - a, f = (+i + .5) * .2; if (w <= 2 * R) { l.push([(a + b) / 2, f, Math.max(.05, w / 2)]); continue; } const n = Math.ceil((w - 2 * R) / .24); for (let k = 0; k <= n; k++) l.push([a + R + (w - 2 * R) * k / n, f, R]); }
    D.g.position.copy(pos); D.g.rotation.copy(rot); return l; })(), LFAR = Math.max(...LUMPS.map(([l, f, r]) => Math.hypot(l, f) + r));
  const lumpsAt = (x, z, yaw, b = 0) => { const s = Math.sin(yaw), c = Math.cos(yaw); return LUMPS.map(([l, f, r]) => { const q = b && f < HIP ? HIP - f : 0, X = q ? l * Math.cos(b) - q * Math.sin(b) : l, F_ = q ? HIP - q * Math.cos(b) - l * Math.sin(b) : f; return [x + X * c + F_ * s, z - X * s + F_ * c, r]; }); }, foe = { x: 0, z: 0, state: "stand" };
  /** how deep it would stand in the other one there (below 0: clear of it) */
  const foeHit = (x, z, yaw, b = 0, still) => { let m = -9; for (const o of api.rivals ? api.rivals() : []) { if (!o.lumps || o.g && !o.g.visible || still && Math.hypot(o.vx, o.vz) > .05 || Math.hypot(o.x - x, o.z - z) > LFAR + o.far + .06) continue; const L = o.lumps(); for (const [X, Z, R] of lumpsAt(x, z, yaw, b)) for (const q of L) { const e = R + q[2] - Math.hypot(q[0] - X, q[1] - Z); if (e > m) { m = e; foe.x = q[0]; foe.z = q[1]; } } } return m; };
  const foeRub = (x, z, yaw) => { if (!api.rivals) return false; const h = foeHit(x, z, yaw, d.bend || 0); return h > 0 && h > foeHit(d.x, d.z, d.yaw, d.bend || 0) + 1e-4; }, okMove = (x, z, yaw) => fits(x, z, yaw) && !foeRub(x, z, yaw), apart = l => { let v, n = 0; do v = l[Math.random() * l.length | 0]; while (++n < 400 && foeHit(api.cx(v % N), api.cz(v % N), ANG(v / N | 0)) > -.12); return v; };
  const st0 = api.start || (() => { const v = apart(home); return { x: api.cx(v % N), z: api.cz(v % N), yaw: ANG(v / N | 0) }; })();
  const d = { g: D.g, len: LEN, pos: V(), ax: V(), x: st0.x, z: st0.z, y: gh(st0.x, st0.z), yaw: st0.yaw, state: "idle", clip: "idle", vx: 0, vz: 0, w: 0, meals: 0, tries: 0, drinks: 0, naps: 0, jumps: 0 };
  let pi = 0, ro = 0, air = 0, way = null, rate = 0, pace = "calm", timer = rnd(1, 3), touched = 0, prey = null, food = 0, water = 0, ready = 0, act = null, after = null, wait = 0, huntRest = rnd(1.2, 2.6), lift = 0, liftV = 0, jump = null, lunge = null, grabbed = null, thirstRest = 0, boredom = 0, time = 0, hop = 0, diveCD = 0, missed = 0, clipAge = 9, leap = 0, drip = 0;
  const mind = d.mind = api.minds && api.minds.Mind ? new api.minds.Mind({ predator: true, nocturnal: W.night, energy: .5, seed: api.seed ?? (Math.random() * 1e6 | 0) }) : new SmallMind;
  for (const n in D.act) if (!C[n].loop && !n.startsWith("turn_")) { D.act[n].setLoop(T.LoopOnce); D.act[n].clampWhenFinished = true; }
  D.w.idle = 1; D.act.idle.setEffectiveWeight(1);
  // the clip that is wanted fades in, all others fade out; together they always add up to one
  function play(n, sp, dt, k = 7) { if (n !== d.clip) { d.clip = n; clipAge = 0; } clipAge += dt; let sum = 0; for (const c in D.act) { const t = c === n ? 1 : 0; if (!t && !D.w[c]) continue; let w = damp(D.w[c] || 0, t, k, dt); if (w < .003) w = 0; D.w[c] = w; sum += w; } for (const c in D.act) { let w = D.w[c] || 0; if (W.stride) { const m = (D.w.walk || 0) * (1 - gait), r = W.cadence ? ((D.w.turn_left || 0) + (D.w.turn_right || 0)) * (1 - gaitT) : 0; if (c === "walk") w -= m; else if (c === "idle") w += m + r; else if (r && c.startsWith("turn_")) w *= gaitT; } D.act[c].enabled = w > 0; D.act[c].setEffectiveWeight(w / sum); } D.act[n].setEffectiveTimeScale(sp); }
  let gait = W.stride || 1, gaitT = 1;   // how long its steps are. With W.cadence a slow walk or turn has shorter steps, not steps in slow motion
  const start = (n, at = 0) => { const a = D.act[n]; a.reset(); a.play(); a.time = at; a.setEffectiveWeight(D.w[n] || 0); };
  const wayAt = (n, t) => { const w = M.clips[n].way; if (!w) return [0, 0]; const L = w.t.length; let i = 0; while (i < L - 2 && w.t[i + 1] < t) i++; const f = clamp((t - w.t[i]) / (w.t[i + 1] - w.t[i] || 1), 0, 1), o = i * 3; return [mix(w.v[o], w.v[o + 3], f) - w.v[0], mix(w.v[o + 2], w.v[o + 5], f) - w.v[2]]; };
  /** a heavy walker does not glide: within each step its body goes faster and slower, as in the file */
  const surge = () => { if (!W.cadence || !D.w.walk) return 0; const t = D.act.walk.time; return (wayAt("walk", t)[1] - C.walk.travel.speed * t) * K * gait * D.w.walk; };
  /** one movement from the file, start to end; the body goes where the clip takes it, as long as there is room */
  const WETCLIP = { look: "swim_look", alert: "swim_look", flinch: "swim_flinch", bite: "swim_bite", ready: "swim_idle" }, DRY = new Set(["eat", "drink", "sleep_start", "sleep", "sleep_end", "leap", "leap_land", "dive_go", "death"]);
  function once(n, o = {}) { if (afloat && WETCLIP[n]) n = WETCLIP[n]; if (!C[n]) n = afloat && C.swim_idle ? "swim_idle" : "idle"; act = { n, t: o.at || 0, sp: o.sp || 1, end: o.end || C[n].sec, k: o.k || 6, scale: o.scale ?? 1, tick: o.tick, last: null }; act.last = wayAt(n, act.t); start(n, act.t); after = o.then || null; way = null; rate = 0; d.state = o.state || n; }

  // ---- measured in the model: where the feet touch the ground, where the mouth is, and how a bite reaches
  const inv = {}; D.sk.bones.forEach((b, i) => inv[b.name] = D.sk.boneInverses[i]);
  const under = (b, n) => { for (let q = b; q; q = q.parent) if (q.name === n) return true; return false; };
  const strong = []; for (const [q] of M.geos) { const P0 = q.attributes.position, I = q.attributes.skinIndex, X = q.attributes.skinWeight; for (let i = 0; i < P0.count; i++) { let e = 0; for (let r = 1; r < 4; r++) if (X.array[i * 4 + r] > X.array[i * 4 + e]) e = r; if (X.array[i * 4 + e] > .55) strong.push([D.sk.bones[I.array[i * 4 + e]], P0.getX(i), P0.getY(i), P0.getZ(i)]); } }
  const spV = V();
  const spot = o => { o.w.copy(o.p).applyMatrix4(o.b.matrixWorld); if (o.j) { spV.copy(o.j.p).applyMatrix4(o.j.b.matrixWorld); o.w.lerp(spV, .5); } return o.w; };
  const JAW_NAME = W.jaw || ({ glavenus: "HD01", lagiacrus: "HD01", mizutsune: "HD01", nargacuga: "HD00", blangonga: "HD02", brachydios: "HD04" })[who];
  const UP_HEAD_NAME = who === "brachydios" && by.HD03 ? "HD03" : W.head;
  const snout = { b: by[UP_HEAD_NAME] || by[W.head], p: V().set(0, 0, -99), w: V() };
  let jzMax = -99, jzMin = 99, jyMax = -99, jyMin = 99, jxMax = 0.2;
  if (JAW_NAME && by[JAW_NAME]) {
    for (const [b, x, y, z] of strong) if (under(b, JAW_NAME)) {
      if (z > jzMax) jzMax = z; if (z < jzMin) jzMin = z;
      if (y > jyMax) jyMax = y; if (y < jyMin) jyMin = y;
      if (Math.abs(x) > jxMax) jxMax = Math.abs(x);
    }
  }
  if (jzMax > -90) {
    const biteY = jyMax - .16 * (jyMax - jyMin), biteZ = Math.max(jzMin + .25 * (jzMax - jzMin), jzMax - (W.lip ?? .62));
    snout.p.set(0, biteY, biteZ); snout.raw = snout.p.clone();
    snout.j = { b: by[JAW_NAME], p: snout.raw.clone().applyMatrix4(inv[JAW_NAME]) };
    snout.p.applyMatrix4(inv[snout.b.name]);
  } else {
    for (const [b, x, y, z] of strong) if (z > snout.p.z && under(b, W.head)) snout.p.set(0, y, z);
    snout.p.z -= W.lip ?? .8; snout.raw = snout.p.clone(); snout.p.applyMatrix4(inv[snout.b.name]);
  }
  const mouth = snout.w;
  const noseTip = { b: by[W.head], p: V(), dirP: V(), w: V(), dir: V(0, 0, 1) };
  { let mz = -99; for (const [b, x, y, z] of strong) if (b.name === W.head && Math.abs(x) < 1.8 && z > mz) mz = z;
    if (mz < -90) for (const [b, x, y, z] of strong) if (under(b, W.head) && b.name !== JAW_NAME && z > mz) mz = z;
    let sy = 0, sz = 0, sn_ = 0; for (const [b, x, y, z] of strong) if ((b.name === W.head || under(b, W.head) && b.name !== JAW_NAME) && Math.abs(x) < 1.8 && z >= mz - .20) { sy += y; sz += z; sn_++; }
    const tipRaw = sn_ ? V().set(0, sy / sn_, sz / sn_) : V().set(0, 0, 1);
    noseTip.p.copy(tipRaw).applyMatrix4(inv[W.head]); noseTip.dirP.copy(tipRaw).add(V().set(0, 0, -1)).applyMatrix4(inv[W.head]); }
  const spotNose = () => { noseTip.w.copy(noseTip.p).applyMatrix4(noseTip.b.matrixWorld); noseTip.dir.copy(noseTip.dirP).applyMatrix4(noseTip.b.matrixWorld).sub(noseTip.w).multiplyScalar(-1); if (noseTip.dir.lengthSq() > 1e-6) noseTip.dir.normalize(); else noseTip.dir.set(Math.sin(d.yaw), 0, Math.cos(d.yaw)); };
  const still = (n, t) => { for (const c in D.act) { D.act[c].enabled = c === n; D.act[c].setEffectiveWeight(c === n ? 1 : 0); } D.act[n].reset(); D.act[n].time = Math.min(t, C[n].sec - .001); D.mx.update(0); D.g.updateMatrixWorld(true); };
  D.g.position.set(0, 0, 0); D.g.rotation.set(0, 0, 0); still("idle", 0);
  // Measure exact 3D front-canine jaw tooth-contact points & auto-calibrate signed jaw hinge opening direction in closed idle pose!
  const jawClamp = (() => {
    const upB = by[UP_HEAD_NAME], loB = JAW_NAME && by[JAW_NAME];
    if (!upB || !loB || upB === loB) return null;
    const tz = jzMax > -90 ? (jzMin + .84 * (jzMax - jzMin)) : (snout.raw ? snout.raw.z : 0);
    const bandZ = Math.max(.12, (jzMax - jzMin) * .18);
    const nearY = [];
    for (const [b, x, y, z] of strong) {
      if (under(b, JAW_NAME) && Math.abs(x) <= jxMax * .82 && Math.abs(z - tz) <= bandZ) nearY.push(y);
    }
    nearY.sort((a, b) => a - b);
    const ty = nearY.length ? nearY[Math.min(nearY.length - 1, Math.floor(nearY.length * .82))] : (jyMin + .78 * (jyMax - jyMin));
    const toothRaw = V().set(0, isFinite(ty) ? ty : 0, isFinite(tz) ? tz : 0);
    const upLocal = toothRaw.clone().applyMatrix4(inv[upB.name]);
    const loLocal = toothRaw.clone().applyMatrix4(inv[loB.name]);
    const qSave = loB.quaternion.clone(), axX = V().set(1, 0, 0), pU = V(), pPlus = V(), pMinus = V(), qTmp = new T.Quaternion;
    D.g.updateMatrixWorld(true);
    pU.copy(upLocal).applyMatrix4(upB.matrixWorld);
    loB.quaternion.copy(qSave).multiply(qTmp.setFromAxisAngle(axX, .35));
    D.g.updateMatrixWorld(true);
    pPlus.copy(loLocal).applyMatrix4(loB.matrixWorld);
    loB.quaternion.copy(qSave).multiply(qTmp.setFromAxisAngle(axX, -.35));
    D.g.updateMatrixWorld(true);
    pMinus.copy(loLocal).applyMatrix4(loB.matrixWorld);
    // Opening lowers world Y (and pulls back world Z on upright ape jaws like Blangonga!)
    const sPlus = (pU.y - pPlus.y) + .35 * (pU.z - pPlus.z);
    const sMinus = (pU.y - pMinus.y) + .35 * (pU.z - pMinus.z);
    const openSign = sPlus >= sMinus ? 1 : -1;
    loB.quaternion.copy(qSave).multiply(qTmp.setFromAxisAngle(axX, openSign * .45));
    D.g.updateMatrixWorld(true);
    const pOpen = loLocal.clone().applyMatrix4(loB.matrixWorld);
    const openDirW0 = pU.clone().sub(pOpen).normalize();
    const invUpRot = new T.Matrix3().setFromMatrix4(upB.matrixWorld).invert();
    const openDirLocal = openDirW0.clone().applyMatrix3(invUpRot).normalize();
    loB.quaternion.copy(qSave); D.g.updateMatrixWorld(true);
    return { upB, loB, upLocal, loLocal, openSign, openDirLocal, openDirW: V(), upW: V(), loW: V(), sideW: V(), ang: 0 };
  })();
  // Measure exact inner palm contact points for two-handed grappling (Blangonga AL01..03 / AR01..03)
  const handClamp = (() => {
    if (who !== "blangonga" || !by.AL01 || !by.AL02 || !by.AL03 || !by.AR01 || !by.AR02 || !by.AR03) return null;
    const mkPalm = (side, pre) => {
      const b3 = by[pre + "03"], v = V();
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (const [b, x, y, z] of strong) {
        if (b.name === pre + "03" || b.name === pre + "04") {
          v.set(x, y, z).applyMatrix4(inv[b.name]).applyMatrix4(b.matrixWorld);
          sx += v.x; sy += v.y; sz += v.z; cnt++;
        }
      }
      const pW = cnt ? V().set(sx / cnt, sy / cnt, sz / cnt) : V().setFromMatrixPosition(b3.matrixWorld);
      return { side, chain: [by[pre + "01"], by[pre + "02"], b3], palmB: b3, palmLocal: pW.clone().applyMatrix4(b3.matrixWorld.clone().invert()), w: V() };
    };
    return { L: mkPalm(1, "AL"), R: mkPalm(-1, "AR"), mid: V(), sideW: V() };
  })();
  const feet = W.limbs.map(([pre, ...not]) => { let lo = 9, r = null; const v = V(); for (const [b, x, y, z] of strong) { if (!b.name.startsWith(pre) || not.includes(b.name)) continue; v.set(x, y, z).applyMatrix4(inv[b.name]).applyMatrix4(b.matrixWorld); if (v.y < lo) { lo = v.y; r = { b, p: V().set(x, y, z).applyMatrix4(inv[b.name]), at: v.toArray() }; } } const chain = []; for (let q = r.b.parent; q && q.name.startsWith(pre) && chain.length < 3; q = q.parent) chain.push(q); return { n: r.b.name, ...r, w: V(), x: 0, z: 0, down: false, on: false, ax: 0, az: 0, ox: 0, oy: 0, oz: 0, chain, lo }; }); d.feet = feet;
  const strike = { t: 0, z: -9, y: 0 }; for (let t = .1; t < C.bite.sec; t += 1 / 30) { still("bite", t); spot(snout); const z = mouth.z + wayAt("bite", t)[1] * K; if (z > strike.z) { strike.t = t; strike.z = z; strike.y = mouth.y; } } d.strike = strike;
  // the same bite in the water, measured from its own clip
  const strikeW = { t: 0, z: -9, y: 0 }; if (SWIM) for (let t = .1; t < C.swim_bite.sec; t += 1 / 30) { still("swim_bite", t); spot(snout); const z = mouth.z + wayAt("swim_bite", t)[1] * K; if (z > strikeW.z) { strikeW.t = t; strikeW.z = z; strikeW.y = mouth.y; } } d.strikeW = strikeW;
  let AHEAD = 0, low_ = 9; for (let t = 1; t < C.eat.sec - .8; t += 1 / 15) { still("eat", t); spot(snout); if (mouth.y < low_) { low_ = mouth.y; AHEAD = mouth.z + wayAt("eat", t)[1] * K; } } AHEAD -= .05; d.ahead = AHEAD; d.low = low_;
  const SIP = C.drink ? "drink" : "eat"; let SIPA = AHEAD; if (C.drink) { let lo = 9; for (let t = .5; t < C.drink.sec; t += 1 / 15) { still("drink", t); spot(snout); if (mouth.y < lo) { lo = mouth.y; SIPA = mouth.z + (W.sipHold ? 0 : wayAt("drink", t)[1] * K); } } SIPA -= .05; } let SIPT = .5; { let lo = 9; for (let t = .5; t < C[SIP].sec - 1; t += 1 / 15) { still(SIP, t); spot(snout); if (mouth.y < lo) { lo = mouth.y; SIPT = t; } } } d.sipAhead = SIPA; d.sipT = [+SIPT.toFixed(2)];   // the moment its head is lowest
  // W.cadence: when each leg stands and how high it swings in the walk and the turns. With shorter steps the height alone no longer tells
  const STEP = W.cadence ? Object.fromEntries(["walk", "turn_left", "turn_right", ...(W.runs ? ["run"] : [])].map(c => [c, feet.slice(0, W.steps || 2).map(f => { const n = 48, S = C[c].sec, at = i => { still(c, i / n * S); spot(f); return [f.w.y + .1 * K, f.w.z + wayAt(c, i / n * S)[1] * K]; }, l = []; for (let i = 0; i < n; i++) { const a = at(i), b = at(i + .5); l.push({ on: !c.startsWith("turn_") ? a[0] < .012 && Math.abs(b[1] - a[1]) / (.5 / n * S) < .35 : a[0] < (W.turnLow ?? -.004), h: Math.max(0, a[0]) }); } return l; })])) : null;
  // W.runs: how much later in its round the run has the same feet on the ground as the walk (0..1), so that it changes over without a slip
  let SYNC = 0; if (STEP && STEP.run) { let best = -1; for (let s = 0; s < 48; s++) { let n = 0; STEP.walk.forEach((f, i) => f.forEach((q, k) => { if (q.on === STEP.run[i][(k + s) % 48].on) n++; })); if (n > best) { best = n; SYNC = s / 48; } } }
  for (const n in D.act) { D.act[n].enabled = true; D.act[n].reset(); D.act[n].setEffectiveWeight(n === "idle" ? 1 : 0); }

  const neckOf = (a, o) => api.gripOf ? api.gripOf(a, o) : (a.by && a.by.NK01 ? a.by.NK01.getWorldPosition(o) : o.copy(a.c).addScaledVector(a.ax, a.len * .27));
  const tv = V(), tn = V(), hv = V(), local = (x, z) => { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), dx = x - d.x, dz = z - d.z; return [dx * c - dz * s, dx * s + dz * c]; };   // [to its left, ahead]
  const alive = a => a && !["held", "fall", "caught", "gone"].includes(a.state);

  // ---- senses for the fly brain (keen apex predator senses: full-tank sight + close-range hearing/scent)
  const sn = {}; let looms = 0, falling = new Set;
  function senses() {
    for (const k of ["loomL", "loomR", "preyL", "preyR", "foodL", "foodR", "waterL", "waterR"]) sn[k] = 0; sn.food = food; sn.water = water || (afloat && d.wet ? 1 : 0); sn.touch = touched; sn.light = api.light ? api.light() : 1; sn.night = api.night ? api.night() : undefined;
    const side = (x, z, v, l, r) => { const q = Math.sin(Math.atan2(x - d.x, z - d.z) - d.yaw); sn[l] = Math.max(sn[l], v * (.5 + .5 * q)); sn[r] = Math.max(sn[r], v * (.5 - .5 * q)); };
    d.look = null; let bv = 0;
    for (const a of api.prey()) { const r = Math.hypot(a.x - d.x, a.z - d.z); if (a.state === "fall") { falling.add(a.id); if (r < .9) side(a.x, a.z, 1 - r / .9, "loomL", "loomR"); } else if (falling.delete(a.id) && a.state !== "held" && r < .85) touched = Math.max(touched, 1.2 - r);
      if (!alive(a)) continue;
      if (!SWIM && WADE <= .15 && (a.state === "swim" || depthAt(a.x, a.z) > WADE + .10)) continue;
      const ahead = Math.cos(Math.atan2(a.x - d.x, a.z - d.z) - d.yaw), los = open(d.x, d.z, a.x, a.z);
      if (r > 4.2 || ahead < -.55 && r > 1.55 || !los && r > 2.4) continue;
      const vuln = a.state === "sleep" || (a.cornered || 0) > 0 || a.state === "drink" || a.state === "graze" ? 1.0 : .74 + .26 * clamp((a.sp || 0) / .1, 0, 1);
      const v = clamp(1.32 - r / 3.8, .12, 1) * vuln * (los ? 1 : .72);
      side(a.x, a.z, v, "preyL", "preyR"); if (v > bv) { bv = v; d.look = a; } }
    if (P) { const x = clamp(d.x, P[1] + .2, P[2] - .2), z = Math.max(d.z, -P[3] + .5), r = Math.hypot(x - d.x, z - d.z); side(x, z, Math.exp(-r / 1.1), "waterL", "waterR"); }
    return sn;
  }

  // ---- going places
  const JUMPS = Math.max(0, wayAt("bite", strike.t)[1] * K); d.lungeLen = JUMPS;   // the bite itself carries it this far forward: that must fit too, or the teeth close in front of the neck
  const REACH = [strike.z - clamp(.09 * SZ, .07, .12), strike.z + clamp(.20 * SZ, .16, .24)];   // how far ahead a neck may be when the teeth close
  const KITL = { S: strike, J: JUMPS, R: REACH }, KITW = SWIM ? { S: strikeW, J: Math.max(0, wayAt("swim_bite", strikeW.t)[1] * K), R: [strikeW.z - clamp(.09 * SZ, .07, .12), strikeW.z + clamp(.20 * SZ, .16, .24)] } : KITL, sea = (x, z) => { const e = SWIM ? cell(x, z) : -1; return e >= 0 && deep[e] > SWIM.from; }, kit = () => afloat ? KITW : KITL;
  const crowded = (x, z, yaw, but, still) => { if (api.rivals && foeHit(x, z, yaw, 0, still) > -.05) return foe; const s = Math.sin(yaw), c = Math.cos(yaw); for (const a of api.prey()) { if (!alive(a) || a === but || still && !STILL.has(a.state) && !(a.inWay > time)) continue; const dx = a.x - x, dz = a.z - z, l = dx * c - dz * s, f = dx * s + dz * c, r = a.len * .3; if (Math.abs(l) < (f < -.3 * SZ ? .1 * JS : BW) + r && f > W.body[W.body.length - 1][1] * K - r && f < strike.z - .05 + r) return a; } return null; };
  function walkTo(goal, far, how, st, ok, no) { if (job) return; const look = st === "stalk" ? .20 : .35, from_ = way ? along(way, way.t + look) : { x: d.x, z: d.z, yaw: d.yaw }, cut = way ? way.t + look : 0, old = way; plan(from_, goal, far, l => { if (!l) { no && no(); return; } const w = lay(l, how); if (old && way === old && old.t <= cut) { const k = old.i, pre = [], at = []; for (let q = old.t; q < cut; q += .05) { pre.push(along(old, q)); at.push(q - old.t); } const sh = cut - old.t, y0 = pre.length ? Math.round((pre[pre.length - 1].yaw - w.p[0].yaw) / (2 * Math.PI)) * 2 * Math.PI : 0; for (const q of w.p) q.yaw += y0; way = { p: pre.concat(w.p), at: at.concat(w.at.map(q => q + sh)), end: w.end + sh, i: 1, t: 0 }; } else if (old && way !== old) return; else if (old) { rate = 0; way = null; no && no(); return; } else { way = w; rate = 0; } pace = how; d.state = st; after = ok; wait = 0; }); }
  const toNode = v => { const x = api.cx(v % N), z = api.cz(v % N); return [(a, b, c, n) => n === v, (a, b) => Math.hypot(a - x, b - z)]; };
  function wander(turn) { let b = -1, bs = -9; for (let i = 0; i < 40; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(x - d.x, z - d.z); if (r < .25 || out(x, z, ANG(v / N | 0)) || crowded(x, z, ANG(v / N | 0))) continue; const an = wrap(Math.atan2(x - d.x, z - d.z) - d.yaw), s = -Math.abs(r - 1.1) * .5 + Math.sin(-turn * 1.4) * Math.sin(an) * .6 + rnd(0, .8) - Math.abs(wrap(ANG(v / N | 0) - d.yaw - an)) * .15; if (s > bs) { bs = s; b = v; } } if (b < 0) { timer = 1; return; } walkTo(...toNode(b), "calm", "walk", () => rest(rnd(1, 3)), () => timer = 1); }
  // it drinks with its feet on the bank and its mouth at the water
  const nose = (v, f) => { const a = ANG(v / N | 0), x = api.cx(v % N) + Math.sin(a) * f, z = api.cz(v % N) + Math.cos(a) * f, e = cell(x, z); return e >= 0 ? deep[e] : 0; };
  const flat = v => { if (!TOP) return true; const a = ANG(v / N | 0), s = Math.sin(a), k = Math.cos(a), x = api.cx(v % N), z = api.cz(v % N); let n = 0; for (const [px, pz] of BODY) { const e = cell(x + px * k + pz * s, z - px * s + pz * k); if (e >= 0 && Rk[e] > .06) n++; } return n < 2; };   // nobody lies down, eats or drinks on a heap of stones
  const dryFront = v => {
    const a = ANG(v / N | 0), s = Math.sin(a), c = Math.cos(a), x = api.cx(v % N), z = api.cz(v % N), [Q1, Q2, Q3, Q4] = W.stance;
    for (const l of [-Q1, 0, Q1]) {
      const e = cell(x + (l * c + Q2 * s) * K, z + (-l * s + Q2 * c) * K);
      if (e >= 0 && deep[e] > .012) return false;
    }
    // Reject steep cliff drop-offs into water so land monsters (e.g. Glavenus) never pitch nose-first into the pool!
    const hF = gh(x + s * Q2 * K, z + c * Q2 * K), hB = gh(x + s * Q4 * K, z + c * Q4 * K);
    const slope = Math.abs(hF - hB) / Math.max(.08, (Q2 - Q4) * K);
    return slope < .42;
  };
  let banks, deepest, isBank, wade, dry, dens; const cov = api.cover || "", places = () => { banks = P ? home.filter(v => flat(v) && nose(v, SIPA) > .03 && nose(v, SIPA - .14) < .10 && nose(v, Math.min(.2, SIPA - .08)) < .02) : []; const df = banks.filter(dryFront); if (df.length >= 6) banks = df; if (banks.length > 24) { const h = v => api.gh(api.cx(v % N), api.cz(v % N)), l = banks.map(h).sort((a, b) => a - b)[Math.max(20, banks.length * .3 | 0)]; banks = banks.filter(v => h(v) <= l); } banks = behind(banks);   // from the low places the water is within reach, with front feet/wings firmly on the dry edge
    deepest = banks.length ? 1 : 0;
  isBank = new Uint8Array(N * NA); for (const v of banks) isBank[v] = 1;
  wade = W.dry ? [] : home.filter(v => deep[v % N] > (SWIM ? SWIM.from + .03 : .07)); dry = home.filter(v => !deep[v % N]); { const q = dry.filter(flat); if (q.length > 40) dry = q; }
  // places to sit out the rain: as much of the body as possible under rock, else close to a big one
  { let top = 0; const sc = dry.map(v => { const c = v % N, x = api.cx(c), z = api.cz(c), a = ANG(v / N | 0), s = Math.sin(a), k = Math.cos(a), i = c % GX, j = c / GX | 0; let n = 0, r = 0; for (const [px, pz] of BODY) { const e = cell(x + px * k + pz * s, z - px * s + pz * k); if (e >= 0 && cov[e] === "1") n++; } for (let q = -8; q <= 8; q += 2) for (let p = -8; p <= 8; p += 2) if (i + p >= 0 && i + p < GX && j + q >= 0 && j + q < GY && tall[(j + q) * GX + i + p]) r++; const t = n * 2 + r * .12; if (t > top) top = t; return t; }); dens = behind(dry.filter((_, i) => sc[i] > top * .85)); } }; places();
  /** the lake froze or opened: the same measuring again on the new ground */
  function survey() { for (let c = 0; c < N; c++) { const x = api.cx(c), z = api.cz(c), i = inPool(x, z) && G0[c] < WL && api.walk[c]; iced[c] = i ? 1 : 0; Gc[c] = i ? WL : G0[c]; deep[c] = inPool(x, z) && !(G0[c] < WL && api.gh(x, z) > WL - .01) ? Math.max(0, WL - Gc[c]) : 0; } blocks(); /* closed ice is no water, also where nobody can stand */ for (const k in seenMap) { const [st, dp, any] = k.split("|"); seenMap[k].set(map(+st, dp === "true", any === "true")); } field(); places(); d.home = home; d.banks = banks; d.deepest = deepest; }
  /** where it holds its mouth when it drinks */
  const sips = () => banks.map(v => [api.cx(v % N) + Math.sin(ANG(v / N | 0)) * SIPA, api.cz(v % N) + Math.cos(ANG(v / N | 0)) * SIPA]);
  /** the ice gets thin: back to land */
  function ashore(ice) { if (job || act || jump || grabbed || d.state === "ashore" && way) return; const l = home.filter(v => { const x = api.cx(v % N), z = api.cz(v % N), a = ANG(v / N | 0), s = Math.sin(a), c = Math.cos(a); return !BODY.some(([px, pz]) => { const e = cell(x + px * c + pz * s, z - px * s + pz * c); return e >= 0 && ice(e); }); }); prey = null; if (l.length) goNearest(l, "ashore", () => rest(2)); }
  let raining = false, fled = false, inDen = false;
  function goNearest(list, st, then) { const ok = new Uint8Array(N * NA); for (const v of list) ok[v] = 1; walkTo((x, z, y, v) => ok[v] && !crowded(x, z, y), () => 0, "calm", st, then, () => { timer = 2; d.state = "idle"; }); }
  const paddle = () => { let v = wade[Math.random() * wade.length | 0]; if (SWIM) for (let i = 0; i < 12 && Math.hypot(api.cx(v % N) - d.x, api.cz(v % N) - d.z) < .7; i++) v = wade[Math.random() * wade.length | 0]; walkTo(...toNode(v), "calm", "wade", () => { d.wades = (d.wades || 0) + 1; rest(SWIM ? rnd(.6, 5) : rnd(5, 14)); }, () => { timer = 2; d.state = "idle"; }); };
  const rest = t => { d.state = "idle"; timer = t; way = null; after = null; };
  function goDrink() { if (!banks.length) return; walkTo((x, z, y, v) => isBank[v] && !crowded(x, z, y), (x, z) => P ? Math.max(0, Math.hypot(Math.max(P[1] - x, 0, x - P[2]), Math.max(0, -z - P[3])) - .4) : 0, "calm", "to_water", () => drink(), () => { thirstRest = 15; timer = 1; }); }
  function drink(round = 1) { let wet = 0, sips = 0, T = 0; const own = !!C.drink && !W.sipHold, useIdle = !C.drink; once(useIdle ? "idle" : SIP, { state: "drink", k: own ? 6 : 3.2, scale: own ? 1 : 0, at: own ? .3 : useIdle ? 0 : Math.max(.05, SIPT - .30), sp: own ? .8 : useIdle ? .5 : .05, end: own ? C[SIP].sec - .05 : useIdle ? 11.2 : Math.max(.05, SIPT - .30) + .05 * 14, tick: (t, dt) => { T += dt; water = T > .6 && inPool(mouth.x, mouth.z) ? 1 : 0; if (mind.out.drink > 0) sips += dt; wet -= dt; dip = !water ? 0 : own ? +(rawY < level() + .30) : +(T % 4.5 > .5 && T % 4.5 < 3.6 && T < 10.6); if (water && wet < 0 && mouth.y < level() + .045) { wet = rnd(.45, .85); api.sip ? api.sip(mouth.x, mouth.z, 1.2) : api.splash && api.splash(mouth.x, .012); } }, then: () => { water = dip = 0; if (sips > 1 && round < 4 && o2 > .4 && mind.thirst > .12 && !raining && !(touched > .3)) drink(round + 1); else { d.drinks++; thirstRest = 40; rest(rnd(1, 3)); } } }); }

  // ---- hunting: creep up low, then a leap or a lunging bite
  let dip = 0, dipW = 0, rawY = 9;
  function pick() {
    let b = null, bs = -99;
    for (const a of api.prey()) {
      if (!alive(a) || a.noGo > time) continue;
      if (!SWIM && WADE <= .15 && (a.state === "swim" || depthAt(a.x, a.z) > WADE + .08)) continue;
      const agl = (a.y || stone(a.x, a.z)) - stone(a.x, a.z);
      if (agl > .82 && !(SWIM && afloat && C.breach && inPool(a.x, a.z))) continue;
      neckOf(a, tn);
      const r = Math.hypot(tn.x - d.x, tn.z - d.z);
      if (r > 4.6) continue;
      const los = open(d.x, d.z, tn.x, tn.z);
      const vuln = ((a.cornered || 0) > 0 ? .42 : 0) + (a.state === "sleep" || a.state === "drink" || a.state === "graze" ? .32 : 0) - Math.min(.25, (a.sp || 0) * .25);
      const s = -r * .85 + (los ? 0 : -.35) + vuln - (a === d.bad ? 1.4 : 0) + (a === prey ? .42 : 0) - Math.max(0, agl - .32) * .9;
      if (s > bs) { bs = s; b = a; }
    }
    return b;
  }
  function room(x, z, yaw, l) { for (let q = .06; q <= l; q += .06) if (!fits(x + Math.sin(yaw) * q, z + Math.cos(yaw) * q, yaw)) return false; return true; }
  const FARB = Math.max(.8, KITL.R[1], KITW.R[1]);   // a long neck bites from further away
  const clawRoom = (x, z, yaw, strike = kit().S) => { const s = Math.sin(yaw), c = Math.cos(yaw), mX = prey && (prey.cornered || 0) > 0 ? 2.485 : 2.46, mZ0 = prey && (prey.cornered || 0) > 0 ? -2.975 : -2.96, mZ1 = prey && (prey.cornered || 0) > 0 ? -.025 : -.04; for (const [l, f] of [[CW, .08], [-CW, .08], [0, strike.z]]) { const X = x + l * c + f * s, Z = z - l * s + f * c; if (Math.abs(X) > mX || Z > mZ1 || Z < mZ0) return false; } return true; };
  function leadTarget(a, out, maxT = 1.0, waterOnly = false) {
    neckOf(a, out); const x0 = out.x, z0 = out.z, r = Math.hypot(x0 - d.x, z0 - d.z);
    if ((a.cornered || 0) > 0 || (a.sp || 0) < .02) return { r, ps: 0, pvx: 0, pvz: 0 };
    let pvx = 0, pvz = 0;
    if (isFinite(a.wvx) && isFinite(a.wvz) && Math.abs(a.wvx) + Math.abs(a.wvz) > 1e-4) { pvx = a.wvx; pvz = a.wvz; }
    else if (isFinite(a.vx) && isFinite(a.vz) && Math.abs(a.vx) + Math.abs(a.vz) > 1e-4) { pvx = a.vx; pvz = a.vz; }
    else if ((a.sp || 0) > 1e-4) { pvx = Math.sin(a.yaw) * a.sp; pvz = Math.cos(a.yaw) * a.sp; }
    const ps = Math.hypot(pvx, pvz);
    if (ps > .025) {
      const mySp = Math.max(.25, afloat && PACE.dash ? PACE.dash.f : PACE.fast.f);
      const rawT = r / (mySp + ps * .35) * (ps > .08 ? 1.08 : .95);
      const leadT = clamp(rawT, r < .45 ? .10 : .22, maxT);
      for (const u of [1, .75, .5, .25]) {
        const lx = clamp(x0 + pvx * leadT * u, -2.42, 2.42), lz = clamp(z0 + pvz * leadT * u, -2.94, -.06), e = cell(lx, lz);
        if (e >= 0 && !tall[e] && (waterOnly ? inPool(lx, lz) && deep[e] >= SWIM.from : SWIM || deep[e] <= WADE + .04)) { out.x = lx; out.z = lz; break; }
      }
    }
    return { r, ps, pvx, pvz };
  }
  function stalk() {
    const a = prey; if (!alive(a) || W.rouse && mind.out.rest) { giveUp(3); return; }
    if (tryPredatoryDive(a)) return;
    if (!afloat && hop <= 0 && !act && Math.random() < (W.smash ? .65 : .48) && tryJump()) return;
    const lead = leadTarget(a, tn, .92); const px = tn.x, pz = tn.z; d.aim = [px, pz];
    const quick = lead.r <= 1.55 || lead.ps > .05 || (a.cornered || 0) > 0 || d.chaseT >= 2.6;
    const isTail = !!(a.SP && a.SP.tailGrab), fx = isTail ? a.x + Math.sin(a.yaw) * a.len * .22 : 0, fz = isTail ? a.z + Math.cos(a.yaw) * a.len * .22 : 0;
    const tight = (a.hard || 0) >= 4;
    const chestClear = (x0, z0) => { if (!isTail) return true; const ux = px - x0, uz = pz - z0, L2 = ux * ux + uz * uz; if (L2 < 1e-5) return true; const t = clamp(((fx - x0) * ux + (fz - z0) * uz) / L2, 0, 1); return Math.hypot(x0 + ux * t - fx, z0 + uz * t - fz) > (tight ? .12 : .16); };
    const maxL = tight ? .21 : .16, extraF = tight ? .13 : .06, farGoal = FARB + (tight ? .18 : .14);
    walkTo((x, z, y) => { const dx = px - x, dz = pz - z, r2 = dx * dx + dz * dz; if (r2 > farGoal * farGoal || r2 < .025 || !chestClear(x, z)) return false; const s = Math.sin(y), c = Math.cos(y), f = dx * s + dz * c, l = dx * c - dz * s, k = sea(x, z) ? KITW : KITL; return Math.abs(l) < maxL && f > k.R[0] - (tight ? .04 : 0) && f < k.R[1] + extraF && (tight || clawRoom(x, z, y, k.S) && over(x, z, y, "hit") < .05) && room(x, z, y, Math.max(0, Math.min(.18, f - k.S.z + k.J))); }, (x, z) => Math.max(0, Math.hypot(px - x, pz - z) - FARB + .1), quick ? "fast" : "stalk", "stalk", reachOut, () => { d.noWay = (d.noWay || 0) + 1; if (!alive(a)) { giveUp(1); return; } const other = api.prey().length > 1 ? pick() : null, pat = other && other !== a ? (a.state === "sleep" && W.rouse || W.patience || 7) : Math.max(9, a.state === "sleep" && W.rouse || 9); if ((a.hard = (a.hard || 0) + 1) > pat || d.chaseT > 34) { a.hard = 0; if (other && other !== a && (!W.rouse || (d.swap = (d.swap || 0) + 1) % 3)) { d.bad = a; a.noGo = time + 5; prey = other; d.chaseT = 0; stalk(); return; } d.bad = a; a.noGo = time + (other ? 5 : 1.2); giveUp(rnd(.8, 1.8)); lurk(a, a.state === "sleep" || !other); return; } closeIn(a); });
  }
  /** as near to it as the ground allows, facing its grip point, and from there it looks again */
  function closeIn(a) {
    neckOf(a, tn); const gx = tn.x, gz = tn.z;
    let b = -1, bs = 9; const r0 = Math.hypot(gx - d.x, gz - d.z);
    if (r0 < FARB + .10 && inReach(.08)) { snap(); return; }
    for (let i = 0; i < 360; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(gx - x, gz - z); if (r < .28 || r > 1.65 || crowded(x, z, ANG(v / N | 0), a)) continue; const s = r + Math.abs(wrap(Math.atan2(gx - x, gz - z) - ANG(v / N | 0))) * .28 + Math.hypot(x - d.x, z - d.z) * .20 + (out(x, z, ANG(v / N | 0)) ? .6 : 0); if (s < bs) { bs = s; b = v; } }
    const again = () => { if (alive(a) && !act) { prey = a; d.state = "stalk"; d.replan = 0; way = null; if (inReach(.09)) snap(); else stalk(); } else if (!alive(a)) giveUp(1); };
    if (b < 0) { d.bad = a; giveUp(rnd(1, 2)); return; } d.closes = (d.closes || 0) + 1; prey = a; walkTo(...toNode(b), r0 <= 1.5 || (a.sp || 0) > .06 || d.chaseT >= 2 ? "fast" : "stalk", "stalk", again, () => { d.bad = a; giveUp(rnd(1, 2)); });
  }
  /** out of reach: go to the open place nearest to it, turn that way and wait there */
  function lurk(a, roar) { let b = -1, bs = 9; for (let i = 0; i < 160; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), r = Math.hypot(a.x - x, a.z - z); if (r < .45 || crowded(x, z, ANG(v / N | 0))) continue; const s = r + Math.abs(wrap(Math.atan2(a.x - x, a.z - z) - ANG(v / N | 0))) * .25 + Math.hypot(x - d.x, z - d.z) * .2 + (out(x, z, ANG(v / N | 0)) ? .6 : 0); if (s < bs) { bs = s; b = v; } } const call = () => { d.roars = (d.roars || 0) + 1; once("alert", { state: "guard", then: () => { for (const q of api.prey()) { q.noGo = 0; q.hard = 0; } huntRest = .25; rest(.2); } }); api.alarm && api.alarm(d.x, d.z, null, .85); };   // nobody stands where it can be reached: it roars to flush them!
    if (b >= 0) walkTo(...toNode(b), "calm", "walk", () => roar && alive(a) ? call() : rest(rnd(1.5, 4)), () => { if (roar && alive(a) && !act) call(); else timer = 1; }); }
  // starving: it goes after whatever flies by. That is always just too quick, goes up out of reach and comes back
  let bug = null, bugRest = 0, bugT = 0; const starving = () => mind.energy < .02, bugEnd = () => { bug = null; bugRest = rnd(1.5, 3.5); rest(rnd(.4, 1)); };
  function chaseBug() { if (!bug || time - bugT > 22 || !starving()) { bugEnd(); return; } bug.bait = 8; const X = bug.x, Z = bug.z, [l, f] = local(X, Z), r = Math.hypot(l, f);
    if (r < strike.z + .25 && f > .1 && Math.abs(l) < f * .8 + .06 && bug.y < d.y + 1.25) { const b = bug, strike = kit().S; let done = false; d.snaps = (d.snaps || 0) + 1; once("bite", { sp: 1.25, scale: 0, state: "snatch", tick: (t, dt) => { if (t < strike.t) { const [l, f] = local(b.x, b.z), q = d.yaw + clamp(Math.atan2(l, Math.max(.1, f)) * 3, -1, 1) * dt; if (okMove(d.x, d.z, q)) d.yaw = q; } if (t > strike.t - .08 && !done) { done = true; b.shoo && b.shoo(); } }, then: bugEnd }); return; }
    walkTo((x, z, y) => { const dx = X - x, dz = Z - z, r2 = Math.hypot(dx, dz); return r2 > .35 && r2 < strike.z + .2 && Math.abs(wrap(Math.atan2(dx, dz) - y)) < .4 && !crowded(x, z, y); }, (x, z) => Math.max(0, Math.hypot(X - x, Z - z) - .5), "fast", "chase", chaseBug, () => { bug.noGo = time + 12; bug.bait = 0; bug = null; bugRest = rnd(2, 4); rest(.5); }); }
  const giveUp = t => { prey = null; huntRest = t; rest(Math.min(t, rnd(.6, 1.6))); };
  const inReach = (m = 0) => { if (!alive(prey)) return false; neckOf(prey, tn); const [l, f] = local(tn.x, tn.z), { S: strike, J, R } = kit(), tight = m >= .15 || prey && (prey.hard || 0) >= 4; return Math.abs(l) < .14 + m && f > R[0] - .04 - m && f < R[1] + .06 + m && (tight || clawRoom(d.x, d.z, d.yaw)) && room(d.x, d.z, d.yaw, Math.max(0, Math.min(tight ? .16 : 9, f - strike.z + J))); };
  function reachOut() { const tightM = prey && (prey.hard || 0) >= 4 ? .16 : .12; if (!inReach(tightM)) { if (d.chaseT > 28) { giveUp(rnd(8, 14)); return; } d.state = "stalk"; way = null; stalk(); return; } snap(); }
  const CARRY_CAP = W.carryCap ?? ({ blangonga: .44, mizutsune: .58, nargacuga: .72, glavenus: .85, lagiacrus: .88, brachydios: .60 })[who] ?? LEN * .52;
  const tooHeavy = a => !!(a && !(a.SP && a.SP.tinyMeal) && !afloat && a.len > CARRY_CAP);
  const handGrip = who === "blangonga" ? [by.AL03 || by.AL02, by.AR03 || by.AR02].filter(Boolean) : [];
  function gripPos(o, useHands) {
    const byH = useHands !== undefined ? useHands : !!(grabbed && grabbed.byHands);
    if (handClamp && byH && handClamp.active) return o.copy(handClamp.mid);
    if (handGrip.length === 2 && byH) {
      handGrip[0].getWorldPosition(o); handGrip[1].getWorldPosition(tv); o.lerp(tv, .5); return o;
    }
    return o.copy(mouth);
  }
  const _jAx = V().set(1, 0, 0), _jQ = new T.Quaternion, _jSave = new T.Quaternion;
  /** Exact 3D Food-Boundary Jaw & Two-Hand Clamping Solver:
   *  Measures the food's live 3D cross-sectional radius at the gripped bone (NK01 or Larinoth TL01) and solves the jaw hinge
   *  or left/right arm IK so teeth & palms clamp firmly onto the food's outer surface (~12% skin indentation) and NEVER pass through it! */
  function applyGripClamp(dt) {
    if (handClamp) handClamp.active = false;
    const G = grabbed;
    if (!G || !G.a || G.fling || d.corpse) { d.gripMetrics = null; return; }
    const a = G.a;
    const rFood = clamp(api.gripRadius ? api.gripRadius(a) : (a.h || .25) * .22, .010, .24);
    const foodDiam = 2 * rFood;

    // 1) Two-hand surface clamping (Blangonga byHands)
    if (G.byHands && !G.laid && handClamp) {
      for (const H of [handClamp.L, handClamp.R]) {
        for (const b of H.chain) if (!neckQ.some(q => q[0] === b)) neckQ.push([b, b.quaternion.clone()]);
        H.w.copy(H.palmLocal).applyMatrix4(H.palmB.matrixWorld);
      }
      const s = Math.sin(d.yaw), c = Math.cos(d.yaw);
      handClamp.mid.copy(handClamp.L.w).add(handClamp.R.w).multiplyScalar(.5);
      // Keep held prey safely ahead of Blangonga's snout/chest and clear of the floor
      spotNose();
      const fwdFromBody = (handClamp.mid.x - d.x) * s + (handClamp.mid.z - d.z) * c;
      const minFwd = Math.max(.24 * LEN, ((noseTip.w.x - d.x) * s + (noseTip.w.z - d.z) * c) + rFood + .065);
      if (fwdFromBody < minFwd) {
        handClamp.mid.x += s * (minFwd - fwdFromBody);
        handClamp.mid.z += c * (minFwd - fwdFromBody);
      }
      const minCarryY = stone(handClamp.mid.x, handClamp.mid.z) + Math.max(.14, rFood * 1.45);
      if (handClamp.mid.y < minCarryY) handClamp.mid.y = minCarryY;

      // Press left & right palms cleanly against the outer left & right 3D surfaces of the gripped segment!
      const halfSpan = clamp(rFood * .88, .022, .20);
      handClamp.sideW.set(c, 0, -s);
      for (const H of [handClamp.L, handClamp.R]) {
        gv.copy(handClamp.mid).addScaledVector(handClamp.sideW, H.side * halfSpan);
        for (let it = 0; it < 5; it++) {
          for (let bi = H.chain.length - 1; bi >= 0; bi--) {
            const b = H.chain[bi];
            jv.setFromMatrixPosition(b.matrixWorld);
            H.w.copy(H.palmLocal).applyMatrix4(H.palmB.matrixWorld);
            ev.copy(H.w).sub(jv);
            const l1 = ev.length();
            jv.subVectors(gv, jv);
            const l2 = jv.length();
            if (l1 < 1e-4 || l2 < 1e-4) continue;
            ev.divideScalar(l1); jv.divideScalar(l2);
            q3.setFromUnitVectors(ev, jv);
            const ang = 2 * Math.acos(clamp(Math.abs(q3.w), 0, 1));
            if (ang > .42) { _jQ.identity().slerp(q3, .42 / ang); q3.copy(_jQ); }
            b.parent.getWorldQuaternion(q1); q2.copy(q1).invert();
            b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2);
            b.updateMatrixWorld(true);
          }
        }
        H.w.copy(H.palmLocal).applyMatrix4(H.palmB.matrixWorld);
      }
      handClamp.mid.copy(handClamp.L.w).add(handClamp.R.w).multiplyScalar(.5);
      handClamp.active = true;
      const actualGap = handClamp.L.w.distanceTo(handClamp.R.w);
      a.jawGrip = { mode: "hands", upPos: handClamp.L.w.clone(), loPos: handClamp.R.w.clone(), sideDir: handClamp.sideW.clone(), gap: actualGap };
      d.gripMetrics = { mode: "hands", foodDiam: +foodDiam.toFixed(4), wantGap: +(2 * halfSpan).toFixed(4), actualGap: +actualGap.toFixed(4), ratio: +(actualGap / Math.max(1e-4, foodDiam)).toFixed(3) };
      return;
    }

    // 2) Jaw tooth-to-tooth boundary clamping (all jaw-biting monsters!)
    if (!jawClamp) return;
    const { upB, loB, upLocal, loLocal, openSign, openDirLocal } = jawClamp;
    let clampRatio = .86;
    let minOnly = false;
    if (G.laid) {
      // During carcass tearing bites, keep teeth from snapping shut past the carcass thickness at the tear point!
      if (!(act && act.n === "eat")) { d.gripMetrics = null; return; }
      clampRatio = clamp(.62 * (1 - G.f * .35), .28, .62);
      minOnly = true;
    } else if (G.crunch) {
      const ct = act ? act.t : 0;
      clampRatio = ct < .28 ? .94 : ct < .52 ? .58 : ct < .76 ? .82 : .48;
    }
    const wantGap = clamp(foodDiam * clampRatio, .014, LEN * .32);
    if (!neckQ.some(q => q[0] === loB)) neckQ.push([loB, loB.quaternion.clone()]);
    _jSave.copy(loB.quaternion);
    jawClamp.openDirW.copy(openDirLocal).transformDirection(upB.matrixWorld).normalize();
    jawClamp.upW.copy(upLocal).applyMatrix4(upB.matrixWorld);

    // Strictly monotonic signed jaw gape (> 0 open, 0 teeth touching, < 0 crossed into upper skull!)
    const signedGapAt = ang => {
      loB.quaternion.copy(_jSave).multiply(_jQ.setFromAxisAngle(_jAx, openSign * ang));
      loB.updateMatrixWorld(true);
      jawClamp.loW.copy(loLocal).applyMatrix4(loB.matrixWorld);
      return (jawClamp.upW.x - jawClamp.loW.x) * jawClamp.openDirW.x +
             (jawClamp.upW.y - jawClamp.loW.y) * jawClamp.openDirW.y +
             (jawClamp.upW.z - jawClamp.loW.z) * jawClamp.openDirW.z;
    };
    const curGap = signedGapAt(0);
    if (minOnly && curGap >= wantGap) {
      loB.quaternion.copy(_jSave); loB.updateMatrixWorld(true);
      return;
    }
    // Sampled + refined solve on the real euclidean tooth gap, never letting teeth cross (signed gap must stay >= 0)
    const evalA = ang => { const sg = signedGapAt(ang); const eg = jawClamp.upW.distanceTo(jawClamp.loW); return sg < 0 ? 9 + eg : Math.abs(eg - wantGap); };
    const a0 = minOnly ? 0 : -1.2, a1 = 1.35;
    let bestA = 0, bestE = 99;
    for (let i = 0; i <= 32; i++) { const ang = a0 + (a1 - a0) * i / 32, e = evalA(ang); if (e < bestE) { bestE = e; bestA = ang; } }
    let stp = (a1 - a0) / 32;
    for (let it = 0; it < 8; it++) { stp *= .5; for (const c of [bestA - stp, bestA + stp]) { const e = evalA(c); if (e < bestE) { bestE = e; bestA = c; } } }
    signedGapAt(minOnly ? Math.max(0, bestA) : bestA);
    const finalGap = Math.max(0, jawClamp.upW.distanceTo(jawClamp.loW));
    if (!G.laid) {
      // Anchor gripped prey cleanly at the exact 3D midpoint between clamped upper and lower front teeth!
      mouth.copy(jawClamp.upW).add(jawClamp.loW).multiplyScalar(.5);
      jawClamp.sideW.set(1, 0, 0).transformDirection(upB.matrixWorld).normalize();
      a.jawGrip = { mode: "jaw", upPos: jawClamp.upW.clone(), loPos: jawClamp.loW.clone(), sideDir: jawClamp.sideW.clone(), gap: finalGap };
    }
    d.gripMetrics = { mode: "jaw", foodDiam: +foodDiam.toFixed(4), wantGap: +wantGap.toFixed(4), actualGap: +finalGap.toFixed(4), ratio: +(finalGap / Math.max(1e-4, foodDiam)).toFixed(3) };
  }
  /** Oversized prey (too heavy to drag cleanly): grab with hands (if beast has hands) or jaws, heave up and throw across the tank (distance & impact scale with weight/size), then walk over and eat it! */
  function throwHeavy(optA) {
    if (!grabbed && optA) { api.seize(optA); grabbed = { a: optA, f: 0, k: 1, off: V(), byHands: handGrip.length === 2 }; }
    const G = grabbed; if (!G) { rest(1); return; }
    const a = G.a; way = null; job = null; rate = 0; G.tow = false; G.laid = false;
    const wantHands = handGrip.length === 2;
    if (wantHands !== !!G.byHands) {
      // Smoothly preserve world offset if switching grip style — never teleport
      gripPos(tv, !!G.byHands); gripPos(hv, wantHands);
      G.off.add(tv).sub(hv); G.k = Math.min(G.k, .35); G.byHands = wantHands;
    }
    // Real species massKg vs predator strengthKg: light prey flies cleanly, heavy prey gets a short low heave,
    // colossal prey (e.g. 14t Larinoth) topples right beside the predator instead of yeeting across the tank!
    const mass = clamp(a.mass ?? .8, .35, 2.2);
    const P3 = window.Physics3D;
    const strKg = P3 && P3.predatorStrength ? P3.predatorStrength(W.name || d.who || "") : 4500;
    const massKg = a.massKg || (P3 && P3.speciesPhysics ? P3.speciesPhysics(a.SP && a.SP.name, a.len, a.h, a.SP && a.SP.tinyMeal).massKg : mass * 1200);
    const prof = P3 && P3.throwProfile ? P3.throwProfile(massKg, strKg) : { mode: "throw", distScale: 1, arcHeight: .42, maxSpin: 1.4, gravScale: 1 };
    // Enforce EXACT aquarium glass boundaries using the thrown creature's real 3D mesh half-span!
    const aSpan = (a.exactBounds && a.exactBounds.radius) ? Math.max(a.exactBounds.radius, a.len * .48) : clamp(a.len * .52, .20, .82);
    const gMinX = -2.44 + aSpan, gMaxX = 2.44 - aSpan, gMinZ = -2.92 + aSpan, gMaxZ = -.08 - aSpan;
    const minD = (prof.mode === "topple" ? .18 : .40) * prof.distScale;
    const maxD = (prof.mode === "topple" ? .42 : 1.18) * prof.distScale;
    let tx = clamp(d.x + Math.sin(d.yaw) * ((minD + maxD) * .5), gMinX, gMaxX);
    let tz = clamp(d.z + Math.cos(d.yaw) * ((minD + maxD) * .5), gMinZ, gMaxZ);
    let bestS = -99;
    // Search full 360 deg so a monster near the glass turns INWARD and NEVER throws food through a glass wall!
    for (let i = 0; i < 72; i++) {
      const ang = d.yaw + (i < 42 ? rnd(-1.25, 1.25) : rnd(-Math.PI, Math.PI));
      const dist = rnd(minD, maxD), x = d.x + Math.sin(ang) * dist, z = d.z + Math.cos(ang) * dist, e = cell(x, z);
      if (e < 0 || !api.inside(x, z) || tall[e] || deep[e] > .04 || x < gMinX || x > gMaxX || z < gMinZ || z > gMaxZ) continue;
      // Verify midpoint of arc also stays well clear of glass walls
      const mx = (d.x + x) * .5, mz = (d.z + z) * .5;
      if (mx < gMinX || mx > gMaxX || mz < gMinZ || mz > gMaxZ) continue;
      const sc = dist - Math.abs(wrap(ang - d.yaw)) * .28;
      if (sc > bestS) { bestS = sc; tx = x; tz = z; }
    }
    tx = clamp(tx, gMinX, gMaxX); tz = clamp(tz, gMinZ, gMaxZ);
    const tyaw = Math.atan2(tx - d.x, tz - d.z);
    let launched = false; d.throws = (d.throws || 0) + 1;
    const heaveClip = C.alert ? "alert" : (C.bite ? "bite" : "ready");
    once(heaveClip, { state: "throw", k: 10, scale: 0, sp: clamp(1.38 - (prof.ratio || .4) * .24, .92, 1.45), end: Math.min(.88, C[heaveClip].sec), tick: (t, dt) => {
      if (!launched) {
        const y = d.yaw + clamp(wrap(tyaw - d.yaw), -3.2 * dt, 3.2 * dt); if (okMove(d.x, d.z, y)) d.yaw = y;
        if (t > .32) {
          launched = true;
          gripPos(tv, G.byHands);
          const cSrc = a.c && isFinite(a.c.x) ? a.c : tv;
          const x0 = clamp(cSrc.x, -2.38, 2.38), z0 = clamp(cSrc.z, -2.88, -.12), y0 = Math.max(cSrc.y + .02, stone(x0, z0) + .12), y1 = stone(tx, tz) + .04;
          const horiz = Math.hypot(tx - x0, tz - z0);
          const peak = Math.min(3.55 - aSpan * .4, Math.max(y0, y1) + clamp(prof.arcHeight + horiz * (prof.mode === "topple" ? .06 : .18), .08, .72));
          const Grav = 9.8 * prof.gravScale;
          const up = Math.sqrt(2 * Grav * Math.max(.05, peak - y0));
          const T1 = (up + Math.sqrt(Math.max(.03, up * up + 2 * Grav * (y0 - y1)))) / Grav;
          const curDir = a.ax && a.ax.lengthSq() > .01 ? V().set(a.ax.x, 0, a.ax.z).normalize() : V().set(Math.sin(tyaw), 0, Math.cos(tyaw));
          const spinSign = (Math.random() < .5 ? 1 : -1);
          G.fling = { t: 0, T: T1, x: x0, y: y0, z: z0, vx: (tx - x0) / Math.max(.18, T1), vy: up, vz: (tz - z0) / Math.max(.18, T1), x0, y0, z0, x1: tx, y1, z1: tz, up, G: Grav, mass, massKg, mode: prof.mode, span: aSpan, dir: curDir, roll0: a.side || 1.25, spin: spinSign * rnd(prof.maxSpin * .45, prof.maxSpin) };
          api.puff && api.puff(x0, stone(x0, z0), z0, 6, .16);
        }
      }
    }, then: () => {
      const waitLand = () => {
        if (!grabbed) { rest(1); return; }
        if (grabbed.fling) once("ready", { state: "watch", end: .25, then: waitLand });
        else feast();
      };
      waitLand();
    } });
  }
  /** the bite: the last bit of the way goes with the lunge, so that the teeth or hands close right where the neck is */
  function snap() {
    if (W.smash && !(prey && prey.SP && prey.SP.tinyMeal)) return smash();
    d.tries++; const a = prey, strike = kit().S; if (afloat) d.triesW = (d.triesW || 0) + 1; let done = false, hit = false; lunge = 1; leadTarget(a, tn, Math.min(.32, strike.t)); let left = clamp(local(tn.x, tn.z)[1] - strike.z, -.10, .42);
    const useHands = handGrip.length === 2 && tooHeavy(a);
    const capR = .23 * clamp(SZ, .88, 1.25);
    once("bite", { state: "grab", k: 12, scale: 1, sp: 1.35, tick: (t, dt) => {
      if (!done && t < strike.t) { if (alive(a)) { leadTarget(a, tn, Math.max(0, (strike.t - t) * .60)); const [l, f] = local(tn.x, tn.z), y = d.yaw + clamp(Math.atan2(l, Math.max(.08, f)), -3.8 * dt, 3.8 * dt); if (okMove(d.x, d.z, y)) d.yaw = y; if (t < strike.t * .55) left = clamp(f - strike.z, -.10, .42); }
        if (t > strike.t * .40) { const q = left * dt * 1.35 / (strike.t * .60), X = d.x + Math.sin(d.yaw) * q, Z = d.z + Math.cos(d.yaw) * q; if (okMove(X, Z, d.yaw)) { d.x = X; d.z = Z; } } }
      if (!done && t > strike.t - .13 && alive(a)) {
        neckOf(a, tn); gripPos(hv, useHands);
        let hitHands = useHands, hDist = Math.hypot(hv.x - tn.x, hv.z - tn.z), vDist = Math.abs(hv.y - tn.y);
        if (useHands) { const mDist = Math.hypot(mouth.x - tn.x, mouth.z - tn.z), mvDist = Math.abs(mouth.y - tn.y); if (mDist < hDist) { hDist = mDist; vDist = mvDist; hv.copy(mouth); hitHands = true; } }
        { const b = d.bites || (d.bites = []); if (!b.length || b[b.length - 1].n !== d.tries) b.push({ n: d.tries, st: a.state, k: +a.k.toFixed(2), h: 9 }); const q = b[b.length - 1]; if (hDist < q.h) { q.h = +hDist.toFixed(3); q.dy = +(hv.y - tn.y).toFixed(3); } if (b.length > 20) b.shift(); }
        if (hDist < capR && vDist < Math.max(.36, strike.y + .10, (a.h || .3) * .62)) {
          hit = done = true; a.hard = 0; if (afloat) d.mealsW = (d.mealsW || 0) + 1;
          gripPos(hv, hitHands);
          grabbed = { a, f: 0, k: 0, off: tn.clone().sub(hv), byHands: hitHands };
          api.seize(a);
          if ((a.mass ?? .5) > .2) api.puff && api.puff(tn.x, d.y, tn.z, 10, .14);
          api.smear && api.smear(0, .35 * (a.bloodVol ?? 1));
        }
      }
      if (t > strike.t + .17) done = true; }, then: () => { lunge = null; if (hit) { missed = 0; d.meals++; if (grabbed && grabbed.a.SP && grabbed.a.SP.tinyMeal) crunchTiny(); else if (grabbed && tooHeavy(grabbed.a)) throwHeavy(); else once("ready", { state: "carry", end: rnd(.8, 1.4), then: haul }); } else { missed++; if (missed > 2) { missed = 0; const solo = api.prey().length <= 1; if (!solo) d.bad = a; touched = 0; prey = null; huntRest = solo ? rnd(1.2, 2.4) : rnd(7, 12); ready = .8; rest(.5); } else if (alive(a)) { prey = a; d.replan = 0; d.state = "stalk"; stalk(); } else { prey = null; huntRest = rnd(.6, 1.4); rest(.5); } } } });
  }
  /** Tiny insects & scorpions are crunched in 2 quick bites right in the monster's mouth — never dropped onto the ground */
  function crunchTiny(optA) {
    if (!grabbed && optA) { api.seize(optA); grabbed = { a: optA, f: 0, k: 1, off: V() }; }
    const G = grabbed; if (!G) { rest(1); return; } way = null; job = null; rate = 0; G.tow = false; G.laid = false; G.crunch = 1;
    const a = G.a, hem = a.SP && a.SP.hem || 0, vol = a.bloodVol ?? .22, biteClip = afloat && C.swim_bite ? "swim_bite" : (C.bite ? "bite" : "ready");
    let b1 = false, b2 = false; d.tinyMeals = (d.tinyMeals || 0) + 1;
    once(biteClip, { state: "eat", k: 10, scale: 0, sp: 1.35, end: Math.min(1.25, C[biteClip].sec), tick: t => {
      food = 1;
      if (!b1 && t > .28) { b1 = true; a.body.scale.multiplyScalar(.58); api.kill && api.kill(a); api.bleed && api.bleed(mouth, .35, 3, 0, 0, hem, vol); api.smear && api.smear(0, .12 * vol); }
      if (!b2 && t > .76) { b2 = true; api.bleed && api.bleed(mouth, .30, 2, 0, 0, hem, vol); api.gone(a); grabbed = null; mind.energy = clamp(mind.energy + .18, 0, 1); }
    }, then: () => { if (grabbed === G) { api.gone(a); grabbed = null; } food = 0; prey = null; huntRest = rnd(8, 16); rest(rnd(1, 2.5)); } });
  }
  // it takes its catch to a quiet place in its jaws, lays it down and tears it apart
  const N_BITES = 8;
  // ---- one blow and it is over (Brachydios): a pounder from above, a hook, the head, or the landing of a jump. It never picks the body up
  const BLOW = (W.smash || []).map(q => { const s = q.b ? { b: by[q.b] || by[q.b.slice(0, 2) + "03"] || by[q.b.slice(0, 2) + "02"], p: V(), w: V() } : snout, r = { ...q, s, t: .1, z: 0, y: 0 }; let m = -9; for (let t = .15; t < C[q.n].sec - .1; t += 1 / 30) { still(q.n, t); spot(s); const z = s.w.z + wayAt(q.n, t)[1] * K, v = z - 1.3 * s.w.y; if (v > m) { m = v; r.t = t; r.z = z; r.y = s.w.y; } } return r; }); d.blows = BLOW.map(b => [b.n, +b.t.toFixed(2), +b.z.toFixed(2), +b.y.toFixed(2)]);
  function struck(a, how, side = 0) { d.meals++; (d.kills = d.kills || {})[how] = (d.kills[how] || 0) + 1; missed = 0; const cx0 = a.c && isFinite(a.c.x) ? a.c.x : a.x, cz0 = a.c && isFinite(a.c.z) ? a.c.z : a.z; api.seize(a); api.kill && api.kill(a); const s = Math.sin(d.yaw), c = Math.cos(d.yaw); let X = cx0, Z = cz0; if (side) for (const q of [.22, .12]) { const x = cx0 + c * side * q + s * q * .5, z = cz0 - s * side * q + c * q * .5; if (api.inside(x, z) && !(tall[cell(x, z)])) { X = x; Z = z; break; } }
    const y = Math.atan2(X - d.x, Z - d.z) + rnd(-.5, .5), hem = a.SP && a.SP.hem || 0, vol = a.bloodVol ?? 1; grabbed = { a, f: 0, tgt: 0, k: 1, off: V(), laid: !(a.SP && a.SP.tinyMeal), M: V().set(X, 0, Z), D: V().set(-Math.sin(y), 0, -Math.cos(y)), n: 0, arm: [0, 0], c: null }; const g = stone(X, Z); api.bleed && api.bleed(V().set(X, g + .05, Z), .9, 14, 0, 0, hem, vol); api.smear && api.smear(0, .4 * vol); if (api.puff) for (let i = 0; i < 6; i++) api.puff(X + Math.sin(i * 1.05) * .12, g, Z + Math.cos(i * 1.05) * .12, 5, .24); api.stamp && api.stamp(X, Z, .05, 1); api.thump && api.thump(X, Z); }
  /** up to the body, wherever it lies, and eat there */
  function feast(off = .07) { const G = grabbed; if (!G) { rest(1); return; } job = null; /* an old plan to stalk no longer counts */ const X = G.M.x, Z = G.M.z, go = () => { if (grabbed) layDown(true); else rest(1); }, clearOff = () => { d.shoos = (d.shoos || 0) + 1; once("alert", { state: "guard", then: () => feast() }); api.alarm && api.alarm(d.x, d.z, null, .8); }; /* someone stands in the way: it goes round to another side, and every second time it roars them off its kill */ if (off === .07 && (G.go = (G.go || 0) + 1) % 2 === 0) { if (G.go > 5) go(); else clearOff(); return; } walkTo((x, z, y) => { const dx = X - x, dz = Z - z, s = Math.sin(y), c = Math.cos(y); return Math.abs(dx * c - dz * s) < off && Math.abs(dx * s + dz * c - AHEAD) < off && (off > .2 || over(x, z, y, "eat") < .04) && !crowded(x, z, y); }, (x, z) => Math.max(0, Math.abs(Math.hypot(X - x, Z - z) - AHEAD) - off), "calm", "to_food", go, () => off < .2 ? feast(off + .07) : feast()); }
  function smash() {
    job = null; const a = prey; neckOf(a, tn); const f0 = local(tn.x, tn.z)[1]; let b = null, m = 9; for (const q of BLOW) { const e = Math.max(0, Math.abs(f0 - q.z) - .12) * 4 + Math.random() + (q.n === d.lastBlow ? .5 : 0); if (e < m) { m = e; b = q; } } d.lastBlow = b.n; d.tries++; let left = clamp(f0 - b.z, -.18, .32); const sp = 1.15; let done = false, hit = false; lunge = 1;
    once(b.n, { state: "strike", k: 10, sp, end: Math.min(C[b.n].sec, D.act[b.n].getClip().duration), tick: (t, dt) => { if (!done && t < b.t && alive(a)) { neckOf(a, tn); const [l, f] = local(tn.x, tn.z), y = d.yaw + clamp(Math.atan2(l, Math.max(.08, f)), -3.0 * dt, 3.0 * dt); if (okMove(d.x, d.z, y)) d.yaw = y; if (t < b.t * .42) left = clamp(f - b.z, -.18, .32); if (t > b.t * .4) { const q = left * dt * sp / (b.t * .6), X = d.x + Math.sin(d.yaw) * q, Z = d.z + Math.cos(d.yaw) * q; if (okMove(X, Z, d.yaw)) { d.x = X; d.z = Z; } } }
      if (!done && t > b.t - .11 && alive(a)) { spot(b.s); neckOf(a, tn); const h = Math.hypot(b.s.w.x - tn.x, b.s.w.z - tn.z), h2 = Math.hypot(b.s.w.x - a.x, b.s.w.z - a.z); if (Math.min(h, h2) < .24 + (t > b.t ? .08 : 0)) { done = hit = true; struck(a, b.n, b.push || 0); } } if (t > b.t + .15) done = true; },
      then: () => { lunge = null; if (hit) { if (grabbed && grabbed.a.SP && grabbed.a.SP.tinyMeal) crunchTiny(); else once("ready", { state: "eat", end: rnd(.7, 1.2), then: feast }); } else { missed++; if (missed > 2) { missed = 0; d.bad = a; touched = 0; prey = null; huntRest = rnd(7, 12); ready = .8; rest(.6); } else if (alive(a)) { prey = a; d.replan = 0; d.state = "stalk"; stalk(); } else { prey = null; huntRest = rnd(.6, 1.4); rest(.5); } } } });
  }
  function haul() {
    const G = grabbed; if (!G) { rest(1); return; } if (G.a && G.a.SP && G.a.SP.tinyMeal) { crunchTiny(); return; } if (G.a && tooHeavy(G.a)) { throwHeavy(); return; } G.tow = true; d.state = "idle"; let b = -1, bs = -9; const L = G.a.len;
    for (let i = 0; i < 700; i++) { const v = home[Math.random() * home.length | 0], x = api.cx(v % N), z = api.cz(v % N), y = ANG(v / N | 0), r = Math.hypot(x - d.x, z - d.z), s = Math.sin(y), c = Math.cos(y); if (r < .4 || r > 2.2 || deep[v % N] > (W.mealDeep || .02) || !flat(v) || crowded(x, z, y)) continue;
      let ok = true; for (const q of [AHEAD, AHEAD + L * .5, AHEAD + L]) { const X = x + s * q, Z = z + c * q, e = cell(X, Z); if (e < 0 || !api.inside(X, Z) || tall[e] || deep[e] > (W.mealDeep || .02)) { ok = false; break; } } if (!ok) continue;
      let far = 1.5; for (const a of api.prey()) if (alive(a)) far = Math.min(far, Math.hypot(a.x - x, a.z - z)); const back = Math.cos(Math.atan2(x - d.x, z - d.z) - y), t = far * .8 - Math.abs(r - 1) * .7 + back * .5 - Math.abs(wrap(y - d.yaw)) * .2 + rnd(0, .3) - (out(x, z, y) || over(x, z, y, "eat") > .02 ? 2 : 0) + (W.mealDeep ? Math.min(deep[v % N], W.mealDeep) * 20 : 0); if (t > bs) { bs = t; b = v; } }
    if (b < 0) { layDown(); return; } walkTo(...toNode(b), "drag", "drag", layDown, layDown);
  }
  function layDown(here) {
    const G = grabbed; if (!G) { rest(1); return; } if (G.a && G.a.SP && G.a.SP.tinyMeal) { crunchTiny(); return; } way = null; G.tow = false; G.laid = true; G.f = G.tgt = 0; G.n = 0; G.arm = [0, 0]; if (here !== true) { G.D = V().set(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)); G.M = V().set(d.x - G.D.x * AHEAD, 0, d.z - G.D.z * AHEAD); } d.laid = (d.laid || 0) + 1;
    const done = () => { food = 0; prey = null; huntRest = rnd(22, 42); rest(rnd(2, 5)); }, pause = t => once("ready", { state: "eat", end: t, tick: () => { food = grabbed && grabbed.n ? 1 : 0; }, then: () => grabbed ? pick_() : done() }),
      pick_ = () => { let since = .4, y0 = 9, falling = false; once("eat", { sp: .9, end: C.eat.sec - .05, state: "eat", k: 5, tick: (t, dt) => { food = 1; if (!grabbed) return; since += dt; const y = mouth.y - gh(mouth.x, mouth.z), up = y > y0 + .0008; if (y < y0 - .0008) falling = true;   // the teeth close at the lowest point of each tear
        if (G.n < N_BITES && !G.c && since > .9 && (falling && up && y < low_ + .10 || since > 2.6)) { since = 0; G.n++; G.c = { q: snout, t: 0, f0: G.tgt, f1: G.n / N_BITES, p: V(), sc: 1 }; G.tgt = G.c.f1; const hem = G.a.SP && G.a.SP.hem || 0, vol = G.a.bloodVol ?? 1; api.smear && api.smear(0, .4 * vol); api.bleed && api.bleed(mouth, .4, 6, 0, 0, hem, vol); api.puff && !d.depth && api.puff(G.M.x, gh(G.M.x, G.M.z), G.M.z, 2, .05); } if (up) falling = false; y0 = y; }, then: () => grabbed ? pause(rnd(.9, 2)) : done() }); };
    pause(1.5);
  }
  const jq = new T.Quaternion;
  function carry(dt) {
    const G = grabbed; if (!G) return; const a = G.a; G.t = (G.t || 0) + dt;
    if (G.fling) {
      const F = G.fling; F.t += dt;
      // Physical ballistic throw integration WITH strict aquarium glass wall & ceiling bounce!
      F.vy -= F.G * dt;
      F.x += F.vx * dt; F.y += F.vy * dt; F.z += F.vz * dt;
      const mG = clamp(F.span || a.len * .50, .18, .85);
      const xLo = -2.44 + mG, xHi = 2.44 - mG, zLo = -2.92 + mG, zHi = -.08 - mG, yHi = 3.78 - mG * .35;
      if (F.x < xLo) { F.x = xLo; F.vx = Math.abs(F.vx) * .42; F.dir.x = Math.abs(F.dir.x); }
      else if (F.x > xHi) { F.x = xHi; F.vx = -Math.abs(F.vx) * .42; F.dir.x = -Math.abs(F.dir.x); }
      if (F.z < zLo) { F.z = zLo; F.vz = Math.abs(F.vz) * .42; F.dir.z = Math.abs(F.dir.z); }
      else if (F.z > zHi) { F.z = zHi; F.vz = -Math.abs(F.vz) * .42; F.dir.z = -Math.abs(F.dir.z); }
      if (F.y > yHi) { F.y = yHi; F.vy = -Math.abs(F.vy) * .35; }
      const gNow = stone(F.x, F.z) + .045;
      const landed = F.t > .12 && F.y <= gNow;
      if (landed) F.y = gNow;
      if (api.toss) api.toss(a, hv.set(F.x, F.y, F.z), F.dir, clamp((F.roll0 ?? 1.45) + F.spin * F.t, -2.6, 2.6), dt);
      // Secondary exact-vertex glass guard after pose so ZERO protruding tail/head vertices pass through glass!
      if (window.Bounds3D && a.exactBounds) {
        Bounds3D.update(a.exactBounds);
        const gc = Bounds3D.glassCorrection(a.exactBounds, .03);
        if (gc.hit) { F.x += gc.dx; F.y += gc.dy; F.z += gc.dz; }
      }
      if (landed || F.t > F.T + .6) {
        const lx = clamp(F.x, xLo, xHi), lz = clamp(F.z, zLo, zHi);
        G.fling = null; G.laid = true; G.f = G.tgt = 0; G.n = 0; G.arm = [0, 0]; G.c = null;
        const gY = stone(lx, lz), hem = a.SP && a.SP.hem || 0, vol = a.bloodVol ?? 1, mk = clamp(F.mass || a.mass || 1, .5, 1.8);
        // Preserve flight heading (+F.dir) on landing — NEVER flip 180 degrees end-for-end!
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
    if (!G.laid) { G.k = Math.min(1, G.k + dt / .28); gripPos(hv); if (G.off) hv.addScaledVector(G.off, 1 - ease(G.k)); hv.y = Math.max(hv.y, stone(hv.x, hv.z) + Math.max(.07, (a.h || .25) * .24)); a.byHandsGrip = !!G.byHands; api.drag(a, hv, d.yaw, 2.0, dt, true, (by[UP_HEAD_NAME] || by[W.head]).getWorldQuaternion(jq)); return; }
    a.byHandsGrip = false;
    if (G.skid) {
      // Real terrain-slope gravity + friction sliding on impact so carcasses settle downhill naturally!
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
    G.f = Math.min(G.tgt, G.f + dt * .45); const c = G.c; if (c) { c.t += dt; c.p.copy(mouth); c.sc = 1 - ease((c.t - .55) / .5); if (c.t > 1.05) G.c = null; }
    api.lay(a, G.M, G.D, G.f, dt, G.c); if (G.f >= .999 && !G.c) { api.gone(a); grabbed = null; }
  }

  // ---- the jump: a real throw, only when the whole arc and the landing are free
  function tryJump() {
    if (hop > 0 || afloat || !prey || !alive(prey)) return false; leadTarget(prey, tn, .65); const r = Math.hypot(tn.x - d.x, tn.z - d.z); if (r < strike.z + .32 || r > 2.2) return false; const yaw = Math.atan2(tn.x - d.x, tn.z - d.z); if (Math.abs(wrap(yaw - d.yaw)) > (W.smash ? 1.3 : .55) || !fits(d.x, d.z, yaw)) return false;
    for (const back of [strike.z + .02, strike.z + .1, strike.z - .06]) { const e = r - back, x = d.x + Math.sin(yaw) * e, z = d.z + Math.cos(yaw) * e; if (SWIM && deep[cell(x, z)] > .1 || !fits(x, z, yaw) || over(x, z, yaw, "stand") > .03 || near({ x, z, yaw }) < 0 || crowded(x, z, yaw, prey)) continue; const G = 8.5, H = .08 + .10 * e, y0 = d.y, y1 = gh(x, z), up = Math.sqrt(2 * G * H), T1 = (up + Math.sqrt(Math.max(.01, up * up + 2 * G * (y0 - y1)))) / G; if (y1 - y0 > H * .6) continue;
      let clearWay = true; const s = Math.sin(yaw), c = Math.cos(yaw); for (let u = 0; u <= 1.001 && clearWay; u += .1) { const t = u * T1, X = mix(d.x, x, u), Z = mix(d.z, z, u), Y = y0 + up * t - G * t * t / 2; if (foeRub(X, Z, yaw) || over(X, Z, yaw, "stand") > .06) { clearWay = false; break; } for (let i = 0; i < S.length; i += 3) { const dx = S[i] * .08 - X, dz = -S[i + 1] * .08 - Z; if (dx * dx + dz * dz > .35) continue; const l = dx * c - dz * s, f = dx * s + dz * c, y = S[i + 2] * .08 - Y; if (Math.abs(l) < .33 * JS && f > -.6 * JS && f < .5 * JS && y > -.02 && y < .72 * JS) { clearWay = false; break; } } if (Math.abs(X) > 2.15 || Z > -.35 || Z < -2.6) clearWay = false; for (const q of [[0, 0], [.27 * JS, 0], [-.27 * JS, 0], [0, .3 * JS], [0, -.4 * JS]]) if (stone(X + q[0] * c + q[1] * s, Z - q[0] * s + q[1] * c) > Y + .06 && u > .15 && u < .85) clearWay = false; }
      if (!clearWay) continue; hop = W.smash ? rnd(8, 12) : rnd(14, 22); d.jumps++; const y00 = d.yaw; once("leap", { state: "crouch", sp: 1.1, end: W.spring, scale: 0, k: 12, tick: t => { const u = ease(t / W.spring); const q = y00 + wrap(yaw - y00) * u; if (okMove(d.x, d.z, q)) d.yaw = q; }, then: () => { for (const f of feet) api.puff && api.puff(f.w.x, f.w.y, f.w.z, 5, .2); jump = { t: 0, T: T1, x0: d.x, z0: d.z, x1: x, z1: z, y0: d.y, y1, up, G }; air = d.y; d.state = "jump"; } }); return true; }
    return false;
  }
  // ---- water dive (Lagiacrus & Mizutsune): predatory dive + water-impact jaw-grab, and steep-bank entry dive
  function diveArc(x0, z0, yaw, tx, tz, but) {
    const e = cell(tx, tz); if (e < 0 || !inPool(tx, tz) || deep[e] < SWIM.from || tall[e]) return null;
    if (!fits(tx, tz, yaw) || near({ x: tx, z: tz, yaw }) < 0 || pokes(tx, tz, yaw, "stand") || crowded(tx, tz, yaw, but)) return null;
    const dist = Math.hypot(tx - x0, tz - z0); if (dist < .52 || dist > 2.65) return null;
    if (!room(x0, z0, yaw, Math.min(.22, dist * .3))) return null;
    const yBase = stone(x0, z0), y0 = diveZeroHip ? yBase + HIP_BASE * K : yBase;
    const ySurf = Math.max(gh(tx, tz) + SWIM.clear, level() - SWIM.top * .6), y1 = diveZeroHip ? ySurf : Math.max(gh(tx, tz), ySurf - HIP_BASE * K);
    const G = 6.2, top = Math.max(y0, level()) + clamp(.20 + dist * .14, .24, .50), up = Math.sqrt(2 * G * Math.max(.08, top - y0)), T1 = (up + Math.sqrt(Math.max(.02, up * up + 2 * G * (y0 - y1)))) / G;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (let u = .06; u <= .94; u += .08) {
      const t = u * T1, ax = mix(x0, tx, u), az = mix(z0, tz, u), ay = y0 + up * t - G * t * t / 2;
      if (Math.abs(ax) > 2.28 || az > -.22 || az < -2.78 || over(ax, az, yaw, "stand") > .06 || foeRub(ax, az, yaw)) return null;
      for (let i = 0; i < S.length; i += 3) { const dx = S[i] * .08 - ax, dz = -S[i + 1] * .08 - az; if (dx * dx + dz * dz > .55) continue; const l = dx * c - dz * s, f = dx * s + dz * c, h = S[i + 2] * .08 - ay; if (Math.abs(l) < .26 * JS && f > -.52 * JS && f < .65 * JS && h > .02 && h < .55 * JS) return null; }
      if (u > .18 && u < .88 && stone(ax, az) > (diveZeroHip ? ay - .06 : ay + .04)) return null;
    }
    return { t: 0, T: T1, x0, z0, x1: tx, z1: tz, y0, y1, up, G, dive: true, zeroHip: diveZeroHip, yaw };
  }
  function diveImpact(J) {
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw);
    api.splash && api.splash(d.x, .09); api.sip && api.sip(d.x, d.z, 3.2);
    if (moves && moves.burst) { moves.burst(d.x, d.z, 1.15); moves.burst(d.x + s * .35, d.z + c * .35, .85); }
    sw = 1; afloat = true; gl = gh(d.x, d.z); sy = Math.max(gl + SWIM.clear, Math.min(level() - SWIM.top, J.zeroHip ? J.y1 : J.y1 + HIP_BASE * K)); svy = -.28; wp = tilt; tilt = 0; wr = 0; d.y = sy; d.dives = (d.dives || 0) + 1;
    const findWaterPrey = rad => { const cand = J.prey ? [J.prey, ...api.prey().filter(q => q !== J.prey)] : api.prey(); for (const q of cand) { if (!alive(q)) continue; neckOf(q, tn); const dm = Math.hypot(mouth.x - tn.x, mouth.z - tn.z), df = Math.hypot(d.x + s * strikeW.z * .55 - tn.x, d.z + c * strikeW.z * .55 - tn.z); if (Math.min(dm, df) < rad && Math.abs(mouth.y - tn.y) < .50) return q; } return null; };
    const snapInWater = target => {
      let hit = false, done = false; lunge = 1; d.tries++; d.triesW = (d.triesW || 0) + 1;
      once("swim_bite", { state: "grab", k: 12, sp: 1.35, scale: 1, tick: (t, dt) => {
        if (!done && t < strikeW.t && alive(target)) { neckOf(target, tn); const [l, f] = local(tn.x, tn.z), y = d.yaw + clamp(Math.atan2(l, Math.max(.1, f)), -2.6 * dt, 2.6 * dt); if (okMove(d.x, d.z, y)) d.yaw = y; }
        if (!done && t < strikeW.t + .22) { const cand = [target, ...api.prey().filter(q => q !== target)]; for (const q of cand) { if (!alive(q)) continue; neckOf(q, tn); if (Math.hypot(mouth.x - tn.x, mouth.z - tn.z) < .36 && Math.abs(mouth.y - tn.y) < .48) { hit = done = true; q.hard = 0; prey = q; d.meals++; d.mealsW = (d.mealsW || 0) + 1; d.diveHits = (d.diveHits || 0) + 1; missed = 0; grabbed = { a: q, f: 0, k: 0, off: tn.clone().sub(mouth) }; api.seize(q); api.smear && api.smear(0, .35); if (moves && moves.burst) moves.burst(tn.x, tn.z, .85); break; } } }
        if (t > strikeW.t + .22) done = true;
      }, then: () => { lunge = null; if (hit) once("swim_idle", { state: "carry", end: rnd(.5, 1.0), then: haul }); else if (alive(J.prey)) { prey = J.prey; d.replan = 0; d.state = "stalk"; stalk(); } else rest(rnd(.4, 1.0)); } });
    };
    const hit0 = J.prey && !J.airSnatch ? findWaterPrey(.36) : null;
    if (hit0) { snapInWater(hit0); return; }
    if (grabbed && grabbed.a && grabbed.a.SP && grabbed.a.SP.tinyMeal) { crunchTiny(); return; }
    const inClip = C.dive_in ? "dive_in" : "swim_idle";
    const inEnd = C.dive_in ? C.dive_in.sec * .94 : .45;
    once(inClip, { state: J.prey ? "stalk" : "swim", k: 10, sp: J.prey ? 1.65 : 1.25, scale: C.dive_in ? .5 : 0, end: inEnd, tick: t => { if (J.prey && !J.airSnatch && !grabbed && t < .55) { const q = findWaterPrey(.36); if (q) snapInWater(q); } }, then: () => { if (grabbed) haul(); else if (J.prey && alive(J.prey)) { prey = J.prey; d.replan = 0; d.state = "stalk"; stalk(); } else if (J.then) J.then(); else rest(rnd(.3, .8)); } });
  }
  /** Vertical water-to-air breach snatch (Lagiacrus & Mizutsune): launch steeply out of deep water to grab flying prey overhead */
  function tryAirSnatch(a) {
    if (!SWIM || !W.dive || !C.breach || !afloat || act || jump || grabbed || diveCD > 0 || !alive(a)) return false;
    if (!(a.SP && a.SP.fly && a.y > level() + .06 && a.y < level() + 1.35)) return false;
    if (depthAt(d.x, d.z) < SWIM.from * .75 || depthAt(a.x, a.z) < SWIM.from * .70) return false;
    const tx = clamp(a.x + Math.sin(a.yaw) * (a.sp || 0) * .35, -2.15, 2.15), tz = clamp(a.z + Math.cos(a.yaw) * (a.sp || 0) * .35, -2.65, -.30);
    const dist = Math.hypot(tx - d.x, tz - d.z); if (dist > 1.75) return false;
    const yaw = dist > .06 ? Math.atan2(tx - d.x, tz - d.z) : d.yaw;
    if (depthAt(tx, tz) < SWIM.from * .70 || !fits(tx, tz, yaw)) return false;
    const y0 = Math.max(gh(d.x, d.z) + SWIM.clear, sy), y1 = Math.max(gh(tx, tz) + SWIM.clear, level() - SWIM.top * .6);
    const top = clamp(a.y + .06, level() + .52, level() + 1.32), G = 6.8, up = Math.sqrt(2 * G * Math.max(.22, top - y0)), T1 = (up + Math.sqrt(Math.max(.04, up * up + 2 * G * (y0 - y1)))) / G;
    diveCD = rnd(9, 16); way = null; job = null; rate = 0; d.yaw = yaw; d.tries++; d.triesW = (d.triesW || 0) + 1;
    api.splash && api.splash(d.x, .11); api.sip && api.sip(d.x, d.z, 3.8);
    if (moves && moves.burst) moves.burst(d.x, d.z, 1.35);
    const at0 = who === "lagiacrus" ? .08 : 0;
    const J = { t: 0, T: T1, x0: d.x, z0: d.z, x1: tx, z1: tz, y0, y1, up, G, airSnatch: true, zeroHip: true, yaw, prey: a, caught: false, plunged: false, sp: (C.breach.sec * .88 - at0) / Math.max(.35, T1) };
    J.land = () => diveImpact(J);
    jump = J; air = y0; d.state = "jump"; start("breach", at0);
    return true;
  }
  function launchDive(J, divePrey, onAfter) {
    diveCD = divePrey ? rnd(10, 18) : rnd(8, 14); way = null; job = null; rate = 0;
    const goClip = C.dive_go ? "dive_go" : "leap", springEnd = C.dive_go ? C.dive_go.sec : W.spring, y00 = d.yaw;
    once(goClip, { state: divePrey ? "crouch" : "dive", sp: C.dive_go ? 1.4 : 1.1, end: springEnd, scale: C.dive_go ? .45 : 0, k: 10, tick: t => {
      const u = ease(t / Math.max(.2, springEnd * .6)), q = y00 + wrap(J.yaw - y00) * u; if (okMove(d.x, d.z, q)) d.yaw = q;
      if (divePrey && alive(divePrey) && t < springEnd * .45) { leadTarget(divePrey, tn, clamp(J.T + (springEnd - t) / 1.4, .35, 1.15), true); const ny = Math.atan2(tn.x - d.x, tn.z - d.z), r = Math.hypot(tn.x - d.x, tn.z - d.z), tx = d.x + Math.sin(ny) * Math.max(.55, r - strikeW.z * .4), tz = d.z + Math.cos(ny) * Math.max(.55, r - strikeW.z * .4); const j2 = diveArc(d.x, d.z, ny, tx, tz, divePrey); if (j2) Object.assign(J, j2); }
    }, then: () => {
      for (const f of feet) api.puff && api.puff(f.w.x, f.w.y, f.w.z, 5, .2);
      J.x0 = d.x; J.z0 = d.z; J.prey = divePrey; J.then = onAfter; J.land = () => diveImpact(J);
      if (J.zeroHip && by.BD00) { by.BD00.getWorldPosition(hv); const y0 = Math.max(J.y0, hv.y), top = Math.max(y0, level()) + clamp(.18 + Math.hypot(J.x1 - J.x0, J.z1 - J.z0) * .12, .20, .44); J.y0 = y0; J.up = Math.sqrt(2 * J.G * Math.max(.06, top - y0)); J.T = (J.up + Math.sqrt(Math.max(.02, J.up * J.up + 2 * J.G * (y0 - J.y1)))) / J.G; }
      J.plunged = false; jump = J; air = J.y0; d.state = divePrey ? "jump" : "dive";
      start(C.dive_arc ? "dive_arc" : (C.dive ? "dive" : "leap"), 0);
      d.diveFrom = [+J.x0.toFixed(2), +J.z0.toFixed(2), +J.x1.toFixed(2), +J.z1.toFixed(2), +J.T.toFixed(2)];
    } });
  }
  function tryPredatoryDive(a) {
    if (!SWIM || !W.dive || diveCD > 0 || sw >= .25 || afloat || act || jump || grabbed || !alive(a)) return false;
    if (depthAt(a.x, a.z) < SWIM.from) return false;
    const r0 = Math.hypot(a.x - d.x, a.z - d.z); if (r0 < .65 || r0 > 2.5) return false;
    const estT = clamp(r0 / 2.2 + .42, .45, 1.15); leadTarget(a, tn, estT, true);
    const px = tn.x, pz = tn.z, dist = Math.hypot(px - d.x, pz - d.z), yaw = Math.atan2(px - d.x, pz - d.z);
    if (dist < .62 || dist > 2.55 || Math.abs(wrap(yaw - d.yaw)) > 1.15 || !fits(d.x, d.z, yaw)) return false;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const back of [strikeW.z * .45, strikeW.z * .25, 0, strikeW.z * .65]) {
      const e = dist - back; if (e < .55 || e > 2.5) continue;
      const J = diveArc(d.x, d.z, yaw, d.x + s * e, d.z + c * e, a);
      if (J) { launchDive(J, a, null); return true; }
    }
    return false;
  }
  function tryBankDive() {
    if (!SWIM || !W.dive || diveCD > 0 || sw >= .22 || afloat || act || jump || grabbed || !way || rate < .22 || way.end - way.t < .5) return false;
    if (["to_bed", "to_water", "to_bask", "shelter", "ashore", "drag"].includes(d.state)) return false;
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), h0 = stone(d.x, d.z), h35 = gh(d.x + s * .35, d.z + c * .35), drop = h0 - h35;
    const q = along(way, Math.min(way.end, way.t + 1.1));
    const headedIn = depthAt(q.x, q.z) >= SWIM.from || depthAt(d.x + s * .85, d.z + c * .85) >= SWIM.from;
    if (!headedIn || !(drop > .14 || h0 > level() + .12 && depthAt(d.x + s * .55, d.z + c * .55) >= SWIM.from * .7)) return false;
    const yaw = Math.atan2(q.x - d.x, q.z - d.z); if (Math.abs(wrap(yaw - d.yaw)) > .65 || !fits(d.x, d.z, yaw)) return false;
    const sy_ = Math.sin(yaw), cy_ = Math.cos(yaw), endP = way.p[way.p.length - 1], endSt = d.state, endPace = pace, endAfter = after, keepPrey = d.state === "stalk" && alive(prey) ? prey : null;
    for (const e of [.95, 1.15, .75, 1.35]) {
      const tx = d.x + sy_ * e, tz = d.z + cy_ * e;
      const J = diveArc(d.x, d.z, yaw, tx, tz, keepPrey);
      if (J) {
        const resume = () => { if (keepPrey && alive(keepPrey)) { prey = keepPrey; d.state = "stalk"; stalk(); } else { const v = near(endP); if (v >= 0) walkTo(...toNode(v), endPace, endSt, endAfter || (() => rest(1)), () => rest(1)); else if (endAfter) endAfter(); else rest(1); } };
        launchDive(J, null, resume); return true;
      }
    }
    return false;
  }
  function land() { const own = jump && jump.land; jump = null; air = 0; if (own) { gl = sy = d.y; own(); return; } for (const f of feet) { spot(f); api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, 12, .26); api.stamp && api.stamp(f.w.x, f.w.z, .022, .8); } for (let i = 0; i < 6; i++) { const a = i * 1.05; api.puff && api.puff(d.x + Math.sin(a) * .24, d.y, d.z + Math.cos(a) * .24, 5, .22); } api.thump && api.thump(d.x, d.z); hop = W.smash ? rnd(8, 12) : rnd(14, 22);
    once("leap_land", { state: "land", scale: 0, sp: 1.2, k: 14, tick: t => { if (W.smash) { if (t < .5 && !grabbed && alive(prey)) { neckOf(prey, tn); const [l, f] = local(tn.x, tn.z); if (Math.abs(l) < .30 && f > -.05 && f < BLOW[0].z + .16) struck(prey, "jump"); } } else if (t > .15 && t < 1.2 && inReach(.08)) snap(); }, then: () => { if (grabbed) feast(); else if (alive(prey)) { d.state = "stalk"; stalk(); } else giveUp(rnd(1.5, 3.5)); } }); }

  // ---- choosing what to do, from what the brain asks for
  // lying down puts the head on the ground in front: never sleep where that is water
  // W.bed: [x, z] points of the body that lie on the ground. It only lies down where they are all about level (the flattest places it can reach)
  let bedMax = -1; const lump = (x, z, yaw) => { const s = Math.sin(yaw), c = Math.cos(yaw), L = level4(x, z, s, c), mid = (W.stance[1] + W.stance[3]) / 2 * K; if (!L) return 9; let m = 0; for (const [px, pz] of W.bed) { const X = x + (px * c + pz * s) * K, Z = z + (pz * c - px * s) * K, e = cell(X, Z); if (e < 0 || tall[e]) return 9; m = Math.max(m, Math.abs(stone(X, Z) - L[0] - L[1] * (pz * K - mid) - L[2] * px * K)); } return m; };
  const lumpy = (x, z, yaw) => { if (!W.bed) return false; if (bedMax < 0) { const l = dry.map(v => lump(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))).sort((a, b) => a - b); bedMax = Math.max(.02, l[Math.min(l.length - 1, Math.max(12, l.length * .04 | 0))] || 9); d.bedMax = [bedMax, l[0], l.length]; } return lump(x, z, yaw) > bedMax + .004; };
  let beds = null, bedT = 0; const soaks = (x, z, yaw, soft) => { if (pokes(x, z, yaw, "lie") || !soft && lumpy(x, z, yaw)) return true; if (W.dryBed) { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [px, pz] of TRUNK) { const X = x + px * c + pz * s, Z = z - px * s + pz * c; if (inPool(X, Z) && gh(X, Z) < level() + .01) return true; } } for (const f of [.25 * SZ, .4 * SZ, .55 * SZ, .7 * SZ]) { const X = x + Math.sin(yaw) * f, Z = z + Math.cos(yaw) * f; if (inPool(X, Z) && gh(X, Z) < level() + .01) return true; } return false; };
  let o2 = 1, airWait = 0, baskT = W.bask ? rnd(60, 140) : 1e9, baskLeft = 0; const nose_ = V();
  /** real air: under water it runs out, with its mouth above it comes back */
  function breath(dt) { airWait -= dt; nose_.copy(mouth); const wet = inPool(nose_.x, nose_.z) && nose_.y < level() - .004; o2 = clamp(o2 + (wet ? -dt / (SWIM ? SWIM.air : 45) : dt / 4), 0, 1); if (SWIM) up = o2 < .4 || up && o2 < .98; d.o2 = o2; d.wet = wet; d.o2min = Math.min(d.o2min ?? 1, o2); }
  // its own sleeping place in this tank (beds.js), the way the user drew it: the reachable spot whose body lies closest to it, head the same way
  let ownFor = null, ownV = -1, ownT = 0; const own = () => { const q = api.bed && api.bed.land; if (!q) return -1; if (ownFor !== dry) { ownFor = dry; ownV = -1; let bs = 9; const zs = BODY.map(b => b[1]), m = (Math.min(...zs) + Math.max(...zs)) / 2; for (const v of dry) { const a = ANG(v / N | 0), x = api.cx(v % N), z = api.cz(v % N), e = Math.hypot(x + Math.sin(a) * m - q[0], z + Math.cos(a) * m - q[1]) + .3 * Math.abs(wrap(a - q[2])); if (e < bs && !soaks(x, z, a, true) && (!W.bed || (lumpy(x, z, a), e + 14 * Math.max(0, lump(x, z, a) - bedMax)) < bs)) { d.ownLump = W.bed ? lump(x, z, a) : 0; bs = e + (W.bed ? 14 * Math.max(0, d.ownLump - bedMax) : 0); ownV = v; } } d.ownBed = ownV < 0 ? null : [api.cx(ownV % N), api.cz(ownV % N), wrap(ANG(ownV / N | 0)), bs]; } return ownV; };
  function decide(o, dt) {
    baskT -= dt; if (moves && moves.decide(o, dt)) return;
    const wetSky = api.rain ? api.rain() || 0 : 0; if (wetSky > .04) raining = true; else if (wetSky < .015) raining = false;
    const T0 = mind.thirst, free = d.state === "idle" && !act && !way && !job;
    if (d.state === "bask") { baskLeft -= dt; if (o.rest) { d.state = "sleep"; return; } if (baskLeft < 0 || touched > .45 || raining || o.chase > .6 && mind.energy < .3) { baskT = rnd(150, 300); once("sleep_end", { sp: touched > .45 ? 1.4 : 1, k: W.soft || 6, then: () => rest(rnd(1, 3)) }); touched = 0; } return; }
    if (d.state === "sleep") touched = 0; if (touched > .45 && !act && !jump && !grabbed) { const hard = touched > .9; touched = 0; way = null; job = null; rate = 0; if (d.state === "sleep") { once("sleep_end", { sp: 1.4, k: W.soft || 6, then: guard }); return; } prey = null; huntRest = Math.max(huntRest, 8); if (hard && Math.random() < .35) once("flinch", { sp: 1.2, end: 1.6, state: "flinch", then: guard }); else guard(); return; }
    if (d.state === "sleep") { if (!o.rest) once("sleep_end", { k: W.soft || 6, then: () => once("look", { k: W.soft || 6, then: () => rest(1) }) }); return; }
    if (o.rest && !act && !jump && !grabbed && d.state !== "stalk") { if (way && d.state !== "to_bed") { slow = true; return; } if (way || job) return; const v = own(), there = v >= 0 && Math.hypot(api.cx(v % N) - d.x, api.cz(v % N) - d.z) < .22 && Math.abs(wrap(ANG(v / N | 0) - d.yaw)) < .4; if (v >= 0 && !there && ownT < 6) { ownT++; d.state = "to_bed"; walkTo(...toNode(v), "calm", "to_bed", () => rest(.1), () => { timer = 2; d.state = "idle"; }); return; } if (!there && (d.depth > .02 || soaks(d.x, d.z, d.yaw))) { if (!beds) beds = dry.filter(v => !soaks(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))); if ((bedT = (bedT || 0) + 1) < 6 && beds.length) { goNearest(beds, "to_bed", () => rest(.1)); return; } if (soaks(d.x, d.z, d.yaw)) { bedT = 0; rest(4); return; } } bedT = 0; ownT = 0; d.naps++; once("sleep_start", { state: "settle", then: () => { d.state = "sleep"; } }); return; }
    if (SWIM && W.dive && C.breach && afloat && !act && !jump && !grabbed && diveCD <= 0 && !raining && mind.energy < .88) {
      for (const q of api.prey()) if (alive(q) && q.SP && q.SP.fly && q.y > level() + .06 && tryAirSnatch(q)) return;
    }
    if (d.state === "stalk" && !act && !raining) { d.chaseT += dt; if (!alive(prey)) { slow = true; if (!way) giveUp(5); return; } if (tryAirSnatch(prey)) { job = null; return; } if (tryPredatoryDive(prey)) { job = null; return; } if (way) { neckOf(prey, tn); d.replan = (d.replan || 0) - dt; const mv = Math.hypot(tn.x - d.aim[0], tn.z - d.aim[1]); if (inReach(.02)) { way = null; job = null; reachOut(); return; } if (o.jump) leap = 4; if (((leap -= dt) > 0 || hop <= 0 && Math.hypot(tn.x - d.x, tn.z - d.z) > strike.z + .35) && !job && tryJump()) { job = null; return; } if (SWIM && W.dive && !afloat && tryBankDive()) return; if (mv > .08 && !job && d.replan < 0 && way.end - way.t > .25) { d.replan = .22; stalk(); } if (d.chaseT > 34) { job = null; giveUp(rnd(10, 16)); } } else if (!job) stalk(); return; }
    if (raining && way && !fled && !job && !grabbed) { slow = true; prey = null; if (rate < .06) rest(0); return; }
    if (SWIM && W.dive && way && !act && !jump && !grabbed && !afloat && tryBankDive()) return;
    if ((d.state === "walk" || d.state === "to_water" && T0 < .85) && !raining && way && !job && rate > .16 && (o.chase > .14 || mind.hunger > .62) && huntRest <= 0) { const a = pick(); if (a && a !== d.bad && Math.hypot(a.x - d.x, a.z - d.z) < 3.8) { prey = a; d.chaseT = 1; d.replan = 0; stalk(); return; } huntRest = 1.2; }
    if (!SWIM && o2 < .3 && d.depth > .02 && !act && !jump && !grabbed && d.state !== "surface" && airWait < 0) { airWait = 4; way = null; job = null; prey = null; d.airs = (d.airs || 0) + 1; goNearest(dry, "surface", () => rest(rnd(2, 4))); return; } if (d.state === "surface") return; if (free && grabbed) { W.smash ? feast() : layDown(); return; } if (!free) return; timer -= dt; boredom += dt;
    if (raining) {
      if (!fled) { fled = true; inDen = false; prey = null; if (dens.length && (!wade.length || Math.random() < .75)) goNearest(dens, "shelter", () => { inDen = true; d.shelters = (d.shelters || 0) + 1; rest(rnd(4, 9)); }); else paddle(); return; }
      if (timer > 0) return; const q = Math.random(); if (!inDen && dens.length && q < .4) fled = false; else if (q < .3) once("look", { then: () => rest(rnd(4, 10)) }); else timer = rnd(4, 10); return;
    }
    if (fled) { fled = inDen = false; once("look", { then: () => rest(rnd(1, 3)) }); return; }
    if ((o.chase > .14 || mind.hunger > .62 && T0 < .88) && huntRest <= 0) { prey = pick(); if (prey) { d.chaseT = 0; d.replan = 0; d.state = "stalk"; stalk(); return; } huntRest = 1.2; }
    if (starving() && (bugRest -= dt) <= 0 && api.flies) { let bd = 6, up = false; for (const q of api.flies()) { const r = Math.hypot(q.x - d.x, q.z - d.z) + (q.noGo > time ? 4 : 0) + Math.max(0, q.y - d.y - 1.2); if (q.upT > 0) up = true; else if (r < bd) { bd = r; bug = q; } } if (!bug && up) { ready = .5; return; } if (bug) { bugT = time; d.chases = (d.chases || 0) + 1; chaseBug(); return; } bugRest = 1; } else if (starving() && bugRest > 0 && bugRest < 4) return;
    if (W.bask && baskT < 0 && mind.energy > .3) { baskT = 25; const L = level() + .02, wetness = v => { const x = api.cx(v % N), z = api.cz(v % N), a = ANG(v / N | 0), s = Math.sin(a), c = Math.cos(a); let w = 0; for (const [px, pz] of BODY) for (const g of [1, 1.3]) { const X = x + (px * c + pz * s) * g, Z = z + (pz * c - px * s) * g, e = cell(X, Z); if (e < 0 || tall[e]) w += g > 1 ? .5 : 1; else if (gh(X, Z) < L) w += pz < 0 ? .5 : 1; } return w; };   // its body dry and room round it; the tail may lie at the water
      let spots_ = []; for (let i = 0; i < 700; i++) { const v = dry[Math.random() * dry.length | 0]; if (v !== undefined && !soaks(api.cx(v % N), api.cz(v % N), ANG(v / N | 0)) && !crowded(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))) spots_.push([wetness(v), v]); } spots_.sort((a, b) => a[0] - b[0]); d.sunny = spots_.length ? [dry.length, spots_[0][0], BODY.length] : [dry.length]; spots_ = spots_.slice(0, 14).map(q => q[1]);
      if (spots_.length) { walkTo(...toNode(spots_[Math.random() * spots_.length | 0]), "calm", "to_bask", () => { if (d.depth > .02 || soaks(d.x, d.z, d.yaw)) { rest(1); return; } once("sleep_start", { state: "settle", then: () => { d.state = "bask"; baskLeft = rnd(...W.bask); d.basks = (d.basks || 0) + 1; } }); }, () => { timer = 2; d.state = "idle"; }); return; } }
    if (timer > 0) return;
    if (T0 > .4 && thirstRest <= 0 && T0 > mind.hunger - .15) { timer = 1.5; goDrink(); return; }
    if (wade.length && Math.random() < (SWIM ? afloat ? .68 : .4 : .07)) { boredom = 0; paddle(); return; }
    if (o.forward > .3 && Math.random() < .7 || boredom > (W.bored || 25)) { boredom = 0; timer = 1; wander(o.turn); return; }
    const q = Math.random(); if (q < .3) once("look", { then: () => rest(rnd(1, 4)) }); else timer = rnd(2, 6);
  }
  let slow = false;
  function guard() { once("alert", { state: "guard", then: () => { ready = 2; rest(rnd(1.5, 3)); } }); }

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
  const neckQ = [], q1 = new T.Quaternion, q2 = new T.Quaternion, sideAx = V(); let tilt = 0;
  const legs = feet.flatMap(f => f.chain), legQ = legs.map(b => b.quaternion.clone()), jv = V(), ev = V(), gv = V(), q3 = new T.Quaternion; let bent = false; const FLEX = TOP ? Math.max(.10, LEG * .6) : .06; d.legs = { LEG, BELLY, HANGS, STEP: RISE, FLEX, stone, Rk, N, home: () => home, go: v => { if (act || job) return false; way = null; walkTo(...toNode(v), 'calm', 'walk', () => rest(.6)); return true; } };
  /** a foot that carries weight stays where it was put, at the height of the sand under it: the leg bends to reach it */
  function plant(dt) {
    legs.forEach((b, i) => legQ[i].copy(b.quaternion)); bent = true;
    const airb = !!(jump || act && (act.n === "leap" && act.t > W.spring - .06 || act.n === "dive_go" && act.t > diveSpring - .06 || act.n === "dive" || act.n === "dive_arc" || act.n === "dive_in"));
    const ikW = airb ? 0 : (SWIM ? 1 - ease((sw - .12) / .55) : 1);
    for (const f of feet) {
      spot(f); let lf = gv.copy(f.w).applyMatrix4(hold_.copy(D.g.matrixWorld).invert()).y + .1 * K; const st = STEP && STEP[d.clip] && D.w[d.clip] > .5 && STEP[d.clip][feet.indexOf(f)], sq = st && st[Math.min(47, D.act[d.clip].time / C[d.clip].sec * 48 | 0)], on = ikW > .18 && (sq ? sq.on : lf < (f.on ? .016 : .009)); if (sq) lf = sq.on ? 0 : Math.max(lf, sq.h * Math.min(.6, d.clip === "walk" ? gait : gaitT));
      if (on && !f.on) { f.ax = f.w.x + f.ox; f.az = f.w.z + f.oz; } f.on = on; let tx = 0, ty = 0, tz = 0;
      if (on) { tx = f.ax - f.w.x; tz = f.az - f.w.z; const m = Math.hypot(tx, tz), lim = W.slack || .07; if (m > lim) { f.ax = f.w.x + tx * lim / m; f.az = f.w.z + tz * lim / m; tx = f.ax - f.w.x; tz = f.az - f.w.z; } f.ox = tx * ikW; f.oz = tz * ikW; }
      else { f.ox = damp(f.ox, 0, 9, dt); f.oz = damp(f.oz, 0, 9, dt); }
      const FX = f.w.x + f.ox, FZ = f.w.z + f.oz, top = on || !TOP ? stone(FX, FZ) : Math.max(stone(FX, FZ), stone(FX + d.vx * .16, FZ + d.vz * .16));   // a foot in the air rises before it reaches the stone
      ty = ikW < .01 ? 0 : clamp(top + Math.max(0, lf) - f.w.y, -FLEX, FLEX) * ikW; f.oy = damp(f.oy, ty, 20, dt); f.top = top; if (Math.abs(f.ox) + Math.abs(f.oy) + Math.abs(f.oz) < .0012) continue;
      gv.set(f.w.x + f.ox, f.w.y + f.oy, f.w.z + f.oz);
      for (let it = 0; it < 4; it++) for (const b of f.chain) { jv.setFromMatrixPosition(b.matrixWorld); ev.copy(spot(f)).sub(jv).normalize(); jv.subVectors(gv, jv).normalize(); q3.setFromUnitVectors(ev, jv); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2); b.updateMatrixWorld(true); }
      f.miss = spot(f).distanceTo(gv);
    }
  }
  const hold_ = new T.Matrix4;
  /** W.lows = { clip: [how deep the skin goes below the feet, in raw units, evenly over the clip] }: lying down it stays on the ground, not in it and not above it */
  const lying = () => { let h = 0; for (const n in W.lows) { const w = D.w[n] || 0; if (!w) continue; const l = W.lows[n], u = clamp(D.act[n].time / C[n].sec, 0, 1) * (l.length - 1), i = Math.min(l.length - 2, u | 0); h += w * mix(l[i], l[i + 1], u - i); } return h * K; };
  // ---- swimming: water carries it. Continuous buoyancy ramp across wading band, smooth pitch & hip alignment
  let wp = 0, wr = 0, gl = d.y;
  const hipY = n => { const tr = M.clips[n] && M.clips[n].tracks.find(q => q.name === "BD00.position"); return tr ? tr.values[1] : 0; };
  const HIP_BASE = SWIM ? (hipY("idle") || (by.BD00 ? by.BD00.position.y : 0)) : 0;
  const HIP0 = SWIM && SWIM.flat ? HIP_BASE : 0;   // SWIM.flat (0..1): how much of the up and down of the hips in the swimming clips is taken out, for shallow water
  const diveZeroHip = SWIM && !!(C.dive_arc || C.dive) && Math.abs(hipY(C.dive ? "dive" : "dive_arc")) < HIP_BASE * .45;
  const diveSpring = W.diveSpring || (C.dive_go ? C.dive_go.sec * .58 : W.spring);
  if (SWIM) sy = inPool(st0.x, st0.z) && depthAt(st0.x, st0.z) >= SWIM.from ? Math.min(level() - SWIM.top, gh(st0.x, st0.z) + SWIM.clear) : d.y + HIP_BASE * K;
  function buoy(dt, gy) {
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), dep = f => { const x = d.x + s * f, z = d.z + c * f; return inPool(x, z) ? level() - gh(x, z) : 0; }, m = (dep(0) * 2 + dep(.22) + dep(-.22)) / 4, was = afloat;
    const wade0 = SWIM.from - .14, wade1 = SWIM.from + .14;
    const swT = !jump && !d.corpse && !(act && DRY.has(act.n)) ? (act && act.n === "dive_in" ? 1 : clamp((m - wade0) / (wade1 - wade0), 0, 1)) : 0;
    sw = damp(sw, swT, swT > sw ? 5 : 4, dt);
    afloat = !jump && !d.corpse && !(act && DRY.has(act.n)) && (act && act.n === "dive_in" || sw > (afloat ? .42 : .55));
    let a = 0, b = 0, bs = 0, idle = 0; for (const n in D.w) { const w = D.w[n] || 0; a += w; if (n.startsWith("swim")) { b += w; bs += w; } else if (n === "dive_in" || diveZeroHip && (n === "dive" || n === "dive_arc")) b += w; if (n === "swim_idle") idle = w; } csw = a ? b / a : 0; swimW = a ? bs / a : 0; const idleW = a ? idle / a : 0; d.swim = sw;
    if (afloat !== was) { const v = Math.hypot(d.vx, d.vz); d.dips = (d.dips || 0) + (afloat ? 1 : 0); api.splash && api.splash(d.x, .02 + v * .06); if (afloat) sy = Math.max(sy, d.y + (1 - csw) * HIP_BASE * K); }
    const floor = Math.max(...[0, .25, -.25, -.5].map(f => { const x = d.x + s * f, z = d.z + c * f; return Math.min(gh(x, z), level() - .10); })), hi = level() - SWIM.top, lo = Math.min(floor + SWIM.clear, hi);
    if ((wantT -= dt) < 0) { wantT = rnd(6, 16); want_ = Math.random() < .45 ? rnd(.75, 1) : rnd(0, .6); }
    let y = lo >= hi ? hi : mix(lo, hi, up ? 1 : want_), pull = 0;
    if (afloat && alive(prey) && (d.state === "stalk" || d.state === "grab")) { neckOf(prey, tn); pull = clamp(tn.y - mouth.y, -.3, .3); y = d.state === "grab" || Math.hypot(tn.x - d.x, tn.z - d.z) < 1 ? sy + pull : Math.max(y, mix(lo, hi, .7)); y = clamp(y, lo, hi + .05); }
    nib = afloat && up && d.state !== "stalk" ? clamp(nib + clamp(level() + .02 - mouth.y, -.1, .1) * dt * 2.5, 0, .12) : damp(nib, 0, 1.2, dt); y = Math.min(level() - SWIM.top * .45, y + nib);   // keep swimming body IN the water, never hovering in midair above it!
    const ew = ease(sw), y0 = sy; if (sw > .05) sy = damp(sy, y, d.state === "grab" ? 6 : mix(4, 1.8, ew), dt); else sy = damp(sy, gy + HIP_BASE * K, 8, dt); svy = damp(svy, clamp((sy - y0) / dt, -.4, .4), 5, dt);
    gl = damp(gl, gy, 9, dt); d.y = mix(gl, sy, ew) + (csw - ew) * HIP_BASE * K;
    // Hard waterline cap while swimming/wading in water so root+hip never levitates above the water surface!
    if (ew > .25) { const maxSwimY = Math.max(gy, level() - SWIM.top * .55 - (1 - csw) * HIP_BASE * K); if (d.y > maxSwimY) d.y = mix(d.y, maxSwimY, clamp((ew - .25) / .45, 0, 1)); }
    const v = Math.hypot(d.vx, d.vz);
    const swimPi = clamp(-Math.atan2(svy, Math.max(.22, v)) * .65 * ease(v / .18) - nib * 1.5, -.45, .40);
    const shoreSlow = sw > .05 && sw < .95 && v < .08;
    wp = damp(wp, mix(pi, swimPi, ew) + SWIM.idle * idleW, shoreSlow ? 2.0 : 3.2, dt);
    wr = damp(wr, mix(ro, clamp(-d.w * .22, -.3, .3), ew), 3, dt);
    if (afloat && v > .06 && sy > level() - .16 && (nibT -= dt) < 0) { nibT = rnd(.25, .5); api.sip ? api.sip(d.x + s * .3, d.z + c * .3, 1 + v * 3) : api.splash && api.splash(d.x, .01); }
  }
  let nibT = 0, bend = 0; const tailB = (B.meta.bones.tail || []).map(n => by[n]).filter(b => b);
  /** tail, neck, hanging arms and wing tips do not go through the soil or a stone: joint by joint, each is lifted as far as its own piece (and a bit of the next) needs */
  const lifter = (list, most = .5) => { const inL = new Set(list), v = V(), o = V(), J = list.map(b => { o.setFromMatrixPosition(b.matrixWorld); const own = []; for (const [q, x, h, z] of strong) { let p = q; while (p && !inL.has(p)) p = p.parent; if (p !== b) continue; v.set(x, h, z).applyMatrix4(inv[q.name]).applyMatrix4(q.matrixWorld); own.push([v.distanceTo(o), v.y, v.clone().applyMatrix4(b.matrixWorld.clone().invert())]); }
      const L = Math.max(.01, ...own.map(e => e[0])), low = (a, z) => own.filter(e => e[0] >= a * L && e[0] <= z * L).sort((p, q) => p[1] - q[1])[0]; return { b, L, up: 0, pts: [low(.9, 1), low(.75, .9), low(.6, .75), low(.45, .6), low(.3, .45)].filter(e => e).map(e => e[2]) }; }).filter(e => e.pts.length);
    const need = (j, from) => { let r = -9; for (const p of j.pts) { v.copy(p).applyMatrix4(j.b.matrixWorld); const l = Math.hypot(v.x - o.x, v.z - o.z), e = Math.max(l, .4 * v.distanceTo(o), .02); r = Math.max(r, Math.atan((Math.max(gh(v.x, v.z), stone(v.x, v.z)) + .008 - v.y) / e)); } return r; };
    return (dt, free) => { const fade = SWIM ? 1 - ease((sw - .12) / .55) : 1; J.forEach((j, i) => { const b = j.b; o.setFromMatrixPosition(b.matrixWorld);
      if (j.up > .004) { v.copy(j.pts[0]).applyMatrix4(b.matrixWorld).sub(o); let x = v.x, z = v.z, l = Math.hypot(x, z); if (l < .3 * j.L) { x = Math.sin(d.yaw); z = Math.cos(d.yaw); l = 1; } sideAx.set(-z / l, 0, x / l); if (!neckQ.some(q => q[0] === b)) neckQ.push([b, b.quaternion.clone()]); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, j.up)).premultiply(q2); b.updateMatrixWorld(true); }
      let tgt = 0; if (free && fade > .01) { let r = need(j); if (J[i + 1]) r = Math.max(r, .5 * need(J[i + 1])); tgt = clamp(j.up + r, 0, most) * fade; } j.up = damp(j.up, tgt, tgt > j.up ? 14 : 4, dt); }); }; };
  if (TOP) still("idle", 0); const names = l => l.map(n => by[n]).filter(b => b), tailUp = TOP && lifter(tailB, .24), neckUp = TOP && lifter(names(B.meta.bones.neck || [])), hangUp = TOP ? (W.hang || []).map(l => lifter(names(l), .5)) : [];
  /** the tail curls round what is in its way, and drags a little behind in a turn */
  function swish(dt) { const to = bendAt(d.x, d.z, d.yaw, bend); bend = damp(bend, (to === null ? bend : to) - (to ? 0 : clamp(d.w * .22, -.3, .3)), 3.2, dt); d.bend = bend; if (Math.abs(bend) < .01) return; const a = bend * 1.55 / tailB.length; sideAx.set(0, 1, 0);
    for (const b of tailB) { neckQ.push([b, b.quaternion.clone()]); b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, a)).premultiply(q2); b.updateMatrixWorld(true); } }
  /** bends the neck until the mouth is at the water */
  let bow = 0;   // 0..1: how far it sinks through its front legs, when the neck alone does not reach the water
  let goalY = 0; function reachWater() { const nk = [B.meta.bones.chest, ...B.meta.bones.neck].filter(n => by[n]), s = Math.sin(d.yaw), c = Math.cos(d.yaw), got = {}; spot(snout); const lap = dipW > .65 ? -.006 * Math.sin(time * 4.5) : 0; goalY = mix(mouth.y, level() + (W.drinkLevel ? .024 : .018) + lap, dipW); const f0 = mouth.x * s + mouth.z * c, tf = mix(f0, d.x * s + d.z * c + SIPA, dipW * .5); sideAx.set(c, 0, -s);
    for (const n of nk) neckQ.push([by[n], by[n].quaternion.clone()]);
    if (W.drinkLevel) {
      // Lagiacrus natural S-neck drinking: gently lower mid-neck only while keeping the head horizontal & aligned with the water surface (no vertical nose-plunge!)
      const hd = by[W.head]; if (hd && !neckQ.some(q => q[0] === hd)) neckQ.push([hd, hd.quaternion.clone()]);
      const lowerNk = nk.slice(1, Math.max(2, nk.length - 1));
      let sumBent = 0;
      for (let i = 0; i < 3; i++) for (let j = lowerNk.length - 1; j >= 0; j--) {
        const b = by[lowerNk[j]], e = b.matrixWorld.elements; spot(snout); if (Math.abs(mouth.y - goalY) < .004) break;
        const pf = e[12] * s + e[14] * c, py = e[13], w = clamp(wrap(Math.atan2(py - goalY, tf - pf) - Math.atan2(py - mouth.y, mouth.x * s + mouth.z * c - pf)), -.14, .14), was = got[j] || 0, now = clamp(was + w, -.26, .26); got[j] = now; if (Math.abs(now - was) < 1e-4) continue;
        sumBent += now - was;
        b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, now - was)).premultiply(q2); b.updateMatrixWorld(true);
      }
      if (hd && Math.abs(sumBent) > .01) {
        // Counter-pitch head to stay level along the S-curve right at the waterline
        const lvlAng = clamp(-sumBent * .78, -.28, .36);
        hd.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); hd.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, lvlAng)).premultiply(q2); hd.updateMatrixWorld(true);
      }
      return;
    }
    for (let i = 0; i < 4; i++) for (let j = nk.length - 1; j >= 0; j--) { const b = by[nk[j]], e = b.matrixWorld.elements; spot(snout); if (Math.abs(mouth.y - goalY) < .003) return; const pf = e[12] * s + e[14] * c, py = e[13], w = clamp(wrap(Math.atan2(py - goalY, tf - pf) - Math.atan2(py - mouth.y, mouth.x * s + mouth.z * c - pf)), -.30, .30), was = got[j] || 0, now = j ? clamp(was + w, -.95, .95) : clamp(was + w * .5, -.30, .30); got[j] = now; if (Math.abs(now - was) < 1e-4) continue;
      b.parent.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q1).premultiply(q3.setFromAxisAngle(sideAx, now - was)).premultiply(q2); b.updateMatrixWorld(true); }
  }
  // the angry look: as soon as it hunts, attacks or is startled; it calms down slowly
  const FURY = new Set(["stalk", "reach", "crouch", "jump", "land", "grab", "carry", "drag", "guard", "flinch"]); d.fury = 0; D.rage(0);
  let blink = 3; function temper(dt) { const hot = !d.corpse && (FURY.has(d.state) || ready > 0 || !!(grabbed && d.state !== "eat")); d.fury = hot ? Math.min(1, d.fury + dt * 2.2) : Math.max(0, d.fury - dt / 5); D.rage(ease(d.fury)); blink = blink < -.13 ? rnd(2, 7) : blink - dt; D.shut(d.corpse || d.state === "sleep" || d.state === "settle" && act && act.t > act.end * .7 || blink < 0); }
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
  // what only this monster does: {decide(o, dt) -> true when it took over, step(dt)} (W.moves; Lagiacrus: the leap out of the water and the slide)
  const moves = W.moves ? W.moves(T, { T, D, d, B, W, K, C, P, N, S, GX, api, by, deep, tall, home, dry, wade, cell, gh, level, inPool, fits, near, room, clawRoom, crowded, walkTo, toNode, once, start, rest, giveUp, stalk, snap, haul, inReach, local, neckOf, alive, mouth, spot, snout, still, wayAt, feet, smearFace: () => api.smear && api.smear(0, .35), get prey() { return prey; }, set prey(a) { prey = a; }, get jump() { return jump; }, set jump(j) { jump = j; if (j) { air = d.y; act = null; after = null; way = null; job = null; rate = 0; } }, get grabbed() { return grabbed; }, set grabbed(g) { grabbed = g; }, get way() { return way; }, set way(w) { way = w; if (!w) rate = 0; }, get job() { return job; }, set job(j) { job = j; }, get act() { return act; }, get rate() { return rate; }, get raining() { return raining; }, get afloat() { return afloat; }, get huntRest() { return huntRest; }, set huntRest(v) { huntRest = v; }, get baskT() { return baskT; }, set baskT(v) { baskT = v; } }) : null; d.moves = moves;
  function step(dt, t) { temper(dt);
    dt = clamp(dt, .001, .06); time += dt; touched = Math.max(0, touched - dt * .35); huntRest -= dt; thirstRest -= dt; hop -= dt; diveCD -= dt; ready -= dt; slow = false;
    if (P) wet.value.set(level(), P[1], P[2], -P[3]); if (!d.corpse) { const o = mind.step(dt, senses()); breath(dt); decide(o, dt); } search(W.quick || 500);
    const ox = d.x, oz = d.z, oy = d.yaw; let clip = "idle", sp = 1, k = 6;
    if (jump) { const J = jump; J.t += dt; const u = Math.min(1, J.t / J.T), q = Math.min(J.t, J.T); d.x = mix(J.x0, J.x1, u); d.z = mix(J.z0, J.z1, u); air = J.y0 + J.up * q - J.G * q * q / 2;
      if (J.airSnatch) {
        clip = u > .76 && C.dive ? "dive" : "breach";
        if (u > .76 && C.dive && !J.plunged) { J.plunged = true; start("dive", 0); }
        sp = u > .76 && C.dive ? clamp(C.dive.sec / Math.max(.14, J.T * .24), .8, 2.2) : (J.sp || 1); k = 14;
        if (!J.caught && u >= .22 && u <= .76) {
          const cand = J.prey ? [J.prey, ...api.prey().filter(p_ => p_ !== J.prey)] : api.prey();
          for (const q_ of cand) { if (!alive(q_)) continue; neckOf(q_, tn); if (Math.hypot(mouth.x - tn.x, mouth.z - tn.z) < .46 && Math.abs(mouth.y - tn.y) < .52) { J.caught = true; prey = q_; d.meals++; d.mealsW = (d.mealsW || 0) + 1; d.airSnatches = (d.airSnatches || 0) + 1; missed = 0; grabbed = { a: q_, f: 0, k: 0, off: tn.clone().sub(mouth) }; api.seize(q_); api.smear && api.smear(0, .35 * (q_.bloodVol ?? 1)); break; } }
        }
      } else if (J.dive) { const plunge = u >= .72 && C.dive; if (plunge && !J.plunged) { J.plunged = true; start("dive", 0); } clip = plunge ? "dive" : (C.dive_arc ? "dive_arc" : (C.dive ? "dive" : "leap")); sp = plunge ? clamp(C.dive.sec / Math.max(.14, J.T * .28), .8, 2.2) : C.dive_arc ? clamp(1.05 / Math.max(.22, J.T * .72), .8, 2.2) : clamp((C.leap.sec - W.spring) / J.T, .6, 2.2); k = 12; }
      else { clip = J.clip || "leap"; sp = J.sp || clamp((C.leap.sec - W.spring) / J.T, .6, 2.2); k = 14; }
      if (u >= 1) { d.y = J.y1; land(); clip = act ? act.n : (afloat ? "swim_idle" : "leap_land"); sp = act ? act.sp : 1; k = act ? act.k : 14; } }
    else if (act) { const A = act; A.t += dt * A.sp; if (A.tick) A.tick(A.t, dt); if (act === A) { const p = wayAt(A.n, Math.min(A.t, C[A.n].sec)), s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = (p[0] - A.last[0]) * K * A.scale, f = (p[1] - A.last[1]) * K * A.scale; A.last = p; const nx = d.x + l * c + f * s, nz = d.z - l * s + f * c; if (okMove(nx, nz, d.yaw)) { d.x = nx; d.z = nz; } clip = A.n; sp = A.sp; k = A.k; if (A.t >= A.end) { act = null; const fn = after; after = null; if (fn) fn(); else rest(1); if (act) { clip = act.n; sp = act.sp; k = act.k; } else if (jump) { clip = jump.dive ? (C.dive_arc ? "dive_arc" : (C.dive ? "dive" : "leap")) : "leap"; k = 12; } } } else if (act) { clip = act.n; sp = act.sp; k = act.k; } }
    else if (way) {
      const left = way.end - way.t, p = along(way, way.t + .5), inWay = d.state === "stalk" ? crowded(p.x, p.z, p.yaw, prey) : crowded(p.x, p.z, p.yaw), blk = inWay && Math.hypot(inWay.x - p.x, inWay.z - p.z) < Math.hypot(inWay.x - d.x, inWay.z - d.z) - .004; const endMin = d.state === "stalk" ? .65 : .06; let want = slow || blk ? 0 : Math.min(1, Math.sqrt(Math.max(0, left) * 4) + endMin); if (blk) { wait += dt; if (wait > 1 && inWay.state === "sleep" && api.wake) { d.woke = (d.woke || 0) + 1; api.wake(inWay); } if (wait > (W.round || 3) && rate < .05) { inWay.inWay = time + 12; /* the next way goes round it */ d.blocks = (d.blocks || 0) + 1; d.blockBy = [inWay.state, +inWay.x.toFixed(2), +inWay.z.toFixed(2)]; way = null; d.state === "stalk" ? giveUp(rnd(3, 6)) : rest(2); } } else wait = Math.max(0, wait - dt);
      if (slow && rate < .04) way = null;
      if (way) { const ac = pace === "fast" ? 3.8 : 2.6; rate = clamp(want, rate - ac * 1.6 * dt, rate + ac * dt); const q = along(way, way.t + rate * dt); if (foeRub(q.x, q.z, q.yaw)) { rate = 0; d.rubT = (d.rubT || 0) + dt; if (d.rubT > 2) { d.rubT = 0; d.blocks = (d.blocks || 0) + 1; way = null; d.state === "stalk" ? giveUp(rnd(3, 6)) : rest(1.5); } } else { way.t += rate * dt; d.rubT = 0; d.x = q.x; d.z = q.z; d.yaw = q.yaw; } if (way && way.t >= way.end - .002) { const keepMom = d.state === "stalk"; way = null; if (!keepMom) rate = 0; const fn = after; after = null; fn ? fn() : rest(1); } } else rate = 0;
      if (act) { clip = act.n; k = act.k; sp = act.sp; }
    }
    // the movement that belongs to this speed and direction
    const ivx = (d.x - ox) / dt, ivz = (d.z - oz) / dt, iw = wrap(d.yaw - oy) / dt; d.vx = damp(d.vx, ivx, 12, dt); d.vz = damp(d.vz, ivz, 12, dt); d.w = damp(d.w, iw, 12, dt);
    if (!act && !jump) { const s = Math.sin(d.yaw), c = Math.cos(d.yaw), l = d.vx * c - d.vz * s, f = d.vx * s + d.vz * c, v = Math.hypot(l, f), fast = pace === "fast" && way; let n;
      if (d.state === "sleep" || d.state === "bask") { n = "sleep"; k = 4; } else if (v < .02 && Math.abs(d.w) < .05) n = ready > 0 || d.state === "stalk" ? "ready" : "idle"; else if (Math.abs(d.w) * .28 > v * 1.3) n = d.w > 0 ? "turn_left" : "turn_right"; else n = f > 0 && (W.runs ? way && pace !== "calm" && pace !== "drag" && (d.clip === "run" ? v > W.runs * .6 : v > W.runs && way.end - way.t > .9) : fast && v > .3 && !W.cadence) ? "run" : "walk";
      if (afloat && d.state !== "sleep" && d.state !== "bask") { const q = Math.max(v, Math.abs(d.w) * .3); n = q < .035 ? "swim_idle" : fast && v > C.swim.travel.speed * K * 1.05 ? "swim_fast" : "swim"; }
      const isSw = x => !!(x && (x.startsWith("swim") || x === "dive_in")), shoreX = isSw(n) !== isSw(d.clip);
      if (n !== d.clip && !shoreX && clipAge < .22 && n !== "run" && !["idle", "ready", "swim_idle"].includes(d.clip) && C[d.clip] && C[d.clip].loop) n = d.clip; if (shoreX || SWIM && sw > .05 && sw < .95) k = 4;
      if (W.runs && n !== d.clip && (n === "run" && d.clip === "walk" || n === "walk" && d.clip === "run")) { const u = D.act[d.clip].time / C[d.clip].sec + (n === "run" ? SYNC : 1 - SYNC); D.act[n].time = u % 1 * C[n].sec; } clip = n; if (n === "swim") sp = clamp(Math.max(v, Math.abs(d.w) * .3) / (C.swim.travel.speed * K), .45, 1.6); else if (n.startsWith("turn")) sp = clamp(Math.abs(d.w) * C[n].sec / 1.571, .4, 1.5); else if (C[n].travel.speed && n !== "idle") sp = clamp(v / (C[n].travel.speed * K * (n === "walk" && W.stride || 1)), .25, 1.5) * (n === "walk" && f < -.01 ? -1 : 1);
      if (W.cadence && n === "walk") { const q = v / (C.walk.travel.speed * K); gait = damp(gait, clamp(q / W.cadence, W.stride, 1), 10, dt); sp = clamp(q / gait, .15, 1.5) * (f < -.01 ? -1 : 1); } else if (W.cadence && n.startsWith("turn")) { const q = Math.abs(d.w) * C[n].sec / 1.571; sp = clamp(q * 1.6, W.step, 1.5); gaitT = damp(gaitT, clamp(q / sp, .15, 1), 10, dt); } }
    if (neckQ.length) { for (let i = neckQ.length - 1; i >= 0; i--) neckQ[i][0].quaternion.copy(neckQ[i][1]); neckQ.length = 0; } if (bent) { legs.forEach((b, i) => b.quaternion.copy(legQ[i])); bent = false; }
    if (d.corpse) { clip = "death"; sp = 1; k = 4; } play(clip, sp, dt, k); D.mx.update(dt); D.fold(d.corpse ? 0 : 1 - ease(d.fury));
    // stand on the ground with all four feet (physically clamp pitch/roll so heavy bipedal monsters like Glavenus NEVER pitch 45 deg nose-down into steep water banks!)
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), at = (l, f) => pad(d.x + (l * c + f * s) * K, d.z + (-l * s + f * c) * K), [Q1, Q2, Q3, Q4] = W.stance, a1 = at(Q1, Q2), a2 = at(-Q1, Q2), a3 = at(Q3, Q4), a4 = at(-Q3, Q4), a0 = at(0, 0); const gm = (a1 + a2 + a3 + a4) / 4, gy = gm * .8 + a0 * .2 - (TOP ? .3 * Math.max(0, gm - Math.min(a1, a2, a3, a4)) : 0);   // a little lower where one foot has to reach down
    let hump = 0; const landW = SWIM ? 1 - ease((sw - .12) / .55) : 1; if (TOP && landW > .01) for (let i = 0; i < 5; i++) for (const l of [0, .4, -.4]) { const f = mix(Q4, Q2, i / 4); hump = Math.max(hump, at(l * Q1, f) - (gm + (a1 + a2 - a3 - a4) / 2 * (i / 4 - .5)) - BELLY + .012); } hump = Math.min(hump, FLEX * .8) * landW;   // a stone under its belly: it stands higher on its legs
    const rawPi = -Math.atan2((a1 + a2 - a3 - a4) / 2, (Q2 - Q4) * K), rawRo = Math.atan2((a1 + a3 - a2 - a4) / 2, (Q1 + Q3) * K);
    const maxPi = SWIM ? .46 : .30, maxRo = SWIM ? .34 : .24;
    pi = damp(pi, clamp(rawPi, -maxPi, maxPi), 5, dt); ro = damp(ro, clamp(rawRo, -maxRo, maxRo), 5, dt);
    const lean = clamp(((d.vx - (d.lvx || 0)) * s + (d.vz - (d.lvz || 0)) * c) / dt * .02, -.05, .05); d.lvx = d.vx; d.lvz = d.vz;
    const airTilt = jump && jump.airSnatch ? clamp(-Math.atan2(jump.up - jump.G * Math.min(jump.t, jump.T), Math.max(.75, Math.hypot(jump.x1 - jump.x0, jump.z1 - jump.z0) / jump.T)) * .75, -.95, .72) : 0;
    const diveTilt = jump && jump.dive ? clamp(-Math.atan2(jump.up - jump.G * Math.min(jump.t, jump.T), Math.max(.5, Math.hypot(jump.x1 - jump.x0, jump.z1 - jump.z0) / jump.T)) * (C.dive_arc && C.dive ? .12 : .38), C.dive_arc && C.dive ? -.10 : -.28, C.dive_arc && C.dive ? .12 : .42) : 0;
    tilt = damp(tilt, jump ? (jump.airSnatch ? airTilt : jump.dive ? diveTilt : .10 - .28 * jump.t / jump.T) : -lean, jump ? 10 : 4, dt);   // the heavy shell lags a little behind
    if (jump) d.y = air; else if (!SWIM) d.y = damp(d.y, gy + hump, d.state === "land" ? 14 : 9, dt); else buoy(dt, gy + hump);
    const sg = surge(), hipFlat = HIP0 && swimW > .001 && !jump ? SWIM.flat * (swimW / Math.max(.001, csw)) * (by.BD00.position.y - (1 - csw) * HIP0) * K : 0;
    const diveHipFix = jump && (jump.dive || jump.airSnatch) && jump.zeroHip && by.BD00 ? by.BD00.position.y * K : 0;
    const diveFloorLift = SWIM && !jump && act && act.n === "dive_in" && by.BD00 ? Math.max(0, gh(d.x, d.z) + SWIM.clear * .85 - (d.y + by.BD00.position.y * K)) : 0;
    // Smooth automatic ducking under overhanging branches/wood/rock arches — clamped to BELLY clearance so low-slung monsters NEVER sink into the floor!
    const duckTgt = api.obs && !jump && !afloat && !d.corpse ? api.obs.duck(d.x, d.z, d.yaw, W.len, W.len * .46) : 0;
    d.duck = damp(d.duck || 0, duckTgt, 5, dt);
    const duckSink = Math.min(d.duck * W.len * .09, Math.max(0, BELLY * .45));
    D.g.position.set(d.x + s * sg, d.y - diveHipFix + diveFloorLift - duckSink + (W.lows ? lying() : (W.lie || 0) * ((D.w.sleep || 0) + (D.w.sleep_start || 0) * .8 + (D.w.sleep_end || 0) * .5)) - W.len * .022 * ease(bow) - hipFlat, d.z + c * sg);
    D.g.rotation.set((jump && (jump.dive || jump.airSnatch) ? 0 : SWIM && !jump ? wp : pi) + tilt + .24 * ease(bow) + d.duck * .10, d.yaw, SWIM && !jump ? wr : ro); D.g.updateMatrixWorld(true); if (moves && moves.trim) moves.trim(dt); keepIn(dt); if (!d.corpse) plant(dt);
    const sleeping = d.state === "sleep" || d.state === "settle" || d.state === "bask" || (D.w.sleep || 0) > .15 || (D.w.sleep_start || 0) > .15;
    if (!d.corpse && !jump) { swish(dt); if (TOP) { tailUp(dt, !sleeping); neckUp(dt, way && !act && !dip && !sleeping); for (const h of hangUp) h(dt, !sleeping); } } else if (d.corpse && W.bed && TOP) tailUp(dt, false);
    // Only apply Obstacles3D.conformChain to monsters that do NOT have their own dedicated drape() solver (Lagiacrus/Mizutsune) so tail/neck never double-stack upward!
    if (api.obs && !jump && !afloat && !(moves && moves.trim)) {
      const keepM = b => { if (!neckQ.some(q => q[0] === b)) neckQ.push([b, b.quaternion.clone()]); };
      const segR = clamp(BELLY * .50, .024, .052);
      const tlM = ["TL00", "TL01", "TL02", "TL03", "TL04", "TL05", "TL06"].map(n => by[n]).filter(Boolean);
      if (tlM.length >= 2) api.obs.conformChain(T, tlM, segR, d, api.prey ? api.prey() : [], api.beasts || [], { keep: keepM, maxPitch: .24, maxYaw: .46 });
      const nkM = ["NK00", "NK01", "NK02", "NK03", "NK04", "HD00"].map(n => by[n]).filter(Boolean);
      if (nkM.length >= 2) api.obs.conformChain(T, nkM, segR, d, api.prey ? api.prey() : [], api.beasts || [], { keep: keepM, allowGroundDip: d.state === "drink" || d.state === "eat", maxPitch: .22, maxYaw: .44 });
    }
    spot(snout); rawY = mouth.y; dipW = damp(dipW, dip && d.state === "drink" ? 1 : 0, dip ? 2.2 : 3.2, dt); if (dipW > .01) reachWater(); spot(snout); d.bow = bow = !W.drinkLevel && d.state === "drink" ? dipW > .45 ? clamp(bow + clamp((mouth.y - goalY) * 10, -.8, .7) * dt, 0, .75) : damp(bow, 0, 2.5, dt) : damp(bow, 0, 2.5, dt); keepIn(0); spot(snout); spotNose(); applyGripClamp(dt); carry(dt); streak(dt); if (looks) looks.step(dt, d.fury, d); if (moves) moves.step(dt);
    // tracks and dust where a foot comes down
    const v = Math.hypot(d.vx, d.vz); for (const f of feet) { spot(f); const m = Math.hypot(f.w.x - f.x, f.w.z - f.z) / dt; f.slide = m; f.x = f.w.x; f.z = f.w.z; const h = f.w.y - gh(f.w.x, f.w.z); f.h = h; if (f.on) { if (!f.down && !jump) { f.down = true; if (inPool(f.w.x, f.w.z) && gh(f.w.x, f.w.z) < level()) api.splash && api.splash(f.w.x, .010 + v * .03); else { api.stamp && api.stamp(f.w.x, f.w.z, .017, .5); if (v > .08) api.puff && api.puff(f.w.x, gh(f.w.x, f.w.z), f.w.z, v > .25 ? 3 : 1, .05 + v * .12); } } } else f.down = false; }
    d.depth = inPool(d.x, d.z) ? Math.max(0, level() - gh(d.x, d.z)) : 0; drip -= dt; if (d.depth > .03 && !afloat && drip < 0) { drip = rnd(.35, .7) / (1 + v * 6); const f = feet[Math.random() * 4 | 0]; if (v > .03) { api.sip ? api.sip(f.w.x, f.w.z, .8 + v * 4) : api.splash && api.splash(f.w.x, .008 + v * .05); } }
    giveWay(dt); d.pos.set(d.x, d.y + 3.1 * K, d.z); d.ax.set(s * Math.cos(pi), -Math.sin(pi), c * Math.cos(pi)); d.target = prey;
  }
  /** how frightening it is right now: asleep or grazing hardly, creeping a little, lunging and landing very much */
  function threats() { if (d.corpse) return []; const q = d.state, baseR = clamp(LEN * .72 + .42, 1.05, 1.65); if (wait > .8 && way) return [{ x: d.x, y: d.y + .2, z: d.z, r: baseR, s: 1, big: true }]; const sp = Math.hypot(d.vx, d.vz), s = q === "grab" || q === "land" ? 1 : q === "jump" || q === "dive" ? .85 : q === "stalk" || q === "reach" ? clamp(.55 + sp * .4, .55, 1) : q === "sleep" ? .45 : q === "eat" ? .55 : .75 + sp, r = q === "sleep" ? baseR * .75 : baseR; return [{ x: d.x, y: d.y + .2, z: d.z, r, s, big: true }]; }
  /** round parts of the body on the ground [x, z, radius], so others can walk around it; empty while it is in the air */
  function parts() { if (jump) return []; const s = Math.sin(d.yaw), c = Math.cos(d.yaw); return [[0, .10 * SZ, .20 * SZ], [0, -.19 * SZ, .18 * SZ], [0, .40 * SZ, .10 * SZ], [-.35 * SZ * Math.sin(bend), -.19 * SZ - .35 * SZ * Math.cos(bend), .07 * SZ]].map(([l, f, r]) => [d.x + l * c + f * s, d.z - l * s + f * c, r]); }
  /** the end: its legs give way and it stays down */
  d.die = () => { if (SWIM && !act && !jump && !grabbed && !job && d.depth > .02) { if (d.state !== "ashore") { way = null; prey = null; goNearest(dry, "ashore", () => rest(3)); } return false; } if (act || jump || grabbed || d.depth > .02) return false; if (W.bed && lumpy(d.x, d.z, d.yaw) && (d.dieT = (d.dieT || 0) + 1) < 1800) { /* it still drags itself to a level place */ if (!job && d.state !== "ashore") { way = null; prey = null; beds = beds || dry.filter(v => !soaks(api.cx(v % N), api.cz(v % N), ANG(v / N | 0))); goNearest(beds, "ashore", () => rest(3)); } return false; } d.dieT = 0; way = job = prey = bug = null; rate = 0; d.corpse = true; d.state = "dead"; D.act.death.reset(); return true; };
  d.revive = () => { const v = apart(dry); d.x = api.cx(v % N); d.z = api.cz(v % N); d.yaw = ANG(v / N | 0); d.y = gh(d.x, d.z); act = null; o2 = 1; touched = 0; huntRest = 20; d.corpse = false; rest(2); };
  function touch(v = 1) { touched = Math.max(touched, v); }
  function lookAt(x, y, z) { d.look = { x, y, z, c: V().set(x, y, z) }; if (!act && !jump && !grabbed && d.state === "idle") { const off = wrap(Math.atan2(x - d.x, z - d.z) - d.yaw); d.yaw = wrap(d.yaw + clamp(off, -.05, .05)); } }
  /** its catch is taken away by the user */
  function forget(a) { if (prey === a) prey = null; if (grabbed && grabbed.a === a) { grabbed = null; act = null; lunge = null; way = null; job = null; rate = 0; food = 0; rest(1); } }
  function remove() { if (grabbed) { api.gone(grabbed.a); grabbed = null; } D.mx.stopAllAction(); for (const r of trails) r.m.removeFromParent(); D.g.removeFromParent(); D.g.traverse(m => m.skeleton && m.skeleton.dispose()); }
  step(.01, 0);
  return Object.assign(d, { why: () => [dip, +dipW.toFixed(2), +(rawY - level()).toFixed(3), +goalY.toFixed(3), +level().toFixed(3), hop, +(d.y - level()).toFixed(3)], bone: n => by[n], survey, sips, ashore, step, threats, parts, touch, lookAt, remove, forget, far: LFAR, lumps: () => lumpsAt(d.x, d.z, d.yaw, d.bend || 0), foeHit: () => foeHit(d.x, d.z, d.yaw, d.bend || 0), mats, fits, home, banks, deepest, K, SWIM, pokes, SPAN, get afloat() { return afloat; }, actions: D.act, mixer: D.mx, mouth, nose: noseTip.w, noseDir: noseTip.dir, debug: { kit, snap, reachOut, snout, wander, walkTo, once, haul, layDown, crunchTiny, throwHeavy, tooHeavy, carryCap: CARRY_CAP, drink, goDrink, stalk, guard, tryJump, tryDive: tryPredatoryDive, tryBankDive, tryAirSnatch, paddle, dens, wade, set prey(a) { prey = a; }, get prey() { return prey; }, get way() { return way; }, get act() { return act; }, get grabbed() { return grabbed; }, get GR() { return mouth; }, get GL() { return mouth; }, set huntRest(v) { huntRest = v; }, set diveCD(v) { diveCD = v; } } });
}
window.Prowler = { make, WHO };
})();
