/* Small life across all tanks: turtle, spider, dragonflies, glowing butterflies, fireflies,
   plus per-tank ambient ground walkers, day flyers, and night flyers from data_ambient.js.
   const sm = await SmallLife.make(THREE, {scene, gh, WL, WS, level, PAL, inside, wet, near, spots, ashore, cx, cz, free, cell, pool, plants, threats, dark, day, rain, sip, splash, ambient, bright})
   sm.step(dt, t); sm.list; sm.lights = Float32Array(8*4): x, y, z, strength of what glows */
(function () {
"use strict";
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), img = u => new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = u; });

const SHORE_PREF = new Set(["frog", "toad", "salamander", "red_crab", "beach_crab", "seal"]);

async function make(T, o) {
  const S = window.SMALL || {}, AMB = window.AMBIENT || null;
  const PAL = !!o.PAL, WS = o.WS || 0, bright = o.bright || (PAL ? 1.7 : 1.35);
  const A = o.ambient || (PAL ? { turtle: 1, fireflies: 11 } : { spider: 1, dragonfly: 2, glowfly: 5 });
  const list = [], movers = [], water = () => WS + (o.level ? o.level() : 0); let ids = 1000;
  const texture = async (u, srgb = true, flipY = true) => { const t = new T.Texture(await img(u)); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.flipY = flipY; t.needsUpdate = true; return t; };

  // ---- reusable static-mesh loader for window.AMBIENT entries
  const ambCache = {};
  async function loadAmbient(T_, key, opts = {}) {
    if (!AMB || !AMB[key]) return null;
    const D = AMB[key]; if (!D.parts || !D.parts.length) return null;
    let base = ambCache[key];
    if (!base) {
      const bx = D.bounds && D.bounds.x || [-.5, .5], by = D.bounds && D.bounds.y || [0, 1], bz = D.bounds && D.bounds.z || [-.5, .5];
      const spanX = Math.max(.001, bx[1] - bx[0]), spanY = Math.max(.001, by[1] - by[0]), spanZ = Math.max(.001, bz[1] - bz[0]);
      const parts = [];
      for (const p of D.parts) {
        const G = new T_.BufferGeometry, f = s => new Float32Array(bytes(s).buffer);
        G.setAttribute("position", new T_.BufferAttribute(f(p.p), 3));
        G.setAttribute("normal", new T_.BufferAttribute(f(p.n), 3));
        G.setAttribute("uv", new T_.BufferAttribute(f(p.u), 2));
        G.setIndex(new T_.BufferAttribute(new Uint32Array(bytes(p.i).buffer), 1));
        const flip = D.flipY === false || p.flipY === false ? false : true;
        const t = await texture(p.t, true, flip); t.wrapS = t.wrapT = T_.RepeatWrapping; t.anisotropy = 4;
        const m = new T_.MeshStandardMaterial({ map: t, roughness: opts.rough ?? .58, side: T_.DoubleSide, alphaTest: p.cut || 0 });
        m.color.setScalar(bright * (opts.gain ?? .88));
        parts.push([G, m]);
      }
      base = ambCache[key] = { D, bx, by, bz, spanX, spanY, spanZ, parts };
    }
    const size = (base.D.size || .12) * (opts.scaleJitter ? rnd(.9, 1.1) : 1);
    const axisSpan = Math.max(base.spanX, base.spanY, base.spanZ);
    const k = size / Math.max(.001, axisSpan), halfSpan = Math.max(.001, Math.max(Math.abs(base.bx[0]), Math.abs(base.bx[1])));
    const g = new T_.Group, body = new T_.Group, mats = [], uWing = opts.wing ? { value: new T_.Vector3(0, 0, halfSpan) } : null;
    for (const [G, baseM] of base.parts) {
      const m = opts.wing || opts.fade ? baseM.clone() : baseM;
      if (m !== baseM) m.color.copy(baseM.color);
      if (opts.wing) {
        m.onBeforeCompile = h => {
          h.uniforms.uWing = uWing;
          h.vertexShader = "uniform vec3 uWing;\n" + h.vertexShader.replace("#include <begin_vertex>",
            "#include <begin_vertex>\n{float wx=abs(transformed.x)/max(.001,uWing.z);transformed.y+=sin(uWing.x)*wx*wx*uWing.y;}");
        };
        m.customProgramCacheKey = () => "ambWing_" + key;
      }
      mats.push(m);
      const q = new T_.Mesh(G, m); q.castShadow = !opts.noShadow; q.receiveShadow = true; q.frustumCulled = false; body.add(q);
    }
    body.scale.setScalar(k);
    if (opts.bottom) body.position.set(-(base.bx[0] + base.bx[1]) * .5 * k, -base.by[0] * k, -(base.bz[0] + base.bz[1]) * .5 * k);
    else body.position.set(-(base.bx[0] + base.bx[1]) * .5 * k, -(base.by[0] + base.by[1]) * .5 * k, -(base.bz[0] + base.bz[1]) * .5 * k);
    g.add(body); g.rotation.order = "YXZ";
    return { g, body, mats, uWing, halfSpan, k, size, D: base.D, by0: body.position.y };
  }

  // ---- turtle: four paddling legs, a neck that reaches; swims, comes up for air, climbs out to bask
  const turtleN = A.turtle || 0;
  if (turtleN > 0 && S.turtle && o.spots && o.spots.length) {
    const D = S.turtle, M = await Critters.model(T, D.glb, { nrms: D.nrms, rough: .5, bright: Math.max(1.4, bright * .92), water: true });
    const tSize = D.size * .42, K = tSize / (D.bounds.z[1] - D.bounds.z[0]);
    const deepTank = !!o.WL, R = deepTank ? .08 : .052, topClear = deepTank ? .12 : .075;
    const tSpots = o.spots.filter(s => o.wet(s[0], s[1], s[2], deepTank ? .11 : .05) && !o.near(s[0], s[1], s[2], deepTank ? .14 : .07));
    const spots = tSpots.length >= 3 ? tSpots : o.spots;
    const ok = (x, y, z) => o.wet(x, Math.min(y, water() - topClear), z, R) && !o.near(x, y, z, R + .02);
    for (let ti = 0; ti < turtleN; ti++) {
      const a = M.build(K * rnd(.92, 1.06)), by = a.by, q0 = {}, qa = new T.Quaternion, qp = new T.Quaternion, qi = new T.Quaternion, X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
      for (const n in by) q0[n] = by[n].quaternion.clone();
      a.g.updateMatrixWorld(true); const bend = (n, ax, an) => { const b = by[n]; b.parent.getWorldQuaternion(qp); qp.premultiply(qi.copy(a.g.getWorldQuaternion(new T.Quaternion)).invert()); qa.setFromAxisAngle(ax, an); b.quaternion.premultiply(qp).premultiply(qa).premultiply(qi.copy(qp).invert()); b.updateMatrixWorld(true); };
      const s0 = spots[Math.random() * spots.length | 0] || o.spots[0];
      Object.assign(a, { id: ids++, kind: "turtle", name: "turtle", len: tSize, x: s0[0], y: s0[1], z: s0[2], yaw: rnd(-3, 3), pitch: 0, roll: 0, sp: 0, state: "swim", held: false, ph: 0, air: rnd(60, 150), bask: rnd(40, 110), t: 0, tuck: 0, tn: 0 }); a.g.rotation.order = "YXZ"; o.scene.add(a.g); list.push(a);
      const clearWay = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), n = Math.ceil(d / .07); for (let i = 1; i <= n; i++) if (!ok(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n, p[2] + (q[2] - p[2]) * i / n)) return false; return true; };
      const goal = up => { let b = null, bs = -9; for (let i = 0; i < 26; i++) { const s = spots[Math.random() * spots.length | 0], q = up ? [s[0], water() - .035, s[2]] : s, d = Math.hypot(q[0] - a.x, q[1] - a.y, q[2] - a.z); if (d < .22) continue; let v = -Math.abs(d - (up ? .5 : 1.0)); for (const h of o.threats()) v += Math.min(.8, Math.hypot(q[0] - h.x, q[2] - h.z)); if (v > bs && clearWay([a.x, a.y, a.z], [q[0], Math.min(q[1], water() - topClear), q[2]])) { bs = v; b = q; } } if (b) { a.goal = b; a.t = 16; } else a.t = 2; };
      const walkStart = () => { const p = o.ashore ? o.ashore({ x: a.x, z: a.z, k: .3 }) : null; if (!p || p.length < 2) { a.bask = 60; return; } a.path = p; a.pi = 0; a.state = "climb"; a.home = p.slice(); a.trips = Math.random() * 5 | 0; };
      const stroll = () => { const f = o.free; for (let i = 0; i < 14; i++) { const c = f[Math.random() * f.length | 0], x = o.cx(c), z = o.cz(c), d = Math.hypot(x - a.x, z - a.z); if (d < .25 || d > 1.5 || o.threats().some(h => Math.hypot(h.x - x, h.z - z) < (h.r || .4))) continue; const p = o.route(a.x, a.z, x, z); if (p && p.length > 1) { a.path = p; a.pi = 0; a.state = "roam"; a.t = 90; a.walks = (a.walks || 0) + 1; return true; } } return false; };
      const goHome = () => { const h = a.home.slice().reverse(), e = h[0], p = Math.hypot(o.cx(e) - a.x, o.cz(e) - a.z) > .1 ? o.route(a.x, a.z, o.cx(e), o.cz(e)) : null; a.path = p ? p.concat(h) : h; a.pi = 0; a.state = "return"; };
      const legs = (amp, rate, dt, land) => { a.ph += rate * dt; for (const n in q0) by[n].quaternion.copy(q0[n]); a.g.updateMatrixWorld(true); const s = Math.sin(a.ph), tk = a.tuck;
        for (const [n, sd, f] of [["L_upper_arm", 1, 1], ["R_upper_arm", -1, -1], ["L_femur", 1, -1], ["R_femur", -1, 1]]) { const v = Math.sin(a.ph + (f > 0 ? 0 : Math.PI)), w = Math.cos(a.ph + (f > 0 ? 0 : Math.PI)); bend(n, Y, sd * (v * amp * .75 - tk * .9 * (n.includes("arm") ? 1 : -1))); bend(n, Z, -sd * w * amp * (land ? .28 : .45)); }
        bend("L_paw", X, s * amp * .5); bend("R_paw", X, -s * amp * .5); bend("neck", X, land ? -.22 * (1 - tk) : -.10 - (a.state === "air" ? .35 : 0)); bend("neck", Y, clamp(a.tn * .5, -.5, .5) + .12 * Math.sin(a.ph * .23)); };
      movers.push((dt, t) => {
        if (a.held) return; let scare = 0; a.poked = Math.max(0, (a.poked || 0) - dt); if (a.poked > 0) scare = Math.max(scare, .75);
        for (const h of o.threats()) {
          if (h.role === "tiny_bug" && !h.rolling) continue;   // turtle ignores tiny bugs walking past
          const d = Math.hypot(a.x - h.x, a.y - (h.y ?? a.y), a.z - h.z);
          const curiousR = (h.role === "raptor" || h.role === "primate") && d < .48;
          const mult = curiousR ? 1.5 : h.role === "giant_herb" && h.calm ? .55 : 1;
          scare = Math.max(scare, clamp(1.3 * mult * (1 - d / ((h.r || .5) + .2)), 0, 1));
        }
        a.air -= dt; a.bask -= dt; a.t -= dt;
        if (a.state === "swim" || a.state === "air") {
          if (scare > .25 && !(a.fleeT > 0)) { a.fleeT = 3; goal(false); a.state = "swim"; } a.fleeT = (a.fleeT || 0) - dt;
          if (a.state === "swim" && a.air < 0 && !(a.fleeT > 0)) { goal(true); if (a.goal && a.goal[1] > water() - .06) a.state = "air"; else a.air = 5; }
          if (a.state === "swim" && a.bask < 0 && !(a.fleeT > 0)) { a.bask = 25; goal(true); if (a.goal && a.goal[1] > water() - .06) { a.state = "air"; a.out = true; } }
          if (!a.goal || a.t < 0) { if (a.state === "air") { a.state = "swim"; a.breath = 0; a.out = false; a.air = 6; a.bask = Math.max(a.bask, 12); } goal(false); }
          let want = 0; if (a.goal) { const dx = a.goal[0] - a.x, dy = a.goal[1] - a.y, dz = a.goal[2] - a.z, h = Math.hypot(dx, dz), d = Math.hypot(h, dy);
            if (d < .09 || a.state === "air" && h < .12 && a.y > water() - .06) { if (a.state === "air") { a.breath = (a.breath || 0) + dt; if (a.breath < 4) { a.y = damp(a.y, water() - .034, 2, dt); want = 0; if (Math.random() < dt * .8 && o.sip) o.sip(a.x, a.z, .8); } else { a.breath = 0; a.air = rnd(135, 270); a.state = "swim"; a.goal = null; if (a.out) { a.out = false; walkStart(); } } } else { a.goal = null; a.t = 0; a.drift = Math.random() < .45 ? rnd(1.5, 4) : 0; } }
            else { const off = wrap(Math.atan2(dx, dz) - a.yaw), rate = a.fleeT > 0 ? 2.4 : 1.1; a.tn = damp(a.tn, clamp(off * 1.8, -rate, rate), 4, dt); a.yaw = wrap(a.yaw + a.tn * dt); a.pitch = damp(a.pitch, clamp(Math.atan2(dy, h + .1), -.55, .55), 1.6, dt); want = (a.fleeT > 0 ? .34 : .105) * clamp(1.15 - Math.abs(off) * .8, .15, 1); } }
          a.wT = (a.wT || 0) + dt; if (a.wT > 1.6) { const m = Math.hypot(a.x - (a.wX ?? 9), a.y - (a.wH ?? 9), a.z - (a.wZ ?? 9)); a.wT = 0; a.wX = a.x; a.wH = a.y; a.wZ = a.z; if (want > .03 && m < .035) { a.halts = (a.halts || 0) + 1; if (a.state === "air") { a.state = "swim"; a.breath = 0; a.out = false; a.air = 8; } a.goal = null; a.t = 0; a.bad = .8; } }
          if (a.drift > 0) { a.drift -= dt; want = .01; } a.sp = damp(a.sp, want * (1 + .35 * Math.sin(a.ph * 2)), 2.5, dt);
          const nx = a.x + Math.sin(a.yaw) * Math.cos(a.pitch) * a.sp * dt, ny = clamp(a.y + Math.sin(a.pitch) * a.sp * dt, -9, water() - .034), nz = a.z + Math.cos(a.yaw) * Math.cos(a.pitch) * a.sp * dt;
          if (ok(nx, ny, nz)) { a.x = nx; a.y = ny; a.z = nz; a.bad = 0; } else { a.sp *= .9; a.bad = (a.bad || 0) + dt; if (a.bad > .7) { a.goal = null; a.t = 0; let b = null, m = 9; for (const p of spots) { const d = Math.hypot(p[0] - a.x, p[1] - a.y, p[2] - a.z); if (d < m) { m = d; b = p; } } if (b) { const k = Math.min(1, .12 * dt / (m || 1)); a.x += (b[0] - a.x) * k; a.y += (b[1] - a.y) * k; a.z += (b[2] - a.z) * k; } } }
          a.roll = damp(a.roll, clamp(-a.tn * .35, -.4, .4), 3, dt); a.tuck = damp(a.tuck, 0, 3, dt); legs(a.drift > 0 || a.state === "air" && !want ? .16 : a.fleeT > 0 ? .95 : .6, a.drift > 0 ? 1.4 : 2.2 + a.sp * 22, dt, false);
        } else {
          a.tuck = damp(a.tuck, scare > .3 ? 1 : 0, scare > .3 ? 9 : 1, dt); let want = 0;
          if (a.state === "bask") { a.t2 -= dt; if (a.t2 < 0 && a.tuck < .1) { if (a.trips-- > 0 && stroll()) {} else goHome(); } }
          else if (a.path) { while (a.pi < a.path.length - 1 && Math.hypot(o.cx(a.path[a.pi]) - a.x, o.cz(a.path[a.pi]) - a.z) < .07) a.pi++; const c = a.path[a.pi], dx = o.cx(c) - a.x, dz = o.cz(c) - a.z, off = wrap(Math.atan2(dx, dz) - a.yaw); a.tn = damp(a.tn, clamp(off * 2, -1, 1), 5, dt); a.yaw = wrap(a.yaw + a.tn * dt); want = (o.gh(a.x, a.z) < water() - .06 ? .08 : .042) * clamp(1.2 - Math.abs(off), .05, 1) * (1 - a.tuck); const by_ = o.busy ? o.busy(a.x + Math.sin(a.yaw) * .13, a.z + Math.cos(a.yaw) * .13) : 9; if (by_ < a.len * .32 && by_ < o.busy(a.x, a.z) && o.gh(a.x, a.z) > water() - .06) { a.hold = (a.hold || 0) + dt; if (a.hold < 12) want = 0; if (a.hold > 5 && a.state === "roam") { a.hold = 0; a.state = "bask"; a.t2 = rnd(2, 6); } } else a.hold = Math.max(0, (a.hold || 0) - dt);
            if (a.pi >= a.path.length - 1 && Math.hypot(dx, dz) < .05) { if (a.state === "climb" || a.state === "roam") { a.t2 = a.state === "climb" ? rnd(15, 60) : rnd(5, 40); a.state = "bask"; } else { a.state = "swim"; a.goal = null; a.t = 0; a.bask = rnd(70, 200); a.air = 40; } } }
          a.sp = damp(a.sp, want, 5, dt); a.x += Math.sin(a.yaw) * a.sp * dt; a.z += Math.cos(a.yaw) * a.sp * dt; const g = o.gh(a.x, a.z), fl = water() - .05, land = g > fl - .012, e = .1, sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
          const tgtY = Math.max(g + .001, fl);
          if (a.y > tgtY + .035) { a.vy = (a.vy || 0) - (land ? 7.6 : 2.8) * dt; a.y += a.vy * dt; if (a.y <= tgtY) { a.y = tgtY; a.vy = 0; if (!land && o.sip) o.sip(a.x, a.z, .65); } }
          else { a.vy = 0; a.y = Math.max(g + .001, damp(a.y, tgtY, 6, dt)); }
          a.pitch = damp(a.pitch, land ? Math.atan2(o.gh(a.x + sy * e, a.z + cy * e) - o.gh(a.x - sy * e, a.z - cy * e), 2 * e) : 0, 4, dt); a.roll = damp(a.roll, land ? .05 * Math.sin(a.ph) * (want ? 1 : 0) : 0, 4, dt); legs(want ? .55 : .03, want ? (land ? 4.5 : 3) : .8, dt, land);
        }
        a.g.position.set(a.x, a.y, a.z); a.g.rotation.set(-a.pitch, a.yaw, a.roll);
      });
    }
  }

  // ---- spider: short dashes with long pauses, away from anything big
  const spiderN = A.spider || 0;
  if (spiderN > 0 && S.spider && o.free && o.free.length) {
    const D = S.spider, spSize = D.size * .45, k = spSize / (D.bounds.x[1] - D.bounds.x[0]);
    const spParts = [];
    for (const p of D.parts) { const G = new T.BufferGeometry, f = s => new Float32Array(bytes(s).buffer); G.setAttribute("position", new T.BufferAttribute(f(p.p), 3)); G.setAttribute("normal", new T.BufferAttribute(f(p.n), 3)); G.setAttribute("uv", new T.BufferAttribute(f(p.u), 2)); G.setIndex(new T.BufferAttribute(new Uint32Array(bytes(p.i).buffer), 1)); const t = await texture(p.t); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = false; t.minFilter = T.LinearFilter; const m = new T.MeshStandardMaterial({ map: t, roughness: .6, side: T.DoubleSide, alphaTest: .12 }); m.color.setScalar(1.15); spParts.push([G, m]); }
    for (let si = 0; si < spiderN; si++) {
      const g = new T.Group, body = new T.Group; for (const [G, m] of spParts) { const q = new T.Mesh(G, m); q.castShadow = true; body.add(q); }
      body.scale.setScalar(k); g.add(body); g.rotation.order = "YXZ"; o.scene.add(g);
      const c0 = o.free[Math.random() * o.free.length | 0], a = { id: ids++, kind: "spider", name: "spider", g, len: spSize, x: o.cx(c0), z: o.cz(c0), y: 0, yaw: rnd(-3, 3), sp: 0, state: "rest", t: rnd(1, 3), held: false, off: 0, pi: 0, ro: 0 }; list.push(a);
      movers.push((dt, t) => { if (a.held) return; a.t -= dt; let th = null, td = .15; for (const h of o.threats()) { const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / ((h.r || .4) + .2); if (v > td) { td = v; th = h; } }
        if (th && a.state !== "flee") { a.state = "flee"; a.t = rnd(.5, 1); a.dir = Math.atan2(a.x - th.x, a.z - th.z) + rnd(-.5, .5); } else if (a.t < 0) { if (a.state === "rest") { a.state = "dash"; a.t = rnd(.25, .9); a.dir = a.yaw + rnd(-1.3, 1.3); } else { a.state = "rest"; a.t = o.dark() > .5 ? rnd(1, 5) : rnd(3, 14); } }
        const mv = a.state !== "rest"; if (mv) { const d = wrap(a.dir - a.yaw); a.yaw += clamp(d, -9 * dt, 9 * dt); } a.sp = damp(a.sp, mv ? (a.state === "flee" ? .42 : .24) : 0, 16, dt); const nx = a.x + Math.sin(a.yaw) * a.sp * dt, nz = a.z + Math.cos(a.yaw) * a.sp * dt; if (o.inside(nx, nz)) { a.x = nx; a.z = nz; } else if (mv) { a.dir = a.yaw + rnd(1.6, 3) * (Math.random() < .5 ? -1 : 1); }
        const e = .03, s = Math.sin(a.yaw), c = Math.cos(a.yaw); a.y = o.gh(a.x, a.z) + .002; a.pi = damp(a.pi, -Math.atan2(o.gh(a.x + s * e, a.z + c * e) - o.gh(a.x - s * e, a.z - c * e), 2 * e), 12, dt); a.ro = damp(a.ro, Math.atan2(o.gh(a.x + c * e, a.z - s * e) - o.gh(a.x - c * e, a.z + s * e), 2 * e), 12, dt);
        const w = a.sp > .03 ? 1 : 0; body.rotation.y = w * .10 * Math.sin(t * 46); body.position.y = w * .0025 * Math.abs(Math.sin(t * 39)); g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi, a.yaw, a.ro); });
    }
  }

  // ---- ground walkers from window.AMBIENT (lizard, frog, toad, salamander, red_crab, beach_crab, snail, beetle, seal)
  const pool = o.pool, PX = pool ? (pool[1] + pool[2]) / 2 : 0;
  const gOk = (x, z) => o.inside(x, z) && !o.near(x, o.gh(x, z) + .04, z, .06);
  const validCells = [], shoreCells = [];
  if (o.free && o.free.length) {
    const isWet = (x, z) => !!WS && (!pool || x > pool[1] && x < pool[2] && -z < pool[3]) && o.gh(x, z) < WS - .01;
    for (const c of o.free) {
      const x = o.cx(c), z = o.cz(c);
      if (!gOk(x, z)) continue;
      validCells.push([x, z]);
      if (WS) {
        let nearW = false;
        for (let k = 0; k < 8 && !nearW; k++) {
          const an = k * .7854;
          if (isWet(x + Math.sin(an) * .28, z + Math.cos(an) * .28) || isWet(x + Math.sin(an) * .52, z + Math.cos(an) * .52)) nearW = true;
        }
        if (nearW) shoreCells.push([x, z]);
      }
    }
  }
  const pickGround = prefShore => {
    const src = prefShore && shoreCells.length >= 4 ? shoreCells : validCells;
    if (!src.length) return null;
    let s = src[Math.random() * src.length | 0];
    for (let i = 0; i < 24; i++) {
      const c = src[Math.random() * src.length | 0];
      if (list.every(q => Math.hypot(q.x - c[0], q.z - c[1]) > .22)) { s = c; break; }
    }
    return s;
  };
  const slopeOrient = (a, dt, e = .04, k = 10) => {
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw);
    a.pi = damp(a.pi, -Math.atan2(o.gh(a.x + s * e, a.z + c * e) - o.gh(a.x - s * e, a.z - c * e), 2 * e), k, dt);
    a.ro = damp(a.ro, Math.atan2(o.gh(a.x + c * e, a.z - s * e) - o.gh(a.x - c * e, a.z + s * e), 2 * e), k, dt);
  };

  for (const key of A.ground || []) {
    if (!validCells.length) break;
    const isCrab = key === "red_crab" || key === "beach_crab";
    const built = await loadAmbient(T, key, { bottom: true, scaleJitter: true, spanAxis: isCrab ? "x" : "z", rough: key === "frog" || key === "toad" || key === "salamander" || key === "seal" ? .42 : .58 });
    if (!built) continue;
    const prefShore = SHORE_PREF.has(key), anim = built.D.anim || (isCrab ? "crab" : key === "frog" || key === "toad" ? "hop" : key === "seal" ? "bask" : key === "snail" || key === "beetle" ? "crawl" : "scuttle");
    const s0 = pickGround(prefShore); if (!s0) continue;
    const { g, body, k, size, by0 } = built;
    o.scene.add(g);
    const a = { id: ids++, kind: "ground", name: key, anim, g, body, len: size, x: s0[0], z: s0[1], y: o.gh(s0[0], s0[1]) + .002, yaw: rnd(-3, 3), dir: rnd(-3, 3), sp: 0, state: "rest", t: rnd(.8, 3.5), held: false, pi: 0, ro: 0, ph: rnd(0, 6.28), side: Math.random() < .5 ? 1 : -1 };
    list.push(a);

    if (anim === "hop") {
      // Frog / toad: parabolic hops with breathing pauses, hops onto floating lily pads in Paludarium/Jungle, and leaps away from raptors/herds/rolling Konchu
      const pads = key === "frog" && o.lilyPads && o.lilyPads.length ? o.lilyPads : [];
      movers.push((dt, t) => {
        if (a.held) return;
        a.t -= dt;
        let th = null, td = .1;
        for (const h of o.threats()) {
          if (h.role === "tiny_bug" && !h.rolling) continue;
          const boost = h.role === "raptor" || h.rolling || h.name === "zamite" ? .18 : 0;
          const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / ((h.r || .4) + .26 + boost);
          if (v > td) { td = v; th = h; }
        }
        let hopPitch = 0, sq = 0, stretch = 0;
        if (a.state === "hop") {
          // Real ballistic gravity hop arc (G = 7.6 m/s^2) with splash on water entry!
          a.ht += dt;
          a.vy = (a.vy ?? 0) - 7.6 * dt;
          a.x += (a.vx || 0) * dt; a.z += (a.vz || 0) * dt; a.y += a.vy * dt;
          const u = clamp(a.ht / Math.max(.12, a.hdur || .35), 0, 1);
          hopPitch = clamp(-a.vy * .28, -.48, .48);
          stretch = clamp(Math.abs(a.vy) * .16, 0, .28);
          sq = u < .14 ? -.16 * (1 - u / .14) : -.06 * Math.sin(Math.PI * u);
          const padY = a.toPad ? water() + .014 : -9, gNow = o.gh(a.x, a.z) + .001, landY = Math.max(gNow, padY);
          if (a.ht > .06 && a.y <= landY) {
            a.y = landY; a.vx = a.vy = a.vz = 0;
            a.onPad = !!a.toPad;
            if ((a.onPad || (WS && gNow < water() - .02)) && o.sip) o.sip(a.x, a.z, .75);
            a.state = "rest"; a.t = a.flee > 0 ? rnd(.12, .28) : a.onPad ? rnd(3.5, 9.0) : rnd(1.5, 5.2); a.flee = Math.max(0, (a.flee || 0) - 1);
          }
        } else {
          if (th && !(a.flee > 0)) { a.flee = 2 + (Math.random() * 2 | 0); a.t = 0; }
          if (a.t <= 0) {
            const away = th ? Math.atan2(a.x - th.x, a.z - th.z) : null;
            let best = null, toPad = false;
            if (pads.length && !a.onPad && !th && Math.random() < .35) {
              for (const lp of pads) {
                const px = lp[0] + rnd(-.18, .18), pz = lp[1] + rnd(-.18, .18), dist = Math.hypot(px - a.x, pz - a.z);
                if (dist > .14 && dist < .95) { best = [px, pz, Math.atan2(px - a.x, pz - a.z), dist]; toPad = true; break; }
              }
            }
            if (!best && a.onPad) {
              for (const sc of shoreCells) {
                const dist = Math.hypot(sc[0] - a.x, sc[1] - a.z);
                if (dist > .16 && dist < 1.1) { best = [sc[0], sc[1], Math.atan2(sc[0] - a.x, sc[1] - a.z), dist]; toPad = false; break; }
              }
            }
            if (!best) for (let i = 0; i < 12; i++) {
              const ang = away !== null ? away + rnd(-.75, .75) : a.yaw + rnd(-1.5, 1.5);
              const dist = away !== null ? rnd(.20, .32) : rnd(.13, .24);
              const tx = a.x + Math.sin(ang) * dist, tz = a.z + Math.cos(ang) * dist;
              if (gOk(tx, tz) && gOk((a.x + tx) * .5, (a.z + tz) * .5)) { best = [tx, tz, ang, dist]; break; }
            }
            if (best) {
              const y1 = toPad ? water() + .014 : o.gh(best[0], best[1]) + .001;
              const peak = Math.max(a.y, y1) + clamp(best[3] * rnd(.38, .54), .06, .32);
              const vy0 = Math.sqrt(2 * 7.6 * Math.max(.04, peak - a.y));
              const tUp = vy0 / 7.6, tDn = Math.sqrt(2 * Math.max(.02, peak - y1) / 7.6), T = Math.max(.18, tUp + tDn);
              a.yaw = best[2]; a.ht = 0; a.hdur = T; a.vx = (best[0] - a.x) / T; a.vz = (best[1] - a.z) / T; a.vy = vy0;
              a.toPad = toPad; a.state = "hop"; if (a.onPad && o.sip) o.sip(a.x, a.z, .65); a.onPad = false;
            }
            else { a.yaw = wrap(a.yaw + rnd(1.2, 2.6) * (Math.random() < .5 ? 1 : -1)); a.t = rnd(.5, 1.5); }
          } else {
            sq = .04 * Math.sin(t * 3.8 + a.ph);
          }
          const restY = a.onPad ? water() + .014 + .003 * Math.sin(t * 2.2 + a.ph) : o.gh(a.x, a.z) + .001;
          if (a.y > restY + .03) { a.vy = (a.vy || 0) - 7.6 * dt; a.y += a.vy * dt; if (a.y <= restY) { a.y = restY; a.vy = 0; } } else { a.vy = 0; a.y = restY; }
        }
        if (a.onPad) { a.pi = damp(a.pi, 0, 10, dt); a.ro = damp(a.ro, 0, 10, dt); } else slopeOrient(a, dt, .035, 10);
        body.scale.set(k * (1 - sq * .45 - stretch * .25), k * (1 + sq), k * (1 - sq * .45 + stretch));
        body.position.y = by0;
        g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi + hopPitch, a.yaw, a.ro);
      });
    } else if (anim === "crab") {
      // MH3U Red Crab / Frontier Beach Crab: sideways beach scuttles, alert freeze, and crouch-flat hide when a big predator looms overhead
      movers.push((dt, t) => {
        if (a.held) return;
        a.t -= dt;
        let th = null, td = .12;
        for (const h of o.threats()) {
          if (h.role === "tiny_bug" && !h.rolling) continue;
          const kin = h.role === "crab" && h.calm;
          const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / (kin ? .18 : (h.r || .4) + .24);
          if (v > td) { td = v; th = h; }
        }
        const duck = !!(th && th.big && td > .52);
        if (duck) { a.state = "hide"; a.t = rnd(1.2, 2.8); }
        else if (th && a.state !== "flee") { a.state = "flee"; a.t = rnd(.5, 1.1); a.moveDir = Math.atan2(a.x - th.x, a.z - th.z) + rnd(-.35, .35); a.side = wrap(a.moveDir - a.yaw) >= 0 ? 1 : -1; }
        else if (a.t < 0) {
          const sc = o.bones ? o.bones().find(b => !b.wet && Math.hypot(b.x - a.x, b.z - a.z) < 1.3 && Math.hypot(b.x - a.x, b.z - a.z) > .14) : null;
          if (sc && Math.random() < .65) { a.state = "scuttle"; a.t = rnd(1.0, 2.2); a.moveDir = Math.atan2(sc.x - a.x, sc.z - a.z); a.side = wrap(a.moveDir - a.yaw) >= 0 ? 1 : -1; }
          else if (a.state === "rest" || a.state === "hide") { a.state = "scuttle"; a.t = rnd(.5, 1.6); a.side = Math.random() < .5 ? 1 : -1; a.moveDir = a.yaw + a.side * Math.PI * .5 + rnd(-.45, .45); }
          else { a.state = "rest"; a.t = rnd(1.6, 5.2); }
        }
        const mv = a.state === "scuttle" || a.state === "flee";
        if (mv) { const wantYaw = wrap(a.moveDir - a.side * Math.PI * .5); a.yaw = wrap(a.yaw + clamp(wrap(wantYaw - a.yaw), -4 * dt, 4 * dt)); }
        a.sp = damp(a.sp, mv ? (a.state === "flee" ? .38 : .18) : 0, 12, dt);
        const dir = a.yaw + a.side * Math.PI * .5, nx = a.x + Math.sin(dir) * a.sp * dt, nz = a.z + Math.cos(dir) * a.sp * dt;
        if (gOk(nx, nz)) { a.x = nx; a.z = nz; } else if (mv) { a.side = -a.side; a.moveDir = wrap(a.moveDir + Math.PI + rnd(-.5, .5)); }
        const gFloor = o.gh(a.x, a.z) + .002;
        if (a.y > gFloor + .025) { a.vy = (a.vy || 0) - 7.6 * dt; a.y += a.vy * dt; if (a.y <= gFloor) { a.y = gFloor; a.vy = 0; } } else { a.vy = 0; a.y = gFloor; }
        slopeOrient(a, dt, .035, 10);
        a.postureT = Math.max(0, (a.postureT || 0) - dt);
        const w = clamp(a.sp / .18, 0, 1.5), tuckY = a.state === "hide" ? .70 : 1;
        a.tuck = damp(a.tuck ?? 1, tuckY, 8, dt);
        body.scale.set(k, k * a.tuck, k);
        body.position.y = by0 * a.tuck + w * .003 * Math.abs(Math.sin(t * 32 + a.ph)) + (a.postureT > 0 ? .005 : 0);
        body.rotation.x = damp(body.rotation.x, a.postureT > 0 ? -.22 : 0, 12, dt);
        body.rotation.z = w * .07 * Math.sin(t * 32 + a.ph);
        g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi, a.yaw, a.ro);
      });
    } else if (anim === "bask") {
      // Tundra seal: calm breathing & sway basking near icy shore, occasional slow gallumph
      movers.push((dt, t) => {
        if (a.held) return;
        a.t -= dt;
        let th = null, td = .15;
        for (const h of o.threats()) { if (h.role === "tiny_bug" && !h.rolling) continue; const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / ((h.r || .45) + .25); if (v > td) { td = v; th = h; } }
        if (th && a.state !== "flee") { a.state = "flee"; a.t = rnd(1.5, 3); a.dir = Math.atan2(a.x - th.x, a.z - th.z) + rnd(-.4, .4); }
        else if (a.t < 0) {
          if (a.state === "rest") { const tgt = pickGround(true); a.state = "move"; a.t = rnd(2, 5); a.dir = tgt ? Math.atan2(tgt[0] - a.x, tgt[1] - a.z) : a.yaw + rnd(-1.4, 1.4); }
          else { a.state = "rest"; a.t = rnd(8, 22); }
        }
        const mv = a.state !== "rest";
        if (mv) a.yaw = wrap(a.yaw + clamp(wrap(a.dir - a.yaw), -2.2 * dt, 2.2 * dt));
        a.sp = damp(a.sp, mv ? (a.state === "flee" ? .19 : .095) : 0, 5, dt);
        const nx = a.x + Math.sin(a.yaw) * a.sp * dt, nz = a.z + Math.cos(a.yaw) * a.sp * dt;
        if (gOk(nx, nz)) { a.x = nx; a.z = nz; } else if (mv) { a.dir = wrap(a.yaw + rnd(1.4, 2.8) * (Math.random() < .5 ? 1 : -1)); }
        const gFloor = o.gh(a.x, a.z) + .002;
        if (a.y > gFloor + .025) { a.vy = (a.vy || 0) - 7.6 * dt; a.y += a.vy * dt; if (a.y <= gFloor) { a.y = gFloor; a.vy = 0; } } else { a.vy = 0; a.y = gFloor; }
        slopeOrient(a, dt, .08, 7);
        const w = clamp(a.sp / .10, 0, 1.5), br = Math.sin(t * 1.4 + a.ph);
        body.scale.set(k * (1 - .015 * br), k * (1 + .035 * br), k);
        body.position.y = by0 + w * .007 * Math.abs(Math.sin(t * 5.5 + a.ph));
        body.rotation.x = w * .07 * Math.sin(t * 5.5 + a.ph);
        body.rotation.y = (1 - Math.min(1, w)) * .07 * Math.sin(t * .45 + a.ph);
        g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi, a.yaw, a.ro);
      });
    } else if (anim === "crawl") {
      // Snail / beetle: slow serene crawl (snail) or brisk purposeful crawl (beetle)
      const isSnail = key === "snail";
      movers.push((dt, t) => {
        if (a.held) return;
        a.t -= dt;
        let th = null, td = .14;
        for (const h of o.threats()) { const boost = h.rooting || h.rolling ? .22 : 0; const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / ((h.r || .35) + .2 + boost); if (v > td) { td = v; th = h; } }
        if (th && !isSnail && a.state !== "flee") { a.state = "flee"; a.t = rnd(.6, 1.2); a.dir = Math.atan2(a.x - th.x, a.z - th.z) + rnd(-.4, .4); }
        else if (th && isSnail) { a.state = "hide"; a.t = rnd(2, 5); }
        else if (a.t < 0) {
          if (a.state === "rest" || a.state === "hide") { a.state = "crawl"; a.t = isSnail ? rnd(5, 14) : rnd(1.5, 4.5); a.dir = a.yaw + rnd(-1.1, 1.1); }
          else { a.state = "rest"; a.t = isSnail ? rnd(3, 8) : rnd(1.0, 3.5); }
        }
        const mv = a.state === "crawl" || a.state === "flee";
        if (mv) { a.dir += rnd(-.4, .4) * dt; a.yaw = wrap(a.yaw + clamp(wrap(a.dir - a.yaw), -(isSnail ? 1.2 : 5) * dt, (isSnail ? 1.2 : 5) * dt)); }
        const cruise = isSnail ? .022 : (a.state === "flee" ? .20 : .10);
        a.sp = damp(a.sp, mv ? cruise : 0, isSnail ? 4 : 10, dt);
        const nx = a.x + Math.sin(a.yaw) * a.sp * dt, nz = a.z + Math.cos(a.yaw) * a.sp * dt;
        if (gOk(nx, nz)) { a.x = nx; a.z = nz; } else if (mv) { a.dir = wrap(a.yaw + rnd(1.4, 2.8) * (Math.random() < .5 ? 1 : -1)); }
        const gFloor = o.gh(a.x, a.z) + .002;
        if (a.y > gFloor + .025) { a.vy = (a.vy || 0) - 7.6 * dt; a.y += a.vy * dt; if (a.y <= gFloor) { a.y = gFloor; a.vy = 0; } } else { a.vy = 0; a.y = gFloor; }
        slopeOrient(a, dt, .03, 10);
        if (isSnail) {
          const hide = a.state === "hide" ? .78 : 1, wave = mv ? .05 * Math.sin(t * 2.6 + a.ph) : 0;
          body.scale.set(k, k * hide, k * (1 + wave));
        } else {
          const w = clamp(a.sp / .10, 0, 1.5);
          body.rotation.y = w * .06 * Math.sin(t * 28 + a.ph);
          body.position.y = by0 + w * .0016 * Math.abs(Math.sin(t * 28 + a.ph));
        }
        g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi, a.yaw, a.ro);
      });
    } else {
      // Frontier Lizard (sun-bask freeze + lightning serpentine sprints) vs MHXX Salamander (deliberate sinuous moisture-loving slither)
      const isSal = key === "salamander";
      movers.push((dt, t) => {
        if (a.held) return;
        a.t -= dt;
        let th = null, td = .14;
        for (const h of o.threats()) { if (h.role === "tiny_bug" && !h.rolling) continue; const boost = h.role === "armored_herb" || h.role === "mini_apex" || h.name === "kusubami" ? .26 : 0; const d = Math.hypot(a.x - h.x, a.z - h.z), v = 1 - d / ((h.r || .4) + .24 + boost); if (v > td) { td = v; th = h; } }
        if (th && a.state !== "flee") { a.state = "flee"; a.t = isSal ? rnd(.8, 1.5) : rnd(.45, .95); a.dir = Math.atan2(a.x - th.x, a.z - th.z) + rnd(-.45, .45); }
        else if (a.t < 0) {
          if (a.state === "rest") { a.state = "dash"; a.t = isSal ? rnd(1.8, 4.2) : rnd(.35, 1.05); a.dir = a.yaw + rnd(-1.4, 1.4); }
          else { a.state = "rest"; a.t = isSal ? rnd(2.2, 6.0) : rnd(2.5, 8.5); }
        }
        const mv = a.state !== "rest";
        if (mv) { if (!isSal && a.state === "flee") a.dir += Math.sin(t * 14 + a.ph) * 2.2 * dt; a.yaw = wrap(a.yaw + clamp(wrap(a.dir - a.yaw), -(isSal ? 4.5 : 9.5) * dt, (isSal ? 4.5 : 9.5) * dt)); }
        const targetSp = isSal ? (a.state === "flee" ? .28 : .14) : (a.state === "flee" ? .52 : .34);
        a.sp = damp(a.sp, mv ? targetSp : 0, isSal ? 8 : 16, dt);
        const nx = a.x + Math.sin(a.yaw) * a.sp * dt, nz = a.z + Math.cos(a.yaw) * a.sp * dt;
        if (gOk(nx, nz)) { a.x = nx; a.z = nz; } else if (mv) { a.dir = wrap(a.yaw + rnd(1.5, 2.9) * (Math.random() < .5 ? 1 : -1)); }
        const gFloor = o.gh(a.x, a.z) + .002;
        if (a.y > gFloor + .025) { a.vy = (a.vy || 0) - 7.6 * dt; a.y += a.vy * dt; if (a.y <= gFloor) { a.y = gFloor; a.vy = 0; } } else { a.vy = 0; a.y = gFloor; }
        slopeOrient(a, dt, .04, 10);
        const w = clamp(a.sp / (isSal ? .15 : .28), 0, 1.6), freq = isSal ? 16 : 36;
        body.rotation.y = w * (isSal ? .18 : .13) * Math.sin(t * freq + a.ph);
        body.rotation.z = w * .05 * Math.sin(t * freq + a.ph);
        body.rotation.x = !mv && !isSal ? -.06 * (.5 + .5 * Math.sin(t * .9 + a.ph)) : 0;   // lizard sun-basking alert head lift
        body.position.y = by0 + w * .0022 * Math.abs(Math.sin(t * freq + a.ph));
        g.position.set(a.x, a.y, a.z); g.rotation.set(a.pi, a.yaw, a.ro);
      });
    }
  }

  // ---- things that fly: smooth curves through free air, never into rock, glass or ground
  const airOk = (x, y, z, r) => x > -2.3 && x < 2.3 && z < -.15 && z > -2.75 && y < 3.5 && y > Math.max(o.gh(x, z), WS && (PAL ? o.gh(x, z) < WS : pool && x > pool[1] && x < pool[2] && -z < pool[3] && o.gh(x, z) < WS) ? water() : -9) + r && !o.near(x, y, z, Math.min(.16, r));
  const airSpot = (f, r = .12) => { for (let i = 0; i < 60; i++) { const s = f(); if (airOk(s[0], s[1], s[2], r)) return s; } return null; };
  function glide(a, dt, sp, acc) { const q = a.goal, dx = q[0] - a.x, dy = q[1] - a.y, dz = q[2] - a.z, d = Math.hypot(dx, dy, dz) || .001, v = Math.min(sp, d * 2.2); a.vx += (dx / d * v - a.vx) * Math.min(1, acc * dt); a.vy += (dy / d * v - a.vy) * Math.min(1, acc * dt); a.vz += (dz / d * v - a.vz) * Math.min(1, acc * dt);
    let nx = a.x + a.vx * dt, ny = a.y + a.vy * dt, nz = a.z + a.vz * dt; if (!airOk(nx, ny, nz, a.r)) { if (airOk(a.x, ny, a.z, a.r)) { nx = a.x; nz = a.z; } else if (!airOk(a.x, a.y, a.z, a.r)) { ny = a.y + .2 * dt; nx = a.x; nz = a.z - Math.sign(a.z + 1.2) * .05 * dt; } else { nx = a.x; ny = a.y; nz = a.z; } a.vx *= .9; a.vz *= .9; a.stuck = (a.stuck || 0) + dt; if (a.stuck > .6) { a.goal = null; a.stuck = 0; } } a.x = nx; a.y = ny; a.z = nz; return d; }

  // snapped at: each time a bit higher, and after a few seconds back down
  const shoo = a => { a.ups = a.upT > -12 ? Math.min(4, (a.ups || 0) + 1) : 1; a.upT = rnd(3, 5); let g = null; for (let i = 0; i < 40 && !g; i++) { const x = clamp(a.x + rnd(-.5, .5), -2.1, 2.1), z = clamp(a.z + rnd(-.4, .4), -2.5, -.25), y = Math.min(3.3, a.y + .5 + .28 * a.ups - i * .01); if (airOk(x, y, z, a.r)) g = [x, y, z]; } if (g) { a.goal = g; a.t = a.upT; } a.bait = 0; a.low = true; a.sit = a.perch = false; };
  const lower = a => { if (!a.low || a.upT > 0) return null; a.low = false; return airSpot(() => { const x = clamp(a.x + rnd(-.6, .6), -2, 2), z = clamp(a.z + rnd(-.5, .5), -2.2, -.3); return [x, Math.max(o.gh(x, z), WS) + rnd(.42, .6), z]; }); };
  const tease = (a, dt) => { if (!(a.bait > 0)) return; a.bait -= dt; const g = Math.max(o.gh(a.x, a.z), WS); if (!a.goal || a.t < .1 || a.goal[1] > g + .75) { const s = airSpot(() => { const x = clamp(a.x + rnd(-.12, .12), -2, 2), z = clamp(a.z + rnd(-.1, .1), -2.2, -.3); return [x, Math.max(o.gh(x, z), WS) + rnd(.45, .65), z]; }); if (s) { a.goal = s; a.t = rnd(.8, 1.8); } } };
  const darts = [];

  // ---- dragonfly: darts and hovers over the pool by day, sits still on a reed at night and in the rain
  const dfCount = A.dragonfly || 0;
  if (dfCount > 0 && S.dragonfly) {
    const D = S.dragonfly, M = await Critters.model(T, D.glb, { rough: .35, bright: 1.6, cut: .35 }), K = (D.size * .45) / (D.bounds.z[1] - D.bounds.z[0]); if (o.soft) for (const m of M.mats) { m.transparent = true; m.alphaTest = .02; m.depthWrite = false; }
    const dfZone = () => { const x = clamp(PX + rnd(-1.15, 1.15), -2.1, 2.1), z = rnd(-Math.min(2.1, pool ? pool[3] + .25 : 1.5), -.2); return [x, clamp(Math.max(o.gh(x, z), WS) + rnd(.18, .78), .65, 2.6), z]; };
    for (let n = 0; n < dfCount; n++) { const a = M.build(K * rnd(.9, 1.1)), s = airSpot(dfZone, .06) || [PX, Math.max(WS, .8) + .4, -.6]; Object.assign(a, { x: s[0], y: s[1], z: s[2], vx: 0, vy: 0, vz: 0, r: .05, goal: null, t: 0, yaw: rnd(-3, 3), sit: false, pit: 0 }); darts.push(a); a.g.rotation.order = "YXZ"; o.scene.add(a.g);
      const reeds = (o.plants || []).filter(p => p.h > .25 && Math.abs(p.g.position.x - PX) < 1.5), hc = M.clips.hover ? "hover" : Object.keys(M.clips)[0], still = M.clips.fly ? "fly" : hc;
      movers.push((dt, t) => { a.t -= dt; a.upT = (a.upT ?? -99) - dt; tease(a, dt); const calm = o.dark() > .45 || o.rain() > .05; if (!a.goal || a.t < 0) { if (calm && reeds.length) { const p = reeds[(n * 3) % reeds.length]; a.goal = [p.g.position.x + .01, p.g.position.y + p.h * .96, p.g.position.z + .02]; a.t = 9; a.perch = true; } else { a.perch = a.sit = false; a.goal = lower(a) || airSpot(dfZone, .06); a.t = rnd(1, 3.6); } }
        if (a.goal && !a.sit) { const d = a.perch ? (() => { const dx = a.goal[0] - a.x, dy = a.goal[1] - a.y, dz = a.goal[2] - a.z, q = Math.hypot(dx, dy, dz) || .001, v = Math.min(.35, q * 2) * dt; a.x += dx / q * v; a.y += dy / q * v; a.z += dz / q * v; a.vx = dx / q * .2; a.vz = dz / q * .2; return q; })() : glide(a, dt, 1.5, 7); if (a.perch && d < .012) a.sit = true; }
        const sp = Math.hypot(a.vx, a.vz); if (sp > .06 && !a.sit) a.yaw += clamp(wrap(Math.atan2(a.vx, a.vz) - a.yaw), -8 * dt, 8 * dt); a.pit = damp(a.pit, a.sit ? -.5 : clamp(sp * .35, 0, .4), 5, dt); Critters.play(a, a.sit ? still : hc, a.sit ? 1 : 2.6, dt, 14); a.mx.update(dt); a.g.position.set(a.x, a.y + (a.sit ? 0 : .006 * Math.sin(t * 5 + n)), a.z); a.g.rotation.set(a.pit, a.yaw, 0); }); }
  }

  // ---- ambient day flyers (eagle, seagull, falcon, parrots, toucan, songbirds, butterflies, mayflies, flying_beetle)
  for (const key of A.air || []) {
    const built = await loadAmbient(T, key, { wing: true, fade: true, scaleJitter: true, spanAxis: "max", noShadow: key === "butterfly" || key === "mayfly" || key === "flying_beetle", rough: .5 });
    if (!built) continue;
    const anim = built.D.anim || (key === "eagle" || key === "seagull" || key === "falcon" ? "soar" : key === "butterfly" || key === "mayfly" ? "flutter" : key === "flying_beetle" ? "buzz" : "flap");
    const { g, mats, uWing, halfSpan, size } = built;
    const rad = clamp(size * .45, .06, .15);
    const zone = anim === "soar"
      ? () => [rnd(-2.05, 2.05), rnd(2.35, 3.32), rnd(-2.45, -.35)]
      : anim === "flap"
        ? () => { const x = rnd(-2.05, 2.05), z = rnd(-2.45, -.32), lo = Math.max(o.gh(x, z), WS) + .68; return [x, clamp(rnd(lo, Math.max(lo + .4, 3.05)), .7, 3.25), z]; }
        : anim === "buzz"
          ? () => { const x = rnd(-2.0, 2.0), z = rnd(-2.3, -.28), lo = Math.max(o.gh(x, z), WS) + .34; return [x, clamp(rnd(lo, Math.max(lo + .35, 2.25)), .45, 2.8), z]; }
          : () => { const x = rnd(-2.0, 2.0), z = rnd(-2.3, -.26), lo = Math.max(o.gh(x, z), WS) + .26; return [x, clamp(rnd(lo, Math.max(lo + .35, 1.95)), .38, 2.5), z]; };
    const s0 = airSpot(zone, rad) || [rnd(-1.2, 1.2), anim === "soar" ? 2.85 : 1.8, -1.2];
    const a = { id: ids++, kind: "fly", name: key, anim, g, len: size, x: s0[0], y: s0[1], z: s0[2], vx: 0, vy: 0, vz: 0, r: rad, goal: null, t: 0, yaw: rnd(-3, 3), pitch: 0, roll: 0, ph: rnd(0, 6.28), wingPh: rnd(0, 6.28), flapT: rnd(1, 4), sit: false, perch: false, dir: Math.random() < .5 ? 1 : -1, orbit: rnd(0, 6.28) };
    o.scene.add(g);
    if (anim === "flutter" || anim === "buzz") darts.push(a);
    movers.push((dt, t) => {
      const vis = clamp((.62 - o.dark()) / .24, 0, 1) * (1 - .45 * o.rain());
      g.visible = vis > .02;
      if (!g.visible) return;
      const tr = vis < .99; for (const m of mats) { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = vis; }
      a.t -= dt; a.upT = (a.upT ?? -99) - dt;
      if (anim === "flutter" || anim === "buzz") tease(a, dt);
      if (anim === "soar") {
        // MHO Seagull: wide coastal thermal soaring circles — 70% motionless outstretched wing glide + banking, punctuated by 3-4 deep wingbeats & occasional ocean swoop
        a.orbit += dt * a.dir * .27;
        if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[2] - a.z) < .28) {
          const swoop = Math.random() < .22, rx = rnd(1.3, 2.0), rz = rnd(.65, .98), gx = Math.cos(a.orbit) * rx, gz = -1.35 + Math.sin(a.orbit) * rz, gy = swoop ? rnd(1.95, 2.35) : rnd(2.55, 3.30);
          a.goal = airOk(gx, gy, gz, a.r) ? [gx, gy, gz] : (airSpot(zone, a.r) || [0, 2.9, -1.3]);
          a.t = rnd(2.4, 4.8);
        }
        glide(a, dt, .82, 1.35);
        a.flapT -= dt;
        if (a.flapT < -1.8) a.flapT = rnd(4.2, 8.5);
        const flapping = a.flapT < 0 || a.vy > .10;
        a.wingPh += dt * (flapping ? 6.4 : .9);
        uWing.value.set(a.wingPh, halfSpan * (flapping ? .38 : .04), halfSpan);
      } else if (anim === "flap") {
        // MHO Songbird & Frontier Blue Bird: bounding flap-glide flight (rapid flutter climb burst -> tucked glide dip) + occasional brief perches on tall plants
        const perches = (o.plants || []).filter(p => p.h > .30);
        if (a.sit) {
          a.vx = a.vy = a.vz = 0;
          uWing.value.set(0, 0, halfSpan);
          if (a.t < 0 || o.threats().some(h => Math.hypot(h.x - a.x, h.z - a.z) < .75)) { a.sit = false; a.perch = false; a.goal = airSpot(zone, a.r); a.t = rnd(2.0, 4.5); }
        } else {
          if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[1] - a.y, a.goal[2] - a.z) < .16) {
            if (a.perch) { a.sit = true; a.t = rnd(2.5, 6.5); }
            else if (perches.length && Math.random() < .24) { const p = perches[Math.random() * perches.length | 0]; a.goal = [p.g.position.x, p.g.position.y + p.h * .94, p.g.position.z]; a.perch = true; a.t = 6; }
            else { a.goal = airSpot(zone, a.r) || a.goal; a.t = rnd(1.8, 4.4); }
          }
          if (a.goal && !a.sit) glide(a, dt, a.perch ? .45 : .66, 2.9);
          a.flapT -= dt; if (a.flapT < -.65) a.flapT = rnd(.75, 1.55);
          const gliding = !a.perch && a.flapT < 0;
          a.wingPh += dt * (gliding ? 1.5 : 17.5);
          uWing.value.set(a.wingPh, halfSpan * (gliding ? .05 : .44), halfSpan);
        }
      } else if (anim === "buzz") {
        // Flying beetle: rapid darts + short hovering pauses
        if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[1] - a.y, a.goal[2] - a.z) < .10) {
          a.hover = !a.hover && Math.random() < .42;
          if (!a.hover) a.goal = lower(a) || airSpot(zone, a.r) || a.goal;
          a.t = a.hover ? rnd(.45, 1.3) : rnd(1.2, 3.2);
        }
        if (a.goal && !a.hover) glide(a, dt, .52, 4.8);
        else { a.vx *= Math.exp(-6 * dt); a.vy *= Math.exp(-6 * dt); a.vz *= Math.exp(-6 * dt); }
        a.wingPh += dt * 34;
        uWing.value.set(a.wingPh, halfSpan * .34, halfSpan);
      } else if (key === "mayfly") {
        // Frontier Mayfly: iconic hovering vertical up-and-down swarm dance right above the water surface & bank
        if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[2] - a.z) < .10) {
          const x = clamp(PX + rnd(-1.1, 1.1), -2.1, 2.1), z = rnd(-Math.min(2.0, pool ? pool[3] + .2 : 1.6), -.25), baseY = Math.max(o.gh(x, z), WS) + rnd(.14, .48);
          a.goal = airOk(x, baseY, z, a.r) ? [x, baseY, z] : (airSpot(zone, a.r) || a.goal);
          a.t = rnd(2.2, 5.0);
        }
        if (a.goal) glide(a, dt, .22, 2.6);
        a.wingPh += dt * 24;
        uWing.value.set(a.wingPh, halfSpan * .52, halfSpan);
      } else {
        // MHO Butterfly: bouncy erratic flutter, brief plant/leaf landings with slow wing-folding pulses, and gentle curiosity around calm giant herbivores
        const flora = (o.plants || []).filter(p => p.h > .14);
        if (a.sit) {
          a.vx = a.vy = a.vz = 0;
          a.wingPh += dt * 2.2;
          uWing.value.set(a.wingPh, halfSpan * (.32 + .24 * Math.sin(a.wingPh)), halfSpan);
          if (a.t < 0 || o.threats().some(h => h.role !== "giant_herb" && Math.hypot(h.x - a.x, h.z - a.z) < .55)) { a.sit = false; a.perch = false; a.goal = airSpot(zone, a.r); a.t = rnd(1.8, 3.8); }
        } else {
          if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[1] - a.y, a.goal[2] - a.z) < .10) {
            if (a.perch) { a.sit = true; a.t = rnd(2.2, 5.5); }
            else {
              const gentle = o.animals ? o.animals().find(q => q.SP && q.SP.ecoRole === "giant_herb" && q.sp < .08 && q.state !== "caught" && q.state !== "held") : null;
              if (flora.length && Math.random() < .24) { const p = flora[Math.random() * flora.length | 0]; a.goal = [p.g.position.x + rnd(-.04, .04), p.g.position.y + p.h * .92, p.g.position.z + rnd(-.04, .04)]; a.perch = true; a.t = 5; }
              else if (gentle && Math.random() < .38) { a.goal = [clamp(gentle.x + rnd(-.24, .24), -2.1, 2.1), clamp(gentle.y + gentle.h + rnd(.12, .28), .45, 2.6), clamp(gentle.z + rnd(-.24, .24), -2.5, -.28)]; a.t = rnd(2.2, 4.2); }
              else { a.goal = lower(a) || airSpot(zone, a.r) || a.goal; a.t = rnd(1.6, 4.0); }
            }
          }
          if (a.goal && !a.sit) glide(a, dt, .29, 2.6);
          a.wingPh += dt * 16.0;
          uWing.value.set(a.wingPh, halfSpan * .64, halfSpan);
        }
      }
      const sp = Math.hypot(a.vx, a.vz), y0 = a.yaw;
      if (sp > .03 && !a.sit) a.yaw = wrap(a.yaw + clamp(wrap(Math.atan2(a.vx, a.vz) - a.yaw), -(anim === "soar" ? 2.2 : 5.5) * dt, (anim === "soar" ? 2.2 : 5.5) * dt));
      const turnR = wrap(a.yaw - y0) / Math.max(dt, .005);
      a.roll = damp(a.roll, a.sit ? 0 : clamp(-turnR * (anim === "soar" ? .45 : .26), -.55, .55), 5, dt);
      a.pitch = damp(a.pitch, a.sit ? -.12 : clamp(-Math.atan2(a.vy, sp + .15) * .65, -.38, .38), 4, dt);
      const bob = a.sit ? 0 : key === "mayfly" ? .065 * Math.sin(t * 3.2 + a.ph) : anim === "flutter" ? .028 * Math.sin(t * 10 + a.ph) : anim === "buzz" ? .007 * Math.sin(t * 28 + a.ph) : anim === "flap" ? .024 * Math.sin(t * 6.5 + a.ph) : .012 * Math.sin(t * 1.4 + a.ph);
      g.position.set(a.x, a.y + bob, a.z); g.rotation.set(a.pitch, a.yaw, a.roll);
    });
  }

  // ---- ambient night flyers (bat): emerge at dusk/night (dark > 0.45), swooping briskly in upper air
  for (const key of A.nightAir || []) {
    const built = await loadAmbient(T, key, { wing: true, fade: true, scaleJitter: true, spanAxis: "max", noShadow: true, rough: .55, gain: .85 });
    if (!built) continue;
    const { g, mats, uWing, halfSpan, size } = built;
    const rad = clamp(size * .45, .07, .14);
    const zone = () => { const x = rnd(-2.05, 2.05), z = rnd(-2.45, -.32), lo = Math.max(o.gh(x, z), WS) + .72; return [x, clamp(rnd(lo, Math.max(lo + .4, 3.25)), .8, 3.32), z]; };
    const s0 = airSpot(zone, rad) || [rnd(-1.2, 1.2), 2.4, -1.2];
    const a = { id: ids++, kind: "night_fly", name: key, g, len: size, x: s0[0], y: s0[1], z: s0[2], vx: 0, vy: 0, vz: 0, r: rad, goal: null, t: 0, yaw: rnd(-3, 3), pitch: 0, roll: 0, ph: rnd(0, 6.28), wingPh: rnd(0, 6.28) };
    o.scene.add(g);
    movers.push((dt, t) => {
      const vis = clamp((o.dark() - .42) / .20, 0, 1);
      g.visible = vis > .02;
      if (!g.visible) return;
      const tr = vis < .99; for (const m of mats) { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = vis; }
      a.t -= dt;
      if (!a.goal || a.t < 0 || Math.hypot(a.goal[0] - a.x, a.goal[1] - a.y, a.goal[2] - a.z) < .20) {
        a.goal = airSpot(zone, a.r) || a.goal; a.t = rnd(1.0, 2.6);
      }
      if (a.goal) glide(a, dt, .92, 3.8);
      const sp = Math.hypot(a.vx, a.vz), y0 = a.yaw;
      if (sp > .04) a.yaw = wrap(a.yaw + clamp(wrap(Math.atan2(a.vx, a.vz) - a.yaw), -7.5 * dt, 7.5 * dt));
      const turnR = wrap(a.yaw - y0) / Math.max(dt, .005);
      a.roll = damp(a.roll, clamp(-turnR * .34, -.65, .65), 6, dt);
      a.pitch = damp(a.pitch, clamp(-Math.atan2(a.vy, sp + .15) * .6, -.42, .42), 5, dt);
      a.wingPh += dt * 14.5;
      uWing.value.set(a.wingPh, halfSpan * .48, halfSpan);
      g.position.set(a.x, a.y + .018 * Math.sin(t * 11 + a.ph), a.z); g.rotation.set(a.pitch, a.yaw, a.roll);
    });
  }

  // ---- lights of the night: fireflies and/or glowing butterflies (supports either or both per tank)
  const lights = new Float32Array(32), glowT = S.glow ? await (async () => { const i = await img(S.glow), c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 128, 128); x.globalCompositeOperation = "destination-in"; const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (let k = 0; k <= 10; k++) g.addColorStop(k / 10, `rgba(0,0,0,${k === 10 ? 0 : Math.exp(-k * k / 11).toFixed(3)})`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })() : null;
  let on = 0, glow = 0, bones = [], liNext = 0; const night = [];
  const settle = (a, dt) => { a.shy = (a.shy || 0) - dt; if (a.bone && !bones.includes(a.bone)) a.bone = a.bp = null; if (a.upT > 0) { a.bone = a.bp = null; a.shy = rnd(3, 6); }
    if (!a.bone && a.shy < 0 && !(a.bait > 0)) for (const b of bones) if (Math.hypot(a.x - b.x, a.z - b.z) < (b.busy > 0 ? 6 : 1.6)) { a.bone = b; a.bt = 0; a.bp = null; } if (!a.bone) return false;
    if (!a.bp || (a.bt -= dt) < 0) { a.bt = rnd(5, 10); a.bp = null; for (let i = 0; i < 30 && !a.bp; i++) { const q = a.bone.pts[Math.random() * a.bone.pts.length | 0], y = Math.max(q[1] + .02, o.gh(q[0], q[2]) + a.r + .004); if (airOk(q[0], y, q[2], a.r) || i > 20) a.bp = [q[0], y, q[2]]; } }
    if (o.threats().some(h => h.big && Math.hypot(h.x - a.x, h.z - a.z) < .5)) { shoo(a); return false; }
    const dx = a.bp[0] - a.x, dy = a.bp[1] - a.y, dz = a.bp[2] - a.z, l = Math.hypot(dx, dz), up = l > .15 ? .12 : 0, d = Math.hypot(l, dy + up) || .001, v = Math.min(.34, d * 2); a.vx = dx / d * v; a.vz = dz / d * v; a.x += a.vx * dt; a.z += a.vz * dt; a.y += (dy + up) / d * v * dt; a.eats = l < .05 && Math.abs(dy) < .05; if (a.eats) { a.bone.busy = 1; a.bone.eat(dt / 60); } return true; };
  const halo = (col, size) => { const m = new T.Sprite(new T.SpriteMaterial({ map: glowT, color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 })); m.scale.setScalar(size); o.scene.add(m); return m; };

  const gfCount = A.glowfly || 0, ffCount = A.fireflies || 0;
  const hasCleaners = !!(gfCount > 0 && S.glowfly && glowT);
  if (hasCleaners) {
    const D = S.glowfly, M = await Critters.model(T, D.glb, { rough: .5, bright: 1.1, cut: .4 }), K = D.size / (D.bounds.x[1] - D.bounds.x[0]) * 1.4, gm = D.glow ? await texture(D.glow) : null;
    for (const m of M.mats) { m.transparent = true; if (gm) { gm.flipY = false; gm.wrapS = gm.wrapT = T.RepeatWrapping; m.emissiveMap = gm; m.emissive = new T.Color(0xffd9a0); m.emissiveIntensity = 2.6; } }
    const area = () => { const x = rnd(-2, 2), z = rnd(-2.2, -.3), lo = Math.max(o.gh(x, z), WS) + .35; return [x, clamp(rnd(lo, Math.max(lo + .4, 2.3)), .75, 2.8), z]; };
    const dq = new T.Quaternion, I = new T.Quaternion, pairs = a => ["L", "R"].map(c => { const w = a.by["W" + c + "00"], u = a.by["NUS_W" + c + "00"]; return { w, u, ref: w.quaternion.clone().multiply(u.quaternion).invert(), s: [["W" + c + "001", .5], ["W" + c + "002", .35]].map(([n, k]) => ({ b: a.by[n], k, q: a.by[n].quaternion.clone(), put: new T.Quaternion(9, 9, 9, 9) })) }; });
    const beat = P_ => { for (const p of P_) { dq.copy(p.w.quaternion).multiply(p.u.quaternion).multiply(p.ref); for (const s of p.s) { if (!s.b.quaternion.equals(s.put)) s.q.copy(s.b.quaternion); s.b.quaternion.copy(I).slerp(dq, s.k).multiply(s.q); s.put.copy(s.b.quaternion); } } };
    for (let n = 0; n < gfCount; n++) {
      const a = M.build(K * rnd(.8, 1.1)), wings = pairs(a), s = airSpot(area) || [0, 2.4, -.8], li = liNext < 8 ? liNext++ : -1;
      Object.assign(a, { x: s[0], y: s[1], z: s[2], vx: 0, vy: 0, vz: 0, r: .07, goal: null, t: 0, yaw: rnd(-3, 3), ph: rnd(0, 6), h: halo(0xffc27a, .30), li }); a.g.rotation.order = "YXZ"; o.scene.add(a.g); const c = M.clips.fly ? "fly" : Object.keys(M.clips)[0]; night.push(a);
      movers.push((dt, t) => { a.g.visible = a.h.visible = on > .01; if (on < .01) { if (a.li >= 0) lights[a.li * 4 + 3] = 0; return; } a.t -= dt; a.upT = (a.upT ?? -99) - dt; tease(a, dt); if (!a.goal || a.t < 0) { a.goal = lower(a) || airSpot(area); a.t = rnd(3, 8); if (!a.goal) return; } a.fast = damp(a.fast || 0, a.upT > 2 ? 1 : 0, 5, dt); a.eats = false; if (!settle(a, dt)) glide(a, dt, .20 + .75 * a.fast, 1.6 + 5 * a.fast); if (Math.hypot(a.vx, a.vz) > .02) a.yaw += clamp(wrap(Math.atan2(a.vx, a.vz) - a.yaw), -2.2 * dt, 2.2 * dt); Critters.play(a, c, a.eats ? .45 : 1.3 + (a.fast || 0), dt); a.mx.update(dt); beat(wings); const y = a.y + (a.eats ? .002 : .018) * Math.sin(t * 2.7 + a.ph), g = glow * (.8 + .2 * Math.sin(t * 1.3 + a.ph)); a.g.position.set(a.x, y, a.z); a.g.rotation.set(0, a.yaw, 0); a.h.position.set(a.x, y, a.z); a.h.material.opacity = .36 * g; if (a.li >= 0) lights.set([a.x, y, a.z, .45 * g], a.li * 4); });
    }
    movers.push(() => { for (const m of M.mats) m.opacity = clamp(on * 1.4, 0, 1); });
  }
  if (ffCount > 0 && glowT) {
    const area = PAL ? () => [rnd(-1.9, 2.1), rnd(1.8, 2.45), rnd(-2.3, -.25)] : () => { const x = rnd(-2.0, 2.0), z = rnd(-2.2, -.25), lo = Math.max(o.gh(x, z), WS) + .22; return [x, clamp(rnd(lo, Math.max(lo + .4, 2.2)), .5, 2.75), z]; };
    for (let n = 0; n < ffCount; n++) {
      const s = airSpot(area, .06) || [0, 2.2, -1], li = liNext < 8 ? liNext++ : -1;
      const a = { x: s[0], y: s[1], z: s[2], vx: 0, vy: 0, vz: 0, r: .04, goal: null, t: 0, ph: rnd(0, 7), per: rnd(2.6, 4.6), h: halo(0xd8ff7a, .085), core: halo(0xf6ffd0, .022), li }; night.push(a);
      movers.push((dt, t) => { a.h.visible = a.core.visible = on > .01; if (on < .01) { if (a.li >= 0) lights[a.li * 4 + 3] = 0; return; } a.t -= dt; if (!a.goal || a.t < 0) { a.goal = airSpot(area, .06); a.t = rnd(2, 6); if (!a.goal) return; } glide(a, dt, .11, 1.2); const syncW = .5 + .5 * Math.sin(t * 1.45 - a.x * .68 + a.ph * .18), u = ((t + a.ph) % a.per) / a.per, f = mix(u < .5 ? Math.sin(u * 2 * Math.PI) ** 2 : 0, syncW * syncW, .55), g = glow * (.06 + .94 * f); a.h.position.set(a.x, a.y, a.z); a.core.position.copy(a.h.position); a.h.material.opacity = .75 * g; a.core.material.opacity = g; if (a.li >= 0) lights.set([a.x, a.y, a.z, .22 * g], a.li * 4); });
    }
  }
  // one real lamp at the first glowing insect, so the animals catch some of the glow
  const lampCol = ffCount && !gfCount ? 0xdcff8a : gfCount && !ffCount ? 0xffca8a : 0xeeea8a;
  const lamp = new T.PointLight(lampCol, 0, 1.6, 1.6); if (night.length) o.scene.add(lamp);

  function step(dt, t) { dt = Math.min(dt, .06); bones = hasCleaners && o.bones ? o.bones().filter(b => !b.wet) : []; for (const b of bones) b.busy = Math.max(0, (b.busy || 0) - dt * .4); const dusk = clamp((o.dark() - .42) / .2, 0, 1) * (1 - .6 * o.rain()); glow = damp(glow, dusk, .35, dt); on = damp(on, bones.length ? Math.max(dusk, .9) : dusk, .35, dt); if (on < .002) on = 0; for (const f of movers) f(dt, t); if (night.length) { const a = night[0]; lamp.position.set(a.x, a.y, a.z); lamp.intensity = lights[3] * (gfCount ? 1.0 : .5); } }
  for (const a of night.concat(darts)) a.shoo = () => shoo(a);
  return { step, list, lights, night, darts, cleaners: hasCleaners, get on() { return on; }, set on(v) { on = glow = v; } };
}
window.SmallLife = { make };
})();
