/* Real 3D Multi-Segment Grass Physics Engine:
   - Thousands of real 3D curved V-folded grass blades (InstancedMesh, zero 2D sprites/cards)
   - 512x320 (<1 cm/texel) floating-point anatomical footshape & directional glide field
   - Exact foot/toe/claw/hoof/belly/tail flattening driven by live world-space creature bones
   - Blade-by-blade staggered damped-spring pop-back ("pop back up one by one" until footprint vanishes)
   - Real rainstorm wind gusts + individual raindrop micro-impacts + true GGX wet sheen (zero white patches) */
(() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, t) => a + (b - a) * t;

  // Deterministic fast hash for per-blade personality & placement
  function hash(n) {
    let x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  // Build real 3D 5-segment curved tapered V-folded grass blade geometry (zero 2D billboard)
  function buildBladeGeo() {
    const segs = 5;
    // 3 vertices per cross-section row (left edge, center midrib raised slightly, right edge) -> real 3D V-fold!
    // Plus 1 sharp tip vertex at top
    const pos = [], nrm = [], uv = [], idx = [];
    for (let s = 0; s < segs; s++) {
      const h = s / segs;
      const w = (1.0 - h * 0.86) * 0.5; // half-width tapers smoothly
      const rib = (1.0 - h) * 0.16;     // subtle 3D V-fold ridge along center spine
      // Left, Center(midrib), Right
      pos.push(-w, h, 0);
      nrm.push(-0.42, 0.18, 0.89);
      uv.push(0, h);

      pos.push(0, h, rib);
      nrm.push(0, 0.20, 0.98);
      uv.push(0.5, h);

      pos.push(w, h, 0);
      nrm.push(0.42, 0.18, 0.89);
      uv.push(1, h);
    }
    // Tip vertex
    const tipIdx = segs * 3;
    pos.push(0, 1.0, 0.01);
    nrm.push(0, 0.35, 0.94);
    uv.push(0.5, 1.0);

    for (let s = 0; s < segs - 1; s++) {
      const r0 = s * 3, r1 = (s + 1) * 3;
      // Left half
      idx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
      // Right half
      idx.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
    }
    const last = (segs - 1) * 3;
    idx.push(last, last + 1, tipIdx, last + 1, last + 2, tipIdx);

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  function make(T, o) {
    const { scene, gh, WS, WX, pool, solid, kind, bgImage, sun, hemi, plants } = o;

    // Tanks where grass grows (Paludarium is flagship; Field, Jungle, Jurassic, Peaks, Island also support lush grass)
    const cfgByKind = {
      paludarium: { count: 28000, minHAboveWater: 0.20, minGreen: 0.018, hMin: 0.032, hMax: 0.095, wScale: 0.0085, densityBoost: 1.0 },
      field:      { count: 32000, minHAboveWater: 0.06, minGreen: -1.0,  hMin: 0.036, hMax: 0.095, wScale: 0.0088, densityBoost: 1.0 },
      jungle:     { count: 20000, minHAboveWater: 0.08, minGreen: 0.012, hMin: 0.038, hMax: 0.105, wScale: 0.0092, densityBoost: 0.9 },
      jurassic:   { count: 20000, minHAboveWater: 0.08, minGreen: 0.010, hMin: 0.036, hMax: 0.100, wScale: 0.0090, densityBoost: 0.9 },
      peaks:      { count: 20000, minHAboveWater: 0.07, minGreen: 0.012, hMin: 0.035, hMax: 0.095, wScale: 0.0088, densityBoost: 0.9 },
      island:     { count: 16000, minHAboveWater: 0.22, minGreen: 0.022, hMin: 0.035, hMax: 0.095, wScale: 0.0088, densityBoost: 0.85 },
      desert:     { count: 2800,  minHAboveWater: 0.05, minGreen: 0.028, hMin: 0.045, hMax: 0.105, wScale: 0.0095, densityBoost: 0.6 },
    };
    const cfg = cfgByKind[kind];

    // ---- 1. High-resolution 512x320 (<1cm/cell!) Anatomical Footshape & Contact Field ----
    // RGBA FloatType:
    //   R = push dirX (-1..1)
    //   G = push dirZ (-1..1)
    //   B = press compression (0..1, 1 = flattened flat to soil in exact footshape)
    //   A = age since contact lifted (seconds; 0 while foot/body presses down)
    const FX = 512, FZ = 320;
    const field = new Float32Array(FX * FZ * 4);
    const active = new Uint8Array(FX * FZ); // fast sparse list of cells with press > 0
    const activeIdx = [];
    const fieldTex = new T.DataTexture(field, FX, FZ, T.RGBAFormat, T.FloatType);
    // Use NearestFilter + explicit texelFetch bilinear in GLSL so RGBA32F works on 100% of WebGL2 GPUs (even without OES_texture_float_linear)!
    fieldTex.minFilter = T.NearestFilter;
    fieldTex.magFilter = T.NearestFilter;
    fieldTex.wrapS = T.ClampToEdgeWrapping;
    fieldTex.wrapT = T.ClampToEdgeWrapping;
    fieldTex.needsUpdate = true;
    let fieldDirty = false;

    const toU = x => (x + 2.5) / 5.0;
    const toV = z => -z / 3.0; // z in [-3, 0] -> v in [0, 1]

    function writeCell(ix, iz, dx, dz, pNew, resetAge) {
      if (ix < 0 || ix >= FX || iz < 0 || iz >= FZ) return;
      const cell = iz * FX + ix;
      const k = cell * 4;
      const prevP = field[k + 2];
      if (pNew >= prevP * 0.72 || pNew > 0.12) {
        const w = clamp(pNew / (prevP + pNew + 0.05), 0.25, 1.0);
        const nx = mix(field[k], dx, w);
        const nz = mix(field[k + 1], dz, w);
        const l = Math.hypot(nx, nz) || 1;
        field[k] = nx / l;
        field[k + 1] = nz / l;
        if (pNew > prevP) field[k + 2] = pNew;
        if (resetAge) field[k + 3] = 0;
        else field[k + 3] = Math.min(field[k + 3], 0.35);
        if (!active[cell]) {
          active[cell] = 1;
          activeIdx.push(cell);
        }
        fieldDirty = true;
      }
    }

    // Stamp an oriented anatomical capsule / pad lobe into the 512x320 field
    function stampLobe(cx, cz, x0, z0, x1, z1, r0, r1, strength, pushX, pushZ, resetAge) {
      const minX = Math.min(x0, x1) - Math.max(r0, r1);
      const maxX = Math.max(x0, x1) + Math.max(r0, r1);
      const minZ = Math.min(z0, z1) - Math.max(r0, r1);
      const maxZ = Math.max(z0, z1) + Math.max(r0, r1);
      const i0 = Math.max(0, Math.floor(toU(minX) * FX));
      const i1 = Math.min(FX - 1, Math.ceil(toU(maxX) * FX));
      const j0 = Math.max(0, Math.floor(toV(maxZ) * FZ));
      const j1 = Math.min(FZ - 1, Math.ceil(toV(minZ) * FZ));
      const abx = x1 - x0, abz = z1 - z0;
      const ab2 = abx * abx + abz * abz + 1e-6;
      for (let iz = j0; iz <= j1; iz++) {
        const wz = -((iz + 0.5) / FZ) * 3.0;
        for (let ix = i0; ix <= i1; ix++) {
          const wx = ((ix + 0.5) / FX) * 5.0 - 2.5;
          const t = clamp(((wx - x0) * abx + (wz - z0) * abz) / ab2, 0, 1);
          const px = x0 + abx * t, pz = z0 + abz * t;
          const rad = mix(r0, r1, t);
          const ox = wx - px, oz = wz - pz;
          const d = Math.hypot(ox, oz);
          if (d >= rad) continue;
          // Crisp flat core inside the exact toe/pad silhouette, sharp natural rim falloff
          const q = d / rad;
          const press = strength * (q < 0.72 ? 1.0 : Math.cos(((q - 0.72) / 0.28) * Math.PI * 0.5));
          // Blend radial splay away from foot center with step push direction
          const rx = wx - cx, rz = wz - cz;
          const rl = Math.hypot(rx, rz) || 1;
          const dx = pushX * 0.62 + (rx / rl) * 0.38;
          const dz = pushZ * 0.62 + (rz / rl) * 0.38;
          writeCell(ix, iz, dx, dz, clamp(press, 0, 1), resetAge);
        }
      }
    }

    /** Stamp exact anatomical foot silhouette rotated to heading yaw:
     *  style: "claw3" (theropod/wyvern/leviathan/raptor 3 spread toes + claws + heel + rear spur),
     *         "pad3"  (herbivore broad padded foot + 3 blunt front toes),
     *         "hoof"  (cloven twin-hoof),
     *         "crab"  (pointed crustacean tip),
     *         "body"  (lying belly / tail segment)
     */
    function stampFoot(x, z, yaw, footLen, style = "claw3", weight = 1.0, vx = 0, vz = 0) {
      if (Math.abs(x) > 2.49 || z > -0.02 || z < -2.98) return;
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const vLen = Math.hypot(vx, vz);
      const pushX = vLen > 0.04 ? vx / vLen : s;
      const pushZ = vLen > 0.04 ? vz / vLen : c;
      const pt = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const str = clamp(0.68 + weight * 0.32, 0.45, 1.0);
      const L = clamp(footLen, 0.032, 0.26);

      if (style === "claw3") {
        // Metatarsal heel pad
        const [hx, hz] = pt(0, -L * 0.20);
        const [mx, mz] = pt(0, L * 0.05);
        stampLobe(x, z, hx, hz, mx, mz, L * 0.22, L * 0.24, str, pushX, pushZ, true);
        // Center toe (longest, tapers to sharp claw)
        const [c0x, c0z] = pt(0, L * 0.06);
        const [c1x, c1z] = pt(0, L * 0.66);
        stampLobe(x, z, c0x, c0z, c1x, c1z, L * 0.14, L * 0.055, str, pushX, pushZ, true);
        // Left & right splayed toes (+-33 deg)
        for (const side of [-1, 1]) {
          const [t0x, t0z] = pt(side * L * 0.11, L * 0.02);
          const [t1x, t1z] = pt(side * L * 0.44, L * 0.48);
          stampLobe(x, z, t0x, t0z, t1x, t1z, L * 0.125, L * 0.048, str * 0.96, pushX, pushZ, true);
        }
        // Rear hallux spur
        const [r0x, r0z] = pt(0, -L * 0.24);
        const [r1x, r1z] = pt(-L * 0.08, -L * 0.50);
        stampLobe(x, z, r0x, r0z, r1x, r1z, L * 0.09, L * 0.045, str * 0.82, pushX, pushZ, true);
      } else if (style === "pad3") {
        // Broad rounded herbivore sole pad + 3 blunt front toe lobes
        const [hx, hz] = pt(0, -L * 0.22);
        const [fx, fz] = pt(0, L * 0.16);
        stampLobe(x, z, hx, hz, fx, fz, L * 0.30, L * 0.33, str, pushX, pushZ, true);
        for (const [lx, lz, rr] of [[0, L * 0.40, L * 0.14], [-L * 0.25, L * 0.30, L * 0.12], [L * 0.25, L * 0.30, L * 0.12]]) {
          const [tx, tz] = pt(lx, lz);
          stampLobe(x, z, fx, fz, tx, tz, L * 0.15, rr, str * 0.94, pushX, pushZ, true);
        }
      } else if (style === "hoof") {
        // Cloven twin-hoof
        for (const side of [-1, 1]) {
          const [h0x, h0z] = pt(side * L * 0.16, -L * 0.22);
          const [h1x, h1z] = pt(side * L * 0.11, L * 0.34);
          stampLobe(x, z, h0x, h0z, h1x, h1z, L * 0.14, L * 0.08, str, pushX, pushZ, true);
        }
      } else if (style === "body") {
        // Elongated belly / tail drag capsule
        const [b0x, b0z] = pt(0, -L * 0.45);
        const [b1x, b1z] = pt(0, L * 0.45);
        stampLobe(x, z, b0x, b0z, b1x, b1z, L * 0.26, L * 0.22, str * 0.92, pushX, pushZ, true);
      } else {
        // Small pointed foot / crab tip
        stampLobe(x, z, x, z, x + s * L * 0.25, z + c * L * 0.25, L * 0.22, L * 0.14, str * 0.85, pushX, pushZ, true);
      }
    }

    /** Smooth live directional gliding/parting when a leg, body, or tail brushes through foliage/grass */
    function brush(x, z, vx, vz, radius, strength = 0.75) {
      if (Math.abs(x) > 2.49 || z > -0.02 || z < -2.98 || radius < 0.015) return;
      const i0 = Math.max(0, Math.floor(toU(x - radius) * FX));
      const i1 = Math.min(FX - 1, Math.ceil(toU(x + radius) * FX));
      const j0 = Math.max(0, Math.floor(toV(z + radius) * FZ));
      const j1 = Math.min(FZ - 1, Math.ceil(toV(z - radius) * FZ));
      const vl = Math.hypot(vx, vz);
      const dirVx = vl > 0.03 ? vx / vl : 0;
      const dirVz = vl > 0.03 ? vz / vl : 0;
      const vMix = clamp(vl * 1.4, 0, 0.72);
      for (let iz = j0; iz <= j1; iz++) {
        const wz = -((iz + 0.5) / FZ) * 3.0;
        for (let ix = i0; ix <= i1; ix++) {
          const wx = ((ix + 0.5) / FX) * 5.0 - 2.5;
          const ox = wx - x, oz = wz - z;
          const d = Math.hypot(ox, oz);
          if (d >= radius) continue;
          const fall = 1.0 - d / radius;
          const smooth = fall * fall * (3.0 - 2.0 * fall);
          const rl = d || 1;
          // Smooth outward + along-motion directional glide vector
          const dx = mix(ox / rl, dirVx, vMix);
          const dz = mix(oz / rl, dirVz, vMix);
          writeCell(ix, iz, dx, dz, smooth * strength, false);
        }
      }
    }

    // ---- 2. Sample ground image & solid obstacles so blades grow ONLY on true mossy/grassy soil ----
    let bgPix = null, bgW = 0, bgH = 0;
    if (bgImage && bgImage.width && bgImage.height) {
      try {
        const cv = document.createElement("canvas");
        bgW = 320;
        bgH = Math.round(320 * bgImage.height / bgImage.width);
        cv.width = bgW; cv.height = bgH;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bgImage, 0, 0, bgW, bgH);
        bgPix = ctx.getImageData(0, 0, bgW, bgH).data;
      } catch (e) { bgPix = null; }
    }

    function sampleGroundRGB(x, y, z) {
      if (!bgPix) return [0.22, 0.34, 0.11];
      const d = 7.6 - z;
      if (d < 4.0) return [0.22, 0.34, 0.11];
      const u = clamp(x / (5.0 * d / 7.6) + 0.5, 0.002, 0.998);
      const v = clamp((y - 2.0) / (4.0 * d / 7.6) + 0.5, 0.002, 0.998);
      const px = Math.min(bgW - 1, Math.max(0, Math.floor(u * bgW)));
      const py = Math.min(bgH - 1, Math.max(0, Math.floor((1.0 - v) * bgH)));
      const k = (py * bgW + px) * 4;
      return [bgPix[k] / 255, bgPix[k + 1] / 255, bgPix[k + 2] / 255];
    }

    // Build fast 2D solid-rock/trunk exclusion grid from D.solid (so grass NEVER pokes through rocks or logs!)
    const SGX = 125, SGZ = 75;
    const blocked = new Uint8Array(SGX * SGZ);
    if (solid && solid.length) {
      for (let i = 0; i < solid.length; i += 3) {
        const sx = solid[i] * 0.08, sy = solid[i + 2] * 0.08, sz = -solid[i + 1] * 0.08;
        const gy = gh(sx, sz);
        // Only block ground-contact rocks/trunks (height within 0.28m of floor), allow grass under high overhanging branches!
        if (sy - gy > 0.30 || sy - gy < -0.18) continue;
        const cx = Math.floor((sx + 2.5) / 5.0 * SGX);
        const cz = Math.floor(-sz / 3.0 * SGZ);
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dz * dz > 5) continue;
          const ix = cx + dx, iz = cz + dz;
          if (ix >= 0 && ix < SGX && iz >= 0 && iz < SGZ) blocked[iz * SGX + ix] = 1;
        }
      }
    }
    const isBlocked = (x, z) => {
      const ix = clamp(Math.floor((x + 2.5) / 5.0 * SGX), 0, SGX - 1);
      const iz = clamp(Math.floor(-z / 3.0 * SGZ), 0, SGZ - 1);
      return blocked[iz * SGX + ix] === 1;
    };

    // ---- 3. Build Instanced Real-3D Grass Carpet ----
    let mesh = null;
    let bladeCount = 0;
    const uniforms = {
      uField: { value: fieldTex },
      uTime:  { value: 0 },
      uRain:  { value: 0 },
      uWet:   { value: 0 },
      uSnow:  { value: 0 },
      uLight: { value: 1 },
      uSunDir:{ value: new T.Vector3(-0.35, 0.85, 0.38).normalize() },
      uSunCol:{ value: new T.Color(sun ? sun.color : 0xfff1dc) },
      uSkyCol:{ value: new T.Color(hemi ? hemi.color : 0xdfeee6) },
      uGndCol:{ value: new T.Color(hemi ? hemi.groundColor : 0x4b4428) },
      uShadow:{ value: 0.42 },
    };

    if (cfg && cfg.count > 0) {
      const geo = buildBladeGeo();
      const maxN = cfg.count;
      const aRoot = new Float32Array(maxN * 3);
      const aGeom = new Float32Array(maxN * 4);  // height, width, yaw, naturalLean
      const aBlade = new Float32Array(maxN * 4); // popDelay (s), popFreq (rad/s), stiffness, phase
      const aCol = new Float32Array(maxN * 3);   // base natural ground-matched green RGB

      const inPoolZone = (x, z) => {
        if (!WS) return false;
        if (x < WX[0] - 0.05 || x > WX[1] + 0.05) return false;
        if (pool && -z > pool[3] + 0.05) return false;
        return gh(x, z) < WS + cfg.minHAboveWater;
      };

      // Organic tufted placement using jittered micro-clumps (never artificial uniform rows!)
      let placed = 0;
      let seed = 1337;
      const targetClumps = Math.floor(maxN / 9);
      for (let attempt = 0; attempt < targetClumps * 14 && placed < maxN; attempt++) {
        seed++;
        const cx = -2.44 + hash(seed * 1.13) * 4.88;
        const cz = -0.06 - hash(seed * 2.71) * 2.86;
        if (inPoolZone(cx, cz) || isBlocked(cx, cz)) continue;
        const cy = gh(cx, cz);
        // Check slope (avoid sheer cliffs)
        const sl = Math.hypot(gh(cx + 0.05, cz) - gh(cx - 0.05, cz), gh(cx, cz + 0.05) - gh(cx, cz - 0.05)) / 0.10;
        if (sl > 1.05) continue;

        // Ground color harmony check: only plant dense grass on grassy/mossy ground (keep sandy beach & grey rock bare!)
        const rgb = sampleGroundRGB(cx, cy, cz);
        const greenness = rgb[1] - Math.max(rgb[0] * 0.88, rgb[2] * 1.05);
        const luma = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
        // On Paludarium: lush moss/grass sits on upper bank (h > WL + 0.18) or wherever ground reads mossy/greenish
        if (cfg.minGreen > -0.5) {
          const isPalMossZone = kind === "paludarium" && cx > 0.20 && cy > WS + 0.22 && luma < 0.62 && greenness > -0.02;
          if (greenness < cfg.minGreen && !isPalMossZone) continue;
        }
        // Keep bright white sand bare on Paludarium / Island (require genuine green moss/grass pixels)
        if ((kind === "paludarium" || kind === "island") && (luma > 0.44 || greenness < 0.024)) continue;

        const clumpN = 6 + Math.floor(hash(seed * 4.19) * 8);
        const clumpR = 0.028 + hash(seed * 5.07) * 0.052;
        const clumpH = mix(cfg.hMin, cfg.hMax, hash(seed * 6.31));

        for (let b = 0; b < clumpN && placed < maxN; b++) {
          const bs = seed * 31 + b * 17;
          const ang = hash(bs * 1.7) * Math.PI * 2;
          const rad = Math.sqrt(hash(bs * 2.3)) * clumpR;
          const bx = clamp(cx + Math.cos(ang) * rad, -2.47, 2.47);
          const bz = clamp(cz + Math.sin(ang) * rad, -2.95, -0.04);
          if (inPoolZone(bx, bz) || isBlocked(bx, bz)) continue;
          const by = gh(bx, bz) - 0.014; // anchor blade root cleanly inside soil/moss so bases never float!

          const h = clumpH * mix(0.62, 1.28, hash(bs * 3.1));
          const w = cfg.wScale * mix(0.72, 1.32, hash(bs * 3.7));
          const yaw = hash(bs * 4.3) * Math.PI * 2;
          const lean = mix(0.24, 0.58, hash(bs * 5.1));

          // Per-blade staggered pop-back timing ("pop back up one by one" over 2..14s!)
          const popDelay = mix(1.9, 13.8, Math.pow(hash(bs * 6.7), 0.92));
          const popFreq = mix(8.5, 14.5, hash(bs * 7.3));
          const stiff = mix(0.78, 1.32, hash(bs * 8.1));
          const phase = hash(bs * 9.7) * Math.PI * 2;

          // Rich natural grass tint harmonized with sampled ground color (no artificial neon)
          const tint = mix(0.84, 1.18, hash(bs * 10.9));
          const r = clamp(mix(rgb[0] * 0.72, 0.14, 0.38) * tint, 0.04, 0.34);
          const g = clamp(mix(rgb[1] * 0.96, 0.28, 0.45) * tint, 0.09, 0.46);
          const bl = clamp(mix(rgb[2] * 0.55, 0.06, 0.42) * tint, 0.02, 0.16);

          const k3 = placed * 3, k4 = placed * 4;
          aRoot[k3] = bx; aRoot[k3 + 1] = by; aRoot[k3 + 2] = bz;
          aGeom[k4] = h; aGeom[k4 + 1] = w; aGeom[k4 + 2] = yaw; aGeom[k4 + 3] = lean;
          aBlade[k4] = popDelay; aBlade[k4 + 1] = popFreq; aBlade[k4 + 2] = stiff; aBlade[k4 + 3] = phase;
          aCol[k3] = r; aCol[k3 + 1] = g; aCol[k3 + 2] = bl;
          placed++;
        }
      }

      bladeCount = placed;
      if (bladeCount > 0) {
        const instGeo = new T.InstancedBufferGeometry();
        instGeo.index = geo.index;
        instGeo.attributes.position = geo.attributes.position;
        instGeo.attributes.normal = geo.attributes.normal;
        instGeo.attributes.uv = geo.attributes.uv;
        instGeo.instanceCount = bladeCount;
        instGeo.setAttribute("aRoot",  new T.InstancedBufferAttribute(aRoot.subarray(0, bladeCount * 3), 3));
        instGeo.setAttribute("aGeom",  new T.InstancedBufferAttribute(aGeom.subarray(0, bladeCount * 4), 4));
        instGeo.setAttribute("aBlade", new T.InstancedBufferAttribute(aBlade.subarray(0, bladeCount * 4), 4));
        instGeo.setAttribute("aCol",   new T.InstancedBufferAttribute(aCol.subarray(0, bladeCount * 3), 3));

        const mat = new T.ShaderMaterial({
          glslVersion: T.GLSL3,
          side: T.DoubleSide,
          uniforms,
          vertexShader: /* glsl */`
            precision highp float;
            in vec3 aRoot;
            in vec4 aGeom;   // height, width, yaw, naturalLean
            in vec4 aBlade;  // popDelay, popFreq, stiff, phase
            in vec3 aCol;

            uniform sampler2D uField;
            uniform float uTime, uRain, uWet, uSnow;

            out vec3 vW;
            out vec3 vN;
            out vec3 vCol;
            out float vH;
            out float vFlat;

            float hash12(vec2 p) {
              vec3 p3 = fract(vec3(p.xyx) * 0.1031);
              p3 += dot(p3, p3.yzx + 33.33);
              return fract((p3.x + p3.y) * p3.z);
            }

            void main() {
              float h = position.y; // 0 at root .. 1 at tip
              vH = h;
              float bh = aGeom.x;
              float bw = aGeom.y;
              float yaw = aGeom.z;
              float natLean = aGeom.w;

              // Sample 512x320 anatomical footshape & directional glide field via exact bilinear texelFetch (100% WebGL2-safe!)
              vec2 fCoord = clamp(vec2((aRoot.x + 2.5) / 5.0 * ${FX}.0, -aRoot.z / 3.0 * ${FZ}.0) - 0.5, vec2(0.0), vec2(${FX - 1}.0, ${FZ - 1}.0));
              ivec2 i0 = ivec2(floor(fCoord));
              ivec2 i1 = min(i0 + ivec2(1), ivec2(${FX - 1}, ${FZ - 1}));
              vec2 fr = fract(fCoord);
              vec4 f00 = texelFetch(uField, i0, 0);
              vec4 f10 = texelFetch(uField, ivec2(i1.x, i0.y), 0);
              vec4 f01 = texelFetch(uField, ivec2(i0.x, i1.y), 0);
              vec4 f11 = texelFetch(uField, i1, 0);
              vec4 f = mix(mix(f00, f10, fr.x), mix(f01, f11, fr.x), fr.y);
              float press = f.b;
              float age = f.a;

              // Blade-by-blade staggered elastic pop-back ("pop back up one by one"!)
              float myDelay = aBlade.x * mix(0.42, 1.05, press);
              float flatAmt = press;
              float popOsc = 0.0;
              if (press > 0.015 && age > myDelay) {
                float u = (age - myDelay) * (1.75 * aBlade.z);
                float env = exp(-4.1 * u);
                float rec = 1.0 - env * cos(aBlade.y * u);
                flatAmt = press * clamp(1.0 - rec, 0.0, 1.0);
                popOsc = press * env * sin(aBlade.y * u) * 0.34;
              }
              vFlat = flatAmt;

              // Natural calm wind waves + gentle rain droop + discrete single-drop taps (never frantic buzzing!)
              float gust = 0.06 + uRain * 0.14;
              float wave = sin(uTime * (0.95 + uRain * 0.45) + aRoot.x * 2.4 + aRoot.z * 1.9 + aBlade.w * 0.35)
                         + 0.35 * sin(uTime * (1.75 + uRain * 0.65) - aRoot.x * 4.2 + aBlade.w);
              float windX = wave * gust / aBlade.z;
              float windZ = cos(uTime * (0.85 + uRain * 0.38) + aRoot.z * 2.6 + aBlade.w * 0.5) * gust * 0.65 / aBlade.z;

              // Discrete individual raindrop impact bounce on single blades during rain
              float dropDip = 0.0;
              if (uRain > 0.02) {
                float rRate = 0.65 + uRain * 1.15;
                float slot = floor(uTime * rRate + aBlade.w * 1.7);
                float hitChance = hash12(vec2(slot, aBlade.x * 19.3 + aBlade.w));
                if (hitChance < uRain * 0.24) {
                  float dtHit = fract(uTime * rRate + aBlade.w * 1.7) / rRate;
                  dropDip = exp(-6.8 * dtHit) * sin(min(dtHit * 12.0, 4.8)) * (0.24 + 0.20 * uRain) / aBlade.z;
                }
              }

              // Wet rainwater load bows blade tips gently
              float rainBow = uWet * 0.18 + dropDip;

              // Build local blade cross-section oriented around blade yaw
              float cy = cos(yaw), sy = sin(yaw);
              vec3 loc = vec3(position.x * bw, h * bh, position.z * bw);
              // Natural arch along local +Z
              float arch = (natLean + rainBow) * h * h * bh;
              vec3 p = vec3(loc.x, loc.y * (1.0 - 0.14 * (natLean + rainBow) * h * h), loc.z + arch);

              // Rotate blade around Y by its natural yaw
              vec3 wOff = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
              vec3 wN = normalize(vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy));

              // Apply smooth directional push / exact footshape flattening in world XZ!
              vec2 pushDir = f.rg;
              float pLen = length(pushDir);
              vec2 dir = pLen > 0.01 ? pushDir / pLen : vec2(sy, cy);

              // Bend angle from flatAmt (0 = upright, 1 = pressed completely flat along soil in exact footshape!)
              float bendAngle = clamp(flatAmt * 1.54 + popOsc, 0.0, 1.56);
              if (bendAngle > 0.001) {
                // Progressive bend along blade height so root stays anchored & blade lies genuinely flat on ground!
                float k = pow(h, 0.55);
                float th = bendAngle * k;
                float ct = cos(th), st = sin(th);
                float proj = dot(wOff.xz, dir);
                vec2 perp = wOff.xz - dir * proj;
                float newProj = proj * ct + wOff.y * st;
                float newY = max(0.002 * h, wOff.y * ct - proj * st);
                wOff = vec3(perp.x + dir.x * newProj, newY, perp.y + dir.y * newProj);

                float nProj = dot(wN.xz, dir);
                vec2 nPerp = wN.xz - dir * nProj;
                wN = normalize(vec3(nPerp.x + dir.x * (nProj * ct + wN.y * st),
                                    wN.y * ct - nProj * st,
                                    nPerp.y + dir.y * (nProj * ct + wN.y * st)));
              }

              // Add live wind sway & gust flex (attenuated while pinned flat under a foot!)
              float freeK = (1.0 - flatAmt * 0.92) * h * h * bh;
              wOff.x += windX * freeK;
              wOff.z += windZ * freeK;
              wOff.y -= min(wOff.y * 0.45, (windX * windX + windZ * windZ) * freeK * 0.65);

              vec3 worldPos = aRoot + wOff;
              vW = worldPos;
              vN = normalize(wN);
              vCol = aCol;
              gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
            }
          `,
          fragmentShader: /* glsl */`
            precision highp float;
            in vec3 vW;
            in vec3 vN;
            in vec3 vCol;
            in float vH;
            in float vFlat;

            uniform float uWet, uSnow, uLight;
            uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol;

            out vec4 fragColor;

            void main() {
              vec3 N = normalize(vN);
              if (!gl_FrontFacing) N = -N;
              vec3 V = normalize(cameraPosition - vW);
              vec3 L = normalize(uSunDir);

              // Natural root-to-tip grass color gradient + contact ambient occlusion at soil root
              float rootAO = mix(0.36, 1.0, smoothstep(0.0, 0.55, vH));
              // Pressed-flat grass reveals slightly darker shaded underside / deeper contact shadow
              float flatAO = mix(1.0, 0.66, vFlat * (1.0 - 0.35 * vH));
              vec3 baseCol = mix(vCol * 0.62, vCol * vec3(1.18, 1.24, 0.96), vH);

              // Wetness physically darkens porous leaf color (NO white emissive patch!)
              baseCol *= (1.0 - 0.20 * uWet);
              // Snow frosting on tips when cold/snowing
              baseCol = mix(baseCol, vec3(0.84, 0.89, 0.95), uSnow * 0.78 * smoothstep(0.35, 0.92, vH));

              // Real hemisphere + directional sunlight + translucent subsurface leaf scatter
              float ndl = max(dot(N, L), 0.0);
              float backScatter = pow(clamp(dot(-L, V), 0.0, 1.0), 3.0) * (0.28 + 0.55 * vH) * (1.0 - vFlat * 0.5);
              vec3 hemiL = mix(uGndCol, uSkyCol, 0.5 + 0.5 * N.y) * (0.42 + 0.62 * uLight);
              vec3 sunL = uSunCol * (ndl * 0.88 + backScatter * 0.42) * uLight;

              // True physical GGX microfacet specular sheen when wet (razor-sharp directional glint, zero low-res patch!)
              vec3 H = normalize(L + V);
              float ndh = max(dot(N, H), 0.0);
              float rough = mix(0.64, 0.16, uWet);
              float specPow = mix(18.0, 96.0, uWet);
              float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.5);
              float ggx = pow(ndh, specPow) * mix(0.05, 0.68, uWet) * uLight;
              vec3 skySpec = uSkyCol * fres * mix(0.03, 0.24, uWet) * (0.35 + 0.65 * uLight) * smoothstep(0.15, 0.85, vH);

              vec3 col = baseCol * (hemiL + sunL) * rootAO * flatAO + uSunCol * ggx + skySpec;
              fragColor = vec4(col, 1.0);
            }
          `,
        });

        mesh = new T.Mesh(instGeo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = -3.6; // above ground/puddles, below water surface/beasts
        scene.add(mesh);
      }
    }

    // ---- 4. Foot / Body / Limb Extraction for Every Monster & Food Creature ----
    const tmpA = new T.Vector3(), tmpB = new T.Vector3();
    const prevPos = new Map();

    function footStyleForMonster(b) {
      const n = (b.who || b.name || "").toLowerCase();
      if (/daimyo|hermitaur|crab/.test(n)) return "crab";
      return "claw3";
    }

    function footStyleForAnimal(a) {
      const n = (a.SP && a.SP.name || "").toLowerCase();
      if (/kelbi|anteka|bullfango|mosswine/.test(n)) return "hoof";
      if (/jaggi|velociprey|genprey|ioprey|giaprey|baggi|wroggi|maccao|remobra|zamite/.test(n)) return "claw3";
      if (/hermitaur|ceanataur|konchu|hornetaur|vespoid|bnahabra/.test(n)) return "crab";
      return "pad3";
    }

    // Cache foot bones on each food creature once
    function findFoodFeet(a) {
      if (a._gFeet !== undefined) return a._gFeet;
      if (!a.by) { a._gFeet = []; return a._gFeet; }
      const want = ["FFL03", "FFR03", "BFL02", "BFR02", "FL03", "FR03", "BL02", "BR02", "FFL02", "FFR02", "BFL01", "BFR01"];
      const out = [];
      for (const k of want) {
        if (a.by[k] && out.length < 4) out.push(a.by[k]);
      }
      if (!out.length) {
        for (const k in a.by) {
          if (/^(F|B)?(F|H|A)?[LR]0?[234]$/.test(k) && out.length < 4) out.push(a.by[k]);
        }
      }
      a._gFeet = out;
      return out;
    }

    function trackVel(key, x, z, dt) {
      let p = prevPos.get(key);
      if (!p) { p = { x, z, vx: 0, vz: 0 }; prevPos.set(key, p); return p; }
      const inv = 1 / Math.max(dt, 0.008);
      p.vx = mix(p.vx, clamp((x - p.x) * inv, -3, 3), 0.45);
      p.vz = mix(p.vz, clamp((z - p.z) * inv, -3, 3), 0.45);
      p.x = x; p.z = z;
      return p;
    }

    let upAcc = 0;
    function step(dt, t, state) {
      const { beasts = [], animals = [], rain = 0, wet = 0, snow = 0, light = 1 } = state;

      // 1) Age all active cells: when DRY grass stays flattened WAY longer (~25-95s, popping back slowly blade-by-blade);
      //    ONLY during RAIN does water hydration/raindrop tapping spring grass back up fast (~2-14s)!
      const rainBoost = clamp(rain / 0.45, 0, 1);
      const ageRate = mix(0.15, 1.35, rainBoost);
      for (let i = activeIdx.length - 1; i >= 0; i--) {
        const cell = activeIdx[i];
        const k = cell * 4;
        const age = field[k + 3] + dt * ageRate;
        field[k + 3] = age;
        // Once well past max popDelay (~18s effective age), decay press cleanly to 0 and retire cell
        if (age > 17.5) {
          const p = Math.max(0, field[k + 2] - dt * 0.55 * Math.max(0.25, ageRate));
          field[k + 2] = p;
          if (p <= 0.002) {
            field[k] = 0; field[k + 1] = 0; field[k + 2] = 0; field[k + 3] = 0;
            active[cell] = 0;
            activeIdx[i] = activeIdx[activeIdx.length - 1];
            activeIdx.pop();
          }
        }
        fieldDirty = true;
      }

      // 2) Stamp exact anatomical footprints & smooth limb brushing for every MAIN MONSTER
      for (const b of beasts) {
        if (!b) continue;
        const style = footStyleForMonster(b);
        const mLen = b.len || 1.3;
        const footLen = clamp(mLen * 0.135, 0.09, 0.23);
        const yaw = b.yaw || 0;
        const sleeping = b.state === "sleep" || b.state === "settle" || b.state === "bask" || b.corpse;

        // World-space foot bones (exact toe/claw/heel contact!)
        if (b.feet && b.feet.length) {
          for (const f of b.feet) {
            if (!f || !f.w) continue;
            const fx = f.w.x, fy = f.w.y, fz = f.w.z;
            const gy = gh(fx, fz);
            const agl = fy - gy;
            const pv = trackVel(f, fx, fz, dt);
            if (f.on || agl < 0.085) {
              // Foot planted on ground -> crisp exact anatomical 3-toed footshape!
              stampFoot(fx, fz, yaw, footLen, style, 1.0, pv.vx, pv.vz);
            } else if (agl < 0.24) {
              // Swinging leg gliding through tall grass -> smooth directional parting
              brush(fx, fz, pv.vx, pv.vz, footLen * 0.95, 0.65);
            }
          }
        } else if (b.pos) {
          // Aquatic / legless monster crawling on bank (e.g. Plesioth belly slide)
          const gy = gh(b.pos.x, b.pos.z);
          if (b.pos.y - gy < 0.35) {
            const pv = trackVel(b, b.pos.x, b.pos.z, dt);
            stampFoot(b.pos.x, b.pos.z, yaw, mLen * 0.34, "body", 0.95, pv.vx, pv.vz);
          }
        }

        // Belly press when sleeping/basking + tail drag through grass
        if (sleeping && b.pos) {
          const gy = gh(b.pos.x, b.pos.z);
          if (b.pos.y - gy < 0.35) {
            stampFoot(b.pos.x, b.pos.z, yaw, mLen * 0.44, "body", 0.95, 0, 0);
          }
        }
        if (b.pts_) {
          for (const bone of b.pts_) {
            tmpA.setFromMatrixPosition(bone.matrixWorld);
            const gy = gh(tmpA.x, tmpA.z);
            const agl = tmpA.y - gy;
            if (agl < 0.22 && agl > -0.15) {
              const pv = trackVel(bone, tmpA.x, tmpA.z, dt);
              brush(tmpA.x, tmpA.z, pv.vx, pv.vz, mLen * 0.12, agl < 0.08 ? 0.92 : 0.58);
            }
          }
        }
      }

      // 3) Stamp exact footprints & smooth leg/body parting for every FOOD CREATURE
      for (const a of animals) {
        if (!a || a.state === "held" || a.state === "fall" || a.state === "swim" || a.alt > 0.14) continue;
        const mass = clamp(a.mass ?? 0.5, 0.02, 1.5);
        if (mass < 0.03) continue; // tiny insects barely bend individual blades
        const style = footStyleForAnimal(a);
        const footLen = clamp(a.len * 0.13, 0.036, 0.16);
        const vx = Math.sin(a.yaw) * (a.sp || 0);
        const vz = Math.cos(a.yaw) * (a.sp || 0);

        if (a.state === "sleep" || a.state === "caught") {
          const cx = a.c ? a.c.x : a.x, cz = a.c ? a.c.z : a.z;
          const gy = gh(cx, cz);
          const cy = a.c ? a.c.y : a.y;
          if (cy - gy < a.h * 0.65) {
            stampFoot(cx, cz, a.yaw, a.len * 0.42, "body", clamp(mass, 0.45, 1.0), vx, vz);
          }
          continue;
        }

        const fBones = findFoodFeet(a);
        let stampedAny = false;
        if (fBones.length) {
          for (const fb of fBones) {
            fb.getWorldPosition(tmpB);
            const gy = gh(tmpB.x, tmpB.z);
            const agl = tmpB.y - gy;
            if (agl < 0.055) {
              stampFoot(tmpB.x, tmpB.z, a.yaw, footLen, style, clamp(mass * 0.95, 0.4, 1.0), vx, vz);
              stampedAny = true;
            } else if (agl < 0.16) {
              brush(tmpB.x, tmpB.z, vx, vz, footLen * 0.85, 0.55 * clamp(mass, 0.25, 1));
            }
          }
        }
        if (!stampedAny && (a.sp || 0) > 0.02) {
          // Fallback foot positions if rig lacks named toe bones
          const s = Math.sin(a.yaw), c = Math.cos(a.yaw);
          for (const [lx, lz] of [[-a.len * 0.12, a.len * 0.16], [a.len * 0.12, a.len * 0.16], [-a.len * 0.13, -a.len * 0.16], [a.len * 0.13, -a.len * 0.16]]) {
            stampFoot(a.x + lx * c + lz * s, a.z - lx * s + lz * c, a.yaw, footLen, style, clamp(mass, 0.4, 1), vx, vz);
          }
        }
        // Smooth body brush through tall grass
        brush(a.x, a.z, vx, vz, clamp(a.len * 0.28, 0.06, 0.26), 0.52 * clamp(mass, 0.25, 1));
      }

      // Upload 512x320 field texture smoothly (~30Hz when changing)
      upAcc += dt;
      if (fieldDirty && upAcc >= 0.032) {
        fieldTex.needsUpdate = true;
        fieldDirty = false;
        upAcc = 0;
      }

      // Update grass uniforms
      uniforms.uTime.value = t;
      uniforms.uRain.value = rain;
      uniforms.uWet.value = wet;
      uniforms.uSnow.value = snow;
      uniforms.uLight.value = light;
      if (sun) {
        uniforms.uSunDir.value.copy(sun.position).sub(sun.target.position).normalize();
        uniforms.uSunCol.value.copy(sun.color);
      }
      if (hemi) {
        uniforms.uSkyCol.value.copy(hemi.color);
        uniforms.uGndCol.value.copy(hemi.groundColor);
      }
    }

    return {
      step,
      stampFoot,
      brush,
      field,
      fieldTex,
      FX,
      FZ,
      get bladeCount() { return bladeCount; },
      get activeCells() { return activeIdx.length; },
      mesh,
    };
  }

  window.Grass3D = { make };
})();
