/* Real 3D Carved Terrain Micro-Basins, Gravity Shallow-Water Hydraulic Runoff,
   High-Poly 3D Deformable Ground (384x230 = 176,640 tris, 1024x614 = 4.8mm float32 field),
   Identifiable Species-Specific 3D Monster & Food Footprints, and Ultra-Fine 3D Sand/Dust/Mud.
   - Real carved 3D terrain depressions (subtle when dry, biome-calibrated so Desert only pools in low oasis/wadi hollows!)
   - Real gravity hydraulic pipe-flow runoff (g = 9.81): rain flows downhill along terrain slopes, fills carved basins from bottom up,
     spills over lips in downpour, and drains directly into the main pool!
   - Rendered with the EXACT same real 3D Water3D optics (Schlick Fresnel, room/sky reflections, screen-space refraction,
     Beer-Lambert depth absorption, flow-advected micro-wavelets & exact per-raindrop optical capillary ripples) — ZERO overlay filters!
   - Identifiable anatomical 3D footprints per species (Glavenus, Lagiacrus, Mizutsune, Nargacuga, Blangonga, Brachydios,
     Daimyo, Plesioth + Raptor/Giant/Hoof/Primate/Amphibian/Bird/Crab food species) in snow, wet sand, mud & muddy rocks!
   - ZERO fake 2D puddle discs, ZERO low-poly Roblox pebbles, ZERO chunky snow pellets! */
(() => {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  // Exact matching water palettes from water3d.js so carved basin pools look 100% like miniature versions of the big pool!
  const WATER_PAL = {
    field:      { shallow: [0.22, 0.66, 0.68], deep: [0.03, 0.18, 0.22] },
    paludarium: { shallow: [0.26, 0.64, 0.60], deep: [0.04, 0.20, 0.22] },
    island:     { shallow: [0.24, 0.78, 0.84], deep: [0.03, 0.26, 0.36] },
    desert:     { shallow: [0.32, 0.62, 0.52], deep: [0.07, 0.22, 0.20] },
    jungle:     { shallow: [0.20, 0.52, 0.40], deep: [0.04, 0.16, 0.13] },
    jurassic:   { shallow: [0.28, 0.44, 0.30], deep: [0.07, 0.14, 0.10] },
    peaks:      { shallow: [0.26, 0.68, 0.68], deep: [0.05, 0.22, 0.26] },
    tundra:     { shallow: [0.22, 0.44, 0.54], deep: [0.04, 0.12, 0.19] },
    volcano:    { shallow: [0.22, 0.34, 0.36], deep: [0.05, 0.10, 0.12] },
  };

  function make(T, o) {
    const { scene, gh, WS, WX, pool, solid, kind, sun, hemi, dustColor, W3D, DR, sip, bgImage, bgM } = o;

    // Sample tank photograph once for sand vs mossy soil vs hard rock classification
    let bgPix = null, bgW = 0, bgH = 0;
    if (bgImage && bgImage.width && bgImage.height) {
      try {
        const cv = document.createElement("canvas");
        bgW = 256; bgH = Math.round(256 * bgImage.height / bgImage.width);
        cv.width = bgW; cv.height = bgH;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bgImage, 0, 0, bgW, bgH);
        bgPix = ctx.getImageData(0, 0, bgW, bgH).data;
      } catch (e) { bgPix = null; }
    }

    function sampleRGB(x, y, z) {
      if (!bgPix) return [0.35, 0.32, 0.24];
      const d = 7.6 - z;
      if (d < 4.0) return [0.35, 0.32, 0.24];
      const u = clamp(x / (5.0 * d / 7.6) + 0.5, 0.002, 0.998);
      const v = clamp((y - 2.0) / (4.0 * d / 7.6) + 0.5, 0.002, 0.998);
      const px = Math.min(bgW - 1, Math.max(0, Math.floor(u * bgW)));
      const py = Math.min(bgH - 1, Math.max(0, Math.floor((1.0 - v) * bgH)));
      const k = (py * bgW + px) * 4;
      return [bgPix[k] / 255, bgPix[k + 1] / 255, bgPix[k + 2] / 255];
    }

    // ---- 1. Material Classification Grid (256x160) ----
    // matKind: 0 = soil/dirt, 1 = sand (desert/beach), 2 = hard rock/wood, 3 = snow-prone
    const MCX = 256, MCZ = 160;
    const matKind = new Uint8Array(MCX * MCZ);
    const solidMask = new Uint8Array(MCX * MCZ);
    if (solid && solid.length) {
      for (let i = 0; i < solid.length; i += 3) {
        const sx = solid[i] * 0.08, sy = solid[i + 2] * 0.08, sz = -solid[i + 1] * 0.08;
        const gy = gh(sx, sz);
        if (sy - gy > 0.38 || sy - gy < -0.15) continue;
        const cx = Math.floor((sx + 2.5) / 5.0 * MCX);
        const cz = Math.floor(-sz / 3.0 * MCZ);
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const ix = cx + dx, iz = cz + dz;
          if (ix >= 0 && ix < MCX && iz >= 0 && iz < MCZ) solidMask[iz * MCX + ix] = 1;
        }
      }
    }

    for (let j = 0; j < MCZ; j++) {
      const wz = -((j + 0.5) / MCZ) * 3.0;
      for (let i = 0; i < MCX; i++) {
        const wx = ((i + 0.5) / MCX) * 5.0 - 2.5;
        const k = j * MCX + i;
        const gy = gh(wx, wz);
        if (solidMask[k] || kind === "volcano") { matKind[k] = 2; continue; }
        if (kind === "desert") { matKind[k] = 1; continue; }
        if (kind === "tundra") { matKind[k] = 3; continue; }
        if (kind === "island" || kind === "paludarium") {
          const rgb = sampleRGB(wx, gy, wz);
          const luma = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
          const green = rgb[1] - Math.max(rgb[0] * 0.9, rgb[2]);
          const nearBeach = WS && gy < WS + (kind === "island" ? 0.42 : 0.24);
          matKind[k] = (nearBeach || (luma > 0.46 && green < 0.035)) ? 1 : 0;
          continue;
        }
        matKind[k] = 0;
      }
    }

    function materialAt(x, z) {
      const ix = clamp(Math.floor((x + 2.5) / 5.0 * MCX), 0, MCX - 1);
      const iz = clamp(Math.floor(-z / 3.0 * MCZ), 0, MCZ - 1);
      return matKind[iz * MCX + ix];
    }

    function isSolidAt(x, z) {
      const ix = clamp(Math.floor((x + 2.5) / 5.0 * MCX), 0, MCX - 1);
      const iz = clamp(Math.floor(-z / 3.0 * MCZ), 0, MCZ - 1);
      return solidMask[iz * MCX + ix] !== 0;
    }

    // ---- 2. Real Carved 3D Terrain Micro-Basins + Gravity Hydraulic Shallow-Water Runoff (128x80) ----
    const HX = 128, HZ = 80, HN = HX * HZ;
    const cellDX = 5.0 / (HX - 1), cellDZ = 3.0 / (HZ - 1);
    const cellArea = cellDX * cellDZ;

    const baseH   = new Float32Array(HN);
    const basinD  = new Float32Array(HN); // <= 0 carved depression offset (meters)
    const carvedH = new Float32Array(HN); // baseH + basinD
    const inPoolM = new Uint8Array(HN);   // 1 = inside main big pool

    let minDryH = 99, maxDryH = -99;
    for (let j = 0; j < HZ; j++) {
      const wz = -(j / (HZ - 1)) * 3.0;
      for (let i = 0; i < HX; i++) {
        const wx = -2.5 + (i / (HX - 1)) * 5.0;
        const k = j * HX + i;
        const h = gh(wx, wz);
        baseH[k] = h;
        const sub = WS && wx > WX[0] - 0.04 && wx < WX[1] + 0.04 && (!pool || -wz < pool[3] + 0.04) && h < WS + 0.015;
        inPoolM[k] = sub ? 1 : 0;
        if (!sub && !isSolidAt(wx, wz)) {
          if (h < minDryH) minDryH = h;
          if (h > maxDryH) maxDryH = h;
        }
      }
    }

    // Find biome-calibrated natural low-slope micro-basin locations & carve subtle 3D bowls directly into the terrain!
    const basinList = [];
    const maxBasins = kind === "desert" ? 3 : (kind === "volcano" || kind === "tundra") ? 4 : 7;
    const maxSlope  = kind === "desert" ? 0.145 : kind === "volcano" ? 0.21 : 0.26;
    const desertCeiling = minDryH + Math.max(0.24, (maxDryH - minDryH) * 0.36);

    const cands = [];
    for (let j = 7; j <= HZ - 8; j += 3) {
      const wz = -(j / (HZ - 1)) * 3.0;
      for (let i = 8; i <= HX - 9; i += 3) {
        const wx = -2.5 + (i / (HX - 1)) * 5.0;
        const k = j * HX + i;
        if (inPoolM[k] || isSolidAt(wx, wz)) continue;
        const hc = baseH[k];
        if (WS && wx > WX[0] - 0.12 && wx < WX[1] + 0.12 && (!pool || -wz < pool[3] + 0.12) && hc < WS + 0.095) continue;
        if (kind === "desert" && hc > desertCeiling) continue; // Desert ONLY forms pools in real low wadi/oasis floor!
        // Measure local slope and surrounding rock clearance
        const slX = (gh(wx + 0.14, wz) - gh(wx - 0.14, wz)) / 0.28;
        const slZ = (gh(wx, wz + 0.14) - gh(wx, wz - 0.14)) / 0.28;
        const sl = Math.hypot(slX, slZ);
        if (sl > maxSlope) continue;
        // Reject if any solid rock is within 0.22m
        let nearRock = false;
        for (const [ox, oz] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
          if (isSolidAt(wx + ox, wz + oz)) { nearRock = true; break; }
        }
        if (nearRock) continue;
        // Favor naturally concave or flat low spots
        const rimAvg = (gh(wx + 0.22, wz) + gh(wx - 0.22, wz) + gh(wx, wz + 0.22) + gh(wx, wz - 0.22)) * 0.25;
        const concavity = rimAvg - hc;
        const lowBias = (maxDryH - hc) / Math.max(0.2, maxDryH - minDryH);
        const frontVis = wz > -2.35 && wz < -0.24 ? 0.55 : 0.0;
        const score = concavity * 18.0 + (maxSlope - sl) * 4.5 + lowBias * (kind === "desert" ? 2.4 : 0.9) + frontVis;
        cands.push({ x: wx, z: wz, y: hc, score });
      }
    }
    cands.sort((a, b) => b.score - a.score);

    for (const c of cands) {
      if (basinList.length >= maxBasins) break;
      if (basinList.some(b => Math.hypot(b.x - c.x, b.z - c.z) < 0.62)) continue;
      const idx = basinList.length;
      const rx = (kind === "desert" ? 0.26 : 0.22) + hash(idx * 17.3 + 1.1) * 0.20;
      const rz = rx * (0.64 + hash(idx * 23.7 + 2.3) * 0.30);
      const ang = hash(idx * 31.1 + 3.7) * Math.PI;
      // Subtle shallow depth: 1.8cm .. 3.4cm (barely noticeable to the untrained eye when dry, fills naturally with real 3D water in rain!)
      const depth = 0.018 + hash(idx * 41.9 + 5.1) * 0.016;
      // Second organic offset lobe so basins look like natural earth hollows, NEVER perfect geometric ovals!
      const lx2 = (hash(idx * 53.3) - 0.5) * rx * 0.65;
      const lz2 = (hash(idx * 61.7) - 0.5) * rz * 0.65;
      basinList.push({ x: c.x, z: c.z, y: c.y, rx, rz, ang, ca: Math.cos(ang), sa: Math.sin(ang), depth, lx2, lz2 });
    }

    // Carve the basins smoothly into basinD[] and carvedH[]
    for (let j = 0; j < HZ; j++) {
      const wz = -(j / (HZ - 1)) * 3.0;
      for (let i = 0; i < HX; i++) {
        const wx = -2.5 + (i / (HX - 1)) * 5.0;
        const k = j * HX + i;
        let carve = 0;
        if (!inPoolM[k] && !isSolidAt(wx, wz)) {
          for (let bi = 0; bi < basinList.length; bi++) {
            const b = basinList[bi];
            const dx = wx - b.x, dz = wz - b.z;
            const u1 = (dx * b.ca + dz * b.sa) / b.rx;
            const v1 = (-dx * b.sa + dz * b.ca) / b.rz;
            const r1 = Math.hypot(u1, v1);
            const u2 = ((dx - b.lx2) * b.ca + (dz - b.lz2) * b.sa) / (b.rx * 0.72);
            const v2 = (-(dx - b.lx2) * b.sa + (dz - b.lz2) * b.ca) / (b.rz * 0.72);
            const r2 = Math.hypot(u2, v2);
            const r = Math.min(r1, r2 * 1.06);
            if (r < 1.0) {
              // Smooth cosine bowl with gentle flat bottom and organic perimeter warp
              const w = 0.5 + 0.5 * Math.cos(r * Math.PI);
              const bowl = Math.pow(w, 1.35) * b.depth;
              if (bowl > carve) carve = bowl;
            }
          }
        }
        basinD[k] = -carve;
        carvedH[k] = baseH[k] - carve;
      }
    }

    function sampleBasinOffset(x, z) {
      const fx = clamp((x + 2.5) / 5.0 * (HX - 1), 0, HX - 1.001);
      const fz = clamp(-z / 3.0 * (HZ - 1), 0, HZ - 1.001);
      const i = fx | 0, j = fz | 0;
      const u = fx - i, v = fz - j;
      const k = j * HX + i;
      return mix(mix(basinD[k], basinD[k + 1], u), mix(basinD[k + HX], basinD[k + HX + 1], u), v);
    }

    function ghCarved(x, z) {
      return gh(x, z) + sampleBasinOffset(x, z);
    }

    // Hydraulic pipe-flow state arrays (real gravity g = 9.81 shallow-water drainage!)
    const wH = new Float32Array(HN); // water column depth in meters above carvedH
    const fL = new Float32Array(HN), fR = new Float32Array(HN), fT = new Float32Array(HN), fB = new Float32Array(HN);
    const vX = new Float32Array(HN), vZ = new Float32Array(HN);
    const hydroRGBA = new Float32Array(HN * 4); // R=wH, G=vX, B=vZ, A=carvedH
    const hydroTex = new T.DataTexture(hydroRGBA, HX, HZ, T.RGBAFormat, T.FloatType);
    hydroTex.minFilter = T.LinearFilter;
    hydroTex.magFilter = T.LinearFilter;
    hydroTex.wrapS = T.ClampToEdgeWrapping;
    hydroTex.wrapT = T.ClampToEdgeWrapping;
    hydroTex.needsUpdate = true;

    let hydroMaxW = 0, drainedVolume = 0, drainRippleAcc = 0, hydroAcc = 0;

    function waterDepthAt(x, z) {
      const fx = clamp((x + 2.5) / 5.0 * (HX - 1), 0, HX - 1.001);
      const fz = clamp(-z / 3.0 * (HZ - 1), 0, HZ - 1.001);
      const i = fx | 0, j = fz | 0;
      const u = fx - i, v = fz - j;
      const k = j * HX + i;
      return mix(mix(wH[k], wH[k + 1], u), mix(wH[k + HX], wH[k + HX + 1], u), v);
    }

    function stepHydrology(dt, rain, snow, lvl, roof, curTime) {
      // Skip expensive pipe integration when completely dry and not raining
      if (rain < 0.02 && hydroMaxW < 0.00015) return;
      const downpourK = clamp((rain - 0.50) / 0.40, 0, 1);
      const isDesert = kind === "desert";
      // Rain supply (m/s): gentle rain fills shallow basins in ~12-18s; downpour fills deeper & drives downhill runoff streams!
      const rainSupply = (rain > 0.02 && snow < 0.28)
        ? (0.00065 + rain * 0.0024 + downpourK * 0.0042) * (isDesert ? 0.72 : 1.0)
        : 0.0;
      // Soil infiltration & evaporation (porous desert sand drains slopes fast while oasis hollows hold water!)
      const baseEvap = rain > 0.02 ? 0.00012 : (isDesert ? 0.00095 : 0.00048);
      const slopeInfil = isDesert ? 0.0016 : 0.00032;

      const subSteps = 2;
      const hdt = Math.min(dt, 0.045) / subSteps;
      const K_PIPE = (cellArea * 9.81) / Math.max(cellDX, cellDZ) * 0.095; // gravity-driven pipe conductance (CFL-stable!)
      const DAMP = Math.exp(-3.4 * hdt);
      const wlNow = WS ? WS + lvl : -9;

      let maxW = 0;
      for (let s = 0; s < subSteps; s++) {
        // 1. Add rainfall & soil infiltration
        for (let j = 0; j < HZ; j++) {
          const wz = -(j / (HZ - 1)) * 3.0;
          for (let i = 0; i < HX; i++) {
            const k = j * HX + i;
            if (inPoolM[k]) { wH[k] = 0; continue; }
            const wx = -2.5 + (i / (HX - 1)) * 5.0;
            if (WS && wx > WX[0] - 0.02 && wx < WX[1] + 0.02 && (!pool || -wz < pool[3] + 0.02) && carvedH[k] < wlNow + 0.006) {
              wH[k] = 0;
              continue;
            }
            let w = wH[k];
            if (rainSupply > 0) {
              const sheltered = roof && roof.get(Math.round(wx / 0.08) + "," + Math.round(-wz / 0.08)) > baseH[k] + 0.15;
              if (!sheltered) w += rainSupply * hdt;
            }
            // Infiltration: fast on dry desert slopes (so dunes stay clean!), slow inside carved hollows
            const inBasin = basinD[k] < -0.0025;
            // Outside carved basins: terrain drains & absorbs faster so ONLY the carved hollows pool deep water,
            // while surrounding slopes stay crisp wet earth with thin glistening gravity runoff trickles toward the basins & main pool!
            const loss = (baseEvap + (inBasin ? 0.0 : (isDesert ? 0.0024 : 0.0011))) * hdt;
            w = Math.max(0, w - loss);
            // Cap non-basin sheet flow cleanly to 2.2mm so flat aprons never turn into a giant flooded swamp, while carved basins hold up to 3.8cm!
            const capH = inBasin ? Math.min(0.042, -basinD[k] + 0.007) : 0.0022;
            wH[k] = Math.min(w, capH);
          }
        }

        // 2. Gravity pipe outflow acceleration along ∇(carvedH + wH)
        for (let j = 0; j < HZ; j++) {
          for (let i = 0; i < HX; i++) {
            const k = j * HX + i;
            const w = wH[k];
            if (w < 1e-6 || inPoolM[k]) {
              fL[k] = fR[k] = fT[k] = fB[k] = 0;
              continue;
            }
            const Hc = carvedH[k] + w;
            let fl = i > 0      ? Math.max(0, fL[k] * DAMP + hdt * K_PIPE * (Hc - (carvedH[k - 1] + wH[k - 1]))) : 0;
            let fr = i < HX - 1 ? Math.max(0, fR[k] * DAMP + hdt * K_PIPE * (Hc - (carvedH[k + 1] + wH[k + 1]))) : 0;
            let ft = j > 0      ? Math.max(0, fT[k] * DAMP + hdt * K_PIPE * (Hc - (carvedH[k - HX] + wH[k - HX]))) : 0;
            let fb = j < HZ - 1 ? Math.max(0, fB[k] * DAMP + hdt * K_PIPE * (Hc - (carvedH[k + HX] + wH[k + HX]))) : 0;
            const sumOut = fl + fr + ft + fb;
            if (sumOut > 1e-9) {
              const scale = Math.min(1.0, (w * cellArea) / (sumOut * hdt));
              fl *= scale; fr *= scale; ft *= scale; fb *= scale;
            }
            fL[k] = fl; fR[k] = fr; fT[k] = ft; fB[k] = fb;
          }
        }

        // 3. Volume conservation update + drainage into the big pool!
        for (let j = 0; j < HZ; j++) {
          for (let i = 0; i < HX; i++) {
            const k = j * HX + i;
            const inL = i > 0      ? fR[k - 1]  : 0;
            const inR = i < HX - 1 ? fL[k + 1]  : 0;
            const inT = j > 0      ? fB[k - HX] : 0;
            const inB = j < HZ - 1 ? fT[k + HX] : 0;
            const outSum = fL[k] + fR[k] + fT[k] + fB[k];
            const inSum = inL + inR + inT + inB;
            if (inPoolM[k]) {
              if (inSum > 1e-7) {
                drainedVolume += inSum * hdt;
                drainRippleAcc += inSum * hdt;
                if (drainRippleAcc > 0.00028 && W3D && W3D.rainRipple) {
                  drainRippleAcc = 0;
                  const wx = -2.5 + (i / (HX - 1)) * 5.0;
                  const wz = -(j / (HZ - 1)) * 3.0;
                  W3D.rainRipple(wx, wz, 0.45, curTime);
                }
              }
              wH[k] = 0;
              vX[k] = vZ[k] = 0;
              continue;
            }
            const nw = clamp(wH[k] + (inSum - outSum) * hdt / cellArea, 0, basinD[k] < -0.0025 ? Math.min(0.042, -basinD[k] + 0.007) : 0.0028);
            wH[k] = nw;
            if (nw > maxW) maxW = nw;
            const avgD = Math.max(0.0025, nw);
            vX[k] = clamp(((inL - fL[k]) + (fR[k] - inR)) * 0.5 / (cellDZ * avgD), -0.65, 0.65);
            vZ[k] = clamp(((inT - fT[k]) + (fB[k] - inB)) * 0.5 / (cellDX * avgD), -0.65, 0.65);
          }
        }
      }
      hydroMaxW = maxW;

      // Pack RGBA32F texture for the real 3D basin/runoff water surface mesh
      for (let k = 0; k < HN; k++) {
        const o4 = k * 4;
        hydroRGBA[o4]     = wH[k];
        hydroRGBA[o4 + 1] = vX[k];
        hydroRGBA[o4 + 2] = vZ[k];
        hydroRGBA[o4 + 3] = carvedH[k];
      }
      hydroTex.needsUpdate = true;
    }

    // ---- 3. Real 3D Basin & Gravity-Runoff Water Surface Mesh (EXACT Water3D Optics — ZERO Overlay Filter!) ----
    const MAX_RIP = 32;
    const ripBuf = Array.from({ length: MAX_RIP }, () => new T.Vector4(99, 99, -99, 0));
    let ripCur = 0, ripCount = 0;

    const wPal = WATER_PAL[kind] || WATER_PAL.field;
    const dummyBg = new T.DataTexture(new Uint8Array([90, 82, 65, 255]), 1, 1);
    dummyBg.needsUpdate = true;
    const dummyZ = new T.DataTexture(new Uint8Array([255, 255, 0, 255]), 1, 1);
    dummyZ.needsUpdate = true;

    const hydroUniforms = {
      uHydro:  { value: hydroTex },
      uBgC:    bgM ? bgM.uniforms.c  : { value: dummyBg },
      uBgC2:   bgM ? bgM.uniforms.c2 : { value: dummyBg },
      uBgM:    bgM ? bgM.uniforms.m  : { value: 0 },
      uZTex:   bgM ? bgM.uniforms.z  : { value: dummyZ },
      uRain:   { value: 0 },
      uTime:   { value: 0 },
      uLight:  { value: 1 },
      uSnow:   { value: 0 },
      uWS:     { value: WS || -9 },
      uLvl:    { value: 0 },
      uWX:     { value: new T.Vector2(WX[0], WX[1]) },
      uPZ:     { value: pool ? -pool[3] : -3.0 },
      uRip:    { value: ripBuf },
      uTexel:  { value: new T.Vector2(1 / HX, 1 / HZ) },
      uSunDir: { value: new T.Vector3(-0.35, 0.85, 0.38).normalize() },
      uSunCol: { value: new T.Color(sun ? sun.color : 0xfff1dc) },
      uSkyCol: { value: new T.Color(hemi ? hemi.color : 0xdfeee6) },
      uGndCol: { value: new T.Color(hemi ? hemi.groundColor : 0x5a5a34) },
      uShallow:{ value: new T.Color(...wPal.shallow) },
      uDeep:   { value: new T.Color(...wPal.deep) },
    };

    const hGeo = new T.BufferGeometry();
    const hPos = new Float32Array(HN * 3), hUv = new Float32Array(HN * 2);
    const hIdx = new Uint32Array((HX - 1) * (HZ - 1) * 6);
    for (let j = 0; j < HZ; j++) {
      const z = -3.0 * j / (HZ - 1), v = j / (HZ - 1);
      for (let i = 0; i < HX; i++) {
        const x = -2.5 + 5.0 * i / (HX - 1), u = i / (HX - 1), k = j * HX + i;
        hPos[k * 3] = x; hPos[k * 3 + 1] = carvedH[k]; hPos[k * 3 + 2] = z;
        hUv[k * 2] = u; hUv[k * 2 + 1] = v;
      }
    }
    let hp = 0;
    for (let j = 0; j < HZ - 1; j++) {
      for (let i = 0; i < HX - 1; i++) {
        const a = j * HX + i, b = a + 1, c = a + HX, d = c + 1;
        hIdx[hp++] = a; hIdx[hp++] = c; hIdx[hp++] = b;
        hIdx[hp++] = b; hIdx[hp++] = c; hIdx[hp++] = d;
      }
    }
    hGeo.setAttribute("position", new T.BufferAttribute(hPos, 3));
    hGeo.setAttribute("uv", new T.BufferAttribute(hUv, 2));
    hGeo.setIndex(new T.BufferAttribute(hIdx, 1));

    const hydroMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: T.DoubleSide,
      uniforms: hydroUniforms,
      vertexShader: /* glsl */`
        precision highp float;
        uniform sampler2D uHydro;
        out vec3 vW;
        out vec2 vUv;
        out vec4 vH;
        void main() {
          vUv = uv;
          vec4 h = texture(uHydro, uv);
          vH = h;
          // Real 3D water surface elevation = carved bed elevation + real simulated water column depth!
          vec3 p = vec3(position.x, h.a + h.r + 0.0022, position.z);
          vW = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D uHydro, uBgC, uBgC2, uZTex;
        uniform float uBgM, uRain, uTime, uLight, uSnow, uWS, uLvl, uPZ;
        uniform vec2 uWX, uTexel;
        uniform vec4 uRip[${MAX_RIP}];
        uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uShallow, uDeep;
        in vec3 vW;
        in vec2 vUv;
        in vec4 vH;
        out vec4 fragColor;

        float depBg(vec2 p) {
          vec3 q = texture(uZTex, clamp(p, vec2(0.001), vec2(0.999))).rgb;
          return 7.0 + 20.0 * (q.r * 65280.0 + q.g * 255.0) / 65535.0;
        }

        // Exact same room/window/sky reflection model as water3d.js!
        vec3 envReflect(vec3 R) {
          float up = clamp(R.y, 0.0, 1.0);
          vec3 wall = mix(uGndCol * 0.65 + vec3(0.16, 0.15, 0.13), uSkyCol * 0.88, smoothstep(0.02, 0.58, up));
          float wx = R.x / max(0.28, abs(R.z) + 0.15);
          float win1 = smoothstep(0.58, 0.42, abs(wx + 0.85));
          float win2 = smoothstep(0.32, 0.18, abs(wx));
          float win3 = smoothstep(0.58, 0.42, abs(wx - 0.85));
          float win = max(max(win1, win2), win3) * smoothstep(-0.08, 0.14, R.y) * smoothstep(0.75, 0.25, R.y);
          vec3 sky = mix(uSkyCol * 1.18, uSunCol * 1.22, smoothstep(0.0, 0.45, max(0.0, dot(R, uSunDir))));
          vec3 col = mix(wall, sky, win * 0.82);
          float lamp = pow(max(0.0, dot(R, normalize(vec3(-0.15, 0.96, 0.18)))), 28.0);
          col += uSunCol * lamp * 0.55;
          return col * (0.28 + 0.78 * uLight);
        }

        // High-frequency capillary wavelets advected downhill by real gravity runoff velocity (vX, vZ)!
        vec2 microGrad(vec2 p, vec2 vel, float t) {
          vec2 fp = p - vel * t * 0.85;
          vec2 g = vec2(0.0);
          g += vec2(26.0, 14.0) * cos(dot(fp, vec2(26.0, 14.0)) + t * 2.0) * 0.00032;
          g += vec2(-22.0, 32.0) * cos(dot(fp, vec2(-22.0, 32.0)) - t * 2.5) * 0.00024;
          g += vec2(48.0, -38.0) * cos(dot(fp, vec2(48.0, -38.0)) + t * 3.3) * 0.00014;
          g += vec2(-76.0, -64.0) * cos(dot(fp, vec2(-76.0, -64.0)) - t * 4.4) * 0.00008;
          return g;
        }

        void main() {
          if (uSnow > 0.30) discard;
          vec4 hc = texture(uHydro, vUv);
          float depth = hc.r;
          if (depth < 0.00055) discard;

          // Cleanly yield where the main pool exists (zero double-water overlap!)
          if (uWS > 0.0 && vW.x > uWX.x && vW.x < uWX.y && vW.z > uPZ && hc.a < uWS + uLvl + 0.008) discard;

          // Exact foreground rock/log/tree depth occlusion from the tank depth buffer!
          float dFrag = 7.6 - vW.z;
          vec2 sUV = vec2(vW.x / (5.0 * dFrag / 7.6) + 0.5, (vW.y - 2.0) / (4.0 * dFrag / 7.6) + 0.5);
          if (sUV.x < 0.0 || sUV.x > 1.0 || sUV.y < 0.0 || sUV.y > 1.0) discard;
          float dBg = depBg(sUV);
          if (dBg < dFrag - 0.060) discard;

          // Compute real 3D water surface slope from (carvedH + wH) neighbors!
          vec4 hL = texture(uHydro, vUv - vec2(uTexel.x, 0.0));
          vec4 hR = texture(uHydro, vUv + vec2(uTexel.x, 0.0));
          vec4 hD = texture(uHydro, vUv - vec2(0.0, uTexel.y));
          vec4 hU = texture(uHydro, vUv + vec2(0.0, uTexel.y));
          float dHdx = ((hR.a + hR.r) - (hL.a + hL.r)) / (2.0 * uTexel.x * 5.0);
          float dHdz = ((hU.a + hU.r) - (hD.a + hD.r)) / (-2.0 * uTexel.y * 3.0);

          vec2 vel = hc.gb;
          float flowSpd = length(vel);
          float poolMask = smoothstep(0.0018, 0.0075, depth);

          // Micro-wavelets + gravity runoff stream streaks + exact per-raindrop optical capillary ripples!
          vec2 mg = microGrad(vW.xz, vel, uTime) * (0.55 + 0.65 * uRain + flowSpd * 3.5);
          if (flowSpd > 0.015) {
            vec2 dir = vel / flowSpd;
            vec2 perp = vec2(-dir.y, dir.x);
            float along = dot(vW.xz, dir) - flowSpd * uTime * 2.2;
            float across = dot(vW.xz, perp);
            float riv = sin(across * 55.0 + sin(along * 18.0) * 1.4) * cos(along * 24.0);
            mg += perp * riv * clamp(flowSpd * 0.28, 0.0, 0.085);
          }

          if (depth > 0.0020) {
            for (int i = 0; i < ${MAX_RIP}; i++) {
              vec4 rp = uRip[i];
              float age = uTime - rp.z;
              if (age <= 0.0 || age > 1.25 || rp.w <= 0.01) continue;
              vec2 dv = vW.xz - rp.xy;
              float dist = length(dv);
              float front = age * 0.24;
              if (dist > front + 0.08) continue;
              float dr = dist - front;
              float env = exp(-dr * dr * 1150.0) * exp(-age * 2.65) * smoothstep(0.0, 0.035, age) * rp.w;
              if (dist > 0.0006) mg += (dv / dist) * (cos(dr * 148.0) * env * 0.26);
            }
          }

          // Inside pooled basins the water surface is horizontally level; on slopes it follows the flowing film smoothly
          vec3 N = normalize(vec3(-(dHdx * (1.0 - poolMask * 0.72) + mg.x), 1.0, -(dHdz * (1.0 - poolMask * 0.72) + mg.y)));
          vec3 V = normalize(cameraPosition - vW);
          if (dot(N, V) < 0.0) N = -N;
          vec3 L = normalize(uSunDir);
          vec3 R = reflect(-V, N);
          vec3 Hvec = normalize(L + V);

          // Exact Schlick Fresnel (IOR 1.333 -> F0 = 0.0204) matching water3d.js!
          float ndv = max(dot(N, V), 0.001);
          float F = 0.0204 + 0.9796 * pow(1.0 - ndv, 5.0);
          vec3 refl = envReflect(R);
          float ndh = max(dot(N, Hvec), 0.0);
          float specTight = pow(ndh, 460.0) * 2.5;
          float specBroad = pow(ndh, 48.0) * 0.22;
          vec3 spec = uSunCol * (specTight + specBroad) * (0.25 + 0.85 * uLight);

          // Real screen-space refraction of the carved wet basin bed underneath + Beer-Lambert depth absorption matching water3d.js!
          vec2 refrUV = clamp(sUV + N.xz * clamp(depth * 0.55, 0.0, 0.014), vec2(0.002), vec2(0.998));
          vec3 bedCol = mix(texture(uBgC, refrUV).rgb, texture(uBgC2, refrUV).rgb, uBgM) * mix(0.84, 0.52, poolMask);
          float absF = 1.0 - exp(-depth * 62.0);
          vec3 waterTint = mix(uShallow, uDeep, smoothstep(0.003, 0.026, depth)) * (0.28 + 0.78 * uLight);
          vec3 refracted = mix(bedCol, waterTint, clamp(absF * 0.72, 0.0, 0.78));

          vec3 col = mix(refracted, refl, clamp(F * 1.28, 0.14, 0.96)) + spec;

          // Smooth capillary shoreline edge: carved basins match the exact crystal-clear big pool look; downhill runoff is subtle glistening sheen!
          float poolA = smoothstep(0.0020, 0.0068, depth) * clamp(mix(0.32 + absF * 0.44, 0.94, F) + specTight * 0.44, 0.0, 0.96);
          float runoffA = smoothstep(0.0007, 0.0024, depth) * clamp(flowSpd * 1.4, 0.0, 0.34) * (0.14 + F * 0.56 + specTight * 0.32);
          float alpha = max(poolA, runoffA) * (1.0 - smoothstep(0.14, 0.30, uSnow));
          if (alpha < 0.012) discard;
          fragColor = vec4(col, alpha);
        }
      `,
    });
    const hydroMesh = new T.Mesh(hGeo, hydroMat);
    hydroMesh.renderOrder = -4.3; // Above carved ground (-5.6) & shadows (-5), cleanly occluded by monsters & grass!
    hydroMesh.frustumCulled = false;
    scene.add(hydroMesh);

    /** Called by each falling 3D raindrop or creature footstep:
     *  Creates an optical expanding capillary ripple ring ONLY where real gravity-pooled water (wH > 2mm) actually exists! */
    function puddleRipple(x, z, strength = 1.0, curTime = hydroUniforms.uTime.value) {
      if (hydroMaxW < 0.0020 || hydroUniforms.uSnow.value > 0.28) return false;
      const d = waterDepthAt(x, z);
      if (d > 0.0020) {
        ripBuf[ripCur].set(x, z, curTime, clamp(strength, 0.25, 1.4));
        ripCur = (ripCur + 1) % MAX_RIP;
        ripCount++;
        return true;
      }
      return false;
    }

    // ---- 4. Ultra-High-Resolution 3D Deformable Ground (384x230 = 176,640 tris, 1024x614 = 4.8mm float32 field!) ----
    // R = hDef (3D vertical displacement in meters: -0.036 sunken toe/claw .. +0.022 raised displaced berm)
    // G = wetSandMask (0..1 local moisture from beach waves/splashes/rain/runoff)
    // B = mudPrint (0..1 anatomical muddy pawprint tracked onto rocks/wood/dry ground)
    // A = printKind (0 = dry shifting sand, 1 = cohesive wet sand, 2 = mud/wet dirt, 3 = snow)
    const TX = 1024, TZ = 614;
    const field = new Float32Array(TX * TZ * 4);
    const fTex = new T.DataTexture(field, TX, TZ, T.RGBAFormat, T.FloatType);
    fTex.minFilter = T.LinearFilter;
    fTex.magFilter = T.LinearFilter;
    fTex.wrapS = T.ClampToEdgeWrapping;
    fTex.wrapT = T.ClampToEdgeWrapping;
    fTex.needsUpdate = true;

    // Coarse 32x20 active-tile bitmask so 1024x614 physical print evolution runs in < 0.4ms/frame!
    const TILE_X = 32, TILE_Z = 20;
    const tileW = Math.ceil(TX / TILE_X), tileH = Math.ceil(TZ / TILE_Z);
    const activeTiles = new Uint8Array(TILE_X * TILE_Z);
    const hTmpTile = new Float32Array((tileW + 2) * (tileH + 2));

    function markTile(ix, iz) {
      const tx = Math.min(TILE_X - 1, Math.max(0, (ix / tileW) | 0));
      const tz = Math.min(TILE_Z - 1, Math.max(0, (iz / tileH) | 0));
      activeTiles[tz * TILE_X + tx] = 1;
    }

    // Pre-wet beach shoreline band near waterline so wet beach sand exists immediately at water's edge
    if (WS) {
      for (let j = 0; j < TZ; j++) {
        const wz = -((j + 0.5) / TZ) * 3.0;
        for (let i = 0; i < TX; i++) {
          const wx = ((i + 0.5) / TX) * 5.0 - 2.5;
          const gy = gh(wx, wz);
          if (wx > WX[0] - 0.35 && wx < WX[1] + 0.35 && (!pool || -wz < pool[3] + 0.35)) {
            const dh = gy - WS;
            if (dh < 0.16) {
              field[(j * TX + i) * 4 + 1] = clamp(1.0 - dh / 0.16, 0, 1);
            }
          }
        }
      }
      fTex.needsUpdate = true;
    }

    let fDirty = false, fUpAcc = 0, simAcc = 0;

    // Build high-poly 3D vertex-displaced terrain surface mesh (384 x 230 = 176,640 triangles!)
    const MX = 384, MZ = 230;
    const geo = new T.BufferGeometry();
    const vCount = (MX + 1) * (MZ + 1);
    const pos = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const aBasin = new Float32Array(vCount);
    const idx = new Uint32Array(MX * MZ * 6);
    for (let j = 0; j <= MZ; j++) {
      for (let i = 0; i <= MX; i++) {
        const k = j * (MX + 1) + i;
        const x = -2.5 + 5.0 * i / MX;
        const z = -3.0 * j / MZ;
        const bOff = sampleBasinOffset(x, z);
        pos[k * 3] = x;
        pos[k * 3 + 1] = gh(x, z) + 0.0022;
        pos[k * 3 + 2] = z;
        uv[k * 2] = i / MX;
        uv[k * 2 + 1] = j / MZ;
        aBasin[k] = bOff;
      }
    }
    let ip = 0;
    for (let j = 0; j < MZ; j++) {
      for (let i = 0; i < MX; i++) {
        const k = j * (MX + 1) + i;
        idx[ip++] = k; idx[ip++] = k + 1; idx[ip++] = k + MX + 2;
        idx[ip++] = k; idx[ip++] = k + MX + 2; idx[ip++] = k + MX + 1;
      }
    }
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aBasin", new T.BufferAttribute(aBasin, 1));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    geo.computeVertexNormals();

    const dummySn = new T.DataTexture(new Float32Array([0, -9, 0, 0]), 1, 1, T.RGBAFormat, T.FloatType);
    dummySn.needsUpdate = true;
    const tUniforms = {
      uField:  { value: fTex },
      uSnTex:  { value: dummySn },
      uHasSn:  { value: 0 },
      uBgC:    bgM ? bgM.uniforms.c  : { value: dummyBg },
      uBgC2:   bgM ? bgM.uniforms.c2 : { value: dummyBg },
      uBgM:    bgM ? bgM.uniforms.m  : { value: 0 },
      uZTex:   bgM ? bgM.uniforms.z  : { value: dummyZ },
      uWet:    { value: 0 },
      uSnow:   { value: 0 },
      uTime:   { value: 0 },
      uLight:  { value: 1 },
      uWS:     { value: WS || -9 },
      uLvl:    { value: 0 },
      uWX:     { value: new T.Vector2(WX[0], WX[1]) },
      uPZ:     { value: pool ? -pool[3] : -3.0 },
      uSunDir: { value: new T.Vector3(-0.35, 0.85, 0.38).normalize() },
      uSunCol: { value: new T.Color(sun ? sun.color : 0xfff1dc) },
      uSkyCol: { value: new T.Color(hemi ? hemi.color : 0xdfeee6) },
      uSoil:   { value: new T.Color(dustColor || 0x7c684a) },
    };

    const tMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -55,
      uniforms: tUniforms,
      vertexShader: /* glsl */`
        precision highp float;
        attribute float aBasin;
        uniform sampler2D uField, uSnTex;
        uniform float uHasSn;
        out vec3 vW;
        out vec2 vU;
        out float vBasin;
        void main() {
          vU = uv;
          vBasin = aBasin;
          vec4 f = texture(uField, uv);
          vec3 p = position;
          if (uHasSn > 0.5) {
            vec2 sn = texture(uSnTex, uv).rg;
            if (sn.r > 0.0012) p.y = max(p.y, sn.g + sn.r + 0.0022);
          }
          // Raised footprint berms physically lift in 3D above ground/snow; subtle carved hollows stay flush with depth guard!
          p.y += max(0.0, f.r) * 1.25;
          vW = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D uField, uBgC, uBgC2, uZTex;
        uniform float uBgM, uWet, uSnow, uTime, uLight, uWS, uLvl, uPZ;
        uniform vec2 uWX;
        uniform vec3 uSunDir, uSunCol, uSkyCol, uSoil;
        in vec3 vW;
        in vec2 vU;
        in float vBasin;
        out vec4 fragColor;

        float depBg(vec2 p) {
          vec3 q = texture(uZTex, clamp(p, vec2(0.001), vec2(0.999))).rgb;
          return 7.0 + 20.0 * (q.r * 65280.0 + q.g * 255.0) / 65535.0;
        }

        void main() {
          vec2 e = vec2(1.0 / ${TX}.0, 1.0 / ${TZ}.0);
          vec4 fc = texture(uField, vU);
          float dc = fc.r;
          float localWet = fc.g;
          float mudPrint = fc.b;
          float pKind = fc.a;

          float basinVis = clamp(-vBasin * 24.0, 0.0, 1.0);
          float hL = texture(uField, vU - vec2(e.x, 0.0)).r;
          float hR = texture(uField, vU + vec2(e.x, 0.0)).r;
          float hD = texture(uField, vU - vec2(0.0, e.y)).r;
          float hU = texture(uField, vU + vec2(0.0, e.y)).r;
          float dx = (hR - hL) / (10.0 * e.x);
          float dz = (hU - hD) / (-6.0 * e.y);

          float defMag = abs(dc) * 58.0 + length(vec2(dx, dz)) * 1.15;
          if (defMag < 0.012 && mudPrint < 0.020 && basinVis < 0.04) discard;
          if (uWS > 0.0 && vW.x > uWX.x && vW.x < uWX.y && vW.z > uPZ && vW.y < uWS + uLvl - 0.008) discard;

          // Foreground rock/log/tree occlusion via tank depth buffer
          float dFrag = 7.6 - vW.z;
          vec2 sUV = vec2(vW.x / (5.0 * dFrag / 7.6) + 0.5, (vW.y - 2.0) / (4.0 * dFrag / 7.6) + 0.5);
          if (sUV.x < 0.0 || sUV.x > 1.0 || sUV.y < 0.0 || sUV.y > 1.0) discard;
          if (depBg(sUV) < dFrag - 0.060) discard;

          // Sample EXACT live tank ground texture for seamless ultra-crisp 3D footprint shading!
          vec3 gTex = mix(texture(uBgC, sUV).rgb, texture(uBgC2, sUV).rgb, uBgM);

          bool isSnowP = (pKind > 2.5 || uSnow > 0.35);
          float nScale = isSnowP ? 1.10 : 1.35;
          vec3 N = normalize(vec3(-dx * nScale, 1.0, -dz * nScale));
          vec3 L = normalize(uSunDir);
          vec3 V = normalize(cameraPosition - vW);
          float ndl = max(dot(N, L), 0.0);
          float sunDelta = clamp(mix(0.76, 1.18, ndl), 0.68, 1.22);

          float pit = clamp(-dc * 56.0, 0.0, 1.0);
          float rim = clamp(dc * 88.0, 0.0, 1.0);
          float wetHere = isSnowP ? 0.0 : clamp(max(uWet, localWet), 0.0, 1.0);

          // Photorealistic material-true 3D relief shading (soft powdery snow, warm damp beach sand, rich dark mud — ZERO metallic chrome!)
          vec3 base = gTex;
          if (isSnowP) {
            // Soft powdery compressed snow: bright sunlit outer rim + gentle cool sky-blue shadow inside recessed toes!
            vec3 snowCol = vec3(0.93, 0.96, 1.00) * (0.38 + 0.68 * uLight);
            vec3 snowShad = vec3(0.68, 0.77, 0.89) * (0.38 + 0.68 * uLight);
            base = mix(snowCol, snowShad, pit * 0.82);
          } else if (pKind > 0.5 && pKind < 1.5) {
            // Warm cohesive wet beach sand (keeps golden-taupe sand warmth, darker compressed interior, sunlit rim!)
            vec3 warmSand = mix(gTex, gTex * vec3(0.96, 0.90, 0.80), 0.45);
            base = warmSand * mix(0.96, 0.62, pit) * mix(1.0, 1.12, rim);
          } else if (pKind >= 1.5 && pKind <= 2.5) {
            // Rich dark wet earth/mud interior + subtle sunlit displaced berm
            base = mix(gTex * 0.74, vec3(0.16, 0.11, 0.072) * (0.38 + 0.70 * uLight), clamp(pit * 0.78 + 0.18, 0.0, 0.88));
          } else {
            base = gTex * mix(1.0, 0.76, pit) * mix(1.0, 1.10, rim);
          }

          // Subtle natural concave depression AO inside empty carved micro-basins (barely visible when dry!)
          vec3 basinCol = gTex * (1.0 - basinVis * 0.11);
          vec3 trackCol = base * sunDelta;
          float trackW = clamp(pit * 0.88 + rim * 0.46 + length(vec2(dx, dz)) * 0.28, 0.0, 0.92);

          vec3 col = mix(basinCol, trackCol, trackW);

          // Muddy anatomical pawprint tracked onto rock/wood/dry surface!
          if (mudPrint > 0.02) {
            vec3 mudCol = vec3(0.16, 0.11, 0.070) * (0.36 + 0.72 * uLight) * (1.0 - 0.16 * uWet);
            col = mix(col, mudCol, clamp(mudPrint * 0.88, 0.0, 0.88));
          }

          // Subtle physical GGX wet film specular ONLY inside wet-sand / wet-mud prints (NEVER on dry powdery snow!)
          if (!isSnowP && ((wetHere > 0.12 && pit > 0.18) || mudPrint > 0.14)) {
            vec3 H = normalize(L + V);
            float wK = max(wetHere * pit * 0.55, mudPrint * (0.28 + 0.55 * uWet));
            float spec = pow(max(dot(N, H), 0.0), 76.0) * wK * 0.42 * uLight;
            float fres = (0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.6)) * wK * 0.16;
            col += uSunCol * spec + uSkyCol * fres * (0.30 + 0.70 * uLight);
          }

          float alphaBasin = basinVis * 0.22 * (1.0 - smoothstep(0.15, 0.40, uSnow));
          float alphaMud = clamp(mudPrint * 0.88, 0.0, 0.88);
          float alpha = max(max(trackW, alphaMud), alphaBasin);
          fragColor = vec4(col, alpha);
        }
      `,
    });
    const defMesh = new T.Mesh(geo, tMat);
    defMesh.renderOrder = -5.6;
    defMesh.frustumCulled = false;
    scene.add(defMesh);

    /** Classify ground state at (x, z): snow, rock, wet_sand, dry_sand, mud, or dry_dirt */
    function surfaceState(x, z, wetGlobal, snowCover) {
      const ix = clamp(Math.floor((x + 2.5) / 5.0 * MCX), 0, MCX - 1);
      const iz = clamp(Math.floor(-z / 3.0 * MCZ), 0, MCZ - 1);
      const mk = matKind[iz * MCX + ix];
      const fx = clamp(Math.floor((x + 2.5) / 5.0 * TX), 0, TX - 1);
      const fz = clamp(Math.floor(-z / 3.0 * TZ), 0, TZ - 1);
      const localWet = field[(fz * TX + fx) * 4 + 1];
      const hydroWet = waterDepthAt(x, z) > 0.0005 ? 1.0 : 0.0;
      const w = Math.max(wetGlobal, localWet, hydroWet);
      if (snowCover > 0.22 || mk === 3) return { type: "snow", wet: w, mk };
      if (mk === 2) return { type: "rock", wet: w, mk };
      if (mk === 1) return { type: w >= 0.20 ? "wet_sand" : "dry_sand", wet: w, mk };
      return { type: w >= 0.14 ? "mud" : "dry_dirt", wet: w, mk };
    }

    // ---- 5. High-Resolution (4.8mm) Species-Identifiable Anatomical Footprint Primitives ----
    function writeSample(ix, iz, dNorm, depthM, mudAmt, pKindVal, rimGain = 0.42) {
      if (ix < 0 || ix >= TX || iz < 0 || iz >= TZ || dNorm >= 1.75) return;
      const k = (iz * TX + ix) * 4;
      if (depthM > 0.0003) {
        if (dNorm < 1.0) {
          // Sharp steep-walled concave toe/claw impression (takes deepest value so overlapping toes form realistic ridges!)
          const pit = -(1.0 - dNorm * dNorm * 0.72) * depthM;
          if (pit < field[k]) field[k] = clamp(pit, -0.036, 0.022);
        } else if (rimGain > 0.01) {
          // Displaced earth/sand/snow berm pushed upward right outside the toe wall!
          const rim = rimGain * Math.sin(((dNorm - 1.0) / 0.75) * Math.PI) * depthM;
          if (field[k] >= -0.001) field[k] = clamp(field[k] + rim * 0.65, -0.036, 0.022);
        }
        field[k + 3] = pKindVal;
      }
      if (mudAmt > 0.01 && dNorm < 0.98) {
        const mp = mudAmt * (1.0 - dNorm * dNorm * 0.55);
        if (mp > field[k + 2]) field[k + 2] = clamp(mp, 0, 1);
      }
      markTile(ix, iz);
    }

    /** Stamp an oriented capsule / toe / claw segment (tapers cleanly from r0 to r1!) */
    function stampSeg(x0, z0, x1, z1, r0, r1, depthM, mudAmt, pKindVal, rimGain = 0.42) {
      const rMax = Math.max(r0, r1) * 1.85;
      const minX = clamp(Math.floor((Math.min(x0, x1) - rMax + 2.5) / 5.0 * TX), 0, TX - 1);
      const maxX = clamp(Math.ceil((Math.max(x0, x1) + rMax + 2.5) / 5.0 * TX), 0, TX - 1);
      const minZ = clamp(Math.floor((-Math.max(z0, z1) - rMax) / 3.0 * TZ), 0, TZ - 1);
      const maxZ = clamp(Math.ceil((-Math.min(z0, z1) + rMax) / 3.0 * TZ), 0, TZ - 1);
      const vx = x1 - x0, vz = z1 - z0, vLen2 = vx * vx + vz * vz + 1e-9;
      for (let iz = minZ; iz <= maxZ; iz++) {
        const wz = -((iz + 0.5) / TZ) * 3.0;
        for (let ix = minX; ix <= maxX; ix++) {
          const wx = ((ix + 0.5) / TX) * 5.0 - 2.5;
          const t = clamp(((wx - x0) * vx + (wz - z0) * vz) / vLen2, 0, 1);
          const cx = x0 + vx * t, cz = z0 + vz * t;
          const rHere = Math.max(0.0038, mix(r0, r1, t));
          const dNorm = Math.hypot(wx - cx, wz - cz) / rHere;
          if (dNorm < 1.75) writeSample(ix, iz, dNorm, depthM, mudAmt, pKindVal, rimGain);
        }
      }
      fDirty = true;
    }

    /** Stamp an elliptical anatomical foot pad rotated by yaw */
    function stampOval(cx, cz, yaw, rx, rz, depthM, mudAmt, pKindVal, rimGain = 0.42) {
      const rMax = Math.max(rx, rz) * 1.85;
      const minX = clamp(Math.floor((cx - rMax + 2.5) / 5.0 * TX), 0, TX - 1);
      const maxX = clamp(Math.ceil((cx + rMax + 2.5) / 5.0 * TX), 0, TX - 1);
      const minZ = clamp(Math.floor((-cz - rMax) / 3.0 * TZ), 0, TZ - 1);
      const maxZ = clamp(Math.ceil((-cz + rMax) / 3.0 * TZ), 0, TZ - 1);
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const invRx = 1 / Math.max(0.004, rx), invRz = 1 / Math.max(0.004, rz);
      for (let iz = minZ; iz <= maxZ; iz++) {
        const wz = -((iz + 0.5) / TZ) * 3.0;
        for (let ix = minX; ix <= maxX; ix++) {
          const wx = ((ix + 0.5) / TX) * 5.0 - 2.5;
          const dx = wx - cx, dz = wz - cz;
          const lx = (dx * c - dz * s) * invRx;
          const lz = (dx * s + dz * c) * invRz;
          const dNorm = Math.hypot(lx, lz);
          if (dNorm < 1.75) writeSample(ix, iz, dNorm, depthM, mudAmt, pKindVal, rimGain);
        }
      }
      fDirty = true;
    }

    /** Identify exact species footprint style from monster/food/tank name */
    function speciesFootStyle(name = "", isBig = false) {
      const n = String(name || "").toLowerCase();
      if (/glavenus|jurassic/.test(n)) return "glavenus";
      if (/lagiacrus|island/.test(n)) return "lagiacrus";
      if (/mizutsune|peaks/.test(n)) return "mizutsune";
      if (/nargacuga|jungle/.test(n)) return "nargacuga";
      if (/blangonga|tundra/.test(n)) return "blangonga";
      if (/brachydios|volcano/.test(n)) return "brachydios";
      if (/daimyo|desert/.test(n)) return "daimyo";
      if (/plesioth|paludarium/.test(n)) return "plesioth";
      if (/hermitaur|ceanataur|crab/.test(n)) return "crab_sm";
      if (/kelbi|anteka|moofah|burukku|erupe|mosswine|bullfango/.test(n)) return "hoof";
      if (/jaggi|jaggia|baggi|wroggi|maccao|velociprey|genprey|ioprey|giaprey/.test(n)) return "raptor";
      if (/conga|blango|kokomoa/.test(n)) return "primate_sm";
      if (/ludroth|uroktor|pokara|zamite/.test(n)) return "amphib";
      if (/gargwa|remobra|egyurasu/.test(n)) return "bird";
      if (/aptonoth|larinoth|popo|apceros|slagtoth|rhenoplos/.test(n)) return "giant_pad";
      return isBig ? "glavenus" : "giant_pad";
    }

    /** Species-identifiable high-resolution (4.8mm) 3D anatomical footprint stamper!
     *  Every Main Monster & food species leaves an unmistakable track in snow, wet sand, mud, and muddy rock prints! */
    function stampAnatomical(x, z, yaw, footLen, style, weight, wetGlobal, snowCover = 0, footMud = 0, footSide = 1) {
      if (Math.abs(x) > 2.47 || z > -0.025 || z < -2.975) return { pickedMud: false, mudUsed: 0 };
      const st = surfaceState(x, z, wetGlobal, snowCover);
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const pt = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const L = clamp(footLen, 0.042, 0.28);
      const w = clamp(weight, 0.35, 1.35);

      let depthM = 0, mudAmt = 0, pKindVal = 0, pickedMud = false, mudUsed = 0;

      if (st.type === "snow") {
        depthM = 0.026 * w; pKindVal = 3;
      } else if (st.type === "wet_sand") {
        depthM = 0.024 * w; pKindVal = 1;
      } else if (st.type === "mud") {
        depthM = 0.025 * w; pKindVal = 2;
        mudAmt = 0.38 * w;
        pickedMud = true;
      } else if (st.type === "dry_sand") {
        // Shifting loose dry sand: shallow transient grain depression that slumps rapidly away (NO persistent print!)
        depthM = 0.0055 * w; pKindVal = 0;
        if (footMud > 0.24) { mudAmt = footMud * 0.25; mudUsed = 0.16; }
      } else {
        // Hard rock, wood, or dry hard dirt: NO depression! ONLY muddy anatomical pawprint if feet are muddy!
        if (footMud > 0.14) {
          depthM = 0.0014;
          mudAmt = clamp(footMud * 0.94, 0.14, 0.94);
          pKindVal = 2;
          mudUsed = 0.10;
        } else {
          return { pickedMud: false, mudUsed: 0 };
        }
      }

      const seg = (ax, az, bx, bz, r0, r1, dK = 1, mK = 1, rim = 0.44) => {
        const [p0x, p0z] = pt(ax * L, az * L);
        const [p1x, p1z] = pt(bx * L, bz * L);
        stampSeg(p0x, p0z, p1x, p1z, r0 * L, r1 * L, depthM * dK, mudAmt * mK, pKindVal, rim);
      };
      const oval = (ox, oz, rx, rz, dK = 1, mK = 1, rim = 0.44) => {
        const [px, pz] = pt(ox * L, oz * L);
        stampOval(px, pz, yaw, rx * L, rz * L, depthM * dK, mudAmt * mK, pKindVal, rim);
      };

      switch (style) {
        case "glavenus":
        case "claw3": {
          // Massive 3-toed theropod Brute Wyvern print: deep metatarsal heel + 3 splayed toes + long sharp razor claw gouges + medial dewclaw!
          oval(0, -0.22, 0.17, 0.16, 1.0, 0.95);
          // Central massive toe + long razor claw tip
          seg(0, -0.10, 0, 0.42, 0.095, 0.068, 1.05, 1.0);
          seg(0, 0.42, 0, 0.62, 0.052, 0.018, 1.15, 0.85, 0.28);
          // Splayed outer toes + sharp claws
          for (const sd of [-1, 1]) {
            seg(sd * 0.07, -0.06, sd * 0.34, 0.28, 0.082, 0.056, 0.96, 0.95);
            seg(sd * 0.34, 0.28, sd * 0.45, 0.44, 0.042, 0.016, 1.08, 0.80, 0.25);
          }
          // Rear medial dewclaw spur
          seg(footSide * 0.12, -0.26, footSide * 0.26, -0.44, 0.045, 0.016, 0.78, 0.75, 0.22);
          break;
        }
        case "lagiacrus": {
          // Broad 5-toed webbed Leviathan crocodilian print: wide palm + 5 radially splayed toes + recessed webbing membrane + pointed claws!
          oval(0, -0.10, 0.25, 0.20, 0.95, 0.95);
          // Subtle recessed webbing between digits
          oval(0, 0.14, 0.32, 0.16, 0.38, 0.55, 0.10);
          const toes5 = [[-0.44, 0.04, -0.56, 0.12], [-0.26, 0.28, -0.34, 0.42], [0.0, 0.38, 0.0, 0.54], [0.26, 0.28, 0.34, 0.42], [0.44, 0.04, 0.56, 0.12]];
          for (const [tx, tz, cx, cz] of toes5) {
            seg(tx * 0.28, tz * 0.15, tx, tz, 0.072, 0.052, 1.0, 0.95);
            seg(tx, tz, cx, cz, 0.036, 0.014, 1.06, 0.78, 0.22);
          }
          break;
        }
        case "mizutsune": {
          // Graceful sleek 4-toed webbed fox-like leviathan paw: delicate heart heel pad + 4 long slender webbed toes + needle claws!
          oval(0, -0.16, 0.15, 0.14, 0.90, 0.92);
          oval(0, 0.12, 0.22, 0.14, 0.32, 0.48, 0.08);
          const toes4 = [[-0.28, 0.18, -0.35, 0.32], [-0.10, 0.36, -0.12, 0.52], [0.10, 0.36, 0.12, 0.52], [0.28, 0.18, 0.35, 0.32]];
          for (const [tx, tz, cx, cz] of toes4) {
            seg(tx * 0.32, -0.02, tx, tz, 0.052, 0.042, 0.95, 0.92);
            seg(tx, tz, cx, cz, 0.026, 0.012, 1.02, 0.72, 0.20);
          }
          break;
        }
        case "nargacuga": {
          // Wide feline panther paw: broad trilobed central metacarpal pad + 4 plump rounded toe beans + crisp narrow feline claw slots!
          oval(0, -0.12, 0.21, 0.16, 1.02, 1.0);
          oval(-0.14, -0.20, 0.10, 0.09, 0.86, 0.92, 0.25);
          oval(0.14, -0.20, 0.10, 0.09, 0.86, 0.92, 0.25);
          const beans = [[-0.29, 0.10], [-0.11, 0.24], [0.11, 0.24], [0.29, 0.10]];
          for (const [bx, bz] of beans) {
            oval(bx, bz, 0.082, 0.098, 1.0, 0.96, 0.40);
            // Crisp sharp feline claw slit ahead of each toe bean
            seg(bx, bz + 0.11, bx * 1.08, bz + 0.24, 0.024, 0.012, 0.92, 0.65, 0.18);
          }
          break;
        }
        case "blangonga": {
          // Unmistakable ape / fanged-beast primate hand & foot print: wide palm + 4 curved parallel fingers + offset opposable thumb/hallux!
          oval(0.02 * footSide, -0.14, 0.22, 0.22, 1.02, 1.0);
          const fingers = [-0.20, -0.06, 0.08, 0.22];
          for (let fi = 0; fi < fingers.length; fi++) {
            const fx = fingers[fi];
            const tipZ = fi === 1 || fi === 2 ? 0.36 : 0.29;
            seg(fx, 0.04, fx * 1.08, tipZ, 0.056, 0.046, 0.96, 0.95);
          }
          // Signature offset opposable thumb / hallux sticking cleanly out to the inner side!
          seg(footSide * 0.16, -0.14, footSide * 0.44, 0.04, 0.068, 0.050, 1.05, 0.98);
          break;
        }
        case "brachydios": {
          // Heavy brute wyvern 3-toed stomp print: thick blunt armored toes + deep wide heel + heavy displaced rim!
          oval(0, -0.20, 0.22, 0.19, 1.12, 1.0, 0.54);
          seg(0, -0.06, 0, 0.40, 0.115, 0.088, 1.15, 1.0, 0.52);
          for (const sd of [-1, 1]) {
            seg(sd * 0.08, -0.04, sd * 0.35, 0.26, 0.095, 0.072, 1.05, 0.96, 0.48);
          }
          break;
        }
        case "daimyo":
        case "crab_sm": {
          // Distinct crustacean walking-leg puncture cluster: 3 crisp tapering pinprick leg holes in a curved arc!
          const sc = style === "daimyo" ? 1.0 : 0.78;
          for (const [lx, lz] of [[-0.24 * sc, 0.12 * sc], [0.0, 0.24 * sc], [0.24 * sc, 0.06 * sc]]) {
            oval(lx, lz, 0.058 * sc, 0.072 * sc, 1.15, 0.95, 0.50);
          }
          break;
        }
        case "plesioth": {
          // Huge wide 3-toed webbed piscene/avian foot: long slender splayed toes + broad triangular swim webbing + rear hallux!
          oval(0, -0.16, 0.14, 0.14, 0.92, 0.92);
          oval(0, 0.16, 0.36, 0.20, 0.42, 0.62, 0.10);
          seg(0, -0.08, 0, 0.56, 0.062, 0.036, 1.04, 0.95);
          for (const sd of [-1, 1]) {
            seg(sd * 0.05, -0.06, sd * 0.46, 0.38, 0.056, 0.032, 1.0, 0.92);
          }
          seg(0, -0.18, 0, -0.44, 0.042, 0.022, 0.85, 0.82);
          break;
        }
        case "raptor": {
          // Agile Bird Wyvern raptor print (Jaggi/Velociprey/Baggi/Wroggi/Maccao): slender 3-toed bird track with raised inner sickle-claw!
          oval(0, -0.18, 0.11, 0.11, 0.92, 0.90);
          seg(0, -0.10, 0, 0.46, 0.056, 0.028, 1.0, 0.95);
          seg(0, 0.46, 0, 0.62, 0.026, 0.012, 1.05, 0.78, 0.22);
          // Outer toe
          seg(-footSide * 0.05, -0.08, -footSide * 0.32, 0.32, 0.050, 0.025, 0.94, 0.90);
          // Signature shorter inner sickle-claw toe (held slightly raised -> crisp curved dot!)
          seg(footSide * 0.08, -0.06, footSide * 0.22, 0.16, 0.046, 0.018, 0.88, 0.85);
          break;
        }
        case "hoof": {
          // Crisp split cloven twin-crescent hoof (Kelbi, Anteka, Moofah, Bullfango, Mosswine) + twin tiny rear dewclaw dots!
          for (const sd of [-1, 1]) {
            seg(sd * 0.11, -0.16, sd * 0.06, 0.26, 0.095, 0.048, 1.12, 0.98, 0.48);
            oval(sd * 0.14, -0.32, 0.040, 0.042, 0.68, 0.72, 0.20);
          }
          break;
        }
        case "primate_sm": {
          // Small primate (Conga/Blango/Kokomoa): mini 4 fingers + opposable thumb!
          oval(0, -0.12, 0.19, 0.18, 0.95, 0.95);
          for (const fx of [-0.18, -0.06, 0.06, 0.18]) seg(fx, 0.04, fx * 1.06, 0.30, 0.048, 0.036, 0.90, 0.92);
          seg(footSide * 0.14, -0.12, footSide * 0.38, 0.04, 0.056, 0.040, 0.95, 0.92);
          break;
        }
        case "amphib": {
          // Webbed 4-toe amphibian print (Ludroth/Uroktor/Pokara/Zamite)
          oval(0, -0.10, 0.18, 0.16, 0.90, 0.92);
          oval(0, 0.12, 0.26, 0.14, 0.36, 0.52, 0.08);
          for (const [tx, tz] of [[-0.34, 0.16], [-0.12, 0.34], [0.12, 0.34], [0.34, 0.16]]) {
            seg(tx * 0.25, 0, tx, tz, 0.055, 0.038, 0.95, 0.92);
          }
          break;
        }
        case "bird": {
          // Delicate 3-prong avian track + rear toe (Gargwa/Remobra)
          seg(0, -0.10, 0, 0.44, 0.042, 0.020, 0.94, 0.90);
          seg(0, -0.08, -0.30, 0.30, 0.038, 0.018, 0.90, 0.88);
          seg(0, -0.08, 0.30, 0.30, 0.038, 0.018, 0.90, 0.88);
          seg(0, -0.12, 0, -0.36, 0.034, 0.016, 0.80, 0.80);
          break;
        }
        case "giant_pad":
        case "pad3":
        default: {
          // Heavy herbivore sauropod/elephantine pad (Aptonoth, Larinoth, Popo, Apceros, Slagtoth): broad oval sole + 4 blunt front toenail scallops!
          oval(0, -0.04, 0.29, 0.26, 1.02, 0.96, 0.50);
          for (const [nx, nz] of [[-0.24, 0.24], [-0.08, 0.32], [0.08, 0.32], [0.24, 0.24]]) {
            oval(nx, nz, 0.072, 0.078, 1.08, 0.96, 0.36);
          }
          break;
        }
      }
      return { pickedMud, mudUsed };
    }

    function stamp(x, z, r, deep = 0.5, wet = 0, snowCover = 0, footMud = 0, style = "giant_pad") {
      return stampAnatomical(x, z, 0, Math.max(0.05, r * 3.4), style, deep, wet, snowCover, footMud);
    }

    /** Water splash / wave swash washes away wet-sand footprints & muddy prints where water lands! */
    function washSplash(x, z, radius = 0.22, strength = 0.75) {
      if (Math.abs(x) > 2.5 || z > 0.05 || z < -3.05) return;
      const minX = clamp(Math.floor((x - radius + 2.5) / 5.0 * TX), 0, TX - 1);
      const maxX = clamp(Math.ceil((x + radius + 2.5) / 5.0 * TX), 0, TX - 1);
      const minZ = clamp(Math.floor((-z - radius) / 3.0 * TZ), 0, TZ - 1);
      const maxZ = clamp(Math.ceil((-z + radius) / 3.0 * TZ), 0, TZ - 1);
      const invR = 1 / Math.max(0.04, radius);
      for (let iz = minZ; iz <= maxZ; iz++) {
        const wz = -((iz + 0.5) / TZ) * 3.0;
        for (let ix = minX; ix <= maxX; ix++) {
          const wx = ((ix + 0.5) / TX) * 5.0 - 2.5;
          const d = Math.hypot(wx - x, wz - z) * invR;
          if (d >= 1.0) continue;
          const w = (1.0 - d * d) * clamp(strength, 0.1, 1.0);
          const k = (iz * TX + ix) * 4;
          field[k + 1] = Math.min(1.0, field[k + 1] + w * 0.85);
          field[k] *= (1.0 - w * 0.72);
          field[k + 2] *= (1.0 - w * 0.85);
          if (Math.abs(field[k]) < 0.0004) field[k] = 0;
          if (field[k + 2] < 0.008) field[k + 2] = 0;
          markTile(ix, iz);
        }
      }
      fDirty = true;
    }

    // ---- 6. Ultra-Fine 3D Sand Grains, Soft Volumetric 3D Dust Motes, Glossy 3D Mud & 3D Blood ----
    // (ZERO low-poly Roblox pebbles, ZERO chunky 3D snow pellets — old soft MH snow texture is restored in index.html & snow.js!)
    const dummy = new T.Object3D();
    const tmpCol = new T.Color();
    const tmpAxis = new T.Vector3();
    const upVec = new T.Vector3(0, 1, 0);

    const N_GRAIN = 1200;
    const grainGeo = new T.OctahedronGeometry(1, 1);
    const grainMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.04 });
    const grainInst = new T.InstancedMesh(grainGeo, grainMat, N_GRAIN);
    grainInst.frustumCulled = false;
    grainInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const grains = Array.from({ length: N_GRAIN }, () => ({ on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, s: 0.0012, t: 0, l: 1 }));
    let grainCur = 0;
    const baseDust = new T.Color(dustColor || (kind === "island" ? 0xd8cdb6 : kind === "desert" ? 0xcfae7c : 0x6f5a3e));
    for (let i = 0; i < N_GRAIN; i++) {
      dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
      grainInst.setMatrixAt(i, dummy.matrix);
      tmpCol.copy(baseDust).multiplyScalar(rnd(0.80, 1.18));
      grainInst.setColorAt(i, tmpCol);
    }
    grainInst.instanceMatrix.needsUpdate = true;
    if (grainInst.instanceColor) grainInst.instanceColor.needsUpdate = true;
    grainInst.renderOrder = 2.6;
    scene.add(grainInst);

    const N_MOTE = 420;
    const moteGeo = new T.IcosahedronGeometry(1, 1);
    const moteU = {
      uCol: { value: baseDust.clone() },
      uLight: { value: 1.0 },
      uSunDir: { value: new T.Vector3(-0.35, 0.85, 0.38).normalize() },
    };
    const moteMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      uniforms: moteU,
      vertexShader: /* glsl */`
        out vec3 vW;
        out vec3 vN;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform vec3 uCol, uSunDir;
        uniform float uLight;
        in vec3 vW;
        in vec3 vN;
        out vec4 fragColor;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(cameraPosition - vW);
          float ndv = abs(dot(N, V));
          float soft = pow(ndv, 2.4);
          float lit = 0.55 + 0.45 * max(dot(N, normalize(uSunDir)), 0.0);
          vec3 col = uCol * lit * (0.34 + 0.72 * uLight);
          fragColor = vec4(col, soft * 0.115);
        }
      `,
    });
    const moteInst = new T.InstancedMesh(moteGeo, moteMat, N_MOTE);
    moteInst.frustumCulled = false;
    moteInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const motes = Array.from({ length: N_MOTE }, () => ({ on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.006, s1: 0.022, t: 0, l: 1.2 }));
    let moteCur = 0;
    for (let i = 0; i < N_MOTE; i++) { dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); moteInst.setMatrixAt(i, dummy.matrix); }
    moteInst.instanceMatrix.needsUpdate = true;
    moteInst.renderOrder = 2.5;
    scene.add(moteInst);

    const N_MUD = 320;
    const mudGeo = new T.IcosahedronGeometry(1, 2);
    const mudMat = new T.MeshStandardMaterial({ color: 0x24170c, roughness: 0.14, metalness: 0.06 });
    const mudInst = new T.InstancedMesh(mudGeo, mudMat, N_MUD);
    mudInst.frustumCulled = false;
    mudInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const muds = Array.from({ length: N_MUD }, () => ({ on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, s: 0.0022, t: 0, l: 0.9 }));
    let mudCur = 0;
    for (let i = 0; i < N_MUD; i++) { dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); mudInst.setMatrixAt(i, dummy.matrix); }
    mudInst.instanceMatrix.needsUpdate = true;
    mudInst.renderOrder = 2.7;
    scene.add(mudInst);

    function puff3D(x, y, z, n, f, wetHint = -1) {
      const st = surfaceState(x, z, wetHint >= 0 ? wetHint : tUniforms.uWet.value, tUniforms.uSnow.value);
      if (st.type === "mud") {
        const cnt = Math.min(28, Math.max(4, Math.round(n * 3.5)));
        for (let i = 0; i < cnt; i++) {
          const m = muds[mudCur = (mudCur + 1) % N_MUD];
          const a = rnd(0, 6.28), spd = f * rnd(0.45, 1.85);
          m.on = true;
          m.x = x + rnd(-0.025, 0.025); m.y = y + rnd(0.004, 0.015); m.z = z + rnd(-0.025, 0.025);
          m.vx = Math.cos(a) * spd; m.vy = f * rnd(0.75, 2.2) + 0.12; m.vz = Math.sin(a) * spd;
          m.s = rnd(0.0013, 0.0034); m.t = 0; m.l = rnd(0.55, 1.25);
        }
        return;
      }
      const isSand = st.type === "dry_sand" || st.type === "wet_sand";
      const gCnt = Math.min(64, Math.max(10, Math.round(n * (isSand ? 7.5 : 4.5))));
      for (let i = 0; i < gCnt; i++) {
        const g = grains[grainCur = (grainCur + 1) % N_GRAIN];
        const a = rnd(0, 6.28), spd = f * rnd(0.35, 1.95);
        g.on = true;
        g.x = x + rnd(-0.035, 0.035); g.y = y + rnd(0.003, 0.014); g.z = z + rnd(-0.035, 0.035);
        g.vx = Math.cos(a) * spd; g.vy = f * rnd(0.55, 1.95) + rnd(0.06, 0.18); g.vz = Math.sin(a) * spd;
        g.rx = rnd(-14, 14); g.ry = rnd(-14, 14); g.rz = rnd(-14, 14);
        g.s = st.type === "wet_sand" ? rnd(0.0009, 0.0022) : rnd(0.00065, 0.0018);
        g.t = 0; g.l = rnd(0.55, 1.35);
      }
      if (st.type === "dry_sand" || st.type === "dry_dirt") {
        const mCnt = Math.min(18, Math.max(3, Math.round(n * 2.2)));
        for (let i = 0; i < mCnt; i++) {
          const m = motes[moteCur = (moteCur + 1) % N_MOTE];
          const a = rnd(0, 6.28), spd = f * rnd(0.18, 0.75);
          m.on = true;
          m.x = x + rnd(-0.04, 0.04); m.y = y + rnd(0.008, 0.032); m.z = z + rnd(-0.04, 0.04);
          m.vx = Math.cos(a) * spd; m.vy = f * rnd(0.18, 0.55) + 0.04; m.vz = Math.sin(a) * spd;
          m.s0 = rnd(0.005, 0.011); m.s1 = rnd(0.018, 0.042);
          m.t = 0; m.l = rnd(0.85, 1.95);
        }
      }
    }

    const N_BLD = 160;
    const bldGeo = new T.IcosahedronGeometry(1, 1);
    const bldMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.04 });
    const bldInst = new T.InstancedMesh(bldGeo, bldMat, N_BLD);
    bldInst.frustumCulled = false;
    bldInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const bldCols = [new T.Color(0x4a0404), new T.Color(0x14580a), new T.Color(0x0a2868)];
    for (let i = 0; i < N_BLD; i++) { dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); bldInst.setMatrixAt(i, dummy.matrix); bldInst.setColorAt(i, bldCols[0]); }
    bldInst.instanceMatrix.needsUpdate = true;
    if (bldInst.instanceColor) bldInst.instanceColor.needsUpdate = true;
    bldInst.renderOrder = 3;
    bldInst.visible = false;
    scene.add(bldInst);

    function syncBlood3D() {
      // Legacy low-poly faceted oval blood beans retired: real 3D SPH + WebGL2 SSFR blood renders via Blood3D!
      if (bldInst.visible) bldInst.visible = false;
    }

    // ---- 7. Per-Frame Physical Terrain, Gravity Hydrology & Footprint Evolution ----
    function step(dt, t, state) {
      const { beasts = [], animals = [], rain = 0, wet = 0, snow = 0, snowCover = 0, lvl = 0, light = 1, roof = null, sn = null } = state;
      if (sn && sn.tx && tUniforms.uSnTex.value !== sn.tx) { tUniforms.uSnTex.value = sn.tx; tUniforms.uHasSn.value = 1.0; }
      defMesh.renderOrder = (sn && snowCover > 0.05) ? -3.8 : -5.6;

      // 7a. Real Gravity Hydraulic Shallow-Water Runoff & Carved Micro-Basin Filling!
      hydroAcc += dt;
      if (hydroAcc >= 0.025) {
        stepHydrology(hydroAcc, rain, snowCover, lvl, roof, t);
        hydroAcc = 0;
      }
      hydroMesh.visible = hydroMaxW > 0.00045 && snowCover < 0.30;

      // 7b. Sparse-Tile 1024x614 Footprint Material Evolution (< 0.5ms/frame!)
      simAcc += dt;
      if (simAcc > 0.24) {
        const sDt = simAcc;
        simAcc = 0;
        const downpourK = clamp((rain - 0.50) / 0.40, 0, 1);
        const mudWashRate = rain > 0.02 ? (0.045 + rain * 0.14 + downpourK * 0.28) : 0.0;
        const rainSandWash = rain > 0.02 ? (0.025 + rain * 0.10 + downpourK * 0.22) : 0.0;
        const snowFillRate = snow > 0.02 ? (0.055 + snow * 0.18) : 0.0;
        const waveSurge = kind === "island" ? Math.max(0, Math.sin(t * 0.48)) : 0.0;
        const swashReach = kind === "island" ? (0.015 + 0.058 * waveSurge * waveSurge) : 0.016;
        let anyChanged = false;

        for (let tz = 0; tz < TILE_Z; tz++) {
          for (let tx = 0; tx < TILE_X; tx++) {
            const tIdx = tz * TILE_X + tx;
            if (!activeTiles[tIdx]) continue;
            const i0 = Math.max(1, tx * tileW), i1 = Math.min(TX - 2, (tx + 1) * tileW - 1);
            const j0 = Math.max(1, tz * tileH), j1 = Math.min(TZ - 2, (tz + 1) * tileH - 1);
            const wLoc = i1 - i0 + 1;
            let tileAlive = false;

            for (let j = j0; j <= j1; j++) {
              const wz = -((j + 0.5) / TZ) * 3.0;
              for (let i = i0; i <= i1; i++) {
                const cell = j * TX + i;
                const k = cell * 4;
                const h = field[k];
                const mp = field[k + 2];
                const pk = field[k + 3];
                const wx = ((i + 0.5) / TX) * 5.0 - 2.5;
                const gy = gh(wx, wz);
                const inWaveSwash = WS && wx > WX[0] - 0.25 && wx < WX[1] + 0.25 && (!pool || -wz < pool[3] + 0.25) && gy < WS + lvl + swashReach;
                const inRunoff = hydroMaxW > 0.001 && waterDepthAt(wx, wz) > 0.0018;

                if (mp > 0) {
                  let nmp = mp;
                  if (inWaveSwash || inRunoff) nmp *= Math.exp(-sDt * 2.4);
                  else if (mudWashRate > 0) nmp *= Math.exp(-sDt * mudWashRate);
                  if (nmp < 0.008) nmp = 0;
                  if (nmp !== mp) { field[k + 2] = nmp; anyChanged = true; }
                  if (nmp > 0) tileAlive = true;
                }

                const locIdx = (j - j0) * wLoc + (i - i0);
                if (Math.abs(h) < 1e-5) {
                  hTmpTile[locIdx] = 0;
                  continue;
                }
                const avg = (field[k - 4] + field[k + 4] + field[k - TX * 4] + field[k + TX * 4]) * 0.25;
                let nh = h;
                if (pk < 0.5) {
                  // Dry shifting sand: slumps rapidly away (NO persistent prints!)
                  nh = mix(h, avg, clamp(sDt * 1.45, 0, 0.45)) * Math.exp(-sDt * 0.68);
                } else if (pk < 1.5) {
                  // Wet cohesive sand: holds crisp prints until waves, runoff, or rain wash over them!
                  if (inWaveSwash || inRunoff) nh = mix(h, avg, 0.42) * Math.exp(-sDt * 2.0);
                  else if (rainSandWash > 0) nh = mix(h, avg, clamp(sDt * rainSandWash * 1.2, 0, 0.35)) * Math.exp(-sDt * rainSandWash);
                } else if (pk < 2.5) {
                  // Wet mud: holds crisp prints; washes smooth in rain/downpour/runoff
                  if (inWaveSwash || inRunoff) nh = mix(h, avg, 0.40) * Math.exp(-sDt * 1.8);
                  else if (mudWashRate > 0) nh = mix(h, avg, clamp(sDt * mudWashRate, 0, 0.3)) * Math.exp(-sDt * mudWashRate * 0.72);
                } else {
                  // Snow: fresh snowfall layers up & smoothly covers prints!
                  if (snowFillRate > 0) nh = mix(h, avg, clamp(sDt * snowFillRate * 1.4, 0, 0.35)) * Math.exp(-sDt * snowFillRate);
                  else if (rain > 0.02) nh = mix(h, avg, clamp(sDt * rain * 0.3, 0, 0.3)) * Math.exp(-sDt * rain * 0.35);
                }
                if (Math.abs(nh) < 0.00025) nh = 0;
                hTmpTile[locIdx] = nh;
                if (nh !== h) anyChanged = true;
                if (nh !== 0) tileAlive = true;
              }
            }
            for (let j = j0; j <= j1; j++) {
              for (let i = i0; i <= i1; i++) {
                field[(j * TX + i) * 4] = hTmpTile[(j - j0) * wLoc + (i - i0)];
              }
            }
            if (!tileAlive) activeTiles[tIdx] = 0;
          }
        }
        if (anyChanged) fDirty = true;
      }

      // 7c. Track ALL Main Monster footsteps with species-exact anatomical prints + muddy paws!
      const wlNow = WS ? WS + lvl : -9;
      for (const b of beasts) {
        if (!b) continue;
        const inW = b.wet || (b.pos && WS && b.pos.x > WX[0] && b.pos.x < WX[1] && gh(b.pos.x, b.pos.z) < wlNow - 0.02);
        if (inW) b.footMud = Math.max(0, (b.footMud || 0) - dt * 1.4);
        else if (rain > 0.25) b.footMud = Math.max(0, (b.footMud || 0) - dt * (0.04 + rain * 0.08));

        const style = speciesFootStyle(b.title || b.kind || b.who || b.name || kind, true);
        if (b.feet) {
          const footLen = clamp((b.len || 1.3) * 0.145, 0.10, 0.25);
          for (let fi = 0; fi < b.feet.length; fi++) {
            const f = b.feet[fi];
            if (f && f.on && f.w && !f._tSt) {
              f._tSt = true;
              const fx = f.w.x, fz = f.w.z;
              const side = /R|_R|Right/i.test(f.n || "") ? -1 : (fi % 2 === 0 ? 1 : -1);
              const isWetFoot = inW || wet > 0.14 || (b.wetness || 0) > 0.25 || puddleRipple(fx, fz, 0.90, t);
              const res = stampAnatomical(fx, fz, b.yaw || 0, footLen, style, 1.08, wet, snowCover, b.footMud || 0, side);
              const st = surfaceState(fx, fz, wet, snowCover);
              if (res.pickedMud || (isWetFoot && (st.type === "dry_dirt" || st.type === "mud"))) {
                b.footMud = Math.min(1.0, (b.footMud || 0) + 0.45);
              } else if (res.mudUsed > 0) {
                b.footMud = Math.max(0, (b.footMud || 0) - res.mudUsed);
              }
              if (st.type === "dry_sand" && Math.hypot(b.vx || 0, b.vz || 0) > 0.03) {
                puff3D(fx, gh(fx, fz), fz, 4, 0.09);
              }
            } else if (f && !f.on) {
              f._tSt = false;
            }
          }
        }
        if (b.so && b.so.u && b.so.u.uFootMud) {
          b.so.u.uFootMud.value = b.footMud || 0;
        }
      }

      fUpAcc += dt;
      if (fDirty && fUpAcc > 0.055) {
        fTex.needsUpdate = true;
        fDirty = false;
        fUpAcc = 0;
      }

      // Sync uniforms
      tUniforms.uWet.value = wet;
      tUniforms.uSnow.value = snowCover;
      tUniforms.uTime.value = t;
      tUniforms.uLight.value = light;
      tUniforms.uLvl.value = lvl;
      hydroUniforms.uRain.value = rain;
      hydroUniforms.uTime.value = t;
      hydroUniforms.uLight.value = light;
      hydroUniforms.uSnow.value = snowCover;
      hydroUniforms.uLvl.value = lvl;
      if (sun) {
        tUniforms.uSunDir.value.copy(sun.position).sub(sun.target.position).normalize();
        tUniforms.uSunCol.value.copy(sun.color);
        hydroUniforms.uSunDir.value.copy(tUniforms.uSunDir.value);
        hydroUniforms.uSunCol.value.copy(sun.color);
      }
      if (hemi) {
        tUniforms.uSkyCol.value.copy(hemi.color);
        hydroUniforms.uSkyCol.value.copy(hemi.color);
        hydroUniforms.uGndCol.value.copy(hemi.groundColor);
      }

      // 7d. Step Ultra-Fine 3D Sand Grains, Soft Volumetric 3D Dust Motes & Glossy 3D Mud Splatters
      let grainAny = false;
      grainMat.color.setScalar(mix(1.0, 0.68, wet) * (0.36 + 0.72 * light));
      for (let i = 0; i < N_GRAIN; i++) {
        const g = grains[i];
        if (!g.on) continue;
        g.t += dt;
        if (g.t >= g.l) {
          g.on = false; dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
          grainInst.setMatrixAt(i, dummy.matrix); grainAny = true; continue;
        }
        g.vy -= 7.6 * dt; g.vx *= Math.exp(-2.6 * dt); g.vz *= Math.exp(-2.6 * dt);
        g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
        const fl = ghCarved(g.x, g.z) + g.s * 0.45;
        if (g.y < fl) { g.y = fl; g.vy = -g.vy * 0.18; g.vx *= 0.42; g.vz *= 0.42; }
        const fade = clamp((g.l - g.t) / 0.25, 0, 1);
        dummy.position.set(g.x, g.y, g.z); dummy.rotation.set(g.rx * g.t, g.ry * g.t, g.rz * g.t);
        dummy.scale.set(g.s * 1.1 * fade, g.s * 0.8 * fade, g.s * fade); dummy.updateMatrix();
        grainInst.setMatrixAt(i, dummy.matrix); grainAny = true;
      }
      if (grainAny) grainInst.instanceMatrix.needsUpdate = true;

      let moteAny = false;
      moteU.uLight.value = light;
      if (sun) moteU.uSunDir.value.copy(tUniforms.uSunDir.value);
      for (let i = 0; i < N_MOTE; i++) {
        const m = motes[i];
        if (!m.on) continue;
        m.t += dt;
        if (m.t >= m.l) {
          m.on = false; dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
          moteInst.setMatrixAt(i, dummy.matrix); moteAny = true; continue;
        }
        const u = m.t / m.l;
        m.vx *= Math.exp(-3.8 * dt); m.vz *= Math.exp(-3.8 * dt);
        m.vy = (m.vy - 0.16 * dt) * Math.exp(-2.8 * dt);
        m.x += (m.vx + Math.sin(t * 1.5 + i) * 0.014) * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        const sc = mix(m.s0, m.s1, Math.sqrt(u)) * Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * clamp((1.0 - u) * 1.5, 0, 1);
        dummy.position.set(m.x, m.y, m.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(Math.max(0.0001, sc)); dummy.updateMatrix();
        moteInst.setMatrixAt(i, dummy.matrix); moteAny = true;
      }
      if (moteAny) moteInst.instanceMatrix.needsUpdate = true;

      let mudAny = false;
      mudMat.color.setHex(0x22150a).multiplyScalar(0.35 + 0.72 * light);
      for (let i = 0; i < N_MUD; i++) {
        const m = muds[i];
        if (!m.on) continue;
        m.t += dt;
        if (m.t >= m.l) {
          m.on = false; dummy.position.set(0, -9, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix();
          mudInst.setMatrixAt(i, dummy.matrix); mudAny = true; continue;
        }
        m.vy -= 8.6 * dt; m.vx *= Math.exp(-1.5 * dt); m.vz *= Math.exp(-1.5 * dt);
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
        const fl = ghCarved(m.x, m.z) + m.s * 0.35;
        if (m.y < fl) { m.y = fl; m.vy = 0; m.vx *= 0.2; m.vz *= 0.2; m.t += dt * 3.5; }
        const spd = Math.hypot(m.vx, m.vy, m.vz);
        const stretch = clamp(1.0 + spd * 0.55, 1.0, 2.3);
        const fade = clamp((m.l - m.t) / 0.20, 0, 1);
        dummy.position.set(m.x, m.y, m.z);
        if (spd > 0.08) {
          tmpAxis.set(m.vx / spd, m.vy / spd, m.vz / spd);
          dummy.quaternion.setFromUnitVectors(upVec, tmpAxis);
        } else dummy.quaternion.identity();
        const r = m.s * fade;
        dummy.scale.set(r / Math.sqrt(stretch), r * stretch, r / Math.sqrt(stretch)); dummy.updateMatrix();
        mudInst.setMatrixAt(i, dummy.matrix); mudAny = true;
      }
      if (mudAny) mudInst.instanceMatrix.needsUpdate = true;
    }

    return {
      step,
      stamp,
      stampAnatomical,
      speciesFootStyle,
      washSplash,
      puddleRipple,
      surfaceState,
      materialAt,
      ghCarved,
      sampleBasinOffset,
      waterDepthAt,
      puff3D,
      syncBlood3D,
      basinCount: basinList.length,
      basins: basinList,
      get hydroMaxDepth() { return hydroMaxW; },
      get drainedToPool() { return drainedVolume; },
      get rippleCount() { return ripCount; },
      triCount: MX * MZ * 2,
      grainCount: N_GRAIN,
      moteCount: N_MOTE,
      mudCount: N_MUD,
      field,
      TX, TZ,
      defMesh,
      hydroMesh,
    };
  }

  window.Terrain3D = { make };
})();
