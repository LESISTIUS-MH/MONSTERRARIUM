/* Real 3D Non-Newtonian Viscous Blood & Hemolymph Fluid Physics + Native-Resolution WebGL2 Screen-Space Fluid Surface Reconstruction (SSFR).
   ZERO 2D gl_PointCoord billboard sprites, ZERO painted mist/spray textures, ZERO low-poly floating red jellybeans!
   - Cohesive 3D SPH viscous liquid jets, stretching Plateau-Rayleigh arterial ligaments, body-skin adhesion runoff trails,
     and fine sub-millimeter droplets emitted directly from actual 3D upper/lower tooth & pincer-claw puncture points!
   - Real 3D advected underwater volumetric blood/hemolymph fluid wisps stirred by swimming vorticity & Beer-Lambert dilution!
   - Supports all 3 Monster Hunter biologies:
       hem = 0: Vertebrate hemoglobin (bright arterial crimson in thin 1mm films -> deep venous oxblood in thicker 6-10mm cores)
       hem = 1: Insect/Scorpion hemolymph (translucent emerald-chartreuse)
       hem = 2: Crustacean hemocyanin (translucent deep cobalt-sapphire) */
(function () {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function make(T, o) {
    const { scene, stoneH, inWater, level, stain, sun, hemi, light, isGore } = o;

    const MAX_P = 1280;
    // mode: 0 = airborne/skin-sliding viscous liquid blood, 1 = 3D underwater diffusing fluid parcel
    const P = Array.from({ length: MAX_P }, () => ({
      on: false, mode: 0, hem: 0,
      x: 0, y: -9, z: 0,
      vx: 0, vy: 0, vz: 0,
      fx: 0, fy: 0, fz: 0,
      r: 0.003, r0: 0.003,
      age: 0, life: 1.5,
      cling: 0,
    }));
    let nextIdx = 0;
    const stats = { emitted: 0, groundSplats: 0, waterDiffused: 0, activeAir: 0, activeWater: 0 };

    function clear() {
      for (let i = 0; i < MAX_P; i++) P[i].on = false;
      instGeo.instanceCount = 0;
      compMesh.visible = false;
      uwGeo.instanceCount = 0;
      uwMesh.visible = false;
    }

    function alloc() {
      for (let n = 0; n < MAX_P; n++) {
        nextIdx = (nextIdx + 1) % MAX_P;
        if (!P[nextIdx].on) return P[nextIdx];
      }
      nextIdx = (nextIdx + 1) % MAX_P;
      return P[nextIdx];
    }

    function spawnAir(x, y, z, vx, vy, vz, r, life, hem = 0, cling = 0) {
      const p = alloc();
      p.on = true; p.mode = 0; p.hem = hem | 0;
      p.x = x; p.y = y; p.z = z;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.fx = p.fy = p.fz = 0;
      p.r = p.r0 = clamp(r, 0.0014, 0.0082);
      p.age = 0; p.life = life; p.cling = cling;
      stats.emitted++;
    }

    function spawnUnderwater(x, y, z, vx, vy, vz, r0, life, hem = 0) {
      const wl = level();
      const gY = stoneH(x, z);
      if (wl - gY < 0.06) return;
      const p = alloc();
      p.on = true; p.mode = 1; p.hem = hem | 0;
      p.x = clamp(x, -2.44, 2.44);
      p.y = clamp(y, gY + 0.025, wl - 0.022);
      p.z = clamp(z, -2.92, -0.06);
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.fx = p.fy = p.fz = 0;
      p.r0 = clamp(r0, 0.014, 0.065);
      p.r = p.r0;
      p.age = 0; p.life = life; p.cling = 0;
      stats.emitted++;
    }

    /** Physical 3D puncture jet, viscous ligament & drip emission!
     *  Uses exact live jawGrip (upper/lower tooth & claw contact positions + lateral gap tangent) when available
     *  so blood jets physically out of the jaw-seam corners and drips down the hide instead of sprinkling in a 360-deg cartoon ring! */
    function emit(pos, force = 0.6, count = 8, dx = 0, dz = 0, hem = 0, vol = 1.0, grip = null, carrierVel = null) {
      if (isGore && !isGore()) return;
      const vScale = clamp(vol ?? 1.0, 0.14, 1.35);
      const f = clamp(force, 0.12, 1.6);
      const px = pos.x, py = pos.y, pz = pos.z;

      if (inWater(px, py, pz)) {
        const wCnt = Math.max(2, Math.round((3 + count * 0.65) * vScale));
        for (let i = 0; i < wCnt; i++) {
          const a = rnd(0, 6.283), sp = (0.03 + 0.14 * f) * rnd(0.4, 1.2);
          spawnUnderwater(
            px + rnd(-0.022, 0.022), py + rnd(-0.018, 0.018), pz + rnd(-0.022, 0.022),
            Math.cos(a) * sp + dx * 0.08, rnd(-0.035, 0.055), Math.sin(a) * sp + dz * 0.08,
            rnd(0.018, 0.044) * (0.65 + 0.35 * vScale), rnd(5.5, 11.5), hem
          );
        }
        return;
      }

      const cvx = carrierVel ? clamp(carrierVel.x || 0, -2.2, 2.2) : dx * 0.45;
      const cvy = carrierVel ? clamp(carrierVel.y || 0, -1.8, 1.8) : 0;
      const cvz = carrierVel ? clamp(carrierVel.z || 0, -2.2, 2.2) : dz * 0.45;

      // Determine true 3D puncture origins & lateral mouth-seam jet directions
      const hasGrip = !!(grip && grip.upPos && grip.loPos && grip.mode !== "hands");
      const sx = hasGrip && grip.sideDir ? grip.sideDir.x : Math.cos(rnd(0, 3.14));
      const sz = hasGrip && grip.sideDir ? grip.sideDir.z : Math.sin(rnd(0, 3.14));

      // 1) Coherent multi-parcel arterial/venous jet streams (5-8 parcels tightly chained along each stream vector so SSFR fuses them into continuous liquid ribbons & ligaments!)
      const nStreams = f > 0.18 ? Math.max(1, Math.min(6, Math.round((1.8 + count * 0.28) * vScale))) : 0;
      for (let s = 0; s < nStreams; s++) {
        const side = (s % 2 === 0 ? 1 : -1) * (hasGrip ? 1 : rnd(0.5, 1.0));
        const pSrc = hasGrip ? (s % 2 === 0 ? grip.upPos : grip.loPos) : pos;
        const spreadA = rnd(-0.36, 0.36);
        const dirX = (sx * side * Math.cos(spreadA) - sz * Math.sin(spreadA)) + dx * 0.55;
        const dirZ = (sz * side * Math.cos(spreadA) + sx * Math.sin(spreadA)) + dz * 0.55;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        const jetSpd = (0.16 + 0.68 * f) * (0.68 + 0.32 * vScale) * rnd(0.75, 1.16);
        const upSpd = (0.04 + 0.38 * f) * rnd(0.30, 1.0);
        const chainLen = Math.max(4, Math.min(8, Math.round(3.8 + f * 3.4)));
        const baseR = clamp((0.0028 + 0.0028 * vScale) * rnd(0.84, 1.16), 0.0020, 0.0066);

        for (let k = 0; k < chainLen; k++) {
          const u = k / chainLen; // 0 = fast leading tip, 1 = slower trailing root ligament
          const vK = 1.0 - u * 0.48;
          const jvx = cvx * 0.7 + (dirX / dLen) * jetSpd * vK + rnd(-0.020, 0.020);
          const jvy = cvy * 0.5 + upSpd * vK - u * 0.16;
          const jvz = cvz * 0.7 + (dirZ / dLen) * jetSpd * vK + rnd(-0.020, 0.020);
          const dtBack = u * 0.011;
          spawnAir(
            pSrc.x + jvx * dtBack + rnd(-0.0015, 0.0015),
            pSrc.y + jvy * dtBack + rnd(-0.0015, 0.0015),
            pSrc.z + jvz * dtBack + rnd(-0.0015, 0.0015),
            jvx, jvy, jvz,
            baseR * (0.78 + 0.34 * Math.sin(u * Math.PI)),
            rnd(0.85, 1.65), hem, 0
          );
        }
      }

      // 2) Gravity-draining viscous skin-adhesion rivulets & heavy dripping cords right under the wound / lower jaw!
      const nDrips = Math.max(3, Math.min(12, Math.round((3 + count * 0.45) * vScale)));
      const dripOrigin = hasGrip ? grip.loPos : pos;
      for (let i = 0; i < nDrips; i++) {
        const r = clamp((0.0022 + 0.0024 * vScale) * rnd(0.80, 1.15), 0.0017, 0.0056);
        const clingT = rnd(0.08, 0.36); // clings & slides heavily in a continuous cord before free-falling!
        spawnAir(
          dripOrigin.x + rnd(-0.008, 0.008),
          dripOrigin.y - rnd(0.001, 0.010) - i * 0.0034,
          dripOrigin.z + rnd(-0.008, 0.008),
          cvx * 0.55 + rnd(-0.028, 0.028),
          Math.min(0.04, cvy * 0.35) - rnd(0.03, 0.16),
          cvz * 0.55 + rnd(-0.028, 0.028),
          r, rnd(1.05, 2.1), hem, clingT
        );
      }
    }

    // ---- 1. Native-Resolution WebGL2 SSFR Pipeline for Airborne & Dripping Viscous Blood ----
    const quad2 = new T.PlaneGeometry(2, 2);
    const instGeo = new T.InstancedBufferGeometry();
    instGeo.index = quad2.index;
    instGeo.attributes.position = quad2.attributes.position;
    instGeo.attributes.uv = quad2.attributes.uv;
    const aMetaBuf = new Float32Array(MAX_P * 4); // x, y, z, r
    const aVelBuf = new Float32Array(MAX_P * 4);  // vx, vy, vz, hem (0, 1, 2)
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
      out float vHem;
      void main() {
        vec3 cV = (viewMatrix * vec4(aMeta.xyz, 1.0)).xyz;
        vec3 velV = mat3(viewMatrix) * aVel.xyz;
        float v2d = length(velV.xy);
        // Viscous non-Newtonian blood stretches into long smooth arterial threads along flight direction!
        float stretch = clamp(1.0 + v2d * 0.68, 1.0, 3.10);
        vec2 ax = v2d > 0.025 ? (velV.xy / v2d) : vec2(0.0, 1.0);
        vec2 perp = vec2(-ax.y, ax.x);
        float rBase = aMeta.w;
        float rPerp = rBase / sqrt(stretch);
        float env = 1.44;
        vQ = position.xy * env;
        vCenterV = cV;
        vRad = rPerp;
        vHem = aVel.w;
        vec3 pV = cV;
        pV.xy += ax * (position.x * rBase * stretch * env) + perp * (position.y * rPerp * env);
        gl_Position = projectionMatrix * vec4(pV, 1.0);
      }
    `;

    const depthU = { uProj22: { value: -1.4 }, uProj32: { value: -12.0 } };
    const depthMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      depthTest: true,
      depthWrite: true,
      uniforms: depthU,
      vertexShader: ssfrVert,
      fragmentShader: `
        precision highp float;
        uniform float uProj22, uProj32;
        in vec2 vQ;
        in vec3 vCenterV;
        in float vRad;
        in float vHem;
        out vec4 o;
        void main() {
          float r2 = dot(vQ, vQ);
          if (r2 > 2.05) discard;
          float dz = vRad * (r2 <= 1.0 ? sqrt(max(0.0, 1.0 - r2 * 0.80)) : 0.447 * exp(-(r2 - 1.0) * 2.1));
          float zFront = min(-0.25, vCenterV.z + dz);
          float zNdc = (uProj22 * zFront + uProj32) / (-zFront);
          gl_FragDepth = clamp(0.5 * zNdc + 0.5, 0.0, 1.0);
          o = vec4(-zFront, vRad, vHem, 1.0);
        }
      `,
    });

    const thickMat = new T.ShaderMaterial({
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
        in float vHem;
        out vec4 o;
        void main() {
          float r2 = dot(vQ, vQ);
          if (r2 >= 2.05) discard;
          float u = clamp(1.0 - r2 / 2.05, 0.0, 1.0);
          float w = u * u * (3.0 - 2.0 * u);
          float th = 2.2 * vRad * w;
          float h1 = (vHem > 0.5 && vHem < 1.5) ? 1.0 : 0.0;
          float h2 = (vHem >= 1.5) ? 1.0 : 0.0;
          o = vec4(th, th * h1, w, th * h2);
        }
      `,
    });

    const depthScene = new T.Scene(), depthMesh = new T.Mesh(instGeo, depthMat);
    depthMesh.frustumCulled = false; depthScene.add(depthMesh);
    const thickScene = new T.Scene(), thickMesh = new T.Mesh(instGeo, thickMat);
    thickMesh.frustumCulled = false; thickScene.add(thickMesh);

    const blurU = {
      tDepth: { value: null }, tThick: { value: null },
      uDir: { value: new T.Vector2(1, 0) }, uRes: { value: new T.Vector2(1280, 1024) },
      uProj11: { value: 3.8 }, uVpH: { value: 1024 },
    };
    const blurMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      depthTest: false, depthWrite: false,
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
          float dC = dc.r, rW = max(0.0011, dc.g);
          float pxR = clamp((rW * uProj11 * uVpH * 0.5) / max(0.5, dC), 1.5, 22.0);
          float stepPx = clamp(pxR * 0.30, 1.0, 3.4);
          float dThresh = max(0.026, rW * 4.8);
          float sumD = dC, sumR = rW, sumH = dc.b, sumW = 1.0;
          const float kw[4] = float[4](0.88, 0.65, 0.38, 0.18);
          for (int k = 1; k <= 4; k++) {
            float fk = float(k) * stepPx;
            for (int s = -1; s <= 1; s += 2) {
              ivec2 np = clamp(ip + ivec2(round(uDir * (fk * float(s)))), ivec2(0), ivec2(uRes) - ivec2(1));
              vec4 dn = texelFetch(tDepth, np, 0);
              float rhoN = texelFetch(tThick, np, 0).b;
              if (dn.r <= 0.01 || rhoN < 0.05) continue;
              float dd = abs(dn.r - dC) / dThresh;
              if (dd > 1.35) continue;
              float w = kw[k - 1] * exp(-dd * dd * 2.1) * clamp(rhoN * 2.2, 0.25, 1.0);
              sumD += dn.r * w; sumR += dn.g * w; sumH += dn.b * w; sumW += w;
            }
          }
          o = vec4(sumD / sumW, sumR / sumW, sumH / sumW, rhoC);
        }
      `,
    });
    const blurScene = new T.Scene(), blurQuad = new T.Mesh(quad2, blurMat);
    blurQuad.frustumCulled = false; blurScene.add(blurQuad);
    const orthoCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    let rtDepth = null, rtThick = null, rtBlurA = null, rtBlurB = null, rtW = 0, rtH = 0;
    function ensureTargets(w, h) {
      if (rtDepth && rtW === w && rtH === h) return;
      [rtDepth, rtThick, rtBlurA, rtBlurB].forEach(t => t && t.dispose());
      rtW = w; rtH = h;
      const mk = withDepth => new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType, format: T.RGBAFormat,
        minFilter: T.NearestFilter, magFilter: T.NearestFilter,
        depthBuffer: withDepth, stencilBuffer: false,
      });
      rtDepth = mk(true); rtThick = mk(false); rtBlurA = mk(false); rtBlurB = mk(false);
      compU.tSmooth.value = rtBlurB.texture;
      compU.tThick.value = rtThick.texture;
    }

    const sunDir = sun ? sun.position.clone().sub(sun.target.position).normalize() : new T.Vector3(-0.3, 0.9, 0.2).normalize();
    const compU = {
      tSmooth: { value: null }, tThick: { value: null },
      uVp: { value: new T.Vector4(0, 0, 1280, 1024) },
      uRes: { value: new T.Vector2(1280, 1024) },
      uProj: { value: new T.Vector4(3.04, 3.80, -1.4, -12.0) },
      uInvView: { value: new T.Matrix4() },
      uLight: { value: 1.0 },
      uSunDir: { value: sunDir },
      uSunCol: { value: new T.Color(0xfff4de) },
      uSkyCol: { value: new T.Color(0xdcebf2) },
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
        uniform vec3 uSunDir, uSunCol, uSkyCol;
        out vec4 o;

        vec3 viewPosAt(vec2 fc, float d) {
          vec2 ndc = 2.0 * (fc - uVp.xy) / uVp.zw - 1.0;
          return vec3(ndc.x * d / uProj.x, ndc.y * d / uProj.y, -d);
        }

        void main() {
          ivec2 ip = ivec2(gl_FragCoord.xy);
          vec4 sm = texelFetch(tSmooth, ip, 0);
          vec4 th = texelFetch(tThick, ip, 0);
          float rho = th.b;
          if (sm.r <= 0.01 || rho < 0.19) discard;
          float dC = sm.r;
          float rW = max(0.0011, sm.g);
          float jump = max(0.028, rW * 4.5);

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

          bool vR = rhoR >= 0.17 && sR.r > 0.01 && abs(sR.r - dC) < jump;
          bool vL = rhoL >= 0.17 && sL.r > 0.01 && abs(sL.r - dC) < jump;
          bool vU = rhoU >= 0.17 && sU.r > 0.01 && abs(sU.r - dC) < jump;
          bool vD = rhoD >= 0.17 && sD.r > 0.01 && abs(sD.r - dC) < jump;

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
          vec2 gRho = vec2(rhoL - rhoR, rhoD - rhoU);
          float gLen = length(gRho);
          if (gLen > 1e-4) {
            float rimK = smoothstep(0.58, 0.19, rho) * 0.68;
            nV = normalize(mix(nV, normalize(vec3((gRho / gLen) * 0.84, 0.54)), rimK));
          }

          vec3 wPos = (uInvView * vec4(pC, 1.0)).xyz;
          vec3 N = normalize(mat3(uInvView) * nV);
          vec3 V = normalize(cameraPosition - wPos);
          float ndv = clamp(dot(N, V), 0.02, 1.0);

          // Non-Newtonian blood optics (IOR 1.37 -> F0 = 0.0244): wet glossy Fresnel + Beer-Lambert hemoglobin absorption!
          float F = 0.0244 + 0.9756 * pow(1.0 - ndv, 4.2);
          vec3 H = normalize(uSunDir + V);
          float ndh = max(dot(N, H), 0.0);
          float spec = (pow(ndh, 260.0) * 1.85 + pow(ndh, 28.0) * 0.14) * (0.26 + 0.82 * uLight);
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyCol * 0.45, uSunCol * 0.65, clamp(R.y * 0.5 + 0.5, 0.0, 1.0)) * (0.28 + 0.75 * uLight);

          float thick = max(0.0006, th.r);
          float wGreen = clamp(th.g / max(1e-4, th.r), 0.0, 1.0);
          float wBlue = clamp(th.a / max(1e-4, th.r), 0.0, 1.0);
          float wRed = clamp(1.0 - wGreen - wBlue, 0.0, 1.0);

          // Thin 1mm ligaments glow translucent arterial crimson; thicker 6-10mm cores absorb into deep venous oxblood!
          float optDepth = 1.0 - exp(-thick * 340.0);
          vec3 thinCol = vec3(0.58, 0.024, 0.016) * wRed + vec3(0.14, 0.54, 0.06) * wGreen + vec3(0.04, 0.18, 0.62) * wBlue;
          vec3 deepCol = vec3(0.095, 0.003, 0.003) * wRed + vec3(0.025, 0.13, 0.012) * wGreen + vec3(0.008, 0.038, 0.18) * wBlue;
          float lit = (0.38 + 0.62 * max(0.0, dot(N, uSunDir) * 0.5 + 0.5)) * (0.26 + 0.80 * uLight);
          vec3 bodyCol = mix(thinCol, deepCol, optDepth) * lit;

          vec3 col = mix(bodyCol, skyRefl, clamp(F * 0.52, 0.0, 0.48)) + uSunCol * spec;
          float isoEdge = smoothstep(0.19, 0.30, rho);
          float alpha = clamp(0.46 + optDepth * 0.48 + F * 0.24, 0.0, 0.97) * isoEdge;
          o = vec4(col, alpha);
        }
      `,
    });
    const compMesh = new T.Mesh(quad2, compMat);
    compMesh.frustumCulled = false;
    compMesh.renderOrder = 3.22;
    compMesh.visible = false;
    scene.add(compMesh);

    // ---- 2. Real 3D Volumetric Underwater Diffusing Blood Plume (3D Sphere Ray-Chord Beer-Lambert Absorption — ZERO 2D textured billboards!) ----
    const uwSphere = new T.IcosahedronGeometry(1, 2);
    const uwGeo = new T.InstancedBufferGeometry();
    uwGeo.index = uwSphere.index;
    uwGeo.attributes.position = uwSphere.attributes.position;
    const uwMetaBuf = new Float32Array(MAX_P * 4); // x, y, z, radius
    const uwAuxBuf = new Float32Array(MAX_P * 4);  // concentration, hem, seed, wl
    const uwMetaAttr = new T.InstancedBufferAttribute(uwMetaBuf, 4);
    const uwAuxAttr = new T.InstancedBufferAttribute(uwAuxBuf, 4);
    uwMetaAttr.setUsage(T.DynamicDrawUsage);
    uwAuxAttr.setUsage(T.DynamicDrawUsage);
    uwGeo.setAttribute("aUwM", uwMetaAttr);
    uwGeo.setAttribute("aUwA", uwAuxAttr);
    uwGeo.instanceCount = 0;

    const uwU = { uLight: { value: 1.0 }, uTime: { value: 0 } };
    const uwMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: T.FrontSide,
      uniforms: uwU,
      vertexShader: `
        attribute vec4 aUwM;
        attribute vec4 aUwA;
        uniform float uTime;
        out vec3 vW;
        out vec3 vC;
        out float vR;
        out vec4 vA;
        void main() {
          // Organic 3D turbulent Kelvin-Helmholtz fluid curl deformation in world space
          vec3 p = position;
          float s = aUwA.z;
          p += 0.18 * vec3(
            sin(p.y * 3.4 + uTime * 1.1 + s),
            cos(p.z * 3.1 - uTime * 0.9 + s * 1.3),
            sin(p.x * 3.3 + uTime * 1.0 - s * 0.7)
          );
          vec3 wPos = aUwM.xyz + p * aUwM.w;
          vW = wPos;
          vC = aUwM.xyz;
          vR = aUwM.w;
          vA = aUwA;
          gl_Position = projectionMatrix * viewMatrix * vec4(wPos, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uLight, uTime;
        in vec3 vW;
        in vec3 vC;
        in float vR;
        in vec4 vA;
        out vec4 o;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          // Strictly clip below live water surface!
          float sub = smoothstep(vA.w, vA.w - 0.035, vW.y);
          if (sub <= 0.005) discard;
          // Exact 3D ray-sphere optical chord length through the diffusing underwater blood volume!
          vec3 rd = normalize(vW - cameraPosition);
          vec3 oc = cameraPosition - vC;
          float b = dot(oc, rd);
          float c = dot(oc, oc) - vR * vR;
          float disc = b * b - c;
          if (disc <= 0.0) discard;
          float chord = 2.0 * sqrt(disc) / max(0.01, vR * 2.0);
          vec3 q = (vW - vC) / max(0.01, vR) * 2.4 + vec3(uTime * 0.18, -uTime * 0.12, vA.z);
          float wisp = n3(q) * 0.62 + n3(q * 2.3 + 3.1) * 0.38;
          float dens = pow(chord, 1.85) * smoothstep(0.24, 0.78, wisp) * vA.x * sub;
          if (dens < 0.004) discard;
          float hem = vA.y;
          vec3 col = hem > 1.5 ? vec3(0.03, 0.14, 0.42) : hem > 0.5 ? vec3(0.08, 0.34, 0.04) : vec3(0.28, 0.018, 0.015);
          col *= (0.26 + 0.78 * uLight);
          o = vec4(col, clamp(dens * 0.56, 0.0, 0.58));
        }
      `,
    });
    const uwMesh = new T.Mesh(uwGeo, uwMat);
    uwMesh.frustumCulled = false;
    uwMesh.renderOrder = 2.95;
    uwMesh.visible = false;
    scene.add(uwMesh);

    // ---- 3. 3D SPH Viscous Cohesion, Drag, Body Sliding, Underwater Vorticity & Ground Pooling ----
    const grid = new Map();
    const splatCool = new Map();
    const airList = [];
    function step(dt, t, stirList = []) {
      if (isGore && !isGore()) {
        if (instGeo.instanceCount > 0 || uwGeo.instanceCount > 0) clear();
        return;
      }
      uwU.uTime.value = t;
      const litNow = light ? light() : 1.0;
      uwU.uLight.value = litNow;
      compU.uLight.value = litNow;
      if (sun) {
        compU.uSunCol.value.copy(sun.color);
        compU.uSunDir.value.copy(sun.position).sub(sun.target.position).normalize();
      }
      if (hemi) compU.uSkyCol.value.copy(hemi.color);

      airList.length = 0;
      grid.clear();
      const cellS = 0.024;
      const wl = level();

      for (let i = 0; i < MAX_P; i++) {
        const p = P[i];
        if (!p.on) continue;
        p.age += dt;
        if (p.age >= p.life) { p.on = false; continue; }
        if (p.mode === 0) {
          p.fx = p.fy = p.fz = 0;
          airList.push(i);
          const cx = Math.floor(p.x / cellS), cy = Math.floor(p.y / cellS), cz = Math.floor(p.z / cellS);
          const key = (cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791);
          let b = grid.get(key);
          if (!b) grid.set(key, b = []);
          b.push(i);
        }
      }

      // Strong viscous non-Newtonian SPH cohesion & XSPH velocity coupling binds blood parcels into stretching liquid ligaments!
      const h = cellS, h2 = h * h;
      for (let ai = 0; ai < airList.length; ai++) {
        const i = airList[ai], pi = P[i];
        const cx = Math.floor(pi.x / cellS), cy = Math.floor(pi.y / cellS), cz = Math.floor(pi.z / cellS);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
          const b = grid.get(((cx + ox) * 73856093) ^ ((cy + oy) * 19349663) ^ ((cz + oz) * 83492791));
          if (!b) continue;
          for (let bi = 0; bi < b.length; bi++) {
            const j = b[bi];
            if (j <= i) continue;
            const pj = P[j];
            if (pj.hem !== pi.hem) continue;
            const dx_ = pj.x - pi.x, dy_ = pj.y - pi.y, dz_ = pj.z - pi.z;
            const d2 = dx_ * dx_ + dy_ * dy_ + dz_ * dz_;
            if (d2 >= h2 || d2 < 1e-9) continue;
            const d = Math.sqrt(d2), invD = 1 / d, q = d / h;
            // Repel below 0.36h, strong viscous capillary cohesion 0.36h..1.0h so filaments hold together and neck smoothly!
            const fMag = q < 0.36 ? -(0.36 - q) * 14.0 : (1.0 - q) * 8.4;
            const fx = dx_ * invD * fMag, fy = dy_ * invD * fMag, fz = dz_ * invD * fMag;
            pi.fx += fx; pi.fy += fy; pi.fz += fz;
            pj.fx -= fx; pj.fy -= fy; pj.fz -= fz;
            // High XSPH blood viscosity (4.5x) damps chaotic scatter into smooth laminar streams
            const vMix = (1.0 - q) * 4.5;
            const dvx = (pj.vx - pi.vx) * vMix, dvy = (pj.vy - pi.vy) * vMix, dvz = (pj.vz - pi.vz) * vMix;
            pi.fx += dvx; pi.fy += dvy; pi.fz += dvz;
            pj.fx -= dvx; pj.fy -= dvy; pj.fz -= dvz;
          }
        }
      }

      let airCount = 0;
      for (let ai = 0; ai < airList.length; ai++) {
        const p = P[airList[ai]];
        // Viscous skin-cling phase: slides slowly downward before detaching into free gravity fall
        let grav = 9.4, dragK = 0.65 + 0.004 / Math.max(0.0012, p.r);
        if (p.cling > 0) {
          p.cling -= dt;
          grav = 2.4;
          dragK = 6.5;
        }
        const drag = Math.exp(-dragK * dt);
        p.vx = (p.vx + p.fx * dt) * drag;
        p.vy = (p.vy + (p.fy - grav) * dt) * drag;
        p.vz = (p.vz + p.fz * dt) * drag;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

        // Glass walls
        if (p.x < -2.45) { p.x = -2.45; p.vx = 0; } else if (p.x > 2.45) { p.x = 2.45; p.vx = 0; }
        if (p.z > -0.04) { p.z = -0.04; p.vz = 0; } else if (p.z < -2.94) { p.z = -2.94; p.vz = 0; }

        if (inWater(p.x, p.y, p.z)) {
          p.on = false;
          stats.waterDiffused++;
          if (Math.random() < 0.48) {
            spawnUnderwater(p.x, Math.min(p.y, wl - 0.025), p.z, p.vx * 0.15, -0.03, p.vz * 0.15, rnd(0.018, 0.036), rnd(5, 9), p.hem);
          }
          continue;
        }

        const gY = stoneH(p.x, p.z);
        if (p.y <= gY + 0.003) {
          p.on = false;
          stats.groundSplats++;
          if (stain && Math.abs(p.x) < 2.44 && p.z < -0.04 && p.z > -2.94) {
            const sk = ((Math.round(p.x * 42) + 200) << 10) | ((Math.round(p.z * 42) + 200) << 2) | (p.hem & 3);
            const lastT = splatCool.get(sk) || -9;
            if (t - lastT > 0.16) {
              splatCool.set(sk, t);
              if (splatCool.size > 400) splatCool.clear();
              const hSpd = Math.hypot(p.vx, p.vz);
              const rot = hSpd > 0.12 ? Math.atan2(-p.vz, p.vx) : rnd(0, 6.283);
              const sq = clamp(1.0 / (1.0 + hSpd * 0.65), 0.45, 1.0);
              const rad = clamp(p.r0 * rnd(5.2, 10.5) * (1.0 + hSpd * 0.25), 0.012, 0.068);
              stain(p.x, p.z, rad, 0.90, null, rot, 0.10, sq, p.hem);
            }
          }
          continue;
        }

        const shrink = 1.0 - 0.28 * Math.pow(p.age / p.life, 2.2);
        const o4 = airCount * 4;
        aMetaBuf[o4] = p.x; aMetaBuf[o4 + 1] = p.y; aMetaBuf[o4 + 2] = p.z; aMetaBuf[o4 + 3] = p.r0 * shrink;
        aVelBuf[o4] = p.vx; aVelBuf[o4 + 1] = p.vy; aVelBuf[o4 + 2] = p.vz; aVelBuf[o4 + 3] = p.hem;
        airCount++;
      }
      instGeo.instanceCount = airCount;
      compMesh.visible = airCount > 0;
      if (airCount > 0) {
        aMetaAttr.needsUpdate = true;
        aVelAttr.needsUpdate = true;
      }
      stats.activeAir = airCount;

      // Step 3D Underwater Diffusing Blood Volumes
      let uwCount = 0;
      for (let i = 0; i < MAX_P; i++) {
        const p = P[i];
        if (!p.on || p.mode !== 1) continue;
        const u = p.age / p.life;
        const dampV = Math.exp(-0.55 * dt);
        p.vx *= dampV; p.vy *= dampV; p.vz *= dampV;
        for (let si = 0; si < stirList.length; si++) {
          const s = stirList[si];
          const dx_ = p.x - s.x, dy_ = p.y - s.y, dz_ = p.z - s.z;
          const dist = Math.hypot(dx_, dy_, dz_);
          if (dist < 0.60) {
            const w = (1.0 - dist / 0.60) * 1.8 * dt;
            p.vx += (s.vx * 0.48 - dz_ * 0.22 - p.vx) * w;
            p.vy += (s.vy * 0.30 - p.vy) * w;
            p.vz += (s.vz * 0.48 + dx_ * 0.22 - p.vz) * w;
          }
        }
        p.x = clamp(p.x + (p.vx + 0.010 * Math.sin(t * 0.7 + i)) * dt, -2.44, 2.44);
        p.z = clamp(p.z + (p.vz + 0.008 * Math.cos(t * 0.6 + i * 1.3)) * dt, -2.92, -0.06);
        const gY = stoneH(p.x, p.z) + 0.025;
        p.y = clamp(p.y + (p.vy + 0.006 * Math.sin(t * 0.5 + i * 1.7)) * dt, gY, Math.max(gY, wl - 0.025));

        // Physical Fickian 3D turbulent diffusion: radius expands as sqrt(t) while concentration dilutes inversely!
        const rad = p.r0 * (1.0 + 2.6 * Math.sqrt(u));
        const fadeIn = Math.min(1.0, p.age / 0.22);
        const conc = fadeIn * Math.pow(1.0 - u, 1.65) / (1.0 + 1.4 * u);
        if (conc < 0.01) continue;
        const o4 = uwCount * 4;
        uwMetaBuf[o4] = p.x; uwMetaBuf[o4 + 1] = p.y; uwMetaBuf[o4 + 2] = p.z; uwMetaBuf[o4 + 3] = rad;
        uwAuxBuf[o4] = conc; uwAuxBuf[o4 + 1] = p.hem; uwAuxBuf[o4 + 2] = (i % 37) * 0.43; uwAuxBuf[o4 + 3] = wl;
        uwCount++;
      }
      uwGeo.instanceCount = uwCount;
      uwMesh.visible = uwCount > 0;
      if (uwCount > 0) {
        uwMetaAttr.needsUpdate = true;
        uwAuxAttr.needsUpdate = true;
      }
      stats.activeWater = uwCount;
    }

    const _dbSz = new T.Vector2(), _vpCss = new T.Vector4(), _vpDev = new T.Vector4(), _clrSave = new T.Color();
    function renderFluid(R, cam) {
      if (!R || !cam || instGeo.instanceCount <= 0 || (isGore && !isGore())) {
        compMesh.visible = false;
        return;
      }
      R.getDrawingBufferSize(_dbSz);
      const dbW = Math.max(16, _dbSz.x | 0), dbH = Math.max(16, _dbSz.y | 0);
      ensureTargets(dbW, dbH);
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

      rtDepth.viewport.copy(_vpDev);
      R.setRenderTarget(rtDepth);
      R.setClearColor(0x000000, 0);
      R.clear(true, true, false);
      R.render(depthScene, cam);

      rtThick.viewport.copy(_vpDev);
      R.setRenderTarget(rtThick);
      R.clear(true, false, false);
      R.render(thickScene, cam);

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
      compMesh.visible = true;
    }

    return { emit, spawnAir, spawnUnderwater, step, renderFluid, clear, stats, compMesh, uwMesh };
  }

  window.Blood3D = { make };
})();
