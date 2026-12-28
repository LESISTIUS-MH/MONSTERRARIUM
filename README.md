<p align="center">
  <img src="docs/banner.png" alt="Monsterrarium — Interaction, Observation and Ecology" width="100%" />
</p>

# Monsterrarium

> **Interaction, Observation and Ecology**

A standalone real-time 3D **Monster Hunter vivarium & desktop aquarium** built with Three.js (WebGL2), real 3D fluid & rigid-body physics, and authentic Monster Hunter models, rigs, animations, and ecology.

---

## Inspiration — Classic 2000s Desktop Fishtank PC Games

MONSTERRARIUM is directly inspired by the golden era of **2000s desktop fishtank & virtual pet PC games** — titles like *SereneScreen Marine Aquarium*, *Insaniquarium*, *DigiFish*, and classic desktop terrarium screensavers that turned a spare monitor into a living glass enclosure on your desk.

Instead of flat 2D sprites or looping aquarium screensavers, MONSTERRARIUM asks: *what if that nostalgic 2000s desktop fishtank was a full-depth, ultra-realistic 3D Monster Hunter paludarium/vivarium where real predators stalk, hunt, drink, sleep, swim, and interact with a complete food chain inside real glass walls?*

---

## Fresh-PC Quick Start (Zero External Dependencies)

This repository is **100% self-contained** — no `MHModding` repo, no Node/npm build step, and no external asset server are required.

### Option 1 — One-Click Windows Launcher (Recommended)
1. Install **Google Chrome** (standard Windows install).
2. Clone this repository anywhere on your PC:
   ```powershell
   git clone https://github.com/LESISTIUS-MH/MONSTERRARIUM.git
   cd MONSTERRARIUM
   ```
3. Run the launcher:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\Start-Aquarium.ps1
   ```
   - Automatically opens **MONSTERRARIUM** full-screen on your secondary monitor (or a clean resizable window on single-monitor setups).
   - Starts in the **Jurassic** tank (or the last tank you had open).

### Option 2 — Direct Browser Launch
Open `live/index.html` directly in Chrome (or append `?scene=jurassic`, `?scene=island`, `?scene=paludarium`, etc.).

---

## Controls

| Action | Control |
|---|---|
| **Drop / Carry Food** | Left-click to drop the active food species; click & hold to carry/dangle it, release to drop |
| **Zoom In / Out** | Mouse wheel |
| **Pan (when zoomed)** | Right-click + drag |
| **Double-Click Follow** | Double-click any creature to smoothly zoom & follow |
| **Top Bar** | Switch **Tanks**, choose from **49 Food species**, toggle **Weather / Time of Day / Gore**, **Minimise / Restore / Close** |

---

## What's Inside

### 9 Biomes & 8 Main Monsters

<p align="center">
  <img src="docs/biomes.png" alt="Monsterrarium — 9 Live 3D Biomes" width="100%" />
</p>

#### Enclosures & Apex Predators

<p align="center">
  <img src="docs/tanks/01_tropical_riverbed.png" alt="Tropical Riverbed — Plesioth" width="100%" /><br/>
  <img src="docs/tanks/02_deserted_shoreline.png" alt="Deserted Shoreline — Lagiacrus" width="100%" /><br/>
  <img src="docs/tanks/03_oriental_streams.png" alt="Oriental Streams — Mizutsune" width="100%" /><br/>
  <img src="docs/tanks/04_desert_oasis.png" alt="Desert Oasis — Daimyo Hermitaur" width="100%" /><br/>
  <img src="docs/tanks/05_ancient_jungle.png" alt="Ancient Jungle — Nargacuga" width="100%" /><br/>
  <img src="docs/tanks/06_mountain_tundra.png" alt="Mountain Tundra — Blangonga" width="100%" /><br/>
  <img src="docs/tanks/07_volcanic_outlands.png" alt="Volcanic Outlands — Brachydios" width="100%" /><br/>
  <img src="docs/tanks/08_prehistoric_badlands.png" alt="Prehistoric Badlands — Glavenus" width="100%" />
</p>

1. **Tropical Riverbed** — *Plesioth* (deep underwater 4D navigation, beach ambush & drag-back, surfacing breath splashes)
2. **Deserted Shoreline** — *Lagiacrus* (amphibious land↔sea transitions, ebb-and-flow beach waves, predatory dives)
3. **Oriental Streams** — *Mizutsune* (directional flowing river, agile glide-chases & bank dives)
4. **Desert Oasis** — *Daimyo Hermitaur* (sideways scuttle, dual-claw pick-apart, underwater floor-walking, shifting dry sand)
5. **Ancient Jungle** — *Nargacuga* (nocturnal crouch-stalking, glowing fury eye trails, rock-den rain shelter)
6. **Mountain Tundra** — *Blangonga* (snow accumulation, cold vapor breath, wind-driven snowfall)
7. **Volcanic Outlands** — *Brachydios* (heavy pounder smash-kills, glowing slime gloss)
8. **Prehistoric Badlands** — *Glavenus* (massive theropod strides, heated tail-blade glow, Larinoth mid-tail grabs)
9. **Test Field** — Multi-monster sandbox

### 49 Food Species Roster

<p align="center">
  <img src="docs/foods/01_insects_crustaceans.png" alt="Insects & Crustaceans" width="100%" /><br/>
  <img src="docs/foods/02_reptiles_1.png" alt="Reptiles Part I" width="100%" /><br/>
  <img src="docs/foods/03_reptiles_2.png" alt="Reptiles Part II" width="100%" /><br/>
  <img src="docs/foods/04_reptiles_3.png" alt="Reptiles Part III" width="100%" /><br/>
  <img src="docs/foods/05_mammals_1.png" alt="Mammals Part I" width="100%" /><br/>
  <img src="docs/foods/06_mammals_2.png" alt="Mammals Part II" width="100%" />
</p>

### Real 3D Physics & Ecology
- **3D Water & Viscous Blood (`water3d.js`, `blood3d.js`):** Real 3D SPH + Screen-Space Fluid Surface Reconstruction (SSFR) splashes, directional river flow, raindrop capillary ripples, +5% rain / +10% downpour water-level rise, and taxonomy-accurate blood (red vertebrate, green insect hemolymph, blue crustacean hemolymph) with persistent ground trails & rain wash-off.
- **Real Species Mass, Density & Archimedes Buoyancy (`physics3d.js`):** Real per-species weights (`2 kg` insects up to `14,000 kg` Larinoth) and densities (`ρ = 0.72–1.32`). Heavy armored species (*Apceros*, *Rhenoplos*, *Larinoth*, shelled crabs) genuinely sink in water while light species float; throw distance, arc height, and spin scale with `predatorStrength / preyMassKg` (colossal prey like Larinoth topples beside the predator instead of flying across the tank).
- **3D Carved Terrain, Hydrology & Footprints (`terrain3d.js`, `obstacles3d.js`, `bounds3d.js`, `grass3d.js`):** Real micro-basins that fill during rain and drain into the main pool; 4.8 mm species-identifiable anatomical footprints in snow, wet sand, and mud (plus muddy tracks on rocks that wash away in rain); mass-scaled 3D grass flattening with slow natural blade-by-blade recovery; exact skinned-vertex glass & floor boundaries (`Bounds3D`) and rigid rock/trunk SDF avoidance (`Obstacles3D`).
- **49 Food Species + 33+ Ambient Wildlife Species (`small.js`, `critters.js`, `eco.js`):** Ballistic gravity hops, water buoyancy, lily-pad resting frogs, turtle basking, pack/herd panic, wall-clinging insects, water-striding Hornetaur, and curled Konchu rolling.

---

## Known Issues

- **Complex multi-monster / steep-slope edge cases:** On extremely steep rock seams or crowded multi-monster Test Field setups, long-necked or long-tailed models can still occasionally experience minor limb contact adjustments during rapid turns.
- **Heavy WebGL2 load on low-end / software GPUs:** Because water SSFR, carved terrain hydrology, 3D grass blades, and skinned shadows run in real time, a dedicated GPU (hardware-accelerated Chrome) is strongly recommended for smooth 60 FPS.
- **Ambient & deep ecosystem matrix:** Core species-to-species interactions are live, while several deeper cross-species behaviors (e.g. full vertical breach-snatch polish on all flying prey and additional secondary scavenger loops) remain in progress.
- **No elemental beams (by design):** Elemental beams, fireballs, lightning bolts, and ice blasts are intentionally excluded to preserve grounded physical vivarium realism.

---

## Future Plans

See [`GAME_IDEAS.md`](GAME_IDEAS.md) and [`GROWTH_PLAN.md`](GROWTH_PLAN.md) for the full design backlog:

1. **Live Wallpaper Mode:** A hands-free desktop wallpaper mode where the Main Monster **cannot die** and food creatures **automatically respawn on their own** over time.
2. **Food Categories & Nutrition:** Organize all 49+ food species by taxonomy (insects, crustaceans, reptiles, mammals) with per-species protein/vitamin stats that grow your monster's strength and unlock higher-tier food as it survives and wins battles.
3. **Story & Online Battles:** Separate Story Battle and Online Battle systems, each supporting **Faint Mode** and high-stakes **Death Mode** (5× EXP).
4. **Monster Variants & Evolutions:** Pickable starting variants (same model, distinct texture & behavior — e.g. Green Plesioth) plus level-gated evolutions into distinct higher-tier models (e.g. Zenith forms).
5. **Deep Ecosystem Matrix Completion:** Finish wiring the remaining proposed sub-type × sub-type interactions across all 7 layers (ambient, food, main monsters, terrain, water, remains, user).
