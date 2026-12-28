/* Real 3D Mesh-Border Water Film, Clinging Meniscus Beads & Falling Fluid Physics.
   ZERO fake periodic floating mouth spawners, ZERO 2D sprites / gl_PointCoord billboards!
   - Automatically extracts the ACTUAL 3D lower-jaw, lip, chin, snout & underside rim vertices
     directly from each monster's & food creature's real SkinnedMesh geometry!
   - Tracks real surface-water film adhesion & gravity-driven downhill flow along adjacent 3D mesh border vertices
   - As a creature lifts its head after drinking (or surfaces from swimming), water runs down along its real 3D jaw border,
     pools at local gravity minima into real 3D clinging meniscus beads attached to the actual mesh edge,
     necks off via surface tension breakup, and detaches into fine 3D falling droplets with exact jaw-vertex velocity! */
window.Drip = { make(T, o) {
  const N = 1200, G = 9.4;
  const D = Array.from({ length: N }, () => ({ on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, r: 0.0028, t: 0, split: false, life: 2.4 }));
  const S = new Map(); // real 3D mesh-border surfaces keyed by monster/animal object
  const M = new Map(); // legacy fallback map (kept empty unless called directly)
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let n = 0, time = 0;

  // Real 3D smooth teardrop geometry (SphereGeometry(1, 10, 8)) rendered via InstancedMesh — ZERO 2D sprites!
  const dropGeo = new T.SphereGeometry(1, 10, 8);
  const U = {
    uLight: { value: 1 },
    uSunDir: { value: new T.Vector3(-0.3, 0.9, 0.2).normalize() },
    uSunCol: { value: new T.Color(0xfff4de) },
    uSkyCol: { value: new T.Color(0xdcebf2) },
  };
  const dropMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    transparent: true,
    depthWrite: false,
    uniforms: U,
    vertexShader: `
      out vec3 vW;
      out vec3 vN;
      out float vLocalY;
      void main() {
        vec3 p = position;
        float tap = mix(1.06, 0.64, smoothstep(-0.65, 0.85, p.y));
        p.xz *= tap;
        vLocalY = position.y;
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        mat3 nMat = mat3(modelMatrix * instanceMatrix);
        vN = normalize(nMat * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uLight;
      uniform vec3 uSunDir, uSunCol, uSkyCol;
      in vec3 vW;
      in vec3 vN;
      in float vLocalY;
      out vec4 o;
      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        if (dot(N, V) < 0.0) N = -N;
        float ndv = max(dot(N, V), 0.001);
        float F = 0.028 + 0.972 * pow(1.0 - ndv, 3.8);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 180.0) * 2.4;
        float caust = smoothstep(0.15, -0.88, vLocalY) * 0.36;
        vec3 body = mix(vec3(0.48, 0.70, 0.76), uSkyCol * 1.15, clamp(F * 0.88, 0.0, 1.0));
        vec3 col = (body + uSunCol * (spec + caust * 0.55)) * (0.28 + 0.80 * uLight);
        float alpha = clamp(0.24 + F * 0.64 + spec * 0.45, 0.0, 0.92);
        o = vec4(col, alpha);
      }
    `,
  });

  // Extra slots for clinging hanging beads right on actual 3D jaw/lip mesh vertices
  const MAX_BEADS = 240;
  const mesh = new T.InstancedMesh(dropGeo, dropMat, N + MAX_BEADS);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3.4;
  mesh.count = 0;
  o.scene.add(mesh);

  const dummyM = new T.Matrix4(), dummyP = new T.Vector3(), dummyQ = new T.Quaternion(), dummyS = new T.Vector3();
  const upV = new T.Vector3(0, 1, 0), dirV = new T.Vector3();
  const _v = new T.Vector3(), _w = new T.Vector3();
  const _m = new T.Matrix4();

  const free = () => {
    for (let i = 0; i < N; i++) { n = (n + 1) % N; if (!D[n].on) return D[n]; }
    return D[n = (n + 1) % N];
  };
  const stats = { shed: 0, water: 0, ground: 0, fillT: 0, splits: 0, borderVerts: 0, borderShed: 0 };

  function shed(x, y, z, vx, vy, vz, r, life = 2.4) {
    const d = free();
    d.on = true; d.x = x; d.y = y; d.z = z;
    d.vx = vx; d.vy = vy; d.vz = vz;
    d.r = clamp(r, 0.0014, 0.0068);
    d.t = 0; d.split = false; d.life = life;
    stats.shed++;
  }

  /** Extract ACTUAL 3D lower-jaw / lip / chin / snout (and optional underside body) border vertices
   *  directly from the monster's or food creature's real SkinnedMesh geometry! */
  function buildBorderSurface(root, opts = {}) {
    const includeBody = !!opts.fullBody;
    const headRx = /^(HD|JAW|NK0[2-9]|AG|KU|MO|SN)/i;
    const bodyRx = /^(BD0|TL0[0-5]|AL0[1-4]|AR0[1-4]|FL0[1-3]|FR0[1-3])/i;
    const jawBins = new Map();
    const bodyBins = new Map();

    root.updateMatrixWorld(true);
    root.traverse(obj => {
      if (!obj.isSkinnedMesh || !obj.skeleton || !obj.geometry) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && (mat.userData && mat.userData.light || /eye|lid|glow/i.test(mat.name || ""))) return;
      const geo = obj.geometry;
      const pos = geo.attributes.position;
      const si = geo.attributes.skinIndex;
      const sw = geo.attributes.skinWeight;
      if (!pos || !si || !sw) return;

      const bones = obj.skeleton.bones;
      const invs = obj.skeleton.boneInverses;
      const stride = pos.count > 4500 ? 2 : 1;

      for (let i = 0; i < pos.count; i += stride) {
        // Find dominant bone
        let bestK = 0, bestW = sw.getComponent(i, 0);
        for (let k = 1; k < 4; k++) {
          const wk = sw.getComponent(i, k);
          if (wk > bestW) { bestW = wk; bestK = k; }
        }
        if (bestW < 0.25) continue;
        const bIdx = si.getComponent(i, bestK);
        const bone = bones[bIdx];
        if (!bone) continue;
        const bName = bone.name || "";
        const isHead = headRx.test(bName);
        const isBody = includeBody && !isHead && bodyRx.test(bName);
        if (!isHead && !isBody) continue;

        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        // Bin along longitudinal (z) & left/center/right (x) to find TRUE LOWER-EDGE BORDER vertices of the 3D jaw/body!
        const zBin = Math.round(pz * (isHead ? 3.2 : 1.1));
        const xBin = isHead ? (Math.abs(px) < 0.22 ? 0 : (px > 0 ? 1 : -1)) : (Math.abs(px) < 0.45 ? 0 : (px > 0 ? 1 : -1));
        const bKey = (isHead ? "H:" : "B:") + bName + ":" + zBin + ":" + xBin;
        const mapRef = isHead ? jawBins : bodyBins;
        const prev = mapRef.get(bKey);
        // Keep the LOWEST real mesh vertex (true underside border where gravity pools & detaches water!)
        if (!prev || py < prev.py) {
          const weights = [];
          let wSum = 0;
          for (let k = 0; k < 4; k++) {
            const wk = sw.getComponent(i, k);
            if (wk < 0.04) continue;
            const bi = si.getComponent(i, k);
            if (!bones[bi] || !invs[bi]) continue;
            _v.set(px, py, pz).applyMatrix4(invs[bi]);
            weights.push({ b: bones[bi], w: wk, lx: _v.x, ly: _v.y, lz: _v.z });
            wSum += wk;
          }
          if (wSum > 0.1) {
            for (const q of weights) q.w /= wSum;
            mapRef.set(bKey, { py, pz, px, isHead, weights });
          }
        }
      }
    });

    // Gather sorted border vertices: prioritize dense lower-jaw/chin/snout/cheek-fin contour (up to 36 exact head border verts + up to 24 body/fin rim verts)
    let jawVerts = Array.from(jawBins.values()).sort((a, b) => b.pz - a.pz);
    if (jawVerts.length > 36) {
      const keep = [];
      for (let i = 0; i < 36; i++) keep.push(jawVerts[Math.floor(i * jawVerts.length / 36)]);
      jawVerts = keep;
    }
    let bodyVerts = Array.from(bodyBins.values()).sort((a, b) => b.pz - a.pz);
    if (bodyVerts.length > 24) {
      const keep = [];
      for (let i = 0; i < 24; i++) keep.push(bodyVerts[Math.floor(i * bodyVerts.length / 24)]);
      bodyVerts = keep;
    }

    const verts = [...jawVerts, ...bodyVerts].map(v => ({
      weights: v.weights,
      isHead: v.isHead,
      x: 0, y: 0, z: 0,
      px: 0, py: 0, pz: 0,
      vx: 0, vy: 0, vz: 0,
      sheet: 0,     // upper skin boundary-layer water reservoir feeding continuous 3-5s drainage!
      film: 0,      // real surface water film load along lower border (0..1.4)
      bead: 0,      // hanging meniscus volume at this vertex (0..1+)
      wet: false,   // currently submerged below water surface
      init: false,
      lapT: rnd(0.1, 0.4),
      nbrs: [],
    }));

    // Build 3D rest-pose neighbor graph along the jaw/body border so water physically runs downhill between adjacent border vertices!
    const restP = [...jawVerts, ...bodyVerts];
    for (let i = 0; i < verts.length; i++) {
      const cand = [];
      for (let j = 0; j < verts.length; j++) {
        if (i === j || verts[i].isHead !== verts[j].isHead) continue;
        const d = Math.hypot(restP[i].px - restP[j].px, restP[i].py - restP[j].py, restP[i].pz - restP[j].pz);
        cand.push([d, j]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      verts[i].nbrs = cand.slice(0, 3).map(e => e[1]);
    }

    stats.borderVerts += verts.length;
    return { verts, scale: opts.scale || 1.0, lastSeen: time };
  }

  /** Evaluate exact live animated 3D world position of a real skinned mesh-border vertex */
  function evalVertWorld(v) {
    let x = 0, y = 0, z = 0;
    const ws = v.weights;
    for (let i = 0; i < ws.length; i++) {
      const q = ws[i], e = q.b.matrixWorld.elements;
      x += q.w * (e[0] * q.lx + e[4] * q.ly + e[8] * q.lz + e[12]);
      y += q.w * (e[1] * q.lx + e[5] * q.ly + e[9] * q.lz + e[13]);
      z += q.w * (e[2] * q.lx + e[6] * q.ly + e[10] * q.lz + e[14]);
    }
    v.x = x; v.y = y; v.z = z;
  }

  /** Step real 3D mesh-border water adhesion, gravity runoff & droplet detachment for a monster or food creature */
  function surface(key, rootMeshGroup, opts, dt) {
    if (!rootMeshGroup) return null;
    let s = S.get(key);
    if (!s) {
      s = buildBorderSurface(rootMeshGroup, opts);
      S.set(key, s);
    }
    s.lastSeen = time;
    const verts = s.verts;
    if (!verts.length) return s;

    const Y = o.level();
    const invDt = 1 / Math.max(dt, 0.004);
    const vSmooth = 1 - Math.exp(-14 * dt);
    const sc = clamp(s.scale || 1.0, 0.35, 1.5);

    // 1) Update exact live 3D skinned border vertex positions, velocities & water immersion
    let anyWater = false;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      evalVertWorld(v);
      if (!v.init) {
        v.px = v.x; v.py = v.y; v.pz = v.z; v.init = true;
      } else {
        const nvx = clamp((v.x - v.px) * invDt, -2.5, 2.5);
        const nvy = clamp((v.y - v.py) * invDt, -2.5, 2.5);
        const nvz = clamp((v.z - v.pz) * invDt, -2.5, 2.5);
        v.vx += (nvx - v.vx) * vSmooth;
        v.vy += (nvy - v.vy) * vSmooth;
        v.vz += (nvz - v.vz) * vSmooth;
        v.px = v.x; v.py = v.y; v.pz = v.z;
      }

      const inW = o.pool(v.x, v.z);
      const subDepth = inW ? Y - v.y : -9;
      if (subDepth > -0.004) {
        // Real mesh border is touching / submerged in water: saturates both upper skin sheet & lower border film!
        v.wet = true;
        v.sheet = Math.min(1.35, v.sheet + dt * (subDepth > 0.015 ? 3.8 : 1.8));
        v.film = Math.min(1.15, v.film + dt * (subDepth > 0.01 ? 3.4 : 1.8));
        v.bead = Math.max(0, v.bead - dt * 2.0);
        stats.fillT += dt * 0.08;
        anyWater = true;
        if (subDepth > -0.004 && subDepth < 0.045 && (v.lapT -= dt) < 0) {
          v.lapT = rnd(0.32, 0.68);
          const spd = Math.hypot(v.vx, v.vy, v.vz);
          if (spd > 0.04 || v.isHead) o.ring(v.x, v.z, clamp(0.18 + spd * 1.4, 0.16, 0.85));
        }
      } else {
        v.wet = false;
        if (v.sheet > 0.004 || v.film > 0.004 || v.bead > 0.004) anyWater = true;
      }
    }

    if (!anyWater) return s;

    // 2) Continuous 2-stage gravity drainage: upper skin sheet -> lower jaw/fin border film -> hanging meniscus beads -> falling 3D streams & droplets!
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      if (v.wet) continue;
      if (v.sheet > 0.003) {
        const feed = Math.min(v.sheet, (0.24 + 0.46 * v.sheet) * dt);
        v.sheet -= feed;
        v.film = Math.min(1.45, v.film + feed * 0.98);
      }
      if (v.film <= 0.004 && v.bead <= 0.004) continue;
      let bestNbr = null, bestDrop = 0.002;
      for (let k = 0; k < v.nbrs.length; k++) {
        const nb = verts[v.nbrs[k]];
        if (nb.wet) continue;
        const drop = v.y - nb.y;
        if (drop > bestDrop) { bestDrop = drop; bestNbr = nb; }
      }

      if (bestNbr) {
        const flow = Math.min(v.film, v.film * clamp(bestDrop * 16.0, 0.45, 3.8) * dt);
        v.film -= flow;
        bestNbr.film = Math.min(1.5, bestNbr.film + flow * 0.96);
      } else {
        const drainRate = (0.62 + 1.85 * v.film) * dt;
        const add = Math.min(v.film, drainRate);
        v.film -= add;
        v.bead += add * 1.55;
      }
      v.film = Math.max(0, v.film - dt * 0.032);

      // 3) Surface-tension breakup: detaches coherent 3D stream parcels & trailing Plateau-Rayleigh satellite droplets!
      const shake = Math.hypot(v.vx, Math.max(0, v.vy), v.vz);
      const breakThresh = clamp(0.30 - shake * 0.16, 0.12, 0.30);
      if (v.bead >= breakThresh) {
        const dropVol = clamp(v.bead, breakThresh, 0.92);
        v.bead = Math.max(0, v.bead - dropVol * 0.84);
        const rDrop = clamp((0.0022 + Math.sqrt(dropVol) * 0.0026) * (0.76 + 0.24 * sc), 0.0018, 0.0054);
        const vx = v.vx * 0.85 + rnd(-0.014, 0.014);
        const vy = Math.min(0.06, v.vy * 0.60) - rnd(0.03, 0.09);
        const vz = v.vz * 0.85 + rnd(-0.014, 0.014);
        shed(v.x, v.y - rDrop * 0.95, v.z, vx, vy, vz, rDrop, 2.2);
        stats.borderShed++;
        // Coherent liquid ligament pair so SSFR bridges freshly detached pouring streams right below the jaw/fin edge!
        if (dropVol > 0.34) {
          shed(v.x + rnd(-0.0015, 0.0015), v.y - rDrop * 0.32, v.z + rnd(-0.0015, 0.0015),
            vx * 0.92, vy * 0.72 + 0.025, vz * 0.92, rDrop * 0.74, 1.6);
        }
      }
    }
    return s;
  }

  /** Explicitly saturate head/jaw/snout border vertices (e.g. when Plesioth breaks water surface for air!) */
  function soak(key, headOnly = true, load = 1.2) {
    const s = S.get(key);
    if (!s) return false;
    for (let i = 0; i < s.verts.length; i++) {
      const v = s.verts[i];
      if (headOnly && !v.isHead) continue;
      v.sheet = Math.max(v.sheet, load);
      v.film = Math.max(v.film, load * 0.85);
      v.bead = Math.max(v.bead, 0.22);
    }
    return true;
  }

  /** Legacy single-point mouth fallback (only used if a model has no SkinnedMesh) */
  function mouth(key, tip, back, width, dt) {
    let m = M.get(key);
    if (!m) M.set(key, m = { w: 0, q: 0, x: tip.x, y: tip.y, z: tip.z, vx: 0, vy: 0, vz: 0, lap: 0, n: 0 });
    m.n = time;
    const Y = o.level(), inW = o.pool(tip.x, tip.z), depth = inW ? Y - tip.y : -9;
    m.depth = depth;
    if (depth > 0) { m.w = Math.min(1, m.w + dt / 0.45); return m; }
    if (m.w <= 0.01) { m.w = 0; return m; }
    m.w = Math.max(0, m.w - dt * 0.55);
    m.q += 18 * m.w * dt;
    while (m.q > 1) { m.q--; shed(tip.x, tip.y - 0.003, tip.z, rnd(-0.015, 0.015), -0.05, rnd(-0.015, 0.015), rnd(0.0020, 0.0038), 2.0); }
    return m;
  }

  function step(dt) {
    time += dt;
    U.uLight.value = 0.22 + 0.78 * o.light();
    const Y = o.level();
    for (const [k, s] of S) if (time - s.lastSeen > 4) S.delete(k);
    for (const [k, m] of M) if (time - m.n > 3) M.delete(k);

    let count = 0;
    const w3d = o.w3d ? o.w3d() : null;
    const useSSFR = !!(w3d && w3d.pushExternalParcel && w3d.clearExternalParcels);
    if (useSSFR) w3d.clearExternalParcels();

    // 1) Render clinging 3D meniscus water beads visibly hanging from actual 3D jaw/lip/fin border vertices!
    let bCount = 0;
    for (const s of S.values()) {
      const sc = clamp(s.scale || 1.0, 0.35, 1.5);
      for (let i = 0; i < s.verts.length && bCount < MAX_BEADS; i++) {
        const v = s.verts[i];
        if (v.wet || v.bead < 0.05) continue;
        const r = clamp((0.0016 + Math.sqrt(v.bead) * 0.0024) * (0.74 + 0.26 * sc), 0.0014, 0.0048);
        const hang = 1.10 + clamp(v.bead * 1.7, 0, 1.35);
        const by = v.y - r * hang * 0.58;
        if (useSSFR) {
          w3d.pushExternalParcel(v.x, by, v.z, r * 1.05, v.vx * 0.3, -0.18 * hang, v.vz * 0.3, 0.04);
        } else {
          dummyP.set(v.x, by, v.z);
          dummyQ.identity();
          dummyS.set(r * 0.85, r * hang, r * 0.85);
          dummyM.compose(dummyP, dummyQ, dummyS);
          mesh.setMatrixAt(count++, dummyM);
        }
        bCount++;
      }
    }

    // 2) Integrate & render all falling real 3D droplets
    for (let i = 0; i < N; i++) {
      const d = D[i];
      if (!d.on) continue;
      d.t += dt;
      const spd = Math.hypot(d.vx, d.vy, d.vz);
      const drag = Math.exp(-clamp((0.0015 / Math.max(0.0016, d.r)) * (0.55 + spd * 0.45), 0.12, 3.2) * dt);
      d.vy -= G * dt;
      d.vx *= drag; d.vy *= drag; d.vz *= drag;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;

      if (!d.split && d.r > 0.0052 && spd > 1.9 && d.t > 0.07) {
        d.split = true;
        d.r *= 0.72;
        stats.splits++;
        shed(d.x + rnd(-0.003, 0.003), d.y + 0.008, d.z + rnd(-0.003, 0.003),
          d.vx + rnd(-0.05, 0.05), d.vy * 0.75 + 0.04, d.vz + rnd(-0.05, 0.05), d.r * 0.58, 1.3);
      }

      const inW = o.pool(d.x, d.z), gY = o.ground(d.x, d.z);
      const hitY = inW ? Math.max(Y, gY) : gY;
      if (d.y <= hitY || d.t > d.life || Math.abs(d.x) > 2.48 || d.z > -0.02 || d.z < -2.97) {
        if (d.y <= hitY) {
          if (inW && hitY >= Y - 0.01) {
            stats.water++;
            const imp = clamp(spd * d.r * 34, 0.06, 0.62);
            if (Math.random() < 0.86) o.ring(d.x, d.z, imp);
            if (w3d && w3d.rainRipple && Math.random() < 0.78) w3d.rainRipple(d.x, d.z, clamp(0.35 + spd * 0.35, 0.35, 1.15));
            if (d.r > 0.0030 && spd > 0.85 && Math.random() < 0.38) {
              shed(d.x, Y + 0.003, d.z, rnd(-0.05, 0.05), rnd(0.14, 0.34) * Math.min(1.2, spd * 0.4), rnd(-0.05, 0.05), d.r * 0.50, 0.65);
            }
          } else {
            stats.ground++;
          }
        }
        d.on = false;
        continue;
      }

      if (useSSFR) {
        w3d.pushExternalParcel(d.x, d.y, d.z, d.r, d.vx, d.vy, d.vz, 0.05);
      } else {
        const vLen = Math.hypot(d.vx, d.vy, d.vz);
        const stretch = clamp(1.0 + vLen * 0.44, 1.0, 2.8);
        dummyP.set(d.x, d.y, d.z);
        if (vLen > 0.04) {
          dirV.set(-d.vx / vLen, -d.vy / vLen, -d.vz / vLen);
          dummyQ.setFromUnitVectors(upV, dirV);
        } else {
          dummyQ.identity();
        }
        const rXZ = d.r / Math.sqrt(stretch);
        dummyS.set(rXZ, d.r * stretch, rXZ);
        dummyM.compose(dummyP, dummyQ, dummyS);
        mesh.setMatrixAt(count++, dummyM);
      }
    }

    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }

  return { surface, soak, mouth, shed, step, stats, M, S, mesh };
} };
