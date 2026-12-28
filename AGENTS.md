# MONSTERRARIUM (AeroAquarium) — Permanent Non-Negotiable Engineering Rules

## RULE 1 — REAL 3D PHYSICS ONLY (ZERO 2D TEXTURE ILLUSIONS, ZERO FAKE CONES/SPRITES)
This rule is **absolute and permanent across all future sessions**:
1. **NO 2D texture illusions or flat sprite faking** for physical 3D phenomena (water, splashes, water crowns/jets, air bubbles, waves, rain/wetness, terrain, sand, snow, ice, glass, blur/refraction).
2. **NO fake procedural cones, cylinders, tubes, or flat `gl_PointCoord` stickers** pretending to be water splashes, plumes, or bubbles.
3. **Every physical phenomenon MUST be simulated and rendered in genuine 3D**:
   - **Splashes & liquid ejecta**: Real 3D fluid particles with physical momentum, gravity, drag, cohesion/surface-tension, pressure repulsion, and water re-entry — rendered as a **real continuous 3D liquid surface** (e.g., Screen-Space Bilateral Depth Fluid Surface reconstruction with reconstructed 3D normals, Beer-Lambert thickness, Fresnel reflection, and real `gl_FragDepth` depth-testing) — NEVER fake cones or round 2D polka-dot sprites.
   - **Underwater bubbles**: Real 3D instanced `SphereGeometry` oblate spheroids with 3D world normals, Fresnel refraction/reflection, real buoyancy, and helical drag — NEVER 2D `gl_PointCoord` stickers.
   - **Water surface & waves**: Real 3D subdivided shallow-water PDE mesh with physically-based Fresnel/Beer-Lambert optics, real shoreline intersection, and real 3D bevelled glass walls.
   - **Terrain / ground / desert / snow / ice**: Real 3D geometry and physical material/displacement behavior — never cheap 2D painted faking where real 3D belongs.
4. **Mandatory Close-Up Visual Verification**: Always inspect 4×–6× zoomed close-up screenshots in headless Chrome before reporting done. If anything looks like a 2D sprite, hollow cone, or fake overlay up close, tear it out and rebuild it with genuine 3D physics before replying.
