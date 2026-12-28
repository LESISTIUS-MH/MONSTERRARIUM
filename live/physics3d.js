/* Unified Real 3D Gravity, Collision & Exact Mesh-Boundary Physics Solver (Physics3D)
   Runs 100% deterministically in pure JS (works cleanly over both file:// and http:// with zero WASM/CORS blocks).
   - Real gravity (G = 9.81 m/s^2 scaled consistently to 1:15 monster vivarium scale = 7.4 m/s^2)
   - Exact aquarium glass box reflection & containment driven by Bounds3D extremal skinned vertices
   - Exact carved 3D terrain heightfield normal contact, friction, restitution & slope sliding
   - Exact rigid wood/rock SDF deflection (Obstacles3D) for flying/skidding/falling bodies & ragdoll limbs
   - Real Archimedean fluid buoyancy & quadratic hydrodynamic drag on water entry
   - Mass-scaled per-part plant stem/leaf force solver (tiny bugs ~0.06x, medium prey ~0.45x, Main Monsters ~1.25x) */
(() => {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, t) => a + (b - a) * t;

  const G_TANK = 7.6; // 1:15 Froude-scaled physical gravity in vivarium meters/s^2

  /** Compute real 3D terrain surface normal at (x, z) using carved terrain height if available */
  function terrainNormal(ghFn, x, z, e = 0.04) {
    const hx = (ghFn(x + e, z) - ghFn(x - e, z)) / (2 * e);
    const hz = (ghFn(x, z + e) - ghFn(x, z - e)) / (2 * e);
    const l = Math.hypot(hx, 1.0, hz) || 1.0;
    return [-hx / l, 1.0 / l, -hz / l];
  }

  /** Step a ballistic / thrown / falling / sliding 3D rigid body with exact glass, terrain, rock-SDF, and water physics.
   *  body: { x, y, z, vx, vy, vz, rad, mass, restitution, friction, exactBounds }
   *  ctx:  { gh, obs3D, ws, wx, poolZ, lvl, pad }
   *  Returns { hitGlass, hitGround, hitWater, hitRock, impactSpeed } */
  function stepBallistic(body, dt, ctx) {
    const { gh, obs3D, ws = 0, wx = [-2.5, 2.5], poolZ = 3.0, lvl = 0, pad = 0.03 } = ctx || {};
    const B = window.Bounds3D;
    const G = B ? B.GLASS : { minX: -2.45, maxX: 2.45, minZ: -2.93, maxZ: -0.07, maxY: 3.86 };
    const rad = clamp(body.rad || 0.12, 0.02, 0.65);
    const mass = clamp(body.mass || 0.6, 0.05, 4.0);
    const rest = body.restitution ?? 0.34;
    const fric = body.friction ?? 0.58;
    const wl = ws ? ws + lvl : -9;

    const inPoolXZ = ws > 0 && body.x > wx[0] && body.x < wx[1] && -body.z < poolZ;
    const subDepth = inPoolXZ ? (wl - (body.y - rad * 0.5)) : -1;
    const inWater = subDepth > 0;

    // Gravity + Archimedean buoyancy + quadratic drag
    let ay = -G_TANK;
    if (inWater) {
      const subFrac = clamp(subDepth / Math.max(0.06, rad * 1.8), 0, 1);
      const buoyAcc = G_TANK * (body.buoyancy ?? 1.08) * subFrac;
      ay += buoyAcc;
      const drag = Math.exp(-(2.4 + 2.2 / Math.sqrt(mass)) * dt);
      body.vx *= drag;
      body.vy *= drag;
      body.vz *= drag;
    } else {
      const airDrag = Math.exp(-(0.18 + 0.14 / Math.sqrt(mass)) * dt);
      body.vx *= airDrag;
      body.vz *= airDrag;
    }

    body.vy += ay * dt;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.z += body.vz * dt;

    let hitGlass = false, hitGround = false, hitWater = false, hitRock = false, impactSpeed = 0;

    // 1. Exact aquarium glass wall containment + velocity reflection
    const hx = body.exactBounds && body.exactBounds.valid ? Math.max(rad, body.exactBounds.halfX) : rad;
    const hz = body.exactBounds && body.exactBounds.valid ? Math.max(rad, body.exactBounds.halfZ) : rad;
    const hy = body.exactBounds && body.exactBounds.valid ? Math.max(rad, body.exactBounds.halfY) : rad;
    const x0 = G.minX + pad + hx * 0.88, x1 = G.maxX - pad - hx * 0.88;
    const z0 = G.minZ + pad + hz * 0.88, z1 = G.maxZ - pad - hz * 0.88;
    const y1 = G.maxY - pad - hy * 0.85;

    if (body.x < x0) { body.x = x0; if (body.vx < 0) { impactSpeed = Math.max(impactSpeed, -body.vx); body.vx = -body.vx * (rest + 0.12); hitGlass = true; } }
    else if (body.x > x1) { body.x = x1; if (body.vx > 0) { impactSpeed = Math.max(impactSpeed, body.vx); body.vx = -body.vx * (rest + 0.12); hitGlass = true; } }
    if (body.z < z0) { body.z = z0; if (body.vz < 0) { impactSpeed = Math.max(impactSpeed, -body.vz); body.vz = -body.vz * (rest + 0.12); hitGlass = true; } }
    else if (body.z > z1) { body.z = z1; if (body.vz > 0) { impactSpeed = Math.max(impactSpeed, body.vz); body.vz = -body.vz * (rest + 0.12); hitGlass = true; } }
    if (body.y > y1) { body.y = y1; if (body.vy > 0) { body.vy = -body.vy * 0.25; hitGlass = true; } }

    // 2. Rigid rock/log/trunk 3D SDF deflection
    if (obs3D && obs3D.sampleSDF && obs3D.gradSDF) {
      const gy = gh ? gh(body.x, body.z) : 0;
      if (body.y < gy + 0.48) {
        const dObs = obs3D.sampleSDF(body.x, body.z);
        const minR = clamp(rad * 0.85, 0.05, 0.28);
        if (dObs < minR) {
          const [nx, nz] = obs3D.gradSDF(body.x, body.z);
          const pen = minR - dObs;
          body.x += nx * pen;
          body.z += nz * pen;
          const vn = body.vx * nx + body.vz * nz;
          if (vn < 0) {
            impactSpeed = Math.max(impactSpeed, -vn);
            body.vx -= (1 + rest) * vn * nx;
            body.vz -= (1 + rest) * vn * nz;
            hitRock = true;
          }
        }
      }
    }

    // 3. Exact 3D terrain heightfield normal collision, bounce & slope friction
    if (gh) {
      const gy = gh(body.x, body.z);
      const floorY = gy + rad * 0.72;
      if (body.y < floorY) {
        const [nx, ny, nz] = terrainNormal(gh, body.x, body.z);
        body.y = floorY;
        const vn = body.vx * nx + body.vy * ny + body.vz * nz;
        if (vn < 0) {
          impactSpeed = Math.max(impactSpeed, -vn);
          const bounce = -vn > 0.45 ? rest : 0.0;
          body.vx -= (1 + bounce) * vn * nx;
          body.vy -= (1 + bounce) * vn * ny;
          body.vz -= (1 + bounce) * vn * nz;
          // Tangential ground friction
          const fr = Math.exp(-fric * 8.0 * dt);
          body.vx *= fr;
          body.vz *= fr;
          hitGround = true;
        }
      }
    }

    if (inWater && !body._wasWater) {
      hitWater = true;
      impactSpeed = Math.max(impactSpeed, Math.hypot(body.vx, body.vy, body.vz));
    }
    body._wasWater = inWater;

    return { hitGlass, hitGround, hitWater, hitRock, impactSpeed, inWater };
  }

  /** Mass-scaled plant push strength so tiny insects barely rustle a leaf while giant herbivores & Main Monsters part bushes wide open */
  function plantMassFactor(len, h, massHint, isBig) {
    if (isBig) return clamp(1.0 + (len || 1.2) * 0.22, 1.0, 1.45);
    const vol = (len || 0.4) * (h || 0.25);
    if (massHint !== undefined && massHint !== null) {
      if (massHint <= 0.14) return clamp(0.05 + massHint * 0.45, 0.05, 0.12);
      if (massHint <= 0.42) return clamp(0.24 + massHint * 0.72, 0.25, 0.55);
      return clamp(0.55 + massHint * 0.36, 0.55, 0.96);
    }
    if (vol < 0.04) return 0.08;
    if (vol < 0.14) return 0.38;
    return clamp(0.60 + vol * 0.55, 0.60, 0.95);
  }

  /** Per-species canonical Monster Hunter weight (kg) and tissue/armor density (water = 1.0).
   *  density < 1.0 => buoyant (floats); density ~ 1.0 => neutral (must paddle); density > 1.08 => sinks in water! */
  const SPECIES_PHYS = {
    larinoth:        { massKg: 14000, density: 1.12 },
    popo:            { massKg: 5800,  density: 1.04 },
    aptonoth:        { massKg: 4200,  density: 1.02 },
    apceros:         { massKg: 3800,  density: 1.24 }, // heavy rock-like carapace -> sinks!
    rhenoplos:       { massKg: 1850,  density: 1.20 }, // dense horned plate armor -> sinks!
    slagtoth:        { massKg: 1400,  density: 1.02 },
    epioth:          { massKg: 1200,  density: 0.99 },
    small_plesioth:  { massKg: 650,   density: 1.00 },
    pokara:          { massKg: 520,   density: 0.96 },
    ludroth:         { massKg: 420,   density: 0.98 },
    uroktor:         { massKg: 340,   density: 1.05 },
    small_brachydios:{ massKg: 680,   density: 1.14 },
    cephalos:        { massKg: 480,   density: 1.06 },
    delex:           { massKg: 260,   density: 1.05 },
    bullfango:       { massKg: 320,   density: 1.04 },
    mosswine:        { massKg: 240,   density: 0.98 },
    blango:          { massKg: 260,   density: 1.02 },
    conga:           { massKg: 280,   density: 1.01 },
    kokomoa:         { massKg: 110,   density: 0.98 },
    anteka:          { massKg: 210,   density: 0.96 },
    kelbi:           { massKg: 115,   density: 0.95 },
    kelbi_female:    { massKg: 105,   density: 0.95 },
    moofah:          { massKg: 130,   density: 0.88 }, // thick buoyant fleece
    burukku:         { massKg: 140,   density: 0.96 },
    erupe:           { massKg: 125,   density: 0.95 },
    gargwa:          { massKg: 185,   density: 0.86 }, // buoyant feathers/air sacs
    jaggia:          { massKg: 240,   density: 0.98 },
    jaggi:           { massKg: 125,   density: 0.97 },
    baggi:           { massKg: 135,   density: 0.97 },
    wroggi:          { massKg: 130,   density: 0.97 },
    maccao:          { massKg: 115,   density: 0.96 },
    velociprey:      { massKg: 110,   density: 0.96 },
    genprey:         { massKg: 115,   density: 0.96 },
    ioprey:          { massKg: 120,   density: 0.97 },
    giaprey:         { massKg: 112,   density: 0.96 },
    zamite:          { massKg: 165,   density: 1.00 },
    remobra:         { massKg: 95,    density: 0.84 }, // hollow wyvern bones
    egyurasu:        { massKg: 110,   density: 0.85 },
    hermitaur:       { massKg: 210,   density: 1.32 }, // heavy skull shell -> sinks to seabed
    ceanataur:       { massKg: 230,   density: 1.30 },
    kusubami:        { massKg: 22,    density: 1.04 },
    konchu:          { massKg: 28,    density: 0.92 }, // buoyant curled shell
    hornetaur:       { massKg: 6,     density: 0.72 }, // surface strider
    vespoid:         { massKg: 5,     density: 0.74 },
    bnahabra:        { massKg: 3.5,   density: 0.72 },
    altaroth:        { massKg: 8,     density: 0.82 },
    giggi:           { massKg: 14,    density: 0.96 },
  };

  function speciesPhysics(name, len = 0.5, h = 0.28, tinyMeal = false) {
    const n = String(name || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
    let entry = SPECIES_PHYS[n];
    if (!entry) {
      for (const k of Object.keys(SPECIES_PHYS)) {
        if (n.startsWith(k)) { entry = SPECIES_PHYS[k]; break; }
      }
    }
    if (entry) {
      return {
        massKg: entry.massKg,
        density: entry.density,
        buoyFactor: clamp(1.0 / entry.density, 0.72, 1.42),
      };
    }
    const vol = Math.max(0.002, (len || 0.5) * (h || 0.28) * Math.min(len || 0.5, h || 0.28));
    const estKg = tinyMeal ? clamp(vol * 180, 2, 35) : clamp(vol * 9200, 45, 4500);
    const dens = tinyMeal ? 0.82 : 0.98;
    return { massKg: estKg, density: dens, buoyFactor: clamp(1.0 / dens, 0.75, 1.35) };
  }

  const PREDATOR_STRENGTH = {
    glavenus:   6800,
    brachydios: 6400,
    lagiacrus:  6200,
    plesioth:   5400,
    blangonga:  4200,
    daimyo:     3800,
    nargacuga:  2600,
    mizutsune:  2400,
  };

  function predatorStrength(who) {
    const k = String(who || "").toLowerCase();
    for (const n of Object.keys(PREDATOR_STRENGTH)) {
      if (k.includes(n)) return PREDATOR_STRENGTH[n];
    }
    return 4000;
  }

  /** Compute realistic throw vs heave vs topple profile from real prey massKg & predator strengthKg.
   *  - ratio <= 0.45: "throw" (light/medium prey flies cleanly with moderate roll, never helicopter spin)
   *  - 0.45 < ratio <= 1.0: "heave" (heavy prey gets a short low heave with slow heavy roll)
   *  - ratio > 1.0: "topple" (colossal prey like 14t Larinoth cannot be yeeted; yanked/toppled beside predator!) */
  function throwProfile(massKg, strengthKg) {
    const m = Math.max(2, massKg || 400);
    const s = Math.max(800, strengthKg || 4000);
    const ratio = m / s;
    if (ratio > 1.0) {
      return {
        mode: "topple",
        ratio,
        distScale: clamp(0.24 / Math.sqrt(ratio), 0.14, 0.28),
        arcHeight: clamp(0.14 / Math.sqrt(ratio), 0.08, 0.18),
        maxSpin: clamp(0.45 / Math.sqrt(ratio), 0.18, 0.45),
        gravScale: 1.35,
      };
    }
    if (ratio > 0.45) {
      const u = (ratio - 0.45) / 0.55;
      return {
        mode: "heave",
        ratio,
        distScale: mix(0.72, 0.36, u),
        arcHeight: mix(0.34, 0.18, u),
        maxSpin: mix(1.05, 0.45, u),
        gravScale: mix(1.12, 1.30, u),
      };
    }
    const u = clamp(ratio / 0.45, 0, 1);
    return {
      mode: "throw",
      ratio,
      distScale: mix(1.22, 0.78, u),
      arcHeight: mix(0.58, 0.36, u),
      maxSpin: mix(2.15, 1.10, u),
      gravScale: mix(0.95, 1.10, u),
    };
  }

  window.Physics3D = {
    G_TANK,
    terrainNormal,
    stepBallistic,
    plantMassFactor,
    speciesPhysics,
    predatorStrength,
    throwProfile,
  };
})();
