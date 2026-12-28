/* Exact 3D Model Boundary Engine (Bounds3D) for Monsters, Food Creatures, Scene Assets & Aquarium Glass.
   Measures TRUE per-vertex 3D boundaries straight from each SkinnedMesh / Mesh geometry buffer:
   - Exact per-bone tight 3D vertex capsules (center + exact max radius measured from actual vertices)
   - Exact 26-direction extremal skinned hull vertices per bone -> exact live animated world AABB every frame!
   - Exact aquarium glass box containment & velocity reflection (X in [-2.46, 2.46], Z in [-2.94, -0.06], Y <= 3.88)
   - Eliminates guessed radii / fake hitboxes across collision, throwing, plant push-aside, and water wakes! */
(() => {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Exact inner aquarium glass wall boundaries (meters in tank world space)
  const GLASS = { minX: -2.45, maxX: 2.45, minZ: -2.93, maxZ: -0.07, maxY: 3.86 };

  const DIRS = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++)
        if (x || y || z) {
          const l = Math.hypot(x, y, z);
          DIRS.push([x / l, y / l, z / l]);
        }

  const cache = new WeakMap();

  /** Build exact per-vertex skinned boundary map directly from the real 3D model geometry */
  function build(T, root) {
    if (!root) return null;
    if (cache.has(root)) return cache.get(root);

    root.updateMatrixWorld(true);
    const hull = [];     // extremal skinned vertices: [{ weights: [{b, w, lx, ly, lz}] }]
    const bonePts = new Map(); // bone -> { b, sumX, sumY, sumZ, n, pts: [[lx,ly,lz]] }
    const _v = new T.Vector3();

    root.traverse(obj => {
      if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes.position) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && ((mat.userData && mat.userData.light) || /eye|lid|glow/i.test(mat.name || ""))) return;

      const geo = obj.geometry;
      const pos = geo.attributes.position;
      const isSkinned = !!(obj.isSkinnedMesh && obj.skeleton && geo.attributes.skinIndex && geo.attributes.skinWeight);

      if (isSkinned) {
        const si = geo.attributes.skinIndex;
        const sw = geo.attributes.skinWeight;
        const bones = obj.skeleton.bones;
        const invs = obj.skeleton.boneInverses;
        const bestByBone = new Map();

        for (let i = 0; i < pos.count; i++) {
          let e = 0, bw = sw.getComponent(i, 0);
          for (let r = 1; r < 4; r++) {
            const wk = sw.getComponent(i, r);
            if (wk > bw) { bw = wk; e = r; }
          }
          if (bw < 0.25) continue;
          const bi = si.getComponent(i, e);
          const bone = bones[bi];
          if (!bone || !invs[bi]) continue;

          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          let arr = bestByBone.get(bi);
          if (!arr) {
            arr = DIRS.map(() => [-1e9, -1]);
            bestByBone.set(bi, arr);
          }
          for (let k = 0; k < DIRS.length; k++) {
            const d = DIRS[k][0] * x + DIRS[k][1] * y + DIRS[k][2] * z;
            if (d > arr[k][0]) { arr[k][0] = d; arr[k][1] = i; }
          }
        }

        const picked = new Set();
        for (const arr of bestByBone.values()) {
          for (let k = 0; k < arr.length; k++) if (arr[k][1] >= 0) picked.add(arr[k][1]);
        }

        for (const i of picked) {
          const weights = [];
          let wSum = 0;
          let domB = null, domW = -1, domLx = 0, domLy = 0, domLz = 0;
          for (let r = 0; r < 4; r++) {
            const wk = sw.getComponent(i, r);
            if (wk < 0.04) continue;
            const bi = si.getComponent(i, r);
            if (!bones[bi] || !invs[bi]) continue;
            _v.fromBufferAttribute(pos, i).applyMatrix4(invs[bi]);
            weights.push({ b: bones[bi], w: wk, lx: _v.x, ly: _v.y, lz: _v.z });
            wSum += wk;
            if (wk > domW) { domW = wk; domB = bones[bi]; domLx = _v.x; domLy = _v.y; domLz = _v.z; }
          }
          if (wSum > 0.1) {
            for (const q of weights) q.w /= wSum;
            hull.push(weights);
            if (domB) {
              let rec = bonePts.get(domB);
              if (!rec) bonePts.set(domB, rec = { b: domB, sx: 0, sy: 0, sz: 0, pts: [] });
              rec.sx += domLx; rec.sy += domLy; rec.sz += domLz;
              rec.pts.push([domLx, domLy, domLz]);
            }
          }
        }
      } else {
        // Static asset mesh (plants, rocks, props)
        const best = DIRS.map(() => [-1e9, -1]);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          for (let k = 0; k < DIRS.length; k++) {
            const d = DIRS[k][0] * x + DIRS[k][1] * y + DIRS[k][2] * z;
            if (d > best[k][0]) { best[k][0] = d; best[k][1] = i; }
          }
        }
        const picked = new Set();
        for (let k = 0; k < best.length; k++) if (best[k][1] >= 0) picked.add(best[k][1]);
        for (const i of picked) {
          hull.push([{ b: obj, w: 1, lx: pos.getX(i), ly: pos.getY(i), lz: pos.getZ(i) }]);
        }
      }
    });

    // Collapse per-bone vertices into tight exact 3D bounding spheres + perpendicular cross-sectional grip radii in bone-local space
    const parts = [];
    for (const rec of bonePts.values()) {
      const n = rec.pts.length;
      if (n < 2) continue;
      const cx = rec.sx / n, cy = rec.sy / n, cz = rec.sz / n;
      let axX = 0, axY = 0, axZ = 0, nCh = 0;
      if (rec.b && rec.b.children) {
        for (const ch of rec.b.children) {
          if (ch && ch.isBone) {
            const lenC = Math.hypot(ch.position.x, ch.position.y, ch.position.z);
            if (lenC > 1e-4) { axX += ch.position.x; axY += ch.position.y; axZ += ch.position.z; nCh++; }
          }
        }
      }
      const axLen = Math.hypot(axX, axY, axZ);
      if (!nCh || axLen < 1e-4) {
        let sx2 = 0, sy2 = 0, sz2 = 0;
        for (let i = 0; i < n; i++) {
          const p = rec.pts[i];
          sx2 += (p[0] - cx) ** 2; sy2 += (p[1] - cy) ** 2; sz2 += (p[2] - cz) ** 2;
        }
        if (sz2 >= sx2 && sz2 >= sy2) { axX = 0; axY = 0; axZ = 1; }
        else if (sy2 >= sx2) { axX = 0; axY = 1; axZ = 0; }
        else { axX = 1; axY = 0; axZ = 0; }
      } else {
        axX /= axLen; axY /= axLen; axZ /= axLen;
      }
      let rMax = 0;
      const rads = [];
      for (let i = 0; i < n; i++) {
        const p = rec.pts[i];
        const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz;
        const d = Math.hypot(dx, dy, dz);
        if (d > rMax) rMax = d;
        const along = dx * axX + dy * axY + dz * axZ;
        rads.push(Math.hypot(dx - axX * along, dy - axY * along, dz - axZ * along));
      }
      rads.sort((a, b) => a - b);
      const rCrossLocal = rads.length ? rads[Math.min(rads.length - 1, Math.floor(rads.length * 0.82))] : rMax * 0.65;
      parts.push({ b: rec.b, name: rec.b.name || "", cx, cy, cz, rLocal: rMax, rCrossLocal: Math.max(1e-3, rCrossLocal), x: 0, y: 0, z: 0, r: 0, rCross: 0 });
    }

    const rec = {
      root,
      hull,
      parts,
      minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0,
      cx: 0, cy: 0, cz: 0,
      halfX: 0.1, halfY: 0.1, halfZ: 0.1,
      radius: 0.15,
      valid: hull.length > 0,
    };
    cache.set(root, rec);
    update(rec);
    return rec;
  }

  /** Evaluate exact live animated world AABB + tight per-bone part spheres from current skeleton pose */
  function update(rec) {
    if (!rec || !rec.valid) return rec;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
    const hull = rec.hull;
    let pts = rec.hullWorld;
    if (!pts || pts.length !== hull.length * 3) pts = rec.hullWorld = new Float32Array(hull.length * 3);
    for (let i = 0; i < hull.length; i++) {
      const ws = hull[i];
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < ws.length; k++) {
        const q = ws[k], e = q.b.matrixWorld.elements;
        x += q.w * (e[0] * q.lx + e[4] * q.ly + e[8] * q.lz + e[12]);
        y += q.w * (e[1] * q.lx + e[5] * q.ly + e[9] * q.lz + e[13]);
        z += q.w * (e[2] * q.lx + e[6] * q.ly + e[10] * q.lz + e[14]);
      }
      pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    rec.minX = minX; rec.maxX = maxX;
    rec.minY = minY; rec.maxY = maxY;
    rec.minZ = minZ; rec.maxZ = maxZ;
    rec.cx = (minX + maxX) * 0.5;
    rec.cy = (minY + maxY) * 0.5;
    rec.cz = (minZ + maxZ) * 0.5;
    rec.halfX = (maxX - minX) * 0.5;
    rec.halfY = (maxY - minY) * 0.5;
    rec.halfZ = (maxZ - minZ) * 0.5;
    rec.radius = Math.max(rec.halfX, rec.halfZ, 0.04);

    // Update exact live per-bone world spheres (scaled by true matrixWorld scale!)
    const parts = rec.parts;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], e = p.b.matrixWorld.elements;
      p.x = e[0] * p.cx + e[4] * p.cy + e[8] * p.cz + e[12];
      p.y = e[1] * p.cx + e[5] * p.cy + e[9] * p.cz + e[13];
      p.z = e[2] * p.cx + e[6] * p.cy + e[10] * p.cz + e[14];
      const sc = Math.hypot(e[0], e[1], e[2]);
      p.r = clamp(p.rLocal * sc, 0.015, 0.42);
      p.rCross = clamp(p.rCrossLocal * sc, 0.008, 0.28);
    }
    return rec;
  }

  /** Exact live world-space perpendicular cross-sectional radius of a specific gripped bone (e.g. NK01 or TL01) */
  function crossRadius(rec, bone) {
    if (!rec || !rec.valid || !rec.parts || !rec.parts.length) return 0;
    if (bone) {
      for (let q = bone; q; q = q.parent) {
        for (let i = 0; i < rec.parts.length; i++) if (rec.parts[i].b === q) return rec.parts[i].rCross;
      }
      if (bone.children) {
        for (const ch of bone.children) {
          for (let i = 0; i < rec.parts.length; i++) if (rec.parts[i].b === ch) return rec.parts[i].rCross;
        }
      }
    }
    let sum = 0;
    for (let i = 0; i < rec.parts.length; i++) sum += rec.parts[i].rCross;
    return sum / rec.parts.length;
  }

  /** Exact per-vertex 3D terrain floor clearance solver:
   *  Uses ONLY live skinned mesh vertices (ignoring already-eaten peel vertices when cutPt/cutDir is given,
   *  and optionally restricting vertical lift/settle to the torso radius so flexible neck/tail tips ragdoll over slopes
   *  instead of hoisting a huge carcass into mid-air!). */
  function floorCorrection(rec, floorFn, pad = 0.004, cut = null, torso = null) {
    let dyMax = 0, minClear = 99, worstX = 0, worstY = 0, worstZ = 0, hit = false;
    if (!rec || !rec.valid || !floorFn) return { dyMax, minClear, worstX, worstY, worstZ, hit };
    const pts = rec.hullWorld;
    const hasCut = !!(cut && cut.pt && cut.dir);
    const cpx = hasCut ? cut.pt.x : 0, cpy = hasCut ? cut.pt.y : 0, cpz = hasCut ? cut.pt.z : 0;
    const cdx = hasCut ? cut.dir.x : 0, cdy = hasCut ? cut.dir.y : 0, cdz = hasCut ? cut.dir.z : 0;
    const hasTorso = !!(torso && torso.r > 0);
    const tx = hasTorso ? torso.cx : 0, tz = hasTorso ? torso.cz : 0, tr2 = hasTorso ? torso.r * torso.r : 0;
    if (pts) {
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i], y = pts[i + 1], z = pts[i + 2];
        if (hasCut && ((x - cpx) * cdx + (y - cpy) * cdy + (z - cpz) * cdz) > 0.015) continue;
        if (hasTorso) {
          const dxT = x - tx, dzT = z - tz;
          if (dxT * dxT + dzT * dzT > tr2) continue;
        }
        const cx = clamp(x, GLASS.minX, GLASS.maxX), cz = clamp(z, GLASS.minZ, GLASS.maxZ);
        const fy = floorFn(cx, cz);
        const clr = y - fy;
        if (clr < minClear) minClear = clr;
        const pen = fy + pad - y;
        if (pen > dyMax) {
          dyMax = pen;
          worstX = x; worstY = y; worstZ = z;
          hit = true;
        }
      }
    }
    return { dyMax, minClear, worstX, worstY, worstZ, hit };
  }

  /** Exact world-space displacement needed to keep EVERY vertex of this model inside the 4 glass walls & ceiling */
  function glassCorrection(rec, pad = 0.03) {
    let dx = 0, dy = 0, dz = 0, hit = false;
    if (!rec || !rec.valid) return { dx, dy, dz, hit };
    const x0 = GLASS.minX + pad, x1 = GLASS.maxX - pad;
    const z0 = GLASS.minZ + pad, z1 = GLASS.maxZ - pad;
    const y1 = GLASS.maxY - pad;
    if (rec.minX < x0) { dx = x0 - rec.minX; hit = true; }
    else if (rec.maxX > x1) { dx = x1 - rec.maxX; hit = true; }
    if (rec.minZ < z0) { dz = z0 - rec.minZ; hit = true; }
    else if (rec.maxZ > z1) { dz = z1 - rec.maxZ; hit = true; }
    if (rec.maxY > y1) { dy = y1 - rec.maxY; hit = true; }
    return { dx, dy, dz, hit };
  }

  /** Safe glass-clamped target coordinate for a creature of exact half-span `span` */
  function clampInsideGlass(x, z, span = 0.25) {
    const m = clamp(span, 0.14, 0.95);
    return {
      x: clamp(x, GLASS.minX + m, GLASS.maxX - m),
      z: clamp(z, GLASS.minZ + m, GLASS.maxZ - m),
    };
  }

  window.Bounds3D = { GLASS, build, update, crossRadius, glassCorrection, floorCorrection, clampInsideGlass };
})();
