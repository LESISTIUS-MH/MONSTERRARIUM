/* Monster-Scale Real 3D Shallow-Water Wave Physics, Advected Whitewater Foam, Physically-Based WebGL Water & Real 3D Glass Panels.
   - 240x144 2D shallow-water wave PDE tuned to 1:15 monster-scale Froude gravity physics (heavy rolling waves, real shallow refraction, glass reflection, beach swash)
   - Persistent 2D whitewater / surf foam buffer (fTex) seeded by Kelvin V-wakes, diving splashes, steep crests, and shoreline swash, rendered with lacy bubbly seafoam
   - 3D subdivided water surface mesh (240x144 = 34,560 vertices) with Gerstner-pinched swell + 8-octave infinite-resolution high-frequency wind capillary chop (22..220)
   - Schlick Fresnel room/window/sky reflections + crisp GGX sun sparkles + Beer-Lambert depth absorption
   - Razor-thin monster-scale 2-3mm front-glass & side-glass cross-section water walls following live H(x,z) and rain water-level rise (+5% / +10%)
   - 3D underwater floor caustics modulated live by 2D wave surface curvature (Laplacian of H)
   - Real 3D bevelled aquarium glass panes & corner pillars when full3D is active */
(function () {
"use strict";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;

const PALETTE = {
  field:      { shallow: [0.22, 0.66, 0.68], deep: [0.03, 0.18, 0.22], glass: [0.05, 0.24, 0.25], men: [0.68, 0.88, 0.88], caustic: 0.48 },
  paludarium: { shallow: [0.26, 0.64, 0.60], deep: [0.04, 0.20, 0.22], glass: [0.10, 0.32, 0.30], men: [0.68, 0.86, 0.84], caustic: 0.44 },
  island:     { shallow: [0.24, 0.78, 0.84], deep: [0.03, 0.26, 0.36], glass: [0.08, 0.42, 0.48], men: [0.74, 0.92, 0.96], caustic: 0.55 },
  desert:     { shallow: [0.32, 0.62, 0.52], deep: [0.07, 0.22, 0.20], glass: [0.14, 0.34, 0.30], men: [0.70, 0.82, 0.76], caustic: 0.38 },
  jungle:     { shallow: [0.20, 0.52, 0.40], deep: [0.04, 0.16, 0.13], glass: [0.09, 0.26, 0.21], men: [0.58, 0.72, 0.62], caustic: 0.34 },
  jurassic:   { shallow: [0.28, 0.44, 0.30], deep: [0.07, 0.14, 0.10], glass: [0.12, 0.22, 0.15], men: [0.56, 0.60, 0.48], caustic: 0.30 },
  peaks:      { shallow: [0.26, 0.68, 0.68], deep: [0.05, 0.22, 0.26], glass: [0.10, 0.34, 0.36], men: [0.70, 0.86, 0.88], caustic: 0.44 },
  tundra:     { shallow: [0.22, 0.44, 0.54], deep: [0.04, 0.12, 0.19], glass: [0.08, 0.22, 0.30], men: [0.68, 0.80, 0.88], caustic: 0.24 },
};

function make(T, o) {
  const { scene, gh, WS, WX, pool, gg, kind, sun, hemi, full3D } = o;
  if (!WS || WS <= 0) return null;

  // Extend mesh slightly past WX into rising banks so the water edge meets 3D terrain organically (extra beach run-up room on Deserted Island!)
  const isIsland = kind === "island";
  const x0 = Math.max(-2.495, WX ? WX[0] - 0.22 : -2.495);
  const x1 = Math.min(2.495, WX ? WX[1] + (isIsland ? 0.68 : 0.22) : 2.495);
  const zBack = pool ? -Math.min(2.995, pool[3] + (isIsland ? 0.30 : 0.14)) : -2.995;
  const zFront = -0.002;
  const spanX = x1 - x0, spanZ = zFront - zBack;
  if (spanX < 0.08 || spanZ < 0.08) return null;
  // Directional river current (Misty Peaks flows steadily left -> right from the waterfall outflow; ambient life is unaffected)
  const flowX = kind === "peaks" ? 0.44 : 0.0;
  const flowZ = 0.0;

  const NX = 240, NZ = 144, N = NX * NZ;
  const dx = spanX / (NX - 1), dz = spanZ / (NZ - 1);
  const H = new Float32Array(N);      // wave height displacement (m)
  const V = new Float32Array(N);      // vertical velocity (m/s)
  const F = new Float32Array(N);      // persistent whitewater / surf foam (0..1)
  const F2 = new Float32Array(N);     // foam diffusion scratch
  const D = new Float32Array(N);      // static water depth WS - gh(x, z)
  const OPEN = new Uint8Array(N);     // 1 where currently submerged (updates as rain raises lvl)

  for (let j = 0; j < NZ; j++) {
    const z = zBack + j * dz;
    for (let i = 0; i < NX; i++) {
      const x = x0 + i * dx;
      const dep = WS - gh(x, z);
      const k = j * NX + i;
      D[k] = dep;
      OPEN[k] = dep > 0.004 ? 1 : 0;
    }
  }

  const mkTex = buf => {
    const t = new T.DataTexture(buf, NX, NZ, T.RedFormat, T.FloatType);
    t.minFilter = t.magFilter = T.LinearFilter;
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const hTex = mkTex(H);
  const dTex = mkTex(D);
  const fTex = mkTex(F);

  const pal = PALETTE[kind] || PALETTE.field;
  const cShallow = new T.Color(...pal.shallow);
  const cDeep = new T.Color(...pal.deep);
  const cGlass = new T.Color(...pal.glass);
  const cMen = new T.Color(...pal.men);
  const sunDir = sun ? sun.position.clone().sub(sun.target.position).normalize() : new T.Vector3(-0.3, 0.9, 0.2).normalize();

  // 32-slot exact per-raindrop expanding capillary ripple buffer directly on the main pool surface!
  const MAX_RRIP = 32;
  const rRipBuf = Array.from({ length: MAX_RRIP }, () => new T.Vector4(99, 99, -99, 0));
  let rRipCur = 0, rRipCount = 0;
  function rainRipple(x, z, strength = 1.0, curTime = uniforms.uTime.value) {
    if (x < x0 || x > x1 || z < zBack || z > zFront) return false;
    rRipBuf[rRipCur].set(x, z, curTime, clamp(strength, 0.25, 1.4));
    rRipCur = (rRipCur + 1) % MAX_RRIP;
    rRipCount++;
    return true;
  }

  const uniforms = {
    uH: { value: hTex },
    uD: { value: dTex },
    uF: { value: fTex },
    uRRip: { value: rRipBuf },
    uLvl: { value: 0 },
    uWS: { value: WS },
    uTime: { value: 0 },
    uIce: { value: 0 },
    uLight: { value: 1 },
    uTremor: { value: 0 },
    uFull: { value: full3D ? 1.0 : 0.0 },
    uFlow: { value: new T.Vector2(flowX, flowZ) },
    uBeach: { value: isIsland ? 1.0 : 0.0 },
    uSwash: { value: 0.0 },
    uSwashHi: { value: 0.0 },
    uSwashVel: { value: 0.0 },
    uTexel: { value: new T.Vector2(1 / NX, 1 / NZ) },
    uSpan: { value: new T.Vector2(spanX, spanZ) },
    uBounds: { value: new T.Vector4(x0, x1, zBack, zFront) },
    uSunDir: { value: sunDir },
    uSunCol: { value: new T.Color(0xfff4de) },
    uSkyCol: { value: new T.Color(0xdcebf2) },
    uGndCol: { value: new T.Color(0x5a5a34) },
    uShallow: { value: cShallow },
    uDeep: { value: cDeep },
    uGlass: { value: cGlass },
    uMen: { value: cMen },
    uCaustic: { value: pal.caustic },
  };

  // ---- 1. Real 3D High-Resolution Subdivided Water Surface Mesh (240 x 144 = 34,560 vertices)
  const surfGeo = new T.BufferGeometry();
  const sPos = new Float32Array(N * 3), sUv = new Float32Array(N * 2);
  const sIdx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
  for (let j = 0; j < NZ; j++) {
    const z = zBack + j * dz, v = j / (NZ - 1);
    for (let i = 0; i < NX; i++) {
      const x = x0 + i * dx, u = i / (NX - 1), k = j * NX + i;
      sPos[k * 3] = x; sPos[k * 3 + 1] = WS; sPos[k * 3 + 2] = z;
      sUv[k * 2] = u; sUv[k * 2 + 1] = v;
    }
  }
  let p = 0;
  for (let j = 0; j < NZ - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
      sIdx[p++] = a; sIdx[p++] = c; sIdx[p++] = b;
      sIdx[p++] = b; sIdx[p++] = c; sIdx[p++] = d;
    }
  }
  surfGeo.setAttribute("position", new T.BufferAttribute(sPos, 3));
  surfGeo.setAttribute("uv", new T.BufferAttribute(sUv, 2));
  surfGeo.setIndex(new T.BufferAttribute(sIdx, 1));

  const surfMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms,
    vertexShader: `
      uniform sampler2D uH, uD;
      uniform float uLvl, uWS, uTime, uIce, uBeach, uSwash;
      uniform vec2 uFlow;
      out vec2 vUv;
      out vec3 vWorld;
      out float vH;
      out float vSwash;
      void main() {
        vUv = uv;
        float baseDep = texture(uD, uv).r + uLvl;
        // Deserted Island: realistic ebb-and-flow ocean beach waves peeling obliquely onto the sloping sand and receding!
        float sw = 0.0;
        if (uBeach > 0.5) {
          float peel = position.z * 0.48 + sin(position.z * 2.1 + uTime * 0.22) * 0.25;
          float ph1 = uTime * 0.94 - position.x * 1.35 + peel;
          float ph2 = uTime * 0.58 - position.x * 0.85 - peel * 0.5;
          // Wave set envelope: rolling surges alternating with calmer lulls
          float setEnv = 0.65 + 0.35 * sin(uTime * 0.27 + 0.8);
          float shoal = smoothstep(0.55, 0.02, max(baseDep, 0.0));
          float runup = (pow(0.5 + 0.5 * sin(ph1), 1.85) - 0.34) * 0.052 * setEnv + (0.5 + 0.5 * sin(ph2) - 0.45) * 0.018;
          sw = (runup * (0.35 + 0.65 * shoal) + uSwash * shoal * 0.45) * (1.0 - uIce);
        }
        vSwash = sw;
        float dep = baseDep + sw;
        float shore = smoothstep(-0.01, 0.055, dep);
        float simH = texture(uH, uv).r;
        vec2 fp = position.xz - uFlow * uTime;
        // Monster-scale multi-directional Gerstner-pinched beach swell (advected shoreward on Island, downstream on Peaks)
        vec2 swp = uBeach > 0.5 ? vec2(position.x - uTime * 0.34, position.z) : fp;
        float w1 = 0.5 + 0.5 * sin(swp.x * 5.8 + swp.y * 2.4 + uTime * 1.15);
        float w2 = 0.5 + 0.5 * sin(swp.x * 9.6 - swp.y * 6.8 - uTime * 1.55);
        float w3 = 0.5 + 0.5 * sin(swp.x * 16.5 + swp.y * 12.0 + uTime * 2.05);
        float swellAmp = uBeach > 0.5 ? 1.55 : 1.0;
        float swell = ((pow(w1, 1.7) - 0.42) * 0.0028 + (pow(w2, 1.6) - 0.42) * 0.0016 + (pow(w3, 1.5) - 0.42) * 0.0008) * swellAmp * (1.0 - uIce);
        float h = (simH + swell) * shore + sw * smoothstep(-0.055, 0.02, dep);
        vH = h;
        vec3 wp = vec3(position.x, uWS + uLvl + h, position.z);
        vWorld = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uH, uD, uF;
      uniform vec4 uRRip[${MAX_RRIP}];
      uniform float uLvl, uWS, uTime, uIce, uLight, uTremor, uFull, uBeach, uSwashVel;
      uniform vec2 uTexel, uSpan, uFlow;
      uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uShallow, uDeep;
      in vec2 vUv;
      in vec3 vWorld;
      in float vH;
      in float vSwash;
      out vec4 o;

      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      // 8-octave monster-scale wind chop + fine capillary wavelets (freq 22..220: crisp ocean/beach slice even at 6x zoom!)
      vec2 microGrad(vec2 p, float t) {
        vec2 g = vec2(0.0);
        float a1 = dot(p, vec2(22.0, 11.5)) + t * 1.95;
        g += vec2(22.0, 11.5) * cos(a1) * 0.00042;
        float a2 = dot(p, vec2(-18.5, 27.0)) - t * 2.35;
        g += vec2(-18.5, 27.0) * cos(a2) * 0.00034;
        float a3 = dot(p, vec2(36.0, -29.0)) + t * 2.90;
        g += vec2(36.0, -29.0) * cos(a3) * 0.00021;
        float a4 = dot(p, vec2(-52.0, -41.0)) - t * 3.65;
        g += vec2(-52.0, -41.0) * cos(a4) * 0.00014;
        float a5 = dot(p, vec2(78.0, 62.0)) + t * 4.50;
        g += vec2(78.0, 62.0) * cos(a5) * 0.000085;
        float a6 = dot(p, vec2(-114.0, 88.0)) - t * 5.60;
        g += vec2(-114.0, 88.0) * cos(a6) * 0.000050;
        float a7 = dot(p, vec2(162.0, -124.0)) + t * 6.90;
        g += vec2(162.0, -124.0) * cos(a7) * 0.000028;
        float a8 = dot(p, vec2(-220.0, -175.0)) - t * 8.40;
        g += vec2(-220.0, -175.0) * cos(a8) * 0.000016;
        // Subtle acoustic thunder micro-tremor ripple
        if (uTremor > 0.005) {
          float th = dot(p, vec2(145.0, 130.0)) + t * 26.0;
          g += vec2(145.0, 130.0) * cos(th) * 0.00016 * uTremor;
        }
        return g;
      }

      // Bubbly lacy seafoam pattern (advects cleanly with river current when uFlow != 0)
      float seafoam(vec2 p, float t, vec2 fl) {
        vec2 fp = p - fl * t;
        vec2 drift = fp * 18.0 + vec2(t * 0.16, -t * 0.11);
        float c1 = n2(drift);
        float c2 = n2(drift * 2.6 + vec2(4.2, -2.7) - t * 0.18);
        float c3 = n2(drift * 6.4 - vec2(1.9, 5.3));
        float lace = c1 * 0.45 + c2 * 0.35 + c3 * 0.20;
        return smoothstep(0.32, 0.72, lace);
      }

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

      void main() {
        float dep = texture(uD, vUv).r + uLvl + vH;
        // Tuck water surface flush into the 3D terrain slope (depth buffer clips cleanly with zero gap to land!)
        if (dep <= -0.005) discard;
        float shoreEdge = smoothstep(-0.004, 0.014, dep);
        float calm = 1.0 - clamp(uIce * 2.5, 0.0, 1.0);
        float flowSpd = length(uFlow);
        // River current slows smoothly near shallow banks
        vec2 locFlow = uFlow * smoothstep(0.01, 0.22, dep);

        float hL = texture(uH, vUv - vec2(uTexel.x, 0.0)).r;
        float hR = texture(uH, vUv + vec2(uTexel.x, 0.0)).r;
        float hD = texture(uH, vUv - vec2(0.0, uTexel.y)).r;
        float hU = texture(uH, vUv + vec2(0.0, uTexel.y)).r;
        float dHdx = (hR - hL) / (2.0 * uTexel.x * uSpan.x);
        float dHdz = (hU - hD) / (2.0 * uTexel.y * uSpan.y);
        float slope = length(vec2(dHdx, dHdz));

        vec2 mg = microGrad(vWorld.xz - locFlow * uTime, uTime) * calm;
        // Exact per-raindrop physical expanding concentric capillary ripples on the main pool surface (pure optical normal refraction/reflection!)
        if (calm > 0.1 && dep > 0.008) {
          for (int ri = 0; ri < ${MAX_RRIP}; ri++) {
            vec4 rp = uRRip[ri];
            float age = uTime - rp.z;
            if (age <= 0.0 || age > 1.25 || rp.w <= 0.01) continue;
            vec2 dv = vWorld.xz - rp.xy;
            float dist = length(dv);
            float front = age * 0.26;
            if (dist > front + 0.085) continue;
            float dr = dist - front;
            float env = exp(-dr * dr * 1150.0) * exp(-age * 2.6) * smoothstep(0.0, 0.035, age) * rp.w;
            if (dist > 0.0006) mg += (dv / dist) * (cos(dr * 150.0) * env * 0.26);
          }
        }
        if (flowSpd > 0.01) {
          // Directional river current ribbons flowing smoothly left -> right (+X)
          vec2 rp = vWorld.xz - locFlow * uTime * 1.15;
          float r1 = sin(rp.x * 13.0 + sin(rp.y * 9.0 + uTime * 0.6) * 1.6);
          float r2 = sin(rp.x * 26.0 - rp.y * 8.0 + sin(rp.y * 14.0 - uTime * 0.8) * 1.1);
          mg += vec2(r1 * 0.014 + r2 * 0.010, cos(rp.y * 18.0 + rp.x * 5.0) * 0.016) * (flowSpd * 2.1) * smoothstep(0.02, 0.24, dep) * calm;
        }
        vec3 N = normalize(vec3(-(dHdx * 2.15 + mg.x), 1.0, -(dHdz * 2.15 + mg.y)));
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;

        // Schlick Fresnel (IOR 1.333 -> F0 = 0.0204)
        float ndv = max(dot(N, V), 0.001);
        float F = 0.0204 + 0.9796 * pow(1.0 - ndv, 5.0);

        vec3 R = reflect(-V, N);
        vec3 refl = envReflect(R);
        vec3 Hvec = normalize(uSunDir + V);
        float ndh = max(dot(N, Hvec), 0.0);
        float specTight = pow(ndh, 460.0) * 2.6 * calm;
        float specBroad = pow(ndh, 48.0) * 0.24 * calm;
        vec3 spec = uSunCol * (specTight + specBroad) * (0.25 + 0.85 * uLight);

        float absF = 1.0 - exp(-max(dep, 0.0) * 2.3);
        vec3 bodyCol = mix(uShallow, uDeep, smoothstep(0.03, 0.70, dep)) * (0.28 + 0.78 * uLight);

        // Persistent advected whitewater + breaking wave crest foam + beach shoreline swash + river current foam ribbons
        float advFoam = texture(uF, vUv).r;
        float lace = seafoam(vWorld.xz, uTime, locFlow);
        float swashWave = 0.5 + 0.5 * sin(uTime * 1.45 + vWorld.z * 5.2 + vWorld.x * 3.1);
        float shoreSwash = (1.0 - smoothstep(0.0, 0.034 + 0.016 * swashWave, max(dep, 0.0))) * (0.45 + 0.55 * lace);
        // Deserted Island curling surf lip & bubbly swash lace that surges up the beach and stretches during backwash ebb!
        if (uBeach > 0.5) {
          float surgeBoost = clamp(0.45 + uSwashVel * 6.5 + vSwash * 14.0, 0.25, 1.35);
          float surfLip = (1.0 - smoothstep(0.0, 0.068 * surgeBoost, max(dep, 0.0))) * (0.55 + 0.45 * lace);
          float breaker = smoothstep(0.014, 0.048, vSwash) * smoothstep(0.32, 0.06, max(dep, 0.0)) * lace * 0.72;
          shoreSwash = max(shoreSwash, surfLip * 0.92 + breaker);
        }
        float crestFoam = smoothstep(0.005, 0.020, max(0.0, vH) + slope * 0.038) * (0.35 + 0.65 * lace);
        float wakeFoam = smoothstep(0.04, 0.52, advFoam) * (0.38 + 0.62 * lace);
        float riverRibbon = 0.0;
        if (flowSpd > 0.01) {
          vec2 qp = vWorld.xz - locFlow * uTime * 1.1;
          float str1 = n2(vec2(qp.x * 3.2, qp.y * 13.5 + sin(qp.x * 2.4) * 0.8));
          float str2 = n2(vec2(qp.x * 6.8 + 4.1, qp.y * 24.0 - uTime * 0.35));
          float downFade = smoothstep(-1.4, -0.45, vWorld.x) * (0.55 + 0.45 * smoothstep(2.4, -0.5, vWorld.x));
          riverRibbon = smoothstep(0.58, 0.84, str1 * 0.6 + str2 * 0.4) * downFade * smoothstep(0.02, 0.22, dep) * 0.52;
        }
        float foam = clamp(shoreSwash * 0.65 + crestFoam * 0.52 + wakeFoam * 0.94 + riverRibbon, 0.0, 1.0) * calm;
        vec3 foamCol = mix(uSkyCol * 1.08, uSunCol * 1.05 + vec3(0.18), 0.55) * (0.35 + 0.75 * uLight);

        vec3 col = mix(bodyCol, refl, clamp(F * 1.24, 0.12, 0.96)) + spec;
        col = mix(col, foamCol, foam * 0.82);
        float baseA = mix(0.20 + absF * 0.28, 0.25 + absF * 0.32, uFull);
        float alpha = clamp(mix(baseA, 0.88, F) + specTight * 0.48 + foam * 0.44, 0.0, 0.96) * shoreEdge;
        o = vec4(col, alpha);
      }
    `,
  });
  const surfMesh = new T.Mesh(surfGeo, surfMat);
  surfMesh.renderOrder = 1.5;
  surfMesh.frustumCulled = false;
  scene.add(surfMesh);

  // ---- 2. Real 3D Front-Glass & Side-Glass Cross-Section Water Walls (razor-thin 2-3mm monster-scale meniscus)
  function buildGlassWaterWall(count, sampleXZ, uvFn) {
    const FY = 8;
    const pos = new Float32Array(count * FY * 3), uvs = new Float32Array(count * FY * 2), suvs = new Float32Array(count * FY * 2);
    const idx = new Uint32Array((count - 1) * (FY - 1) * 6);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1), [x, z] = sampleXZ(t), [su, sv] = uvFn(t), by = gh(x, z);
      for (let j = 0; j < FY; j++) {
        const v = j / (FY - 1), k = j * count + i;
        pos[k * 3] = x; pos[k * 3 + 1] = by + v * Math.max(0, WS - by); pos[k * 3 + 2] = z;
        uvs[k * 2] = t; uvs[k * 2 + 1] = v;
        suvs[k * 2] = su; suvs[k * 2 + 1] = sv;
      }
    }
    let ip = 0;
    for (let j = 0; j < FY - 1; j++) {
      for (let i = 0; i < count - 1; i++) {
        const a = j * count + i, b = a + 1, c = a + count, d = c + 1;
        idx[ip++] = a; idx[ip++] = b; idx[ip++] = c;
        idx[ip++] = b; idx[ip++] = d; idx[ip++] = c;
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uvs, 2));
    geo.setAttribute("aSuv", new T.BufferAttribute(suvs, 2));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    return geo;
  }

  const wallMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms,
    vertexShader: `
      attribute vec2 aSuv;
      uniform sampler2D uH, uD;
      uniform float uLvl, uWS, uTime, uIce, uFull, uBeach, uSwash;
      uniform vec2 uFlow;
      out float vTopDist;
      out float vDep;
      out vec2 vSuv;
      void main() {
        vSuv = aSuv;
        float baseDep = texture(uD, aSuv).r + uLvl;
        float sw = 0.0;
        if (uBeach > 0.5) {
          float peel = position.z * 0.48 + sin(position.z * 2.1 + uTime * 0.22) * 0.25;
          float ph1 = uTime * 0.94 - position.x * 1.35 + peel;
          float ph2 = uTime * 0.58 - position.x * 0.85 - peel * 0.5;
          float setEnv = 0.65 + 0.35 * sin(uTime * 0.27 + 0.8);
          float shoal = smoothstep(0.55, 0.02, max(baseDep, 0.0));
          float runup = (pow(0.5 + 0.5 * sin(ph1), 1.85) - 0.34) * 0.052 * setEnv + (0.5 + 0.5 * sin(ph2) - 0.45) * 0.018;
          sw = (runup * (0.35 + 0.65 * shoal) + uSwash * shoal * 0.45) * (1.0 - uIce);
        }
        float dep = baseDep + sw;
        float shore = smoothstep(-0.01, 0.05, dep);
        vec2 fp = position.xz - uFlow * uTime;
        float w1 = 0.5 + 0.5 * sin(fp.x * 5.8 + fp.y * 2.4 + uTime * 1.15);
        float w2 = 0.5 + 0.5 * sin(fp.x * 9.6 - fp.y * 6.8 - uTime * 1.55);
        float swell = ((pow(w1, 1.7) - 0.42) * 0.0028 + (pow(w2, 1.6) - 0.42) * 0.0016) * (1.0 - uIce);
        float h = (texture(uH, aSuv).r + swell) * shore + sw * smoothstep(-0.055, 0.02, dep);
        float topY = uWS + uLvl + h;
        // Sit bottom strictly on the terrain bed (no 16cm overhang bleeding over the soil edge!)
        float botY = topY - max(0.0, dep + h) - mix(0.006, 0.0, uFull) * smoothstep(0.001, 0.015, dep);
        float y = mix(botY, topY, uv.y);
        vTopDist = max(0.0, topY - y);
        vDep = dep + h;
        gl_Position = projectionMatrix * viewMatrix * vec4(position.x, y, position.z, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uF;
      uniform float uLight, uFull;
      uniform vec3 uGlass, uShallow, uDeep, uMen, uSkyCol, uSunCol;
      in float vTopDist;
      in float vDep;
      in vec2 vSuv;
      out vec4 o;
      void main() {
        if (vDep <= 0.002) discard;
        // Razor-thin 2-3mm monster-scale glass meniscus (no thick jar rim, palette-matched per tank!)
        float foam = texture(uF, vSuv).r;
        float menBright = exp(-vTopDist * 520.0);
        float menDark = exp(-pow((vTopDist - 0.0045) * 380.0, 2.0));
        vec3 menCol = mix(uMen, uSkyCol * 1.18 + uSunCol * 0.18, 0.35 + foam * 0.45) * (0.32 + 0.78 * uLight);
        vec3 volCol = mix(uGlass, uDeep * 0.85, smoothstep(0.0, 1.0, vTopDist)) * (0.26 + 0.82 * uLight);
        vec3 col = mix(volCol, menCol, clamp(menBright * 0.92, 0.0, 1.0));
        col *= 1.0 - menDark * 0.24;
        float edgeFade = smoothstep(0.002, 0.016, vDep);
        float volA = mix(0.11, 0.24 + 0.14 * smoothstep(0.0, 0.95, vTopDist), uFull);
        float alpha = clamp(volA + menBright * 0.56 + menDark * 0.14, 0.0, 0.86) * edgeFade;
        o = vec4(col, alpha);
      }
    `,
  });

  const frontMesh = new T.Mesh(buildGlassWaterWall(384, t => [x0 + t * spanX, zFront], t => [t, 1.0]), wallMat);
  frontMesh.renderOrder = 2.2;
  frontMesh.frustumCulled = false;
  scene.add(frontMesh);

  const sideMeshes = [];
  if (x1 > 2.45) {
    const rm = new T.Mesh(buildGlassWaterWall(192, t => [2.495, zBack + t * spanZ], t => [1.0, t]), wallMat);
    rm.renderOrder = 2.1; rm.frustumCulled = false; scene.add(rm); sideMeshes.push(rm);
  }
  if (x0 < -2.45) {
    const lm = new T.Mesh(buildGlassWaterWall(192, t => [-2.495, zBack + t * spanZ], t => [0.0, t]), wallMat);
    lm.renderOrder = 2.1; lm.frustumCulled = false; scene.add(lm); sideMeshes.push(lm);
  }

  // ---- 3. Real 3D Underwater Caustics draped on submerged terrain mesh `gg`, driven by live wave curvature
  let causticMesh = null;
  if (gg) {
    const causticMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -40,
      uniforms,
      vertexShader: `
        out vec3 vW;
        void main() {
          vW = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uH;
        uniform float uWS, uLvl, uTime, uIce, uLight, uCaustic, uFull;
        uniform vec2 uTexel, uSpan, uFlow;
        uniform vec4 uBounds;
        uniform vec3 uSunCol, uShallow;
        in vec3 vW;
        out vec4 o;
        float cnet(vec2 p, float t) {
          p += 0.22 * vec2(sin(p.y * 2.6 + t * 0.80), cos(p.x * 2.4 - t * 0.68));
          float a = sin(p.x * 6.4 + t * 0.85 + 1.8 * sin(p.y * 2.8 + t * 0.45));
          float b = sin(p.y * 7.0 - t * 0.75 + 1.8 * sin(p.x * 3.2 - t * 0.55));
          return pow(1.0 - abs(a * 0.5 + b * 0.5), 4.2);
        }
        void main() {
          float dep = (uWS + uLvl) - vW.y;
          if (dep <= 0.010 || vW.x < uBounds.x || vW.x > uBounds.y || vW.z < uBounds.z || vW.z > uBounds.w) discard;
          vec2 uv = vec2((vW.x - uBounds.x) / uSpan.x, (vW.z - uBounds.z) / uSpan.y);
          float hC = texture(uH, uv).r;
          float hL = texture(uH, uv - vec2(uTexel.x, 0.0)).r;
          float hR = texture(uH, uv + vec2(uTexel.x, 0.0)).r;
          float hD = texture(uH, uv - vec2(0.0, uTexel.y)).r;
          float hU = texture(uH, uv + vec2(0.0, uTexel.y)).r;
          float lap = (hL + hR + hD + hU - 4.0 * hC) * 420.0;
          float focus = clamp(1.0 - lap * 1.45, 0.35, 2.6);
          vec2 cp = (vW.xz - uFlow * uTime * 0.85) * 1.55 + vec2(hR - hL, hU - hD) * 6.0;
          float c1 = cnet(cp, uTime);
          float c2 = cnet(cp * 1.65 + vec2(2.3, -1.7), -uTime * 0.78);
          float net = (c1 * 0.68 + c2 * 0.44) * focus;
          float fade = smoothstep(0.010, 0.14, dep) * exp(-dep * 0.45) * (1.0 - clamp(uIce * 1.5, 0.0, 1.0));
          float gain = mix(0.55, 0.92, uFull);
          vec3 col = mix(uShallow, uSunCol, 0.55) * net * uCaustic * fade * uLight * gain;
          o = vec4(col, 1.0);
        }
      `,
    });
    causticMesh = new T.Mesh(gg, causticMat);
    causticMesh.renderOrder = -4.5;
    scene.add(causticMesh);
  }

  // ---- 3b. Deserted Island Glistening Wet-Sand Swash Strip (sand just washed by a beach wave stays darkened & mirror-glossy as the wave ebbs!)
  let wetSandMesh = null;
  if (isIsland && gg) {
    const wetSandMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -38,
      uniforms,
      vertexShader: `
        out vec3 vW;
        out vec3 vN;
        void main() {
          vW = position;
          vN = normalize(normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uWS, uLvl, uSwash, uSwashHi, uTime, uLight;
        uniform vec3 uSkyCol, uSunCol;
        in vec3 vW;
        in vec3 vN;
        out vec4 o;
        void main() {
          if (vW.x < -0.55 || vW.x > 1.75 || vW.z < -2.15) discard;
          float hi = uWS + uLvl + uSwashHi + 0.018;
          float lo = uWS + uLvl + uSwash - 0.010;
          // Wet glistening band between receding waterline and recent high-water swash mark
          float inBand = smoothstep(hi + 0.022, hi - 0.018, vW.y) * smoothstep(lo - 0.012, lo + 0.008, vW.y);
          if (inBand < 0.01) discard;
          vec3 V = normalize(cameraPosition - vW);
          float F = 0.04 + 0.56 * pow(1.0 - max(dot(normalize(vN), V), 0.0), 3.4);
          vec3 darkSand = vec3(0.09, 0.08, 0.06) * (0.28 + 0.72 * uLight);
          vec3 skyGloss = mix(uSkyCol * 0.96, uSunCol * 1.12, 0.25) * (0.30 + 0.78 * uLight);
          vec3 col = mix(darkSand, skyGloss, clamp(F * 0.85, 0.0, 0.82));
          o = vec4(col, inBand * (0.34 + 0.34 * F));
        }
      `,
    });
    wetSandMesh = new T.Mesh(gg, wetSandMat);
    wetSandMesh.renderOrder = -4.6;
    scene.add(wetSandMesh);
  }

  // ---- 4. Real 3D Aquarium Glass Panels & Bevelled Green Glass Corner Pillars (when full3D is active)
  let glassGroup = null;
  if (full3D) {
    glassGroup = new T.Group();
    const edgeMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
        out vec3 vW;
        out vec3 vN;
        out vec2 vUv;
        void main() {
          vUv = uv;
          vW = (modelMatrix * vec4(position, 1.0)).xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uLight;
        uniform vec3 uSkyCol, uSunCol;
        in vec3 vW;
        in vec3 vN;
        in vec2 vUv;
        out vec4 o;
        void main() {
          vec3 V = normalize(cameraPosition - vW);
          vec3 N = normalize(vN);
          float rim = pow(1.0 - abs(dot(N, V)), 2.2);
          float bevel = smoothstep(0.32, 0.50, abs(vUv.x - 0.5));
          vec3 core = vec3(0.34, 0.68, 0.60);
          vec3 hi = mix(vec3(0.68, 0.92, 0.86), uSkyCol * 1.15 + uSunCol * 0.15, 0.45);
          vec3 col = mix(core, hi, clamp(rim * 0.65 + bevel * 0.55, 0.0, 1.0)) * (0.28 + 0.78 * uLight);
          o = vec4(col, clamp(0.68 + bevel * 0.20, 0.62, 0.88));
        }
      `,
    });
    const edgeGeo = new T.BoxGeometry(0.044, 5.4, 0.050);
    for (const sx of [-2.5, 2.5]) {
      const bar = new T.Mesh(edgeGeo, edgeMat);
      bar.position.set(sx, 2.7, -3.005);
      bar.renderOrder = 2.4;
      glassGroup.add(bar);
    }
    const paneMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms,
      vertexShader: `
        out vec3 vW;
        out vec3 vN;
        void main() {
          vW = (modelMatrix * vec4(position, 1.0)).xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uLight;
        uniform vec3 uSkyCol, uSunCol;
        in vec3 vW;
        in vec3 vN;
        out vec4 o;
        void main() {
          vec3 V = normalize(cameraPosition - vW);
          float ndv = abs(dot(normalize(vN), V));
          float fres = 0.04 + 0.96 * pow(1.0 - ndv, 4.5);
          vec3 col = mix(vec3(0.45, 0.76, 0.72), mix(uSkyCol, uSunCol, 0.25), 0.75) * (0.30 + 0.75 * uLight);
          o = vec4(col, clamp(fres * 0.26, 0.015, 0.28));
        }
      `,
    });
    const sidePaneGeo = new T.PlaneGeometry(3.0, 5.4);
    for (const sx of [-2.502, 2.502]) {
      const sp = new T.Mesh(sidePaneGeo, paneMat);
      sp.position.set(sx, 2.7, -1.5);
      sp.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      sp.renderOrder = 2.3;
      glassGroup.add(sp);
    }
    const backPane = new T.Mesh(new T.PlaneGeometry(5.0, 5.4), paneMat);
    backPane.position.set(0, 2.7, -3.0);
    backPane.renderOrder = 0.5;
    glassGroup.add(backPane);
    scene.add(glassGroup);
  }

  // ---- 4b. REAL 3D SPH FLUID + NATIVE-RESOLUTION WEBGL2 SCREEN-SPACE FLUID SURFACE RECONSTRUCTION (SSFR) + REAL 3D INSTANCED OBLATE BUBBLES
  // ZERO unmerged floating crystal teardrop eggs, ZERO fake cones/cylinders, ZERO 2D gl_PointCoord billboard stickers!
  // Multi-pass WebGL2 SSFR fuses neighboring SPH splash, runoff & stream parcels into one continuous, curvature-smoothed,
  // refractive 3D liquid sheet / ligament / droplet surface at 1:1 native screen pixel density (even at 6x zoom!).
  const rnd = (a, b) => a + Math.random() * (b - a);
  const FLUID_N = 1400, EXT_MAX = 720, TOTAL_FLUID = FLUID_N + EXT_MAX, BUB_N = 340;
  const fData = Array.from({ length: FLUID_N }, () => ({
    on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fy: 0, fz: 0,
    r: 0.005, age: 0, life: 1, aer: 0
  }));
  let fNext = 0;
  const collapses = [];

  // External per-frame 3D water parcels (fed live by Drip.js clinging jaw/fin meniscus beads & falling runoff streams so they fuse seamlessly into the SSFR liquid surface!)
  const extData = new Float32Array(EXT_MAX * 8);
  let extCount = 0;
  function clearExternalParcels() { extCount = 0; }
  function pushExternalParcel(x, y, z, r, vx = 0, vy = 0, vz = 0, aer = 0.05) {
    if (extCount >= EXT_MAX) return;
    const o = extCount * 8;
    extData[o] = x; extData[o + 1] = y; extData[o + 2] = z; extData[o + 3] = r;
    extData[o + 4] = vx; extData[o + 5] = vy; extData[o + 6] = vz; extData[o + 7] = aer;
    extCount++;
  }

  const bData = Array.from({ length: BUB_N }, () => ({
    on: false, x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, r: 0.007, age: 0, life: 2, seed: 0
  }));
  let bNext = 0;

  // Offscreen SSFR instanced metaball geometry (analytic ray-ellipsoid depth + C2 metaball thickness in view space)
  const ssfrQuad = new T.PlaneGeometry(2, 2);
  const instGeo = new T.InstancedBufferGeometry();
  instGeo.index = ssfrQuad.index;
  instGeo.attributes.position = ssfrQuad.attributes.position;
  instGeo.attributes.uv = ssfrQuad.attributes.uv;
  const aMetaBuf = new Float32Array(TOTAL_FLUID * 4); // x, y, z, r
  const aVelBuf = new Float32Array(TOTAL_FLUID * 4);  // vx, vy, vz, aer
  const aMetaAttr = new T.InstancedBufferAttribute(aMetaBuf, 4);
  const aVelAttr = new T.InstancedBufferAttribute(aVelBuf, 4);
  aMetaAttr.setUsage(T.DynamicDrawUsage);
  aVelAttr.setUsage(T.DynamicDrawUsage);
  instGeo.setAttribute("aMeta", aMetaAttr);
  instGeo.setAttribute("aVel", aVelAttr);
  instGeo.instanceCount = 0;

  const ssfrVert = `
    attribute vec4 aMeta;
    attribute vec4 aVel;
    out vec2 vQ;
    out vec3 vCenterV;
    out float vRad;
    out float vAer;
    void main() {
      vec3 cV = (viewMatrix * vec4(aMeta.xyz, 1.0)).xyz;
      vec3 velV = mat3(viewMatrix) * aVel.xyz;
      float v2d = length(velV.xy);
      float stretch = clamp(1.0 + v2d * 0.42, 1.0, 2.55);
      vec2 ax = v2d > 0.035 ? (velV.xy / v2d) : vec2(0.0, 1.0);
      vec2 perp = vec2(-ax.y, ax.x);
      float rBase = aMeta.w;
      float rPerp = rBase / sqrt(stretch);
      // 1.38x metaball support envelope lets adjacent parcels (< 2.3x radius) bridge into continuous liquid sheets & ligaments!
      float env = 1.38;
      vQ = position.xy * env;
      vCenterV = cV;
      vRad = rPerp;
      vAer = aVel.w;
      vec3 pV = cV;
      pV.xy += ax * (position.x * rBase * stretch * env) + perp * (position.y * rPerp * env);
      gl_Position = projectionMatrix * vec4(pV, 1.0);
    }
  `;

  const depthU = { uProj22: { value: -1.4 }, uProj32: { value: -12.0 } };
  const ssfrDepthMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    uniforms: depthU,
    vertexShader: ssfrVert,
    fragmentShader: `
      precision highp float;
      uniform float uProj22, uProj32;
      in vec2 vQ;
      in vec3 vCenterV;
      in float vRad;
      in float vAer;
      out vec4 o;
      void main() {
        float r2 = dot(vQ, vQ);
        if (r2 > 1.90) discard;
        // Smooth analytic 3D front-cap offset extending smoothly into the metaball bridge skirt
        float dz = vRad * (r2 <= 1.0 ? sqrt(max(0.0, 1.0 - r2 * 0.82)) : 0.424 * exp(-(r2 - 1.0) * 2.2));
        float zFront = min(-0.25, vCenterV.z + dz);
        float zNdc = (uProj22 * zFront + uProj32) / (-zFront);
        gl_FragDepth = clamp(0.5 * zNdc + 0.5, 0.0, 1.0);
        o = vec4(-zFront, vRad, vAer, 1.0);
      }
    `,
  });

  const ssfrThickMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: ssfrVert,
    fragmentShader: `
      precision highp float;
      in vec2 vQ;
      in vec3 vCenterV;
      in float vRad;
      in float vAer;
      out vec4 o;
      void main() {
        float r2 = dot(vQ, vQ);
        if (r2 >= 1.90) discard;
        float u = clamp(1.0 - r2 / 1.90, 0.0, 1.0);
        float w = u * u * (3.0 - 2.0 * u);
        float th = 2.1 * vRad * w;
        // .r = physical thickness (m), .g = foam-weighted thickness, .b = 3D screen-space metaball density field rho!
        o = vec4(th, th * vAer, w, w);
      }
    `,
  });

  const depthScene = new T.Scene();
  const depthMesh = new T.Mesh(instGeo, ssfrDepthMat);
  depthMesh.frustumCulled = false;
  depthScene.add(depthMesh);

  const thickScene = new T.Scene();
  const thickMesh = new T.Mesh(instGeo, ssfrThickMat);
  thickMesh.frustumCulled = false;
  thickScene.add(thickMesh);

  const fsQuadGeo = new T.PlaneGeometry(2, 2);
  const blurU = {
    tDepth: { value: null },
    tThick: { value: null },
    uDir: { value: new T.Vector2(1, 0) },
    uRes: { value: new T.Vector2(1280, 1024) },
    uProj11: { value: 3.8 },
    uVpH: { value: 1024 },
  };
  const blurMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: blurU,
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tDepth, tThick;
      uniform vec2 uDir, uRes;
      uniform float uProj11, uVpH;
      out vec4 o;
      void main() {
        ivec2 ip = ivec2(gl_FragCoord.xy);
        vec4 dc = texelFetch(tDepth, ip, 0);
        float rhoC = texelFetch(tThick, ip, 0).b;
        if (dc.r <= 0.01 || rhoC < 0.05) { o = vec4(0.0); return; }
        float dC = dc.r;
        float rW = max(0.0014, dc.g);
        float pxR = clamp((rW * uProj11 * uVpH * 0.5) / max(0.5, dC), 1.5, 22.0);
        float stepPx = clamp(pxR * 0.28, 1.0, 3.2);
        float dThresh = max(0.028, rW * 4.5);
        float sumD = dC, sumR = rW, sumA = dc.b, sumW = 1.0;
        const float kw[4] = float[4](0.88, 0.64, 0.36, 0.16);
        for (int k = 1; k <= 4; k++) {
          float fk = float(k) * stepPx;
          for (int s = -1; s <= 1; s += 2) {
            ivec2 np = clamp(ip + ivec2(round(uDir * (fk * float(s)))), ivec2(0), ivec2(uRes) - ivec2(1));
            vec4 dn = texelFetch(tDepth, np, 0);
            float rhoN = texelFetch(tThick, np, 0).b;
            if (dn.r <= 0.01 || rhoN < 0.05) continue;
            float dd = abs(dn.r - dC) / dThresh;
            if (dd > 1.35) continue;
            float w = kw[k - 1] * exp(-dd * dd * 2.2) * clamp(rhoN * 2.2, 0.25, 1.0);
            sumD += dn.r * w;
            sumR += dn.g * w;
            sumA += dn.b * w;
            sumW += w;
          }
        }
        o = vec4(sumD / sumW, sumR / sumW, sumA / sumW, rhoC);
      }
    `,
  });
  const blurScene = new T.Scene();
  const blurQuad = new T.Mesh(fsQuadGeo, blurMat);
  blurQuad.frustumCulled = false;
  blurScene.add(blurQuad);
  const orthoCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let rtDepth = null, rtThick = null, rtBlurA = null, rtBlurB = null, rtW = 0, rtH = 0;
  function ensureFluidTargets(w, h) {
    if (rtDepth && rtW === w && rtH === h) return;
    [rtDepth, rtThick, rtBlurA, rtBlurB].forEach(t => t && t.dispose());
    rtW = w; rtH = h;
    const mk = withDepth => {
      const rt = new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType,
        format: T.RGBAFormat,
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
        depthBuffer: withDepth,
        stencilBuffer: false,
      });
      return rt;
    };
    rtDepth = mk(true);
    rtThick = mk(false);
    rtBlurA = mk(false);
    rtBlurB = mk(false);
    compU.tSmooth.value = rtBlurB.texture;
    compU.tThick.value = rtThick.texture;
  }

  const compU = {
    tSmooth: { value: null },
    tThick: { value: null },
    uVp: { value: new T.Vector4(0, 0, 1280, 1024) },
    uRes: { value: new T.Vector2(1280, 1024) },
    uProj: { value: new T.Vector4(3.04, 3.80, -1.4, -12.0) },
    uInvView: { value: new T.Matrix4() },
    uLight: uniforms.uLight,
    uSunDir: uniforms.uSunDir,
    uSunCol: uniforms.uSunCol,
    uSkyCol: uniforms.uSkyCol,
    uGndCol: uniforms.uGndCol,
    uShallow: uniforms.uShallow,
    uDeep: uniforms.uDeep,
  };
  const compMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    uniforms: compU,
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tSmooth, tThick;
      uniform vec4 uVp, uProj;
      uniform vec2 uRes;
      uniform mat4 uInvView;
      uniform float uLight;
      uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uShallow, uDeep;
      out vec4 o;

      vec3 viewPosAt(vec2 fc, float d) {
        vec2 ndc = 2.0 * (fc - uVp.xy) / uVp.zw - 1.0;
        return vec3(ndc.x * d / uProj.x, ndc.y * d / uProj.y, -d);
      }

      vec3 envReflect(vec3 R) {
        float up = clamp(R.y, 0.0, 1.0);
        vec3 wall = mix(uGndCol * 0.65 + vec3(0.16, 0.15, 0.13), uSkyCol * 0.90, smoothstep(0.02, 0.58, up));
        float wx = R.x / max(0.28, abs(R.z) + 0.15);
        float win = max(max(smoothstep(0.58, 0.42, abs(wx + 0.85)), smoothstep(0.32, 0.18, abs(wx))), smoothstep(0.58, 0.42, abs(wx - 0.85)))
                  * smoothstep(-0.08, 0.14, R.y) * smoothstep(0.75, 0.25, R.y);
        vec3 sky = mix(uSkyCol * 1.18, uSunCol * 1.24, smoothstep(0.0, 0.45, max(0.0, dot(R, uSunDir))));
        return mix(wall, sky, win * 0.82) * (0.30 + 0.78 * uLight);
      }

      void main() {
        ivec2 ip = ivec2(gl_FragCoord.xy);
        vec4 sm = texelFetch(tSmooth, ip, 0);
        vec4 th = texelFetch(tThick, ip, 0);
        float rho = th.b;
        // Continuous 3D metaball isosurface threshold (rho >= 0.20 fuses nearby parcels into liquid sheets & ligaments!)
        if (sm.r <= 0.01 || rho < 0.20) discard;
        float dC = sm.r;
        float rW = max(0.0014, sm.g);
        float jump = max(0.032, rW * 4.2);

        float zFront = -dC;
        float zNdc = (uProj.z * zFront + uProj.w) / dC;
        gl_FragDepth = clamp(0.5 * zNdc + 0.5, 0.0, 1.0);

        vec2 fc = gl_FragCoord.xy;
        vec3 pC = viewPosAt(fc, dC);
        ivec2 iMax = ivec2(uRes) - ivec2(1);
        vec4 sR = texelFetch(tSmooth, min(ip + ivec2(1, 0), iMax), 0);
        vec4 sL = texelFetch(tSmooth, max(ip - ivec2(1, 0), ivec2(0)), 0);
        vec4 sU = texelFetch(tSmooth, min(ip + ivec2(0, 1), iMax), 0);
        vec4 sD = texelFetch(tSmooth, max(ip - ivec2(0, 1), ivec2(0)), 0);
        float rhoR = texelFetch(tThick, min(ip + ivec2(1, 0), iMax), 0).b;
        float rhoL = texelFetch(tThick, max(ip - ivec2(1, 0), ivec2(0)), 0).b;
        float rhoU = texelFetch(tThick, min(ip + ivec2(0, 1), iMax), 0).b;
        float rhoD = texelFetch(tThick, max(ip - ivec2(0, 1), ivec2(0)), 0).b;

        bool vR = rhoR >= 0.18 && sR.r > 0.01 && abs(sR.r - dC) < jump;
        bool vL = rhoL >= 0.18 && sL.r > 0.01 && abs(sL.r - dC) < jump;
        bool vU = rhoU >= 0.18 && sU.r > 0.01 && abs(sU.r - dC) < jump;
        bool vD = rhoD >= 0.18 && sD.r > 0.01 && abs(sD.r - dC) < jump;

        vec3 ddx = vR && vL ? (viewPosAt(fc + vec2(1.0, 0.0), sR.r) - viewPosAt(fc - vec2(1.0, 0.0), sL.r)) * 0.5
                 : vR ? (viewPosAt(fc + vec2(1.0, 0.0), sR.r) - pC)
                 : vL ? (pC - viewPosAt(fc - vec2(1.0, 0.0), sL.r))
                 : vec3(rW * 0.35, 0.0, 0.0);
        vec3 ddy = vU && vD ? (viewPosAt(fc + vec2(0.0, 1.0), sU.r) - viewPosAt(fc - vec2(0.0, 1.0), sD.r)) * 0.5
                 : vU ? (viewPosAt(fc + vec2(0.0, 1.0), sU.r) - pC)
                 : vD ? (pC - viewPosAt(fc - vec2(0.0, 1.0), sD.r))
                 : vec3(0.0, rW * 0.35, 0.0);

        vec3 nV = normalize(cross(ddx, ddy));
        if (nV.z < 0.0) nV = -nV;
        // Smooth convex 3D meniscus rounding at outer liquid edges using screen-space metaball density gradient
        vec2 gRho = vec2(rhoL - rhoR, rhoD - rhoU);
        float gLen = length(gRho);
        if (gLen > 1e-4) {
          float rimK = smoothstep(0.55, 0.20, rho) * 0.65;
          nV = normalize(mix(nV, normalize(vec3((gRho / gLen) * 0.82, 0.58)), rimK));
        }

        vec3 wPos = (uInvView * vec4(pC, 1.0)).xyz;
        vec3 N = normalize(mat3(uInvView) * nV);
        vec3 V = normalize(cameraPosition - wPos);
        float ndv = clamp(dot(N, V), 0.02, 1.0);

        // Real water IOR 1.333 refractive lens optics: critical-angle dark meniscus border + bright sky Fresnel rim + internal caustic focus + crisp GGX sun glint!
        float F = 0.0204 + 0.9796 * pow(1.0 - ndv, 3.5);
        vec3 refl = envReflect(reflect(-V, N)) * 1.16;
        vec3 H = normalize(uSunDir + V);
        float ndh = max(dot(N, H), 0.0);
        float spec = (pow(ndh, 240.0) * 3.4 + pow(ndh, 28.0) * 0.34) * (0.30 + 0.85 * uLight);
        float caustic = pow(max(dot(-N, normalize(uSunDir + vec3(0.0, -0.35, 0.0))), 0.0), 7.0) * 0.42 * (0.28 + 0.80 * uLight);
        // Critical-angle refractive darkening band right inside the bright outer Fresnel meniscus so clear water drops & streams pop against any background!
        float refractRim = smoothstep(0.72, 0.20, ndv) * smoothstep(0.04, 0.26, ndv);

        float thick = max(0.0008, th.r);
        float aer = clamp((th.g / max(1e-4, th.r)) * 0.92, 0.0, 0.92);
        float absF = 1.0 - exp(-thick * 52.0);
        vec3 waterTint = mix(uShallow * 0.94 + uSkyCol * 0.24, uDeep * 0.85, clamp(thick * 30.0 + refractRim * 0.55, 0.0, 0.92)) * (0.30 + 0.78 * uLight);
        waterTint *= (1.0 - refractRim * 0.46);
        vec3 foamCol = mix(uSkyCol * 1.12, uSunCol * 1.06 + vec3(0.20), 0.55) * (0.36 + 0.76 * uLight);

        vec3 col = mix(waterTint, refl, clamp(0.18 + F * 0.90, 0.16, 0.96)) + uSunCol * (spec + caustic);
        col = mix(col, foamCol, aer * 0.68);

        // Crystal-clear refractive 3D liquid glass (crisp dark-rim + bright-Fresnel meniscus, NEVER opaque cyan crystal bulbs!)
        float isoEdge = smoothstep(0.18, 0.29, rho);
        float baseAlpha = 0.22 + absF * 0.38 + F * 0.62 + refractRim * 0.30 + aer * 0.40 + min(0.54, (spec + caustic) * 0.46);
        o = vec4(col, clamp(baseAlpha, 0.0, 0.94) * isoEdge);
      }
    `,
  });
  const fluidCompMesh = new T.Mesh(fsQuadGeo, compMat);
  fluidCompMesh.frustumCulled = false;
  fluidCompMesh.renderOrder = 3.15;
  fluidCompMesh.visible = false;
  scene.add(fluidCompMesh);
  const fluidInst = fluidCompMesh; // alias for legacy API inspection

  const _dbSz = new T.Vector2(), _vpCss = new T.Vector4(), _vpDev = new T.Vector4(), _clrSave = new T.Color();
  function renderFluid(R, cam) {
    const total = instGeo.instanceCount;
    if (!R || !cam || total <= 0) {
      fluidCompMesh.visible = false;
      return;
    }
    R.getDrawingBufferSize(_dbSz);
    const dbW = Math.max(16, _dbSz.x | 0), dbH = Math.max(16, _dbSz.y | 0);
    ensureFluidTargets(dbW, dbH);
    R.getViewport(_vpCss);
    const dpr = R.getPixelRatio();
    _vpDev.copy(_vpCss).multiplyScalar(dpr).floor();

    cam.updateMatrixWorld();
    const pe = cam.projectionMatrix.elements;
    depthU.uProj22.value = pe[10];
    depthU.uProj32.value = pe[14];
    blurU.uRes.value.set(dbW, dbH);
    blurU.uProj11.value = pe[5];
    blurU.uVpH.value = _vpDev.w;
    compU.uVp.value.copy(_vpDev);
    compU.uRes.value.set(dbW, dbH);
    compU.uProj.value.set(pe[0], pe[5], pe[10], pe[14]);
    compU.uInvView.value.copy(cam.matrixWorld);

    const prevAutoClear = R.autoClear;
    const prevAlpha = R.getClearAlpha();
    R.getClearColor(_clrSave);
    R.autoClear = false;

    // Pass 1A: Exact 3D front depth
    rtDepth.viewport.copy(_vpDev);
    R.setRenderTarget(rtDepth);
    R.setClearColor(0x000000, 0);
    R.clear(true, true, false);
    R.render(depthScene, cam);

    // Pass 1B: Smooth additive C2 metaball thickness & density
    rtThick.viewport.copy(_vpDev);
    R.setRenderTarget(rtThick);
    R.clear(true, false, false);
    R.render(thickScene, cam);

    // Pass 2A & 2B: Separable curvature-preserving bilateral filter (fuses neighbors into continuous 3D liquid surface!)
    blurU.tThick.value = rtThick.texture;
    rtBlurA.viewport.set(0, 0, dbW, dbH);
    blurU.tDepth.value = rtDepth.texture;
    blurU.uDir.value.set(1, 0);
    R.setRenderTarget(rtBlurA);
    R.clear(true, false, false);
    R.render(blurScene, orthoCam);

    rtBlurB.viewport.set(0, 0, dbW, dbH);
    blurU.tDepth.value = rtBlurA.texture;
    blurU.uDir.value.set(0, 1);
    R.setRenderTarget(rtBlurB);
    R.clear(true, false, false);
    R.render(blurScene, orthoCam);

    R.setRenderTarget(null);
    R.setClearColor(_clrSave, prevAlpha);
    R.autoClear = prevAutoClear;
    fluidCompMesh.visible = true;
  }

  // Real 3D Instanced Oblate Air Bubbles (actual SphereGeometry(1, 14, 10) — ZERO 2D sprites!)
  const bubGeo = new T.SphereGeometry(1, 14, 10);
  const bubMat = new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    uniforms: {
      uLight: uniforms.uLight,
      uSunDir: uniforms.uSunDir,
      uSunCol: uniforms.uSunCol,
      uSkyCol: uniforms.uSkyCol,
      uShallow: uniforms.uShallow,
    },
    vertexShader: `
      out vec3 vW;
      out vec3 vN;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uLight;
      uniform vec3 uSunDir, uSunCol, uSkyCol, uShallow;
      in vec3 vW;
      in vec3 vN;
      out vec4 o;
      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        if (dot(N, V) < 0.0) N = -N;
        float ndv = max(dot(N, V), 0.001);
        // Total internal reflection silvery Fresnel rim of a real underwater air bubble
        float F = 0.05 + 0.95 * pow(1.0 - ndv, 2.6);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0) * 2.2;
        vec3 col = mix(uShallow * 0.72 + uSkyCol * 0.35, uSkyCol * 1.25 + uSunCol * 0.25, clamp(F, 0.0, 1.0)) * (0.32 + 0.78 * uLight) + uSunCol * spec;
        float alpha = clamp(0.10 + F * 0.74 + spec * 0.55, 0.0, 0.92);
        o = vec4(col, alpha);
      }
    `,
  });
  const bubMesh = new T.InstancedMesh(bubGeo, bubMat, BUB_N);
  bubMesh.frustumCulled = false;
  bubMesh.renderOrder = 2.05;
  bubMesh.count = 0;
  scene.add(bubMesh);

  const tmpM = new T.Matrix4(), tmpP = new T.Vector3(), tmpQ = new T.Quaternion(), tmpS = new T.Vector3();
  const upVec = new T.Vector3(0, 1, 0), dirVec = new T.Vector3();

  function spawnParcel(x, y, z, vx, vy, vz, r, life, aer = 0.35) {
    const k = fNext = (fNext + 1) % FLUID_N;
    const p = fData[k];
    p.on = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.fx = 0; p.fy = 0; p.fz = 0; p.r = r; p.age = 0; p.life = life; p.aer = aer;
  }

  function bubbles(x, y, z, count = 8, spread = 0.08, maxY = WS) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, 6.283), r = rnd(0, spread);
      const bx = clamp(x + Math.cos(a) * r, x0 + 0.02, x1 - 0.02);
      const bz = clamp(z + Math.sin(a) * r, zBack + 0.02, zFront - 0.015);
      const by = Math.min(maxY - 0.015, y + rnd(-spread * 0.6, spread * 0.4));
      if (by <= gh(bx, bz) + 0.010) continue;
      const k = bNext = (bNext + 1) % BUB_N;
      const b = bData[k];
      b.on = true; b.x = bx; b.y = by; b.z = bz;
      b.vx = rnd(-0.04, 0.04); b.vy = rnd(0.06, 0.22); b.vz = rnd(-0.04, 0.04);
      b.r = rnd(0.0055, 0.0145); b.age = 0; b.life = rnd(1.0, 2.8); b.seed = rnd(0, 62.8);
    }
  }

  // Real 3D SPH fluid impact splash scaled physically by impact speed, creature mass, and body radius!
  function splash3D(x, z, speed = 2.0, mass = 0.5, bodyR = 0.14, curLvl = 0) {
    if (x < x0 - 0.1 || x > x1 + 0.1 || z < zBack - 0.1 || z > zFront + 0.1) return;
    const y0 = WS + curLvl;
    const spd = clamp(speed, 0.4, 14.0);
    const ms = clamp(mass, 0.04, 2.0);
    const bR = clamp(bodyR, 0.04, 0.45);
    // Impact kinetic momentum factor: higher drop + larger/heavier food => bigger cavity, taller splash, deeper bubble plume!
    const energy = clamp((spd / 3.6) * (0.40 + 0.74 * Math.pow(ms, 0.62)) * (0.68 + 1.45 * bR), 0.16, 3.2);

    // 1. Real 2D Shallow-Water PDE entry crater + persistent whitewater foam
    const craterR = clamp(0.045 + bR * 0.44 + energy * 0.042, 0.04, 0.19);
    impulse(x, z, clamp(0.20 + energy * 0.50, 0.14, 1.20), craterR);
    addFoam(x, z, clamp(0.30 + energy * 0.45, 0.22, 1.0), craterR * 1.45);

    // 2. Phase A: Densely-packed monster-scale 3D SPH liquid crown sheet parcels (r = 3.2..7.8mm, fused by SSFR into continuous water sheets & breaking tendrils!)
    const ringR = clamp(0.028 + bR * 0.42, 0.026, 0.18);
    const sheetN = Math.round(clamp(56 + energy * 110, 48, 290));
    const seed = rnd(0, 62.8);
    for (let i = 0; i < sheetN; i++) {
      const a = (i / sheetN) * 6.28318 + rnd(-0.10, 0.10);
      const finger = 0.78 + 0.22 * Math.sin(a * 7 + seed) + 0.14 * Math.sin(a * 13 - seed * 1.7);
      const tier = Math.random();
      const rOff = ringR * (0.52 + 0.52 * tier);
      const vOut = (0.28 + 0.62 * tier) * Math.sqrt(energy) * (0.8 + 0.35 * finger);
      const vUp = (0.55 + 1.25 * (1 - tier * 0.45)) * Math.pow(energy, 0.68) * finger;
      const rad = rnd(0.0034, 0.0076) * clamp(0.75 + energy * 0.18, 0.75, 1.18);
      spawnParcel(
        x + Math.cos(a) * rOff, y0 + rnd(0.001, 0.018), z + Math.sin(a) * rOff,
        Math.cos(a) * vOut, vUp, Math.sin(a) * vOut,
        rad, rnd(0.45, 1.25), 0.22 + 0.45 * tier
      );
    }

    // 3. Phase B: Queue hydrostatic cavity collapse -> real cohesive 3D SSFR rebound plume
    if (energy > 0.26) {
      collapses.push({
        x, z, energy,
        rad: clamp(0.012 + bR * 0.14 + energy * 0.010, 0.012, 0.068),
        delay: clamp(0.070 + energy * 0.028, 0.070, 0.15),
        dur: clamp(0.10 + energy * 0.050, 0.09, 0.22),
        t: 0, acc: 0
      });
    }

    // 4. Real 3D Instanced Oblate Underwater Air Bubbles pushed downward into the entry cavity
    const bubN = Math.round(clamp(12 + energy * 24, 10, 64));
    const cavDep = clamp(0.10 + energy * 0.24, 0.08, 0.58);
    for (let i = 0; i < bubN; i++) {
      const a = rnd(0, 6.283), r = rnd(0, ringR * 0.95);
      const bx = clamp(x + Math.cos(a) * r, x0 + 0.02, x1 - 0.02);
      const bz = clamp(z + Math.sin(a) * r, zBack + 0.02, zFront - 0.015);
      const bed = gh(bx, bz);
      const by = Math.max(bed + 0.012, y0 - rnd(0.02, cavDep));
      if (by >= y0 - 0.008) continue;
      const k = bNext = (bNext + 1) % BUB_N;
      const b = bData[k];
      b.on = true; b.x = bx; b.y = by; b.z = bz;
      b.vx = Math.cos(a) * rnd(0.04, 0.16); b.vy = -rnd(0.06, 0.28) * Math.min(1.6, energy); b.vz = Math.sin(a) * rnd(0.04, 0.16);
      b.r = rnd(0.0055, 0.0155); b.age = 0; b.life = rnd(1.0, 3.0); b.seed = rnd(0, 62.8);
    }
  }

  /** Low-angle skimming 3D water wake & surface-break boil (used by cutting fins, wading entry, and Plesioth surfacing to breathe — NEVER giant high-flying bulbs!) */
  function skim3D(x, z, force = 0.5, count = 12, fx = 0, fz = 0, curLvl = 0) {
    if (x < x0 - 0.1 || x > x1 + 0.1 || z < zBack - 0.1 || z > zFront + 0.1) return;
    const y0 = WS + curLvl;
    const f = clamp(force, 0.15, 1.4);
    impulse(x, z, clamp(0.06 + f * 0.18, 0.04, 0.36), clamp(0.04 + f * 0.05, 0.04, 0.11));
    addFoam(x, z, clamp(0.14 + f * 0.32, 0.10, 0.65), clamp(0.05 + f * 0.06, 0.05, 0.13));
    const cnt = Math.round(clamp(count * 2.2, 8, 48));
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * 6.28318 + rnd(-0.22, 0.22);
      const rOff = rnd(0.012, 0.052 + f * 0.035);
      const vOut = (0.14 + 0.32 * f) * rnd(0.65, 1.25);
      const vUp = (0.12 + 0.34 * f) * rnd(0.55, 1.15);
      spawnParcel(
        x + Math.cos(a) * rOff, y0 + rnd(0.001, 0.010), z + Math.sin(a) * rOff,
        Math.cos(a) * vOut + fx * 0.28, vUp, Math.sin(a) * vOut + fz * 0.28,
        rnd(0.0024, 0.0052), rnd(0.28, 0.68), 0.28 + 0.35 * Math.random()
      );
    }
  }
  // Pairwise O(N) spatial-hash SPH forces (pressure repulsion + surface tension cohesion + XSPH velocity smoothing)
  const sphGrid = new Map();
  const activeIdx = [];
  function stepSPH(dt, surfY) {
    // Emit real 3D fluid parcels from collapsing hydrostatic cavities
    for (let i = collapses.length - 1; i >= 0; i--) {
      const c = collapses[i];
      c.t += dt;
      if (c.t < c.delay) continue;
      const u = (c.t - c.delay) / c.dur;
      if (u >= 1) { collapses.splice(i, 1); continue; }
      const rate = (220 + c.energy * 360) * Math.sin(u * Math.PI);
      c.acc += rate * dt;
      while (c.acc >= 1) {
        c.acc--;
        const a = rnd(0, 6.283), r = c.rad * Math.sqrt(Math.random()) * (1 - 0.45 * u);
        const vUp = (0.95 + 1.55 * Math.pow(c.energy, 0.68)) * (0.72 + 0.45 * (1 - u)) * rnd(0.85, 1.15);
        const vOut = rnd(0.02, 0.16) * Math.sqrt(c.energy);
        const pRad = rnd(0.0036, 0.0078) * clamp(0.75 + c.energy * 0.18, 0.75, 1.18);
        spawnParcel(
          c.x + Math.cos(a) * r, surfY + rnd(0.001, 0.016), c.z + Math.sin(a) * r,
          Math.cos(a) * vOut, vUp, Math.sin(a) * vOut,
          pRad, rnd(0.50, 1.25), 0.18 + 0.40 * u
        );
      }
      if (Math.random() < dt * 12) impulse(c.x, c.z, -clamp(c.energy * 0.18, 0.04, 0.25), c.rad * 1.6);
    }

    activeIdx.length = 0;
    sphGrid.clear();
    const cellS = 0.026;
    for (let i = 0; i < FLUID_N; i++) {
      const p = fData[i];
      if (!p.on) continue;
      p.fx = 0; p.fy = 0; p.fz = 0;
      activeIdx.push(i);
      const cx = Math.floor(p.x / cellS), cy = Math.floor(p.y / cellS), cz = Math.floor(p.z / cellS);
      const key = (cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791);
      let bucket = sphGrid.get(key);
      if (!bucket) sphGrid.set(key, bucket = []);
      bucket.push(i);
    }

    // Real SPH neighbor interaction: pressure repulsion prevents collapse, surface tension binds liquid sheets/tendrils, XSPH smooths flow!
    const h = cellS, h2 = h * h;
    for (let ai = 0; ai < activeIdx.length; ai++) {
      const i = activeIdx[ai], pi = fData[i];
      const cx = Math.floor(pi.x / cellS), cy = Math.floor(pi.y / cellS), cz = Math.floor(pi.z / cellS);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const bucket = sphGrid.get(((cx + ox) * 73856093) ^ ((cy + oy) * 19349663) ^ ((cz + oz) * 83492791));
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const j = bucket[bi];
          if (j <= i) continue;
          const pj = fData[j];
          const dx_ = pj.x - pi.x, dy_ = pj.y - pi.y, dz_ = pj.z - pi.z;
          const d2 = dx_ * dx_ + dy_ * dy_ + dz_ * dz_;
          if (d2 >= h2 || d2 < 1e-8) continue;
          const d = Math.sqrt(d2), invD = 1 / d;
          const q = d / h;
          // Short-range incompressibility pressure repulsion (q < 0.58) + medium-range surface-tension cohesion (0.58 < q < 1.0)
          const fMag = q < 0.58 ? -(0.58 - q) * 18.0 : (1.0 - q) * 5.2;
          const fx = dx_ * invD * fMag, fy = dy_ * invD * fMag, fz = dz_ * invD * fMag;
          pi.fx += fx; pi.fy += fy; pi.fz += fz;
          pj.fx -= fx; pj.fy -= fy; pj.fz -= fz;
          // XSPH viscosity velocity coupling
          const vMix = (1.0 - q) * 2.2;
          const dvx = (pj.vx - pi.vx) * vMix, dvy = (pj.vy - pi.vy) * vMix, dvz = (pj.vz - pi.vz) * vMix;
          pi.fx += dvx; pi.fy += dvy; pi.fz += dvz;
          pj.fx -= dvx; pj.fy -= dvy; pj.fz -= dvz;
        }
      }
    }

    let instCount = 0;
    for (let ai = 0; ai < activeIdx.length; ai++) {
      const p = fData[activeIdx[ai]];
      p.age += dt;
      if (p.age >= p.life) { p.on = false; continue; }
      const spd = Math.hypot(p.vx, p.vy, p.vz);
      const drag = Math.exp(-(0.38 + 0.008 / Math.max(0.008, p.r)) * dt);
      p.vx = (p.vx + p.fx * dt) * drag;
      p.vy = (p.vy + (p.fy - 9.4) * dt) * drag;
      p.vz = (p.vz + p.fz * dt) * drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      // Tank glass wall collision
      if (p.x < -2.47) { p.x = -2.47; p.vx = Math.abs(p.vx) * 0.25; }
      else if (p.x > 2.47) { p.x = 2.47; p.vx = -Math.abs(p.vx) * 0.25; }
      if (p.z > -0.015) { p.z = -0.015; p.vz = -Math.abs(p.vz) * 0.25; }
      else if (p.z < -2.97) { p.z = -2.97; p.vz = Math.abs(p.vz) * 0.25; }
      // Water/ground re-entry: transfer momentum back into the 2D shallow-water PDE + foam!
      const inPoolXZ = p.x > x0 && p.x < x1 && p.z > zBack && p.z < zFront;
      const gY = gh(clamp(p.x, -2.49, 2.49), clamp(p.z, -2.99, -0.01));
      const floorY = inPoolXZ ? Math.max(gY, surfY) : gY;
      if (p.y <= floorY - 0.005 && p.vy < 0) {
        if (inPoolXZ && floorY >= surfY - 0.02 && Math.random() < 0.22) {
          impulse(p.x, p.z, clamp(-p.vy * p.r * 1.4, 0.012, 0.08), 0.036);
          addFoam(p.x, p.z, clamp(-p.vy * 0.05, 0.03, 0.14), 0.036);
        }
        p.on = false; continue;
      }
      const shrink = 1.0 - 0.35 * Math.pow(p.age / p.life, 2.0);
      const rEff = p.r * shrink;
      const o = instCount * 4;
      aMetaBuf[o] = p.x; aMetaBuf[o + 1] = p.y; aMetaBuf[o + 2] = p.z; aMetaBuf[o + 3] = rEff;
      aVelBuf[o] = p.vx; aVelBuf[o + 1] = p.vy; aVelBuf[o + 2] = p.vz; aVelBuf[o + 3] = p.aer;
      instCount++;
    }
    // Append external clinging jaw/fin meniscus beads & falling runoff streams from Drip.js so they fuse into the same SSFR liquid surface!
    for (let ei = 0; ei < extCount && instCount < TOTAL_FLUID; ei++) {
      const eo = ei * 8, o = instCount * 4;
      aMetaBuf[o] = extData[eo]; aMetaBuf[o + 1] = extData[eo + 1]; aMetaBuf[o + 2] = extData[eo + 2]; aMetaBuf[o + 3] = extData[eo + 3];
      aVelBuf[o] = extData[eo + 4]; aVelBuf[o + 1] = extData[eo + 5]; aVelBuf[o + 2] = extData[eo + 6]; aVelBuf[o + 3] = extData[eo + 7];
      instCount++;
    }
    instGeo.instanceCount = instCount;
    fluidCompMesh.visible = instCount > 0;
    if (instCount > 0) {
      aMetaAttr.needsUpdate = true;
      aVelAttr.needsUpdate = true;
    }

    // Update Real 3D Instanced Oblate Underwater Air Bubbles (real SphereGeometry with buoyancy, wobble & surface burst!)
    let bCount = 0;
    for (let i = 0; i < BUB_N; i++) {
      const b = bData[i];
      if (!b.on) continue;
      b.age += dt;
      if (b.age >= b.life) { b.on = false; continue; }
      b.vy = clamp(b.vy + (0.30 - b.vy) * Math.min(1, 3.6 * dt), -0.45, 0.38);
      b.vx *= Math.exp(-3.4 * dt); b.vz *= Math.exp(-3.4 * dt);
      const wobX = Math.sin(uniforms.uTime.value * 7.2 + b.seed) * 0.035;
      const wobZ = Math.cos(uniforms.uTime.value * 6.1 + b.seed * 1.3) * 0.035;
      b.x = clamp(b.x + (b.vx + wobX) * dt, x0 + 0.015, x1 - 0.015);
      b.z = clamp(b.z + (b.vz + wobZ) * dt, zBack + 0.015, zFront - 0.012);
      b.y += b.vy * dt;
      if (b.y >= surfY - 0.005) {
        if (Math.random() < 0.25) {
          impulse(b.x, b.z, -0.020, 0.030);
          addFoam(b.x, b.z, 0.07, 0.032);
        }
        b.on = false; continue;
      }
      tmpP.set(b.x, b.y, b.z);
      tmpQ.identity();
      // Rising bubbles physically flatten into oblate spheroids (wider horizontally than vertically) with slight oscillation
      const sq = 0.78 + 0.08 * Math.sin(uniforms.uTime.value * 11.0 + b.seed);
      tmpS.set(b.r * (1.12 - sq * 0.1), b.r * sq, b.r * (1.12 - sq * 0.1));
      tmpM.compose(tmpP, tmpQ, tmpS);
      bubMesh.setMatrixAt(bCount++, tmpM);
    }
    bubMesh.count = bCount;
    bubMesh.visible = bCount > 0;
    if (bCount > 0) bubMesh.instanceMatrix.needsUpdate = true;
  }

  // Native-resolution antialiased 3D SPH fluid meshes render directly in the main pass (zero offscreen pixelation!)

  // ---- 5. Monster-Scale 2D Shallow-Water Wave PDE + Persistent Whitewater Foam + Kelvin V-Wakes
  function addFoam(x, z, strength, radius = 0.065) {
    if (x < x0 - radius || x > x1 + radius || z < zBack - radius || z > zFront + radius) return;
    const ci = (x - x0) / dx, cj = (z - zBack) / dz;
    const ri = Math.ceil(radius / dx), rj = Math.ceil(radius / dz);
    const inv2r2 = 1 / (2 * radius * radius * 0.30);
    const i0 = Math.max(1, Math.floor(ci) - ri), i1 = Math.min(NX - 2, Math.ceil(ci) + ri);
    const j0 = Math.max(1, Math.floor(cj) - rj), j1 = Math.min(NZ - 2, Math.ceil(cj) + rj);
    for (let j = j0; j <= j1; j++) {
      const dz_ = (j - cj) * dz;
      for (let i = i0; i <= i1; i++) {
        const k = j * NX + i;
        if (!OPEN[k]) continue;
        const dx_ = (i - ci) * dx;
        const w = Math.exp(-(dx_ * dx_ + dz_ * dz_) * inv2r2);
        F[k] = Math.min(1.0, F[k] + strength * w);
      }
    }
  }

  function impulse(x, z, strength, radius = 0.065) {
    // Tighten splash radius to monster scale so impacts carve sharp fine ripples + whitewater foam instead of one giant bowl ring
    const r = clamp(radius * 0.62, 0.028, 0.115);
    if (x < x0 - r || x > x1 + r || z < zBack - r || z > zFront + r) return;
    const ci = (x - x0) / dx, cj = (z - zBack) / dz;
    const ri = Math.ceil(r / dx), rj = Math.ceil(r / dz);
    const inv2r2 = 1 / (2 * r * r * 0.28);
    const i0 = Math.max(1, Math.floor(ci) - ri), i1 = Math.min(NX - 2, Math.ceil(ci) + ri);
    const j0 = Math.max(1, Math.floor(cj) - rj), j1 = Math.min(NZ - 2, Math.ceil(cj) + rj);
    const foamS = Math.abs(strength) > 0.12 ? clamp((Math.abs(strength) - 0.10) * 1.15, 0, 0.85) : 0;
    for (let j = j0; j <= j1; j++) {
      const dz_ = (j - cj) * dz;
      for (let i = i0; i <= i1; i++) {
        const k = j * NX + i;
        if (!OPEN[k]) continue;
        // Attenuate shoreline impulses smoothly by actual water depth so steps on steep banks NEVER spike 4mm edge cells!
        const dep = D[k] + lastLvl;
        const depK = clamp((dep - 0.006) / 0.085, 0, 1);
        if (depK <= 0.01) continue;
        const dx_ = (i - ci) * dx;
        const w = Math.exp(-(dx_ * dx_ + dz_ * dz_) * inv2r2) * depK;
        V[k] = clamp(V[k] - strength * w, -0.95, 0.95);
        if (foamS > 0) F[k] = Math.min(1.0, F[k] + foamS * w);
      }
    }
  }

  function wake(movers, lvl, dt) {
    const Y = WS + lvl;
    for (let m_i = 0; m_i < movers.length; m_i++) {
      const m = movers[m_i];
      if (m.x < x0 || m.x > x1 || m.z < zBack || m.z > zFront) continue;
      if (Math.abs(m.y - Y) > m.r + 0.11) continue;
      const spd = Math.hypot(m.vx, m.vz) + Math.abs(m.vy) * 1.5;
      if (spd < 0.025) continue;
      const str = clamp(spd * (0.24 + 0.38 * m.w), 0.012, 0.38) * dt * 15;
      const rad = clamp(m.r * 0.72, 0.032, 0.095);
      const hsp = Math.hypot(m.vx, m.vz) || 1;
      const fx = m.vx / hsp, fz = m.vz / hsp;
      const lx = -fz, lz = fx;
      // Tight monster-scale Kelvin V-wake: bow crest + twin shoulder V-arms + turbulent frothy stern trail
      impulse(m.x + fx * rad * 0.65, m.z + fz * rad * 0.65, -str * 0.52, rad);
      impulse(m.x - fx * rad * 0.55 + lx * rad * 0.65, m.z - fz * rad * 0.55 + lz * rad * 0.65, str * 0.48, rad * 0.85);
      impulse(m.x - fx * rad * 0.55 - lx * rad * 0.65, m.z - fz * rad * 0.55 - lz * rad * 0.65, str * 0.48, rad * 0.85);
      if (spd > 0.08 && m.w > 0.25) {
        addFoam(m.x - fx * rad * 0.4, m.z - fz * rad * 0.4, clamp(spd * m.w * 0.85 * dt * 6, 0, 0.55), rad * 0.95);
      }
    }
  }

  let acc = 0, breezeT = 0, lastLvl = -9, tremor = 0, swashNow = 0, swashHi = 0.02, swashVel = 0, beachWaveT = 0;
  function thunderTremor(amp = 0.6) {
    tremor = Math.max(tremor, clamp(amp, 0.2, 1.0));
  }

  function step(dt, t, lvl, lightNow, iceNow, movers) {
    if (Math.abs(lvl - lastLvl) > 0.002) {
      lastLvl = lvl;
      for (let k = 0; k < N; k++) OPEN[k] = (D[k] + lvl) > (isIsland ? -0.055 : 0.004) ? 1 : 0;
    }
    if (movers && movers.length) wake(movers, lvl, dt);
    const still = 1 - clamp((iceNow || 0) * 3, 0, 1);
    tremor = Math.max(0, tremor - dt * 0.45);

    // Deserted Island ebb-and-flow ocean wave generator: periodic wave sets roll shoreward (+X), break into lacy surf foam, and ebb back!
    if (isIsland && still > 0.1) {
      const setEnv = 0.65 + 0.35 * Math.sin(t * 0.27 + 0.8);
      const prevSw = swashNow;
      swashNow = (Math.pow(0.5 + 0.5 * Math.sin(t * 0.94), 1.85) - 0.34) * 0.048 * setEnv + Math.sin(t * 0.58) * 0.010;
      swashVel = (swashNow - prevSw) / Math.max(dt, 0.005);
      // High-water wet-sand memory rises immediately with each surge, then slowly drains over ~7 seconds
      swashHi = swashNow > swashHi ? swashNow : Math.max(swashNow, swashHi - dt * 0.0065);
      uniforms.uSwash.value = swashNow;
      uniforms.uSwashHi.value = swashHi;
      uniforms.uSwashVel.value = swashVel;
      beachWaveT -= dt;
      if (beachWaveT <= 0) {
        beachWaveT = 0.14;
        // Seed gentle ocean wave train along deep left side (x ~ -2.35) traveling shoreward (+X)
        const waveDrive = Math.sin(t * 0.94) * 0.065 * setEnv;
        for (let z = zBack + 0.18; z < zFront - 0.08; z += 0.36) {
          impulse(x0 + 0.16, z, -waveDrive * (0.85 + 0.15 * Math.sin(z * 2.5 + t * 0.4)), 0.12);
        }
        // Advancing swash deposits frothy surf lace along the sandy beach line
        if (swashVel > 0.004) {
          for (let q = 0; q < 3; q++) {
            const rz = rnd(zBack + 0.25, zFront - 0.08);
            const sx = clamp(0.42 + swashNow * 5.2 + rnd(-0.18, 0.18), -0.1, 1.2);
            addFoam(sx, rz, clamp(swashVel * 6.5, 0.08, 0.48), rnd(0.06, 0.13));
          }
        }
      }
    }

    breezeT -= dt;
    if (breezeT <= 0 && still > 0.1) {
      breezeT = 0.16 + Math.random() * 0.26;
      const rx = x0 + Math.random() * spanX, rz = zBack + Math.random() * spanZ;
      impulse(rx, rz, (Math.random() - 0.5) * 0.018 * still, 0.065);
    }

    acc = Math.min(acc + dt, 0.045);
    const h = 1 / 140;
    const invDx2 = 1 / (dx * dx), invDz2 = 1 / (dz * dz);
    while (acc >= h) {
      acc -= h;
      for (let j = 0; j < NZ; j++) {
        const jM = j > 0 ? j - 1 : 0, jP = j < NZ - 1 ? j + 1 : NZ - 1;
        const row = j * NX, rowM = jM * NX, rowP = jP * NX;
        for (let i = 0; i < NX; i++) {
          const k = row + i;
          if (!OPEN[k]) { H[k] = 0; V[k] = 0; continue; }
          const dep = D[k] + lvl;
          // Monster-scale Froude gravity wave speed: heavier, slower rolling waves (not snappy teacup ripples)
          const c2 = 0.24 * Math.min(Math.max(dep, 0.015), 0.36);
          const iM = i > 0 ? i - 1 : 0, iP = i < NX - 1 ? i + 1 : NX - 1;
          const hC = H[k];
          const hL = OPEN[row + iM] ? H[row + iM] : hC;
          const hR = OPEN[row + iP] ? H[row + iP] : hC;
          const hD = OPEN[rowM + i] ? H[rowM + i] : hC;
          const hU = OPEN[rowP + i] ? H[rowP + i] : hC;
          const lap = (hL + hR - 2 * hC) * invDx2 + (hD + hU - 2 * hC) * invDz2;
          const damp = dep < 0.085 ? mix(6.8, 0.42, clamp(dep / 0.085, 0, 1)) : 0.42;
          V[k] += (c2 * lap - hC * 0.32 - V[k] * damp) * h;
        }
      }
      for (let k = 0; k < N; k++) {
        if (OPEN[k]) {
          // Physical shallow-water breaking limit: wave crest height never exceeds 36% of local water depth (eliminates sharp shoreline liquid spikes!)
          const dep = Math.max(0.003, D[k] + lvl);
          const hLim = Math.min(0.042, dep * 0.36);
          H[k] = clamp(H[k] + V[k] * h, -hLim, hLim) * still;
        }
      }
      // Physical downstream PDE wave transport on Misty Peaks river (+X left -> right!)
      if (flowX > 0.01) {
        const wAdv = clamp(flowX * h / dx * 0.45, 0, 0.28);
        for (let j = 1; j < NZ - 1; j++) {
          const row = j * NX;
          for (let i = NX - 2; i >= 1; i--) {
            const k = row + i;
            if (OPEN[k] && OPEN[k - 1]) {
              H[k] = H[k] * (1 - wAdv) + H[k - 1] * wAdv;
              V[k] = V[k] * (1 - wAdv) + V[k - 1] * wAdv;
            }
          }
        }
      }
    }

    // Gentle foam diffusion + persistence decay (plus downstream river advection on Misty Peaks!)
    const fDec = Math.exp(-(flowX > 0.01 ? 0.26 : 0.34) * dt) * still;
    const advStep = flowX > 0.01 ? clamp((flowX * dt) / dx, 0, 0.92) : 0;
    if (flowX > 0.01 && still > 0.1) {
      // Continuously seed frothy whitewater right where the Misty Peaks waterfall/brook pours into the river
      addFoam(rnd(-0.88, -0.44), rnd(-1.12, -0.74), rnd(0.32, 0.62) * dt * 7.5, rnd(0.055, 0.11));
      if (Math.random() < dt * 4.5) impulse(rnd(-0.84, -0.48), rnd(-1.10, -0.78), rnd(0.04, 0.11), 0.065);
    }
    for (let j = 1; j < NZ - 1; j++) {
      const row = j * NX;
      for (let i = 1; i < NX - 1; i++) {
        const k = row + i;
        if (!OPEN[k]) { F2[k] = 0; continue; }
        const srcF = advStep > 0 && OPEN[k - 1] ? F[k] * (1 - advStep) + F[k - 1] * advStep : F[k];
        const avg = (F[k - 1] + F[k + 1] + F[k - NX] + F[k + NX]) * 0.25;
        let v = (srcF * 0.92 + avg * 0.08) * fDec;
        // Steep wave crests automatically aerate into whitecap foam
        if (Math.abs(V[k]) > 0.22) v = Math.min(1.0, v + (Math.abs(V[k]) - 0.22) * 0.65 * dt);
        F2[k] = v < 0.002 ? 0 : v;
      }
    }
    F.set(F2);

    // Step real 3D SPH fluid splash parcels & real 3D instanced oblate air bubbles
    stepSPH(dt, WS + lvl);

    hTex.needsUpdate = true;
    fTex.needsUpdate = true;
    uniforms.uLvl.value = lvl;
    uniforms.uTime.value = t;
    uniforms.uIce.value = iceNow || 0;
    uniforms.uLight.value = lightNow ?? 1;
    uniforms.uTremor.value = tremor;
    if (sun) uniforms.uSunCol.value.copy(sun.color);
    if (hemi) { uniforms.uSkyCol.value.copy(hemi.color); uniforms.uGndCol.value.copy(hemi.groundColor); }
  }

  function heightAt(x, z) {
    const fi = clamp((x - x0) / dx, 0, NX - 1.001), fj = clamp((z - zBack) / dz, 0, NZ - 1.001);
    const i = fi | 0, j = fj | 0, a = fi - i, b = fj - j, k = j * NX + i;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b;
  }

  return { step, renderFluid, clearExternalParcels, pushExternalParcel, impulse, rainRipple, get rainRippleCount() { return rRipCount; }, addFoam, splash3D, skim3D, bubbles, thunderTremor, heightAt, surfMesh, frontMesh, sideMeshes, causticMesh, wetSandMesh, glassGroup, fluidInst, bubMesh, uniforms, get activeParcels() { return instGeo.instanceCount; } };
}

window.Water3D = { make };
})();
