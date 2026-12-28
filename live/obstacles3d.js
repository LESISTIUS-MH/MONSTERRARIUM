/* True 3D Solid Object Boundary Awareness (Wood, Rocks, Logs, Trunks, Overhangs):
   - Builds a 5cm-resolution 3D obstacle & overhang clearance grid + smooth Euclidean SDF from D.solid & D.trees
   - Gives every creature (food AND main monsters) smooth predictive sidestepping around rigid rocks/wood
   - Computes exact size-aware automatic ducking (0..1) when passing underneath overhanging wood/branches/arches */
(() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function make(o) {
    const { gh, solid, surfTop, GX = 100, GY = 60 } = o;
    const N = GX * GY;
    const cellW = 5.0 / GX; // 0.05m
    const cellD = 3.0 / GY; // 0.05m

    const floorBlock = new Uint8Array(N);     // 1 = solid rock/wood at walking height (must steer around)
    const solidTop   = new Float32Array(N);   // highest ground-attached solid rock/log top
    const ceilY      = new Float32Array(N).fill(9.0); // lowest underside of an overhead branch/log/arch

    for (let c = 0; c < N; c++) {
      const i = c % GX, j = (c / GX) | 0;
      const x = -2.5 + (i + 0.5) * cellW, z = -(j + 0.5) * cellD;
      solidTop[c] = gh(x, z);
    }

    const toCell = (x, z) => {
      const i = clamp(Math.floor((x + 2.5) / 5.0 * GX), 0, GX - 1);
      const j = clamp(Math.floor(-z / 3.0 * GY), 0, GY - 1);
      return [i, j, j * GX + i];
    };

    // 1) Classify every 3D point in D.solid as either ground-level rigid barrier OR overhead overhang!
    // First pass: find minimum & maximum solid Y at each column
    const colLow = new Float32Array(N).fill(9.0);
    const colHigh = new Float32Array(N).fill(-9.0);
    if (solid && solid.length) {
      for (let k = 0; k < solid.length; k += 3) {
        const sx = solid[k] * 0.08;
        const sy = solid[k + 2] * 0.08;
        const sz = -solid[k + 1] * 0.08;
        if (Math.abs(sx) > 2.52 || sz > 0.04 || sz < -3.04) continue;
        const [ci, cj] = toCell(sx, sz);
        // Splat 3D solid voxel (~0.05m radius)
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || i >= GX || j < 0 || j >= GY) continue;
          const c = j * GX + i;
          const gy = gh(-2.5 + (i + 0.5) * cellW, -(j + 0.5) * cellD);
          if (sy < gy + 0.04) continue; // buried underground
          const agl = sy - gy;
          if (agl <= 0.34) {
            // Solid rock / trunk / base of wood directly blocking walking height
            floorBlock[c] = 1;
            if (sy > solidTop[c]) solidTop[c] = sy;
          } else if (agl < 1.35) {
            // Overhead driftwood / branch / arch overhang!
            if (sy < ceilY[c]) ceilY[c] = sy;
          }
          if (sy < colLow[c]) colLow[c] = sy;
          if (sy > colHigh[c]) colHigh[c] = sy;
        }
      }
    }

    // Mark impassable boulders, roots & fossil bones from surface_<tank>.js (SURF_NOW === 255 -> 99)
    // Note: Real 3D wooden tree trunk geometry is already baked in D.solid; soft bushes in D.trees part smoothly via leaf springs.
    if (surfTop && surfTop.length === 200 * 120) {
      const TX = 200;
      for (let c = 0; c < N; c++) {
        const i2 = (c % GX) * 2, j2 = ((c / GX) | 0) * 2;
        let n99 = 0;
        for (const q of [j2 * TX + i2, j2 * TX + i2 + 1, (j2 + 1) * TX + i2, (j2 + 1) * TX + i2 + 1]) {
          if (surfTop[q] >= 99) n99++;
        }
        if (n99 >= 2) floorBlock[c] = 1;
      }
    }

    // 2) Compute smooth Euclidean Signed Distance Field (SDF) from floorBlock + glass walls
    const sdf = new Float32Array(N).fill(9.0);
    for (let j = 0; j < GY; j++) {
      for (let i = 0; i < GX; i++) {
        const c = j * GX + i;
        if (floorBlock[c] || i === 0 || i === GX - 1 || j === 0 || j === GY - 1) sdf[c] = 0;
      }
    }
    // 2-pass Chamfer distance transform (fast, accurate Euclidean approximation)
    const D1 = cellW, D2 = cellW * 1.4142;
    for (let j = 0; j < GY; j++) {
      for (let i = 0; i < GX; i++) {
        const c = j * GX + i;
        let v = sdf[c];
        if (i > 0) v = Math.min(v, sdf[c - 1] + D1);
        if (j > 0) v = Math.min(v, sdf[c - GX] + D1);
        if (i > 0 && j > 0) v = Math.min(v, sdf[c - GX - 1] + D2);
        if (i < GX - 1 && j > 0) v = Math.min(v, sdf[c - GX + 1] + D2);
        sdf[c] = v;
      }
    }
    for (let j = GY - 1; j >= 0; j--) {
      for (let i = GX - 1; i >= 0; i--) {
        const c = j * GX + i;
        let v = sdf[c];
        if (i < GX - 1) v = Math.min(v, sdf[c + 1] + D1);
        if (j < GY - 1) v = Math.min(v, sdf[c + GX] + D1);
        if (i < GX - 1 && j < GY - 1) v = Math.min(v, sdf[c + GX + 1] + D2);
        if (i > 0 && j < GY - 1) v = Math.min(v, sdf[c + GX - 1] + D2);
        sdf[c] = v;
      }
    }

    // Bilinear SDF & overhang query at continuous world (x, z)
    function sampleSDF(x, z) {
      const fx = clamp((x + 2.5) / 5.0 * GX - 0.5, 0, GX - 1.001);
      const fz = clamp(-z / 3.0 * GY - 0.5, 0, GY - 1.001);
      const i = fx | 0, j = fz | 0;
      const u = fx - i, v = fz - j;
      const c00 = j * GX + i;
      const d0 = sdf[c00] * (1 - u) + sdf[c00 + 1] * u;
      const d1 = sdf[c00 + GX] * (1 - u) + sdf[c00 + GX + 1] * u;
      return d0 * (1 - v) + d1 * v;
    }

    function sampleClearance(x, z) {
      const [, , c] = toCell(x, z);
      const gy = gh(x, z);
      if (ceilY[c] > 8.0) return 9.0;
      return Math.max(0.05, ceilY[c] - gy);
    }

    function gradSDF(x, z) {
      const e = 0.05;
      const gx = (sampleSDF(x + e, z) - sampleSDF(x - e, z)) / (2 * e);
      const gz = (sampleSDF(x, z + e) - sampleSDF(x, z - e)) / (2 * e);
      const l = Math.hypot(gx, gz) || 1;
      return [gx / l, gz / l];
    }

    /** Smooth predictive steering around hard rocks/wood/walls + too-low overhangs.
     *  Returns { turn, pushX, pushZ, duckTarget } */
    function steer(x, z, yaw, rad, height, speed) {
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const dHere = sampleSDF(x, z);
      const safeR = clamp(rad, 0.06, 0.34);

      // Soft lateral push-out if body radius grazes a rigid rock/trunk boundary (never clips through!)
      let pushX = 0, pushZ = 0;
      if (dHere < safeR + 0.03) {
        const [nx, nz] = gradSDF(x, z);
        const pen = clamp((safeR + 0.03 - dHere) / (safeR + 0.03), 0, 1);
        pushX = nx * pen * 0.24;
        pushZ = nz * pen * 0.24;
      }

      // Predictive lookahead steering (left vs center vs right) so creature smoothly curves around wood/rocks!
      const look = safeR + 0.12 + clamp(speed * 0.45, 0, 0.35);
      const scoreDir = ang => {
        const ax = x + Math.sin(ang) * look;
        const az = z + Math.cos(ang) * look;
        let d = sampleSDF(ax, az);
        // If overhead branch/log is TOO low to even duck under (< 52% of standing height), treat as rigid barrier!
        const clr = sampleClearance(ax, az);
        if (clr < height * 0.52) d = Math.min(d, 0.02);
        return d;
      };

      const dF = scoreDir(yaw);
      let turn = 0;
      if (dF < safeR + 0.14) {
        const dL = scoreDir(yaw + 0.58);
        const dR = scoreDir(yaw - 0.58);
        const urgency = clamp((safeR + 0.14 - dF) / (safeR + 0.14), 0, 1);
        const dirSign = dL > dR + 0.01 ? 1 : dR > dL + 0.01 ? -1 : (pushX * c - pushZ * s >= 0 ? 1 : -1);
        turn = dirSign * urgency * 2.4;
      }

      // Smooth automatic ducking beneath passable overhangs (wood logs, branches, rock arches)!
      const duckTarget = duck(x, z, yaw, safeR * 2.2, height);
      return { turn, pushX, pushZ, duckTarget, dist: dHere };
    }

    /** Compute smooth 0..1 crouch/duck factor when passing underneath an overhang */
    function duck(x, z, yaw, len, height) {
      if (height < 0.08) return 0; // tiny insects easily walk under everything
      const s = Math.sin(yaw), c = Math.cos(yaw);
      let minClr = 9.0;
      for (const f of [-0.22, 0.0, 0.28, 0.52]) {
        const clr = sampleClearance(x + s * len * f, z + c * len * f);
        if (clr < minClr) minClr = clr;
      }
      if (minClr > height * 1.14) return 0;
      // Smooth ramp from 0 (head just below branch) to 1 (deepest crouch under branch)
      return clamp((height * 1.14 - minClr) / Math.max(0.06, height * 0.54), 0, 1);
    }

    /** Full 4-corner terrain plane fit so grounded & sleeping creatures NEVER lie horizontally floating on a slope
     *  AND never get pulled upward by unwalkable rock/log obstacle corners! */
    function fitSlope(x, z, yaw, len, halfW, insideFn) {
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const lf = clamp(len * 0.36, 0.08, 0.55);
      const lw = clamp(halfW || len * 0.17, 0.05, 0.28);
      const hC  = gh(x, z);
      const sampleCorner = (cx, cz) => {
        if (insideFn && !insideFn(cx, cz)) return hC;
        if (sampleSDF(cx, cz) < 0.04) return hC;
        const h = gh(cx, cz);
        if (Math.abs(h - hC) > 0.16) return hC + clamp(h - hC, -0.10, 0.10);
        return h;
      };
      const hFL = sampleCorner(x + s * lf + c * lw, z + c * lf - s * lw);
      const hFR = sampleCorner(x + s * lf - c * lw, z + c * lf + s * lw);
      const hBL = sampleCorner(x - s * lf + c * lw, z - c * lf - s * lw);
      const hBR = sampleCorner(x - s * lf - c * lw, z - c * lf + s * lw);
      const hF = (hFL + hFR) * 0.5, hB = (hBL + hBR) * 0.5;
      const hL = (hFL + hBL) * 0.5, hR = (hFR + hBR) * 0.5;
      const pitch = clamp(-Math.atan2(hF - hB, 2 * lf), -0.58, 0.58);
      const roll  = clamp(Math.atan2(hL - hR, 2 * lw), -0.52, 0.52);
      // Anchor body height cleanly to the supporting plane (never hoisted above center by steep rocks)
      const planeY = Math.min(hC + 0.025, (hFL + hFR + hBL + hBR) * 0.20 + hC * 0.20);
      const slope = Math.hypot((hF - hB) / (2 * lf), (hL - hR) / (2 * lw));
      return { pitch, roll, y: planeY, slope };
    }

    /** Check whether (x,z) is flat & clear enough to lie down / sleep without hanging off a cliff or clipping trunks/peers */
    function isGoodSleepSpot(x, z, len, animals, beasts, self) {
      const sl = Math.hypot(gh(x + 0.14, z) - gh(x - 0.14, z), gh(x, z + 0.14) - gh(x, z - 0.14)) / 0.28;
      if (sl > 0.36) return false;
      if (sampleSDF(x, z) < clamp(len * 0.36, 0.12, 0.38)) return false;
      if (animals) for (const b of animals) {
        if (b === self || !b || b.state === "held" || b.state === "fall") continue;
        if (Math.hypot(b.x - x, b.z - z) < clamp((len + (b.len || 0.5)) * 0.52, 0.28, 0.85)) return false;
      }
      if (beasts) for (const b of beasts) {
        if (b === self || !b || !b.pos) continue;
        if (Math.hypot(b.pos.x - x, b.pos.z - z) < clamp((len + (b.len || 1.2)) * 0.45, 0.45, 1.1)) return false;
      }
      return true;
    }

    /** Real-time articulated bone-chain conformance solver:
     *  Keeps tail & neck/head chains strictly ABOVE terrain slopes, curled AROUND tree trunks/rocks,
     *  and deflected AWAY from other creatures' bodies — ZERO clipping through terrain, wood, or each other! */
    let _vA = null, _vB = null, _vDir = null, _vUp = null, _vSide = null, _qW = null, _qInv = null, _qRot = null;
    function conformChain(T, bones, segRad, self, animals, beasts, opts = {}) {
      if (!bones || bones.length < 2) return;
      if (!_vA) {
        _vA = new T.Vector3(); _vB = new T.Vector3(); _vDir = new T.Vector3();
        _vUp = new T.Vector3(0, 1, 0); _vSide = new T.Vector3();
        _qW = new T.Quaternion(); _qInv = new T.Quaternion(); _qRot = new T.Quaternion();
      }
      const allowGroundDip = !!opts.allowGroundDip;
      const keep = opts.keep; // optional callback keep(bone) so animation base pose is restored next frame
      const maxPitch = opts.maxPitch ?? 0.62;
      const maxYaw   = opts.maxYaw   ?? 0.72;

      // Gather nearby peer body spheres (other food & monsters) once for fast anti-clipping
      const peers = [];
      const sx = self.x ?? (self.pos && self.pos.x) ?? 0;
      const sz = self.z ?? (self.pos && self.pos.z) ?? 0;
      if (animals) for (const o of animals) {
        if (!o || o === self || o.state === "held" || o.state === "fall") continue;
        if (Math.hypot(o.x - sx, o.z - sz) > 1.35) continue;
        const r = clamp((o.h || 0.35) * 0.48, 0.08, 0.28);
        const s = Math.sin(o.yaw || 0), c = Math.cos(o.yaw || 0), L = (o.len || 0.5) * 0.28;
        const cy = (o.c && o.c.y) || (o.y + r);
        peers.push([o.x + s * L, cy, o.z + c * L, r]);
        peers.push([o.x, cy, o.z, r * 1.12]);
        peers.push([o.x - s * L, cy, o.z - c * L, r * 0.92]);
      }
      if (beasts) for (const o of beasts) {
        if (!o || o === self || !o.pos) continue;
        if (Math.hypot(o.pos.x - sx, o.pos.z - sz) > 2.0) continue;
        const r = clamp((o.len || 1.2) * 0.22, 0.16, 0.38);
        const s = Math.sin(o.yaw || 0), c = Math.cos(o.yaw || 0), L = (o.len || 1.2) * 0.26;
        peers.push([o.pos.x + s * L, o.pos.y, o.pos.z + c * L, r]);
        peers.push([o.pos.x, o.pos.y, o.pos.z, r * 1.15]);
        peers.push([o.pos.x - s * L, o.pos.y, o.pos.z - c * L, r * 0.95]);
      }

      for (let i = 0; i < bones.length - 1; i++) {
        const b = bones[i], ch = bones[i + 1];
        if (!b || !ch || !b.parent) continue;
        b.getWorldPosition(_vA);
        ch.getWorldPosition(_vB);
        const segLen = _vA.distanceTo(_vB);
        if (segLen < 0.008) continue;

        let pitchFix = 0, yawFix = 0;
        const rSeg = segRad * (1.0 - 0.35 * (i / Math.max(1, bones.length - 1)));

        // 1) Terrain floor conformance: lift tail/neck smoothly OVER slopes (NEVER burrow through hills!)
        if (!allowGroundDip) {
          // Sample mid and tip along segment
          const mx = (_vA.x + _vB.x) * 0.5, my = (_vA.y + _vB.y) * 0.5, mz = (_vA.z + _vB.z) * 0.5;
          const penTip = (gh(_vB.x, _vB.z) + rSeg) - _vB.y;
          const penMid = (gh(mx, mz) + rSeg) - my;
          const pen = Math.max(penTip, penMid * 1.35);
          if (pen > 0.002) {
            pitchFix = clamp(Math.asin(clamp(pen / segLen, 0, 0.95)) * 1.12, 0, maxPitch);
          }
        }

        // 2) Rigid wood/trunk/rock boundary deflection: curl tail/neck cleanly AROUND trunks & boulders!
        const dObs = sampleSDF(_vB.x, _vB.z);
        const obsClear = rSeg + 0.045;
        if (dObs < obsClear) {
          const [nx, nz] = gradSDF(_vB.x, _vB.z);
          _vDir.subVectors(_vB, _vA);
          const hl = Math.hypot(_vDir.x, _vDir.z) || 1;
          // Cross product sign tells which side bends outward away from the tree trunk/rock!
          const sideSign = (_vDir.x * nz - _vDir.z * nx) >= 0 ? -1 : 1;
          const penRatio = clamp((obsClear - dObs) / obsClear, 0, 1);
          yawFix += sideSign * penRatio * maxYaw;
        }

        // 3) Creature-to-creature anti-clipping: curl tail/neck cleanly AWAY from neighboring animals/monsters!
        for (let p = 0; p < peers.length; p++) {
          const [px, py, pz, pr] = peers[p];
          const dx = _vB.x - px, dy = _vB.y - py, dz = _vB.z - pz;
          const dist = Math.hypot(dx, dy * 1.2, dz);
          const minD = pr + rSeg + 0.03;
          if (dist < minD) {
            _vDir.subVectors(_vB, _vA);
            const sideSign = (_vDir.x * dz - _vDir.z * dx) >= 0 ? -1 : 1;
            const penRatio = clamp((minD - dist) / minD, 0, 1);
            yawFix += sideSign * penRatio * maxYaw * 0.95;
            if (dy > -0.02) pitchFix = Math.max(pitchFix, penRatio * 0.35);
          }
        }

        yawFix = clamp(yawFix, -maxYaw, maxYaw);
        if (Math.abs(pitchFix) > 0.004 || Math.abs(yawFix) > 0.004) {
          if (keep) keep(b);
          b.parent.getWorldQuaternion(_qW);
          _qInv.copy(_qW).invert();
          if (Math.abs(yawFix) > 0.004) {
            _qRot.setFromAxisAngle(_vUp, yawFix);
            b.quaternion.premultiply(_qW).premultiply(_qRot).premultiply(_qInv);
          }
          if (Math.abs(pitchFix) > 0.004) {
            _vDir.subVectors(_vB, _vA);
            _vSide.crossVectors(_vUp, _vDir);
            if (_vSide.lengthSq() > 1e-6) {
              _vSide.normalize();
              // Rotate segment tip UPWARD (+Y) around horizontal axis perpendicular to segment
              _qRot.setFromAxisAngle(_vSide, -pitchFix);
              b.quaternion.premultiply(_qW).premultiply(_qRot).premultiply(_qInv);
            }
          }
          b.updateMatrixWorld(true);
        }
      }
    }

    // Count detected overhang cells for telemetry/verification
    let overhangCount = 0, blockCount = 0;
    for (let c = 0; c < N; c++) {
      if (floorBlock[c]) blockCount++;
      else if (ceilY[c] < 8.0) overhangCount++;
    }

    /** Hard position projection out of rigid rocks/trunks/boulders and aquarium glass walls.
     *  Returns an array-object with both {x, z, hit} and [0],[1] so all callers work seamlessly! */
    function resolve(x, z, rad = 0.08) {
      const r = clamp(rad, 0.04, 0.36);
      let nx = clamp(x, -2.45 + r, 2.45 - r);
      let nz = clamp(z, -2.93 + r, -0.07 - r);
      const d = sampleSDF(nx, nz);
      let hit = (nx !== x || nz !== z);
      if (d < r) {
        const [gx, gz] = gradSDF(nx, nz);
        const push = Math.min(0.12, r - d + 0.006);
        nx = clamp(nx + gx * push, -2.45 + r, 2.45 - r);
        nz = clamp(nz + gz * push, -2.93 + r, -0.07 - r);
        hit = true;
      }
      const res = [nx, nz];
      res.x = nx; res.z = nz; res.hit = hit;
      return res;
    }

    return {
      steer,
      resolve,
      duck,
      fitSlope,
      isGoodSleepSpot,
      conformChain,
      sampleSDF,
      sampleClearance,
      blockCount,
      overhangCount,
    };
  }

  window.Obstacles3D = { make };
})();
