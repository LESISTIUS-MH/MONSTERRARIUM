/* Small creatures for the tanks: schools of fish, jellyfish, seabed walkers (lobster), and little Hermitaurs.
   Models and movements: data_critters.js (animated MHO fish & hermitaur) + data_ambient.js (per-tank ambient marine life).
   const cr = await Critters.make(THREE, {scene, gh, WL, WS, solid:D.solid, inside, pool:D.pool, depthUrl:D.z, threats:()=>[...], ambient:HOME.ambient, bright:HOME.animal})
   cr.step(dt, time) every frame; cr.list = [{id,kind,name,x,y,z,yaw,len,state,held,g}]; cr.remove(id); cr.add(name).
   Set item.held=true to take a creature over (jaws, claws): the caller then moves item.g; held=false gives it back. */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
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
    if (o.water) M.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb*=exp(-vec3(.58,.17,.14)*.30*max(0.,vViewPosition.z-7.6));"); };   // the water swallows red with distance, as in the picture
    mats.push(M);
  }
  const J = G.skins[0].joints, ibm = acc(G.skins[0].inverseBindMatrices), clips = {};
  for (const a of G.animations || []) {
    const tr = []; let dur = 0;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler], t = acc(s.input), v = acc(s.output), n = G.nodes[c.target.node].name; dur = Math.max(dur, t[t.length - 1]);
      if (n === "MH_ROOT" && c.target.path === "translation") for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; }   // the page moves it, the clip only goes up and down
      tr.push(c.target.path === "rotation" ? new T.QuaternionKeyframeTrack(n + ".quaternion", t, v) : new T.VectorKeyframeTrack(n + ".position", t, v));
    }
    clips[a.name] = new T.AnimationClip(a.name, dur, tr);
  }
  const geos = G.meshes.map(m => { const p = m.primitives[0], g = new T.BufferGeometry; for (const [k, n, q] of [["POSITION", "position", 3], ["NORMAL", "normal", 3], ["TEXCOORD_0", "uv", 2], ["JOINTS_0", "skinIndex", 4], ["WEIGHTS_0", "skinWeight", 4]]) g.setAttribute(n, new T.BufferAttribute(acc(p.attributes[k]), q)); g.setIndex(new T.BufferAttribute(acc(p.indices), 1)); return [g, mats[p.material]]; });
  return { clips, mats, build(scale) {
    const g = new T.Group, body = new T.Group, by = {}, bones = J.map(i => { const n = G.nodes[i], b = new T.Bone; b.name = n.name; b.position.fromArray(n.translation); b.quaternion.fromArray(n.rotation); by[n.name] = b; return b; });
    J.forEach((i, k) => (G.nodes[i].children || []).forEach(c => { const q = J.indexOf(c); if (q >= 0) bones[k].add(bones[q]); })); body.add(bones[0]); body.scale.setScalar(scale); g.add(body);
    const sk = new T.Skeleton(bones, J.map((_, k) => new T.Matrix4().fromArray(ibm, k * 16)));
    for (const [q, m] of geos) { const s = new T.SkinnedMesh(q, m); s.bind(sk, new T.Matrix4); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; body.add(s); }
    const mx = new T.AnimationMixer(body), act = {}; for (const n in clips) { act[n] = mx.clipAction(clips[n]); act[n].setEffectiveWeight(0); act[n].play(); }
    return { g, body, by, mx, act, w: {} };
  } };
}
function play(a, n, speed, dt, k = 8) { if (!a.act || !a.act[n]) return; for (const c in a.act) { const g = c === n ? 1 : 0; if (!g && !a.w[c]) continue; a.w[c] = damp(a.w[c] || 0, g, k, dt); if (a.w[c] < .004) a.w[c] = 0; a.act[c].enabled = a.w[c] > 0; a.act[c].setEffectiveWeight(a.w[c]); } a.act[n].setEffectiveTimeScale(speed); a.clip = n; }

const FISH_SCALE = .34;   // Glavenus 0.067 vivarium scale (~1:15) matching ambient_pack.py fish sizes

async function make(T, o) {
  const C = o.data || window.CRITTERS || { fish: [] }, AMB = o.ambientData || window.AMBIENT || null, A = o.ambient || null;
  const list = [], WL = o.WL || 0, P = o.pool || null, WS = o.WS || WL || (P ? P[0] : 0), bright = o.bright || (WL ? 1.9 : 1.25), gh = o.gh, threats = o.threats || (() => []), S = o.solid || [], mods = {}; let ids = 0;
  // rock and wood as a grid of 8 cm blocks: how deep a ball of radius r (up to .16) sits in it
  const HX = 72, HY = 64, HZ = 48, hard = new Uint8Array(HX * HY * HZ); for (let i = 0; i < S.length; i += 3) { const a = S[i] + 36, b = S[i + 2] + 4, c = S[i + 1] + 4; if (a >= 0 && a < HX && b >= 0 && b < HY && c >= 0 && c < HZ) hard[(c * HY + b) * HX + a] = 1; }
  const near = (x, y, z, r) => { const gx = x / .08 + 36, gy = y / .08 + 4, gz = -z / .08 + 4, R = r / .08; let m = R * R; for (let c = Math.max(0, Math.ceil(gz - R)); c <= gz + R && c < HZ; c++) for (let b = Math.max(0, Math.ceil(gy - R)); b <= gy + R && b < HY; b++) for (let a = Math.max(0, Math.ceil(gx - R)); a <= gx + R && a < HX; a++) if (hard[(c * HY + b) * HX + a]) { const d = (a - gx) ** 2 + (b - gy) ** 2 + (c - gz) ** 2; if (d < m) m = d; } return m < R * R ? r - Math.sqrt(m) * .08 : 0; };

  // ---- how far you can look into the picture at every spot: a fish always stays in front of what is painted there, so it never swims inside a rock
  const DW = 320, DH = 256; let dm = null;
  if (o.depthUrl) { const im = await img(o.depthUrl), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const q = c.getContext("2d", { willReadFrequently: true }); q.drawImage(im, 0, 0); const p = q.getImageData(0, 0, c.width, c.height).data; dm = new Float32Array(DW * DH).fill(99);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4, k = (y * DH / c.height | 0) * DW + (x * DW / c.width | 0), d = 7 + 20 * (p[i] * 256 + p[i + 1]) / 65535; if (d < dm[k]) dm[k] = d; } }
  const free = (x, y, z) => { if (!dm) return 9; const d = 7.6 - z, u = (x * 7.6 / d / 5 + .5) * DW | 0, v = (.5 - (y - 2) * 7.6 / d / 4) * DH | 0; return u < 0 || v < 0 || u >= DW || v >= DH ? -1 : dm[v * DW + u] - d; };   // room behind this point
  // swimming space: supports both WL (Paludarium) and WS + pool ([waterY, xMin, xMax, zDepth]) on all other tanks
  const FRONT = -.1, BACK = P && !WL ? Math.max(-2.86, -P[3]) : -2.86, XMIN = P && !WL ? Math.max(-2.38, P[1]) : -2.38, XMAX = P && !WL ? Math.min(2.38, P[2]) : 2.38, PCX = (XMIN + XMAX) * .5;
  const wet = (x, y, z, r) => { if (!WS || x <= XMIN + r || x >= XMAX - r || z >= FRONT - r || z <= BACK + r) return false; const g = gh(x, z); return WS - g > .13 + r * 2 && y < WS - .045 - r && y > g + .05 + r && free(x, y, z) > r * .6 && free(x + r, y, z) > 0 && free(x - r, y, z) > 0; };

  // ---- static mesh loader for window.AMBIENT marine creatures (fish, jellyfish, seabed lobster)
  const ambCache = {};
  async function loadAmbStatic(n, opts = {}) {
    if (ambCache[n]) return ambCache[n];
    const D = AMB && AMB[n]; if (!D || !D.parts || !D.parts.length) return null;
    const bx = D.bounds && D.bounds.x || [-.5, .5], by = D.bounds && D.bounds.y || [-.5, .5], bz = D.bounds && D.bounds.z || [-.5, .5];
    const spanX = Math.max(.001, bx[1] - bx[0]), spanY = Math.max(.001, by[1] - by[0]), spanZ = Math.max(.001, bz[1] - bz[0]);
    const parts = [];
    for (const p of D.parts) {
      const G = new T.BufferGeometry, f = s => new Float32Array(bytes(s).buffer);
      G.setAttribute("position", new T.BufferAttribute(f(p.p), 3));
      G.setAttribute("normal", new T.BufferAttribute(f(p.n), 3));
      G.setAttribute("uv", new T.BufferAttribute(f(p.u), 2));
      G.setIndex(new T.BufferAttribute(new Uint32Array(bytes(p.i).buffer), 1));
      const t = new T.Texture(await img(p.t)); t.colorSpace = T.SRGBColorSpace; if (D.flipY === false || p.flipY === false) t.flipY = false;
      t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true;
      const cut = p.cut || 0;
      const matOpts = { map: t, roughness: opts.rough ?? .42, side: T.DoubleSide, alphaTest: opts.soft ? .02 : cut };
      if (opts.soft) { matOpts.transparent = true; matOpts.opacity = opts.opacity ?? .86; matOpts.depthWrite = false; }
      const M = new T.MeshStandardMaterial(matOpts);
      M.color.setScalar(bright * (opts.gain ?? .95));
      if (opts.emissive) { M.emissive = new T.Color(opts.emissive); M.emissiveIntensity = opts.emissiveI ?? .25; }
      parts.push([G, M]);
    }
    return ambCache[n] = { D, bx, by, bz, spanX, spanY, spanZ, parts };
  }

  function buildAmbFish(entry, name, scale) {
    const g = new T.Group, body = new T.Group, uSwim = { value: new T.Vector2(0, 0) };
    const zMax = entry.bz[1], zLen = entry.spanZ;
    for (const [G, baseM] of entry.parts) {
      const m = baseM.clone(); m.color.copy(baseM.color);
      m.onBeforeCompile = h => {
        h.uniforms.uSwim = uSwim;
        h.vertexShader = "uniform vec2 uSwim;\n" + h.vertexShader.replace("#include <begin_vertex>",
          `#include <begin_vertex>\n{float swU=clamp((${zMax.toFixed(5)}-transformed.z)/${zLen.toFixed(5)},0.,1.);transformed.x+=sin(uSwim.x-swU*4.2)*swU*swU*uSwim.y;}`);
        h.fragmentShader = h.fragmentShader.replace("#include <dithering_fragment>",
          "#include <dithering_fragment>\ngl_FragColor.rgb*=exp(-vec3(.58,.17,.14)*.30*max(0.,vViewPosition.z-7.6));");
      };
      m.customProgramCacheKey = () => "ambFish_" + name;
      const s = new T.Mesh(G, m); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; body.add(s);
    }
    body.scale.setScalar(scale);
    body.position.set(-(entry.bx[0] + entry.bx[1]) * .5 * scale, -(entry.by[0] + entry.by[1]) * .5 * scale, -(entry.bz[0] + entry.bz[1]) * .5 * scale);
    g.add(body);
    return { g, body, uSwim, zLen, swimPh: rnd(0, 6.28), mx: null, act: null };
  }

  function buildAmbWater(entry, name, scale, opts = {}) {
    const g = new T.Group, body = new T.Group;
    for (const [G, baseM] of entry.parts) {
      const m = baseM.clone(); m.color.copy(baseM.color);
      m.onBeforeCompile = h => {
        h.fragmentShader = h.fragmentShader.replace("#include <dithering_fragment>",
          "#include <dithering_fragment>\ngl_FragColor.rgb*=exp(-vec3(.58,.17,.14)*.30*max(0.,vViewPosition.z-7.6));");
      };
      m.customProgramCacheKey = () => "ambWater_" + name;
      const s = new T.Mesh(G, m); s.castShadow = !opts.soft; s.receiveShadow = true; s.frustumCulled = false; body.add(s);
    }
    body.scale.setScalar(scale);
    if (opts.bottom) body.position.set(-(entry.bx[0] + entry.bx[1]) * .5 * scale, -entry.by[0] * scale, -(entry.bz[0] + entry.bz[1]) * .5 * scale);
    else body.position.set(-(entry.bx[0] + entry.bx[1]) * .5 * scale, -(entry.by[0] + entry.by[1]) * .5 * scale, -(entry.bz[0] + entry.bz[1]) * .5 * scale);
    g.add(body);
    return { g, body, mx: null, act: null };
  }

  // ---- fish (MHO animated CRITTERS.fish + static AMBIENT fish with procedural tail wiggle)
  const kinds = {}; if (WS && C.fish) for (const f of C.fish) kinds[f.name] = f;
  let fm, fn; const loadFish = async n => { if (mods[n]) return mods[n]; const f = kinds[n]; if (!fm) { const t = (im, c) => { const q = new T.Texture(im); q.colorSpace = c; q.flipY = false; q.wrapS = q.wrapT = T.RepeatWrapping; q.anisotropy = 4; q.needsUpdate = true; return q; }; fm = t(await img(C.fishTex), T.SRGBColorSpace); fn = t(await img(C.fishNrm), T.NoColorSpace); } return mods[n] = await model(T, f.glb, { map: fm, nrm: fn, tint: f.tint.map(v => mix(v, 1, .35)), cut: f.cut, rough: .38, bright, water: true }); };
  const spots = []; let deepC = [PCX, WS - .25, (FRONT + BACK) * .5];
  if (WS) {
    const deepMode = !!WL, rads = deepMode ? [.02, .035, .05, .065, .1] : [.02, .035, .05], nr = deepMode ? .1 : .06;
    const x0 = Math.max(-2.3, XMIN + .08), x1 = Math.min(2.3, XMAX - .08), z0 = Math.max(-2.8, BACK + .08), z1 = -.18;
    const fill = (minD, pad) => {
      if (x1 > x0 && z1 > z0) for (let i = 0; i < 9000 && spots.length < 420; i++) { const x = rnd(x0, x1), z = rnd(z0, z1), g = gh(x, z); if (g > WS - minD) continue; const y = rnd(g + pad, WS - pad); if (rads.every(r => wet(x, y, z, r)) && !near(x, y, z, nr)) spots.push([x, y, z]); }
    };
    fill(deepMode ? .28 : .22, deepMode ? .11 : .07);
    if (spots.length < 24) fill(.15, .055);
    if (spots.length) {
      const ds = [...spots].sort((a, b) => gh(a[0], a[2]) - gh(b[0], b[2])), top = ds.slice(0, Math.max(1, ds.length * .3 | 0));
      deepC = [0, 0, 0]; for (const p of top) { deepC[0] += p[0] / top.length; deepC[1] += p[1] / top.length; deepC[2] += p[2] / top.length; }
    }
  }
  let bones = [];   // left-overs under water: whoever passes by stops to nibble, the others come along
  const nibble = (a, dt) => { a.shy = (a.shy || 0) - dt; if (a.bone && (a.dart > .3 || !bones.includes(a.bone))) { if (a.dart > .3) a.shy = rnd(3, 7); a.bone = null; }
    if (!a.bone && a.shy < 0 && a.dart < .1) for (const b of bones) if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < (b.busy > 0 ? 2.4 : 1.1)) { a.bone = b; a.bt = 0; } if (!a.bone) return null;
    if ((a.bt -= dt) < 0) { a.bt = rnd(1.2, 3); let m = 9; for (let i = 0; i < 8; i++) { const q = a.bone.pts[Math.random() * a.bone.pts.length | 0], e = Math.hypot(q[0] - a.x, q[1] - a.y, q[2] - a.z); if (e < m) { m = e; a.bp = q; } } } const d = [a.bp[0] - a.x, a.bp[1] + a.r * .6 - a.y, a.bp[2] - a.z], l = Math.hypot(...d) || .001; a.peck = l < a.len * .55 + .17; if (a.peck) { a.bone.busy = 1; a.bone.eat(dt / 75); } return [d, l]; };
  const groups = {}, goal = g => { if (!spots.length) return; if (bones.length && Math.random() < .55) { const q = bones[Math.random() * bones.length | 0]; let b = spots[0], m = 9; for (const s of spots) { const d = Math.hypot(s[0] - q.x, s[1] - q.y, s[2] - q.z); if (d < m) { m = d; b = s; } } g.tx = b[0]; g.ty = b[1]; g.tz = b[2]; g.t = rnd(5, 13); return; } let b = spots[0], bs = -9; for (let i = 0; i < 10; i++) { const s = spots[Math.random() * spots.length | 0], d = Math.hypot(s[0] - g.x, (s[1] - g.y) * 1.5, s[2] - g.z), c = -Math.abs(d - rnd(.7, 1.7)) - g.low * s[1] * .4; if (c > bs) { bs = c; b = s; } } g.tx = b[0]; g.ty = b[1]; g.tz = b[2]; g.t = rnd(5, 13); };

  async function addFish(n, near_) {
    if (spots.length < 3) return null;
    let a, len, mid = 0;
    if (kinds[n]) {
      const f = kinds[n], M = await loadFish(n); len = f.meta.size * FISH_SCALE * rnd(.88, 1.12); a = M.build(len / f.meta.length);
      mid = (f.meta.bounds.z[0] + f.meta.bounds.z[1]) / 2 * len / f.meta.length;
      a.body.position.z = -mid; a.mx.setTime(rnd(0, 2));
    } else if (AMB && AMB[n]) {
      const entry = await loadAmbStatic(n, { rough: .38, gain: .98 }); if (!entry) return null;
      len = (entry.D.size || .13) * rnd(.88, 1.12); a = buildAmbFish(entry, n, len / Math.max(entry.spanX, entry.spanY, entry.spanZ));
    } else return null;
    const gr = groups[n] = groups[n] || { x: 0, y: 0, z: 0, n: 0, t: 0, rest: 0, low: n === "scatterfish" || n === "deep_fish" ? 1 : n === "arowana" ? -.9 : /^reef_/.test(n) ? .35 : 0 };
    const isReef = /^reef_/.test(n), isAro = n === "arowana", isScat = n === "scatterfish", isGold = n === "goldfish" || n === "goldenfish";
    let s = near_ || spots[Math.random() * spots.length | 0]; const L = list.filter(q => q.name === n); if (L.length) { const q = L[0]; let best = 9; for (const p of spots) { const d = Math.hypot(p[0] - q.x, p[1] - q.y, p[2] - q.z); if (d < best && list.every(e => e.kind !== "fish" || Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z) > .5 * (len + e.len))) { best = d; s = p; } } }
    const spMult = isAro ? 1.15 : isScat ? 1.05 : isGold ? .62 : isReef ? .88 : .95;
    Object.assign(a, { id: ids++, kind: "fish", name: n, len, r: clamp(len * .26, .022, .052), x: s[0], y: s[1], z: s[2], yaw: rnd(-3, 3), pitch: 0, roll: 0, sp: .05, state: "swim", held: false, gr, dart: 0, ph: rnd(0, 6.28), mid, cruise: (len * rnd(.75, 1.0) + .02) * spMult, isReef, isAro, isScat, isGold, peckT: rnd(1.5, 4.5) });
    a.g.rotation.order = "YXZ"; if (!L.length) Object.assign(gr, { x: a.x, y: a.y, z: a.z, t: 0 }); o.scene.add(a.g); list.push(a); return a;
  }

  function swim(a, dt, t, TH) {
    const g = a.gr; let fx = (g.tx - a.x) * .5, fy = (g.ty - a.y) * .5, fz = (g.tz - a.z) * .5, m = Math.hypot(fx, fy, fz); if (m > .6) { fx *= .6 / m; fy *= .6 / m; fz *= .6 / m; }
    let ax = 0, az = 0, cx = 0, cy = 0, cz = 0, n = 0;
    for (const b of list) { if (b === a || b.kind !== "fish" || b.held) continue; const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, d = Math.hypot(dx, dy, dz) || .001, R = .62 * (a.len + b.len); if (d < R) { const k = (1 - d / R) * 2.4 / d; fx += dx * k; fy += dy * k; fz += dz * k; } if (b.name === a.name && d < 1.2) { ax += Math.sin(b.yaw); az += Math.cos(b.yaw); cx += b.x; cy += b.y; cz += b.z; n++; } }
    if (n) { const k = Math.hypot(cx / n - a.x, cz / n - a.z) > a.len * 2.2 ? .9 : .25; fx += (cx / n - a.x) * k + ax / n * .16; fy += (cy / n - a.y) * k; fz += (cz / n - a.z) * k + az / n * .16; }
    const B = nibble(a, dt); if (B) { const [d, l] = B; fx = fx * .25 + d[0] / l * .9; fy = fy * .25 + d[1] / l * .9; fz = fz * .25 + d[2] / l * .9; g.rest = 0; }
    let scare = 0; for (const h of TH) {
      if (h.strider) { const dx = h.x - a.x, dz = h.z - a.z, d = Math.hypot(dx, dz) || .001; if (d < .95 && d > .16) { fx += dx / d * .55; fz += dz / d * .55; } continue; }   // curious fish drift gently under Hornetaur water-strider ripples
      if (h.role === "tiny_bug" && !h.rolling) continue;
      const onLand = (h.y ?? WS) > WS + .08 && gh(h.x, h.z) >= WS - .04;
      const calmEpi = h.name === "epioth" && h.calm;
      const smallPles = h.name === "small_plesioth";
      const dx = a.x - h.x, dy = a.y - (h.y ?? a.y), dz = a.z - h.z, d = Math.hypot(dx, dy, dz) || .001, R = onLand ? .45 : (calmEpi ? .16 : smallPles ? ((h.r || .4) + .68) : (h.r || .5) + .35);
      if (d < R) {
        const k = (1 - d / R) * (onLand ? .35 : calmEpi ? .22 : smallPles ? 1.45 : 1); scare = Math.max(scare, k);
        if (onLand) { const tx = deepC[0] - a.x, tz = deepC[2] - a.z, tl = Math.hypot(tx, tz) || 1; fx += tx / tl * k * 2.2; fy -= k * 1.4; fz += tz / tl * k * 2.2; }
        else { fx += dx / d * k * 4.2; fy += dy / d * k * 1.8; fz += dz / d * k * 4.2; }
      }
    }
    if (scare > .05) { a.dart = Math.max(a.dart, .5 + scare); g.rest = 0; } a.dart = Math.max(0, a.dart - dt * .8);
    // stay out of shallow shoreline edges: push smoothly downhill toward deeper water whenever bank rises nearby
    const curD = WS - gh(a.x, a.z);
    if (curD < .28) {
      const gx = (gh(a.x + .08, a.z) - gh(a.x - .08, a.z)) / .16, gz = (gh(a.x, a.z + .08) - gh(a.x, a.z - .08)) / .16, sW = clamp((.28 - curD) / .14, 0, 1.4);
      fx -= gx * 3.5 * sW; fz -= gz * 3.5 * sW;
      const tx = deepC[0] - a.x, tz = deepC[2] - a.z, tl = Math.hypot(tx, tz) || 1;
      fx += tx / tl * .9 * sW; fz += tz / tl * .9 * sW;
    }
    // look ahead and steer downhill / into open water away from banks, surface and glass
    const fwx = Math.sin(a.yaw) * Math.cos(a.pitch), fwy = Math.sin(a.pitch), fwz = Math.cos(a.yaw) * Math.cos(a.pitch); let blocked = 0;
    for (const q of [.55, 1.1, 1.9]) {
      const e = q * a.len + a.sp * .4, px = a.x + fwx * e, py = a.y + fwy * e, pz = a.z + fwz * e;
      const pg = gh(px, pz), pDep = WS - pg;
      if (!wet(px, py, pz, a.r) || pDep < .18 || q < 1.5 && near(px, py, pz, a.r + .03)) {
        blocked = Math.max(blocked, 2 - q);
        if (py > WS - .06 - a.r) fy -= .9;
        if (py < pg + .07 + a.r || pDep < .18) {
          const gx = (gh(px + .08, pz) - gh(px - .08, pz)) / .16, gz = (gh(px, pz + .08) - gh(px, pz - .08)) / .16;
          fx -= gx * 5.0; fz -= gz * 5.0;
          if (pDep >= .18) fy += .7;
        }
        if (free(px, py, pz) < a.r) fz += 1.1;
        if (px > XMAX - .14) fx -= 1.6; if (px < XMIN + .14) fx += 1.6;
        if (pz > FRONT - .14) fz -= 1.6; if (pz < BACK + .14) fz += 1.6;
        fx -= fwx * .7; fz -= fwz * .7;
      }
    }
    if (blocked && !a.side) a.side = Math.random() < .5 ? 1 : -1; if (!blocked) a.side = 0;
    const want = Math.atan2(fx, fz), dy = wrap(want - a.yaw), pw = clamp(Math.atan2(fy, Math.hypot(fx, fz) + .15), -.5, .5), rate = (1.6 + a.dart * 4 + blocked * 1.6), tn = clamp((Math.abs(dy) > 2.6 && a.side ? a.side * 3 : dy) * 2.2, -rate, rate);
    a.tn = damp(a.tn || 0, tn, 6, dt); a.yaw = wrap(a.yaw + a.tn * dt); a.pitch = damp(a.pitch, pw, 2.2, dt); a.roll = damp(a.roll, clamp(a.tn * -.16, -.4, .4), 5, dt);
    if (a.isReef) { a.peckT -= dt; if (a.peckT < -.75) a.peckT = rnd(1.8, 4.5); }
    const reefHover = a.isReef && a.peckT < 0 && a.dart < .1;
    const sp = (B ? a.peck ? .16 + .5 * Math.max(0, Math.sin(t * 7 + a.ph)) ** 6 : 1.5 : 1) * a.cruise * (reefHover ? .16 : g.rest > 0 ? (a.isAro ? .42 : .12) : .8 + .35 * Math.sin(t * (a.isScat ? 1.3 : .6) + a.ph)) * (1 - Math.min(.75, blocked * .5)) * (1 - Math.min(.5, Math.abs(dy) * .15)) + a.len * a.dart * (a.isScat || a.isAro ? 4.2 : 3.4); a.sp = damp(a.sp, sp, a.dart > .3 ? 9 : 2, dt);
    a.y += Math.sin(t * 1.3 + a.ph) * .004 * dt * 3;
    // move; when the next bit is not open water, slide along it or drift towards pool center
    const st = a.sp * dt, ok = (x, y, z) => wet(x, y, z, a.r) && !near(x, y, z, a.r), nx = a.x + fwx * st, ny = a.y + fwy * st, nz = a.z + fwz * st;
    if (!ok(a.x, a.y, a.z)) { let b = spots[0], m = 99; for (const p of spots) { const d = Math.hypot(p[0] - a.x, p[1] - a.y, p[2] - a.z); if (d < m) { m = d; b = p; } } const k = Math.min(1, .25 * dt / (m || 1)); a.x += (b[0] - a.x) * k; a.y += (b[1] - a.y) * k; a.z += (b[2] - a.z) * k; }   // put back in a tight place by something else: glide to the nearest open water
    else if (ok(nx, ny, nz)) { a.x = nx; a.y = ny; a.z = nz; a.bad = 0; }
    else { a.bad = (a.bad || 0) + dt; const u = Math.min(st, .3 * dt) + .02 * dt, dxC = Math.sign(deepC[0] - a.x) * u, dzC = Math.sign(deepC[2] - a.z) * u; for (const [x, y, z] of [[a.x + dxC, a.y, a.z + dzC], [nx, a.y, a.z], [a.x, a.y, nz], [a.x, ny, a.z], [a.x + dxC, a.y, a.z], [a.x, a.y, a.z + dzC], [a.x, a.y - u, a.z], [a.x, a.y + u, a.z]]) if (ok(x, y, z)) { a.x = x; a.y = y; a.z = z; break; } a.sp *= Math.exp(-2 * dt); if (a.bad > .8) { goal(g); a.bad = 0; } }
    const rest = a.sp < a.cruise * .35; a.state = a.dart > .3 ? "flee" : rest ? "rest" : "swim";
    if (a.mx) play(a, rest ? "idle" : "swim", rest ? 1 : clamp(a.sp / a.len * 1.5, .7, 4.5), dt, 4);
    else if (a.uSwim) { a.swimPh += dt * (rest ? 2.8 : clamp(a.sp / a.len * 8.5, 4.5, 19)); a.uSwim.value.set(a.swimPh, a.zLen * (rest ? .04 : a.dart > .3 ? .15 : .095)); a.body.rotation.y = Math.sin(a.swimPh) * (rest ? .025 : .065); }
  }

  // ---- MH3U Jellyfish (Moga Woods / Deserted Island): upright hypnotic vertical bell-pulse rise & slow drift-sink, pulsing bioluminescent glow, and trailing tentacle sway
  async function addJelly() {
    if (spots.length < 3 || !AMB || !AMB.jellyfish) return null;
    const entry = await loadAmbStatic("jellyfish", { rough: .20, soft: true, opacity: .82, gain: 1.05, emissive: 0x74c6ff, emissiveI: .26 });
    if (!entry) return null;
    const len = (entry.D.size || .14) * rnd(.88, 1.12), span = Math.max(entry.spanY, entry.spanX, entry.spanZ), k = len / span;
    const g = new T.Group, body = new T.Group, uPulse = { value: new T.Vector3(0, 0, 0) }, jMats = [];
    const yMin = entry.by[0], ySpan = Math.max(.001, entry.spanY);
    for (const [G, baseM] of entry.parts) {
      const m = baseM.clone(); m.color.copy(baseM.color); m.emissive.copy(baseM.emissive); m.emissiveIntensity = baseM.emissiveIntensity;
      m.onBeforeCompile = h => {
        h.uniforms.uPulse = uPulse;
        h.vertexShader = "uniform vec3 uPulse;\n" + h.vertexShader.replace("#include <begin_vertex>",
          `#include <begin_vertex>\n{float tU=clamp((${entry.by[1].toFixed(5)}-transformed.y)/${ySpan.toFixed(5)},0.,1.);float tent=smoothstep(.35,1.,tU);transformed.x+=sin(uPulse.x-tU*3.8)*tent*uPulse.y+uPulse.z*tent*.14;transformed.z+=cos(uPulse.x*.85-tU*3.4)*tent*uPulse.y*.8;}`);
        h.fragmentShader = h.fragmentShader.replace("#include <dithering_fragment>",
          "#include <dithering_fragment>\ngl_FragColor.rgb*=exp(-vec3(.58,.17,.14)*.30*max(0.,vViewPosition.z-7.6));");
      };
      m.customProgramCacheKey = () => "ambJelly3U";
      const s = new T.Mesh(G, m); s.castShadow = false; s.receiveShadow = true; s.frustumCulled = false; body.add(s); jMats.push(m);
    }
    body.scale.setScalar(k);
    body.position.set(-(entry.bx[0] + entry.bx[1]) * .5 * k, -(entry.by[0] + entry.by[1]) * .5 * k, -(entry.bz[0] + entry.bz[1]) * .5 * k);
    g.add(body);
    const deepSpots = spots.filter(s => s[1] < WS - .14 && s[1] > gh(s[0], s[2]) + .14);
    const poolSpots = deepSpots.length ? deepSpots : spots;
    let s = poolSpots[Math.random() * poolSpots.length | 0];
    for (let i = 0; i < 20; i++) { const c = poolSpots[Math.random() * poolSpots.length | 0]; if (list.every(q => q.kind !== "jelly" || Math.hypot(q.x - c[0], q.y - c[1], q.z - c[2]) > .38)) { s = c; break; } }
    const a = { id: ids++, kind: "jelly", name: "jellyfish", g, body, jMats, uPulse, len, k, r: clamp(len * .35, .035, .065), x: s[0], y: s[1], z: s[2], vx: 0, vy: 0, vz: 0, yaw: rnd(-3, 3), pitch: 0, roll: 0, state: "drift", held: false, ph: rnd(0, 6.28), rate: rnd(1.15, 1.55), homeX: s[0], homeZ: s[2], targetY: s[1], t: rnd(3, 8) };
    a.g.rotation.order = "YXZ"; o.scene.add(a.g); list.push(a); return a;
  }

  function stepJelly(a, dt, t, TH) {
    // True MH3U jellyfish rhythm: brisk bell contraction (0..0.34) lifts it gently upward; slow umbrella relaxation (0.34..1.0) lets it drift & settle softly
    a.ph += dt * a.rate; a.t -= dt;
    const u = ((a.ph % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
    const contract = u < .32 ? Math.sin(u / .32 * Math.PI) : 0;
    const relax = u < .32 ? -Math.sin(u / .32 * Math.PI) : Math.sin((u - .32) / .68 * Math.PI) * .55;
    a.body.scale.set(a.k * (1 + .14 * relax - .12 * contract), a.k * (1 + .15 * contract - .08 * relax), a.k * (1 + .14 * relax - .12 * contract));
    if (a.uPulse) a.uPulse.value.set(a.ph * 1.15, .095 * (1 + .45 * contract), clamp(a.vx * 8, -1, 1));
    if (a.jMats) { const glowI = .14 + .36 * contract + .06 * Math.sin(t * 1.4 + a.ph); for (const m of a.jMats) m.emissiveIntensity = glowI; }
    // Slow vertical column drift (MH3U jellyfish hover in a gentle vertical band, drifting only slightly with current)
    const floorY = gh(a.x, a.z) + .12 + a.r, ceilY = WS - .10 - a.r;
    if (a.t < 0) {
      a.t = rnd(6, 13);
      a.targetY = clamp(rnd(floorY + .04, Math.max(floorY + .06, ceilY - .03)), floorY, Math.max(floorY, ceilY));
      const cSpot = spots[Math.random() * spots.length | 0];
      if (cSpot && Math.hypot(cSpot[0] - a.x, cSpot[2] - a.z) < .85) { a.homeX = mix(a.x, cSpot[0], .35); a.homeZ = mix(a.z, cSpot[2], .35); }
    }
    let fx = (a.homeX - a.x) * .04 + Math.sin(t * .32 + a.id * 2.1) * .014;
    let fz = (a.homeZ - a.z) * .04 + Math.cos(t * .28 + a.id * 1.7) * .012;
    let fy = (a.targetY - a.y) * .12 + contract * .078 - .022;
    // Gently buffeted aside by nearby monster/fish water wake (never darts away like a fish!)
    for (const h of TH) {
      if ((h.y ?? WS) > WS + .08) continue;
      const hx = a.x - h.x, hy = a.y - (h.y ?? a.y), hz = a.z - h.z, hd = Math.hypot(hx, hy, hz) || .01, R = (h.r || .4) + .18;
      if (hd < R) { const q = (1 - hd / R) * .12; fx += hx / hd * q; fy += hy / hd * q * .35; fz += hz / hd * q; }
    }
    a.vx = damp(a.vx, fx, 1.4, dt); a.vy = damp(a.vy, fy, 2.0, dt); a.vz = damp(a.vz, fz, 1.4, dt);
    const nx = a.x + a.vx * dt, ny = clamp(a.y + a.vy * dt, floorY, Math.max(floorY, ceilY)), nz = a.z + a.vz * dt;
    const ok = (x, y, z) => wet(x, y, z, a.r) && !near(x, y, z, a.r);
    if (ok(nx, ny, nz)) { a.x = nx; a.y = ny; a.z = nz; }
    else if (ok(a.x, ny, a.z)) { a.y = ny; a.vx *= -.3; a.vz *= -.3; a.homeX = deepC[0]; a.homeZ = deepC[2]; }
    else { a.vx *= -.4; a.vy *= -.4; a.vz *= -.4; a.homeX = deepC[0]; a.homeZ = deepC[2]; }
    // Keep bell serene and upright (tiny slow current sway only)
    a.yaw = wrap(a.yaw + .045 * dt);
    a.pitch = damp(a.pitch, clamp(a.vz * 1.4 + .035 * Math.sin(t * .7 + a.id), -.11, .11), 2.5, dt);
    a.roll = damp(a.roll, clamp(-a.vx * 1.4 + .035 * Math.cos(t * .6 + a.id), -.11, .11), 2.5, dt);
  }

  // ---- seabed walkers (e.g. lobster): walks slowly along the underwater pool bed gh(x,z)
  const bedSpots = [];
  if (WS && spots.length >= 3) {
    const x0 = Math.max(-2.3, XMIN + .08), x1 = Math.min(2.3, XMAX - .08), z0 = Math.max(-2.8, BACK + .08), z1 = -.18;
    if (x1 > x0 && z1 > z0) for (let i = 0; i < 4000 && bedSpots.length < 180; i++) {
      const x = rnd(x0, x1), z = rnd(z0, z1), g = gh(x, z);
      if (g > WS - .15) continue;
      if (free(x, g + .05, z) > .03 && !near(x, g + .05, z, .07)) bedSpots.push([x, z]);
    }
  }
  const bedOk = (x, z) => !!WS && x > XMIN + .06 && x < XMAX - .06 && z < FRONT - .06 && z > BACK + .06 && gh(x, z) < WS - .12 && free(x, gh(x, z) + .05, z) > .02 && !near(x, gh(x, z) + .05, z, .06);

  async function addSeabed(n) {
    if (bedSpots.length < 3 || !AMB || !AMB[n]) return null;
    const entry = await loadAmbStatic(n, { rough: .55, gain: .95 }); if (!entry) return null;
    const len = (entry.D.size || .14) * rnd(.9, 1.1), k = len / Math.max(entry.spanX, entry.spanY, entry.spanZ);
    const a = buildAmbWater(entry, n, k, { bottom: true });
    let s = bedSpots[Math.random() * bedSpots.length | 0];
    for (let i = 0; i < 20; i++) { const c = bedSpots[Math.random() * bedSpots.length | 0]; if (list.every(q => q.kind !== "seabed" || Math.hypot(q.x - c[0], q.z - c[1]) > .3)) { s = c; break; } }
    Object.assign(a, { id: ids++, kind: "seabed", name: n, len, k, r: len * .35, x: s[0], z: s[1], y: gh(s[0], s[1]) + .003, yaw: rnd(-3, 3), sp: 0, state: "idle", t: rnd(1, 4), held: false, pi: 0, ro: 0, ph: rnd(0, 6.28), by0: a.body.position.y });
    a.g.rotation.order = "YXZ"; o.scene.add(a.g); list.push(a); return a;
  }

  function stepSeabed(a, dt, t, TH) {
    a.t -= dt;
    let th = null, td = 0;
    for (const h of TH) { if (h.role === "tiny_bug" && !h.rolling) continue; const kin = h.role === "crab" && h.calm; const smallPles = h.name === "small_plesioth"; const d = Math.hypot(a.x - h.x, a.y - (h.y ?? a.y), a.z - h.z), R = kin ? .18 : smallPles ? ((h.r || .4) + .55) : (h.r || .4) + .25, v = 1 - d / R; if (v > td) { td = v; th = h; } }
    if (th && a.state !== "flee") {
      // Native MHO lobster tail-flip escape: faces threat briefly and shoots BACKWARD off the sand!
      let best = null, bs = -9;
      for (let i = 0; i < 16; i++) { const s = bedSpots[Math.random() * bedSpots.length | 0], v = Math.hypot(s[0] - th.x, s[1] - th.z) - .3 * Math.hypot(s[0] - a.x, s[1] - a.z); if (v > bs) { bs = v; best = s; } }
      if (best) { a.gx = best[0]; a.gz = best[1]; a.state = "flee"; a.t = rnd(.75, 1.35); a.flipT = .55; }
    } else if (a.t < 0) {
      if (a.state === "idle") {
        let best = null, bs = -9;
        for (let i = 0; i < 12; i++) { const s = bedSpots[Math.random() * bedSpots.length | 0], d = Math.hypot(s[0] - a.x, s[1] - a.z), v = -Math.abs(d - rnd(.22, .58)); if (d > .12 && v > bs) { bs = v; best = s; } }
        if (best) { a.gx = best[0]; a.gz = best[1]; a.state = "walk"; a.t = rnd(4, 10); } else a.t = rnd(1.5, 3.5);
      } else { a.state = "idle"; a.t = rnd(2.8, 7.5); }
    }
    let want = 0, moveYaw = a.yaw;
    a.flipT = Math.max(0, (a.flipT || 0) - dt);
    if (a.state === "flee") {
      const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), away = Math.atan2(dx, dz);
      // Face opposite the escape vector so it jets backward tail-first like a real lobster!
      const faceYaw = wrap(away + Math.PI), off = wrap(faceYaw - a.yaw);
      a.yaw = wrap(a.yaw + clamp(off * 5, -5, 5) * dt);
      moveYaw = away; want = .28 * clamp(d * 4, .2, 1);
      if (d < .05) { a.state = "idle"; a.t = rnd(2, 5); want = 0; }
    } else if (a.state === "walk") {
      const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), off = wrap(Math.atan2(dx, dz) - a.yaw);
      a.yaw = wrap(a.yaw + clamp(off * 3, -2.2, 2.2) * dt);
      want = .062 * clamp(1.1 - Math.abs(off), .15, 1);
      if (d < .04) { a.state = "idle"; a.t = rnd(2.5, 6.5); want = 0; }
    }
    a.sp = damp(a.sp, want, a.state === "flee" ? 12 : 6, dt);
    const nx = a.x + Math.sin(moveYaw) * a.sp * dt, nz = a.z + Math.cos(moveYaw) * a.sp * dt;
    if (a.sp > .003) {
      if (bedOk(nx, nz)) { a.x = nx; a.z = nz; }
      else { a.state = "idle"; a.t = rnd(1, 3); a.sp *= .3; }
    }
    const lift = a.flipT > 0 ? Math.sin(a.flipT / .55 * Math.PI) * .032 : 0;
    a.y = gh(a.x, a.z) + .003 + lift;
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), e = .05;
    a.pi = damp(a.pi, -Math.atan2(gh(a.x + s * e, a.z + c * e) - gh(a.x - s * e, a.z - c * e), 2 * e) + (a.flipT > 0 ? -.22 : 0), 8, dt);
    a.ro = damp(a.ro, Math.atan2(gh(a.x + c * e, a.z - s * e) - gh(a.x - c * e, a.z + s * e), 2 * e), 8, dt);
    const mv = clamp(a.sp / .07, 0, 1.5);
    a.body.rotation.y = mv > .1 ? mv * .06 * Math.sin(t * 16 + a.ph) : .04 * Math.sin(t * 1.6 + a.ph);
    a.body.position.y = a.by0 + mv * .0025 * Math.abs(Math.sin(t * 16 + a.ph));
  }

  function apart(dt) { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (a.held || b.held || a.kind !== b.kind) continue; if (a.kind === "seabed") continue; const fish = a.kind === "fish" || a.kind === "jelly", dx = a.x - b.x, dy = fish ? a.y - b.y : 0, dz = a.z - b.z, d = Math.hypot(dx, dy, dz) || .001, R = fish ? .42 * (a.len + b.len) : .56 * (a.len + b.len); if (d < R) { const k = Math.min((R - d) * .5, .25 * dt) / d; for (const [q, s] of [[a, 1], [b, -1]]) { if (q.under) continue; const x = q.x + dx * k * s, y = q.y + dy * k * s, z = q.z + dz * k * s; if (fish ? wet(x, y, z, q.r) && !near(x, y, z, q.r) : land(x, z)) { q.x = x; q.y = y; q.z = z; } } } } }

  // ---- crabs (existing desert Hermitaur support)
  const pc = P ? [(P[1] + P[2]) / 2, -.35, (P[2] - P[1]) / 2 + .75] : [0, -1, 2];
  const land = (x, z) => { for (const [a, b] of [[0, 0], [.06, 0], [-.06, 0], [0, .06], [0, -.06]]) if (!o.inside(x + a, z + b)) return false; return !near(x, gh(x, z) + .06, z, .09); };
  const way = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .05); for (let i = 1; i <= n; i++) if (!land(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; return true; };
  const shore = []; if (!WL && o.inside) for (let i = 0; i < 20000 && shore.length < 260; i++) { const x = pc[0] + rnd(-1, 1) * pc[2], z = rnd(-1.7, -.12); if (Math.hypot((x - pc[0]) / pc[2], (z - pc[1]) / 1.25) < 1 && land(x, z)) shore.push([x, z]); }
  async function addCrab() {
    if (!C.hermitaur || !shore.length) return null;
    const H = C.hermitaur, M = mods.crab || (mods.crab = await model(T, H.glb, { nrms: H.nrms, rough: .6, bright })), len = H.meta.size * rnd(.82, 1.1), K = len / H.meta.width, a = M.build(K);
    let s = shore[0]; for (let i = 0; i < 60; i++) { s = shore[Math.random() * shore.length | 0]; if (list.every(q => Math.hypot(q.x - s[0], q.z - s[1]) > .3)) break; }
    for (const n of ["look", "forage", "eat", "bury", "emerge", "flinch"]) { a.act[n].setLoop(T.LoopOnce); a.act[n].clampWhenFinished = true; }
    Object.assign(a, { id: ids++, kind: "crab", name: "hermitaur", len, K, x: s[0], z: s[1], y: gh(...s), yaw: rnd(-3, 3), sp: 0, state: "idle", t: rnd(1, 4), under: false, held: false, meta: H.meta, vx: 0, vz: 0, fear: 0, pi: 0, ro: 0 }); a.g.rotation.order = "YXZ"; o.scene.add(a.g); list.push(a); return a;
  }
  const once = (a, n) => { a.act[n].reset(); a.act[n].play(); a.state = n; a.t = a.meta.clips[n].sec; };
  function walkTo(a, far) { let b = null, bs = -9; for (let i = 0; i < 14; i++) { const s = shore[Math.random() * shore.length | 0], d = Math.hypot(s[0] - a.x, s[1] - a.z); if (d < .15 || d > (far ? 1.4 : .8)) continue; let c = far ? far(s[0], s[1]) : rnd(0, 1); for (const q of list) if (q !== a && Math.hypot(q.x - s[0], q.z - s[1]) < .28) c -= 1; if (c > bs && way(a.x, a.z, s[0], s[1])) { bs = c; b = s; } } if (!b) return false; a.gx = b[0]; a.gz = b[1]; a.stuck = 0;
    const w = Math.atan2(b[0] - a.x, b[1] - a.z), r = wrap(w - a.yaw); a.mode = far ? (r > 0 ? "run_left" : "run_right") : Math.abs(r) < .7 && Math.random() < .5 ? "walk" : r > 0 ? "left" : "right"; a.state = far ? "flee" : "walk"; return true; }   // +x is the crab's left: it goes sideways by choice
  const OFF = { walk: 0, left: Math.PI / 2, right: -Math.PI / 2, run_left: Math.PI / 2, run_right: -Math.PI / 2 };
  function crawl(a, dt, TH) {
    a.t -= dt; let th = null, td = 0; for (const h of TH) { const d = Math.hypot(a.x - h.x, a.z - h.z), R = (h.r || .3) + (h.big ? .55 : .12), k = 1 - d / R; if (k > td) { td = k; th = h; } }
    let clip = "idle", rate = 1, want = 0;
    if (a.state === "bury") { clip = "bury"; rate = 1.7; if (a.t <= 0) { a.state = "buried"; a.under = true; a.t = rnd(5, 10); } a.t -= dt * .7; }
    else if (a.state === "buried") { clip = "bury"; if (td > 0) a.t = Math.max(a.t, 4); if (a.t <= 0) { a.under = false; once(a, "emerge"); } }
    else if (a.state === "emerge") { clip = "emerge"; if (a.t <= 0) { a.state = "idle"; a.t = rnd(1, 3); } }
    else if (td > .45 && th.big) once(a, "bury"), clip = "bury";   // too close to run: straight into the sand
    else if (td > 0 && a.state !== "flee") { if (!walkTo(a, (x, z) => Math.hypot(x - th.x, z - th.z) - (th.big ? 0 : .5) * Math.hypot(x - a.x, z - a.z))) { if (th.big) once(a, "bury"), clip = "bury"; else { a.state = "idle"; a.t = .5; } } a.scared = !!th.big; }
    else if (a.state === "walk" || a.state === "flee") {
      const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), run = a.state === "flee", off = wrap(Math.atan2(dx, dz) - OFF[a.mode] - a.yaw); a.yaw = wrap(a.yaw + clamp(off * 4, run ? -5 : -1.6, run ? 5 : 1.6) * dt); const base = a.meta.clips[a.mode].travel.speed * a.K; want = Math.abs(off) > .9 ? 0 : base * (run ? .75 : .8) * clamp(d / .05, .3, 1); clip = Math.abs(off) > .6 && !run ? (off > 0 ? "turn_left" : "turn_right") : a.mode; rate = clamp(a.sp / base, .3, 1.2); if (clip.startsWith("turn")) rate = 1.2;
      if (d < .025) { if (run && a.scared && td > -1 && Math.random() < .5) once(a, "bury"); else { a.state = "idle"; a.t = rnd(.4, 2); } }
      if (a.stuck > 1) { a.state = "idle"; a.t = rnd(.3, 1); }
    } else if (a.state === "idle") { if (a.t <= 0) { const q = Math.random(); if (q < .34) once(a, "forage"); else if (q < .46) once(a, "look"); else if (q < .52) once(a, "eat"); else if (!walkTo(a)) a.t = 1; } }
    else { clip = a.state; if (a.t <= 0) { a.state = "idle"; a.t = rnd(.3, 2.5); } }
    a.sp = damp(a.sp, want, 9, dt); const dir = a.yaw + (OFF[a.mode] || 0), nx = a.x + Math.sin(dir) * a.sp * dt, nz = a.z + Math.cos(dir) * a.sp * dt; let hitc = false; for (const q of list) if (q !== a && q.kind === "crab" && !q.under) { const d = Math.hypot(nx - q.x, nz - q.z); if (d < .56 * (a.len + q.len) && d < Math.hypot(a.x - q.x, a.z - q.z)) hitc = true; }
    if (want) { if (!hitc && land(nx, nz)) { a.x = nx; a.z = nz; a.stuck = Math.max(0, a.stuck - dt); } else { a.stuck += dt; a.sp *= .5; } }
    play(a, clip, rate, dt, 10); a.y = gh(a.x, a.z); const s = Math.sin(a.yaw), c = Math.cos(a.yaw), e = .05; a.pi = damp(a.pi, -Math.atan2(gh(a.x + s * e, a.z + c * e) - gh(a.x - s * e, a.z - c * e), 2 * e), 8, dt); a.ro = damp(a.ro, Math.atan2(gh(a.x + c * e, a.z - s * e) - gh(a.x - c * e, a.z + s * e), 2 * e), 8, dt);
  }

  // ---- start and run
  const add = n => n === "hermitaur" ? addCrab() : n === "jellyfish" ? addJelly() : AMB && AMB[n] && AMB[n].role === "seabed" ? addSeabed(n) : addFish(n);
  if (A) {
    if (spots.length >= 3) {
      for (const n of A.fish || []) await addFish(n);
      for (let i = 0; i < (A.jelly || 0); i++) await addJelly();
      for (const n of A.seabed || []) await addSeabed(n);
    }
  } else if (WL && spots.length >= 3) {
    const mixk = o.mix || ["sardine", "sardine", "sardine", "sardine", "sardine", "sardine", "goldenfish", "goldenfish", "goldenfish", "scatterfish", "scatterfish", "arowana"];
    for (const n of mixk.slice(0, o.fish ?? 12)) await addFish(n);
  } else if (!WL && o.crabs) {
    for (let i = 0; i < Math.min(5, o.crabs); i++) await addCrab();
  }
  const born = [];
  function step(dt, t) {
    dt = Math.min(dt, .06); const TH = threats(); bones = o.bones ? o.bones().filter(b => b.wet) : []; for (const b of bones) b.busy = Math.max(0, (b.busy || 0) - dt * .4);
    for (let i = born.length - 1; i >= 0; i--) if ((born[i].t -= dt) < 0) addFish(born.splice(i, 1)[0].n).then(a => { if (a) { a.age = .22; a.g.scale.setScalar(a.age); } });
    for (const a of list) if (a.age < 1 && !a.held) a.g.scale.setScalar(a.age = Math.min(1, a.age + dt / 230));
    if (WS && spots.length >= 3) for (const n in groups) { const g = groups[n], L = list.filter(a => a.kind === "fish" && a.name === n && !a.held); if (!L.length) continue; g.x = g.y = g.z = 0; for (const a of L) { g.x += a.x / L.length; g.y += a.y / L.length; g.z += a.z / L.length; } g.t -= dt; g.rest -= dt; if (g.t <= 0 || Math.hypot(g.x - g.tx, g.y - g.ty, g.z - g.tz) < .22) { if (Math.random() < .3 && g.rest < -6) g.rest = rnd(2, 5); goal(g); } }
    for (const a of list) if (!a.held) {
      if (a.kind === "fish") swim(a, dt, t, TH);
      else if (a.kind === "jelly") stepJelly(a, dt, t, TH);
      else if (a.kind === "seabed") stepSeabed(a, dt, t, TH);
      else crawl(a, dt, TH);
    }
    apart(dt);
    for (const a of list) {
      if (a.mx && !(a.kind === "crab" && a.state === "buried")) a.mx.update(dt);
      if (a.held) continue;
      a.g.position.set(a.x, a.y, a.z);
      if (a.kind === "fish" || a.kind === "jelly") a.g.rotation.set(-a.pitch, a.yaw, a.roll);
      else a.g.rotation.set(a.pi, a.yaw, a.ro);
      a.g.visible = a.state !== "buried";
    }
  }
  function remove(id) { const i = list.findIndex(a => a.id === id); if (i < 0) return false; const a = list[i]; if (a.kind === "fish" && spots.length >= 3) born.push({ n: a.name, t: rnd(50, 110) }); if (a.mx) a.mx.stopAllAction(); a.g.removeFromParent(); a.g.traverse(m => m.skeleton && m.skeleton.dispose()); list.splice(i, 1); return true; }
  return { step, list, remove, add, wet, near, land, spots, shore };
}
window.Critters = { make, model, play };
})();
