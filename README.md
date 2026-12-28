<p align="center">
  <img src="docs/banner.png" alt="Monsterrarium: Interaction, Observation and Ecology" width="100%" />
</p>

# Monsterrarium

**A living 3D Monster Hunter vivarium for your desktop.**

Built with Three.js (WebGL2), real time 3D fluid and rigid body physics, and authentic Monster Hunter models, rigs, and animations.

### The Inspiration

If you remember the golden era of 2000s desktop fishtank games, like *SereneScreen Marine Aquarium*, *Insaniquarium*, or *DigiFish*, you know the appeal of turning a spare monitor into a cozy glass enclosure.

Monsterrarium takes that nostalgic idea and scales it up. Instead of flat 2D sprites or looping screensavers, it’s a full depth 3D Monster Hunter paludarium where predators actually stalk, hunt, drink, sleep, swim, and navigate a working food chain behind real glass walls.

I originally built this specifically for my 2008 square Samsung SyncMaster 720N monitor, though I have made attempts to make it rescaleable for other widths and screen sizes.

---

### Quick Start (No Setup Required)

This repository is completely self contained. You don't need Node, npm, an external asset server, or any extra modding repos.

**Option 1: One Click Windows Launcher (Recommended)**

1. Make sure you have **Google Chrome** installed.

2. Clone this repo anywhere on your PC:

```bash
git clone https://github.com/LESISTIUS-MH/MONSTERRARIUM.git
```

3. Open the folder:

```bash
cd MONSTERRARIUM
```

4. Run the launcher script:

```powershell
powershell -ExecutionPolicy Bypass -File .\Start-Aquarium.ps1
```

This will automatically open Monsterrarium fullscreen on your secondary monitor (or in a clean, resizable window if you're on a single screen), starting in the Prehistoric Badlands tank or wherever you last left off.

**Option 2: Direct Browser Launch**

Just open `live/index.html` directly in Chrome. You can also jump straight to a specific biome by adding `?scene=jurassic`, `?scene=island`, or `?scene=paludarium` to the URL.

---

### Controls & Interface

Move your mouse over the tank to bring up the top bar. After a few seconds of stillness, it fades back out automatically.

<p align="center">
  <img src="docs/ui/toolbar.png" alt="Monsterrarium top control bar" width="100%" />
</p>

<table>
  <tr>
    <td width="190" align="center"><img src="docs/ui/btn_where.png" alt="Set location" /></td>
    <td><strong>Set location</strong><br/><br/>Pick any city and country so the tank matches your local weather and daylight.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_sky.png" alt="Live weather" /></td>
    <td><strong>Live weather</strong><br/><br/>Cycle between live local weather, clear skies, rain, downpour, and snow.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_when.png" alt="Real time" /></td>
    <td><strong>Real time</strong><br/><br/>Switch between your real clock and manual sunrise, day, sunset, or night lighting.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_gore.png" alt="Gore toggle" /></td>
    <td><strong>Gore: off / on</strong><br/><br/>Toggle taxonomy accurate blood and hemolymph trails (red for vertebrates, green for insects, blue for crustaceans).</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_zen.png" alt="Wallpaper mode" /></td>
    <td><strong>Wallpaper: off / on</strong><br/><br/>Live Wallpaper v1 mode. Hides all health, hunger, thirst, energy, and oxygen bars, stops monsters from dying, and turns off hunting and aggression so the tank runs peacefully.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_lockui.png" alt="Hide UI" /></td>
    <td><strong>Hide UI</strong><br/><br/>Locks the interface hidden even when you move your cursor. Double click anywhere on screen to bring the UI back to normal.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_feed.png" alt="Food" /></td>
    <td><strong>Food</strong><br/><br/>Opens the 49 food species selector (softly blurring the live tank behind it) so you can pick what drops when you click.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_hunt.png" alt="Monsters" /></td>
    <td><strong>Monsters</strong><br/><br/>Available in Test Field. Lets you add up to two main monsters into the same sandbox tank.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_who_in.png" alt="In the tank" /></td>
    <td><strong>In the tank</strong><br/><br/>Available in Test Field. Lists every monster and food creature currently inside the enclosure with its live status and a remove button.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_swap.png" alt="Tanks" /></td>
    <td><strong>Tanks</strong><br/><br/>Opens the enclosure picker to switch between all 9 biomes.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_mini.png" alt="Minimise" /></td>
    <td><strong>Minimise</strong><br/><br/>Minimises the window.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_full.png" alt="Maximise" /></td>
    <td><strong>Maximise</strong><br/><br/>Switches between windowed and full screen.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/ui/btn_close.png" alt="Close" /></td>
    <td><strong>Close</strong><br/><br/>Saves your tank state and closes Monsterrarium.</td>
  </tr>
</table>

| Action | How to do it |
| --- | --- |
| **Drop / Carry Food** | Left click to drop the active food species. Click and hold to dangle it, then release to drop. |
| **Zoom In / Out** | Mouse wheel |
| **Pan (when zoomed)** | Right click + drag |
| **Follow a Creature** | Double click any creature to smoothly zoom in and track it. (When Hide UI is active, double clicking restores the UI instead.) |
| **Top Bar** | Switch tanks, pick from 49 food species, toggle weather, time, gore, wallpaper mode, hide UI, or minimize/close. |

---

### What's Inside: 9 Biomes & 8 Main Monsters

<p align="center">
  <img src="docs/biomes.png" alt="Monsterrarium 9 Biomes" width="100%" />
</p>

<p align="center">
  <img src="docs/tanks/01_tropical_riverbed.png" alt="Tropical Riverbed: Plesioth" width="100%" /><br/>
  <img src="docs/tanks/02_deserted_shoreline.png" alt="Deserted Shoreline: Lagiacrus" width="100%" /><br/>
  <img src="docs/tanks/03_oriental_streams.png" alt="Oriental Streams: Mizutsune" width="100%" /><br/>
  <img src="docs/tanks/04_desert_oasis.png" alt="Desert Oasis: Daimyo Hermitaur" width="100%" /><br/>
  <img src="docs/tanks/05_ancient_jungle.png" alt="Ancient Jungle: Nargacuga" width="100%" /><br/>
  <img src="docs/tanks/06_mountain_tundra.png" alt="Mountain Tundra: Blangonga" width="100%" /><br/>
  <img src="docs/tanks/07_volcanic_outlands.png" alt="Volcanic Outlands: Brachydios" width="100%" /><br/>
  <img src="docs/tanks/08_prehistoric_badlands.png" alt="Prehistoric Badlands: Glavenus" width="100%" />
</p>

1. **Tropical Riverbed: Plesioth.** Deep underwater swimming, beach ambushes, drag backs, and splashes when surfacing for air.

2. **Deserted Shoreline: Lagiacrus.** Smooth transitions between land and sea, rolling waves, and predatory dives.

3. **Oriental Streams: Mizutsune.** A flowing directional river, agile glide chases, and dives off the riverbank.

4. **Desert Oasis: Daimyo Hermitaur.** Sideways scuttling, dual claw feeding, walking along the underwater floor, and shifting dry sand.

5. **Ancient Jungle: Nargacuga.** Nocturnal crouch stalking, retracted tail spikes and folded wing blades when calm, glowing eye trails when enraged, and hiding in a rock den during the rain.

6. **Mountain Tundra: Blangonga.** Snow accumulation, visible cold breath, and wind blown snowfall.

7. **Volcanic Outlands: Brachydios.** Heavy smash kills, glossy obsidian shell plating, and glowing green slime gloss.

8. **Prehistoric Badlands: Glavenus.** Heavy theropod strides, a heated glowing tail blade when enraged, and mid tail grabs on Larinoth.

9. **Test Field.** A sandbox enclosure for testing multiple monsters together.

---

### 49 Food Species Roster

<p align="center">
  <img src="docs/foods/01_insects_crustaceans.png" alt="Insects and Crustaceans" width="100%" /><br/>
  <img src="docs/foods/02_reptiles_1.png" alt="Reptiles Part I" width="100%" /><br/>
  <img src="docs/foods/03_reptiles_2.png" alt="Reptiles Part II" width="100%" /><br/>
  <img src="docs/foods/04_reptiles_3.png" alt="Reptiles Part III" width="100%" /><br/>
  <img src="docs/foods/05_mammals_1.png" alt="Mammals Part I" width="100%" /><br/>
  <img src="docs/foods/06_mammals_2.png" alt="Mammals Part II" width="100%" />
</p>

---

### Under the Hood: Physics & Ecology

* **3D Water & Blood (`water3d.js`, `blood3d.js`):** Real 3D fluid splashes (SPH + screen space fluid rendering), flowing rivers, and raindrop ripples. Rain actually raises the water level (+5% in light rain, +10% in a downpour). Blood is also taxonomy accurate (red for vertebrates, green for insects, blue for crustaceans), leaving trails on the ground that wash away in the rain.

* **Weight, Density & Buoyancy (`physics3d.js`):** Every species has a realistic weight (from 2 kg bugs up to a 14,000 kg Larinoth) and density. Heavy, armored creatures like Apceros, Rhenoplos, and shelled crabs sink in water, while lighter ones float. When a predator throws prey, distance and spin scale by strength versus weight, so a massive Larinoth just topples over beside the hunter instead of flying across the glass.

* **Terrain, Hydrology & Tracks (`terrain3d.js`, `obstacles3d.js`, `bounds3d.js`, `grass3d.js`):** Carved micro basins fill up with rainwater and drain into the main pool. Creatures leave species accurate footprints in snow, wet sand, and mud (plus muddy tracks on rocks that rain washes off), and heavy footsteps flatten 3D grass blades that slowly spring back up. Exact glass boundaries and rock collision keep everything grounded inside the tank.

* **Living Food Chain (`small.js`, `critters.js`, `eco.js`):** Alongside the 49 food species, 33+ ambient critters populate the tanks, including frogs resting on lily pads, basking turtles, pack panic behaviors, wall clinging bugs, water striding Hornetaur, and curled up Konchu rolling around.

---

### Known Issues

* **Display scaling:** Because this started out tailored for a 2008 square Samsung SyncMaster 720N, widescreen and high resolution displays may still show occasional framing or layout quirks even with the rescaling adjustments in place.

* **Steep slopes & crowded tanks:** In the Test Field or on very steep rock seams, long necked or long tailed monsters can occasionally have minor limb placement quirks during sharp turns.

* **GPU load:** Running fluid reconstruction, hydrology, 3D grass, and real time shadows all at once is heavy on WebGL2. You'll want a dedicated GPU with hardware acceleration enabled in Chrome for a smooth 60 FPS.

* **Work in progress behaviors:** Core interactions are live, though a few deeper cross species behaviors, like snatching flying prey mid air and extra scavenger loops, are still being polished.

* **No elemental attacks (on purpose):** Fireballs, lightning, beams, and ice blasts are intentionally left out to keep the tanks feeling like grounded, physical enclosures.

---

### Roadmap

Check out `GAME_IDEAS.md` and `GROWTH_PLAN.md` for the full backlog, including:

1. **Food Categories & Nutrition:** Grouping the 49+ food species by taxonomy with protein and vitamin stats to help your monster grow stronger and unlock higher tier prey.

2. **Story & Online Battles:** Separate battle systems featuring both a Faint Mode and a high stakes Death Mode (5× EXP).

3. **Variants & Evolutions:** Starting variants with distinct textures and behaviors (like Green Plesioth), plus level gated evolutions into higher tier models (like Zenith forms).

4. **Full Ecosystem Matrix:** Wiring up the remaining interactions across all 7 layers (ambient life, food, main monsters, terrain, water, remains, and user interaction).

5. **Live Wallpaper v2:** Expanding the built in Wallpaper mode with automatic food respawning over time and native desktop wallpaper host integration.

---

### Credits & Legal

Built with the help of decompiling tools and original Monster Hunter game files. All rights reserved to Capcom and Tencent.
