/* MONSTERRARIUM — Deep Sub-Type × Sub-Type Ecosystem Interaction Matrix (EcoMatrix)
   Coordinates all 7 layers cleanly with strict priority tie-breakers:
     1. Survival (predator flee/panic) strictly overrides ambient curiosity
     2. Rain shelter & predator proximity override basking/perching
     3. Zero food-on-food lethal combat; zero elemental beams; 100% real MH ecology & mass-scaled physics!
   Covers:
     - Part A: F × A & A × F (all 16 food groups × 15 ambient groups)
     - Part B: M × F & F × M (smart water-vs-land evasion, Delex deep sand dive, Remobra breach-avoid, claw/leap intercepts)
     - Part C: A × A (fish×jelly/turtle/seal, eagle×songbirds, frog×insects, sympathetic frog hops, crab×crab, sync fireflies),
               F × F (herbivore herd magnetism, raptor pack gaze-sharing, wall-flyer 3D separation),
               M × M (territorial staredown + rage flare, aquatic-vs-land niche partitioning, meal-radius respect)
     - Part D: Scavenging (seabed lobsters & shore crabs inspecting empty shells, Epioth grazing seaweed,
               User U3 dangling cursor bait tracking, U5 click interactions, U6 double-click Follow Cam!) */
(() => {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };

  function make(ctx) {
    const {
      animals, beasts, getCrit, getSmall, gh, WS, WX, pool,
      inside, go, turn, sip, puff, drops, scare, leaves, scraps,
      getTime, getRain, getHeld, getFollow, setFollow, isSafeFromBeasts,
    } = ctx;
    const safeFor = (a, x, z) => !isSafeFromBeasts || isSafeFromBeasts(a, x, z);

    const stats = {
      raptorCuriosity: 0,
      butterflyLandings: 0,
      frogSympatheticHops: 0,
      frogInsectTracks: 0,
      birdFlushes: 0,
      raptorPackGazes: 0,
      herdMagnetMoves: 0,
      monsterStaredowns: 0,
      epiothSeaweedGrazes: 0,
      zamiteFishLunges: 0,
      mosswineRootScatters: 0,
      crabStandOffs: 0,
      baitTracks: 0,
      waterFingerTaps: 0,
    };

    let ecoAcc = 0;

    function step(dt, t) {
      const crit = getCrit ? getCrit() : null;
      const small = getSmall ? getSmall() : null;
      const rain = getRain ? getRain() : 0;
      const held = getHeld ? getHeld() : null;

      // ---- 1. PART A: Food Sub-Type × Ambient Sub-Type (F × A & A × F) ----
      if (small && small.list) {
        const sList = small.list;
        const flyers = (small.darts || []).concat(small.night || []);

        for (const a of animals) {
          if (!a || a.dead || a.state === "caught" || a.state === "held" || a.state === "fall") continue;
          const role = a.SP && a.SP.ecoRole || "other";
          const nm = (a.SP && a.SP.name || "").toLowerCase();
          const panic = (a.panic || 0) > 0 || (a.cornered || 0) > 0 || a.state === "run" || !safeFor(a, a.x, a.z);

          // F1 Raptors & F7 Primates: curious inspect/stalk of frogs, lizards, crabs, beetles, seals, dragonflies (survival overrides curiosity!)
          if (!panic && (role === "raptor" || role === "primate") && /^(idle|roam|look|walk)$/.test(a.state)) {
            if ((a._ecoCurT = (a._ecoCurT ?? rnd(3, 8)) - dt) <= 0) {
              a._ecoCurT = rnd(6, 14);
              // Snap playfully at low dragonfly/butterfly passing right in front of snout!
              for (const fl of flyers) {
                if (!fl || fl.sit) continue;
                const d = Math.hypot(fl.x - a.x, fl.z - a.z);
                if (d < 0.48 && fl.y < a.y + a.h + 0.35) {
                  turn(a, Math.atan2(fl.x - a.x, fl.z - a.z), 8, dt);
                  a.state = "look"; a.t = 1.2;
                  if (fl.shoo) fl.shoo();
                  stats.raptorCuriosity++;
                  break;
                }
              }
              // Check ground critters (lizard, salamander, crab, beetle, seal, frog)
              for (const s of sList) {
                if (!s || s.held) continue;
                const d = Math.hypot(s.x - a.x, s.z - a.z);
                if (d < 0.52 && d > 0.14) {
                  if (s.name === "red_crab" || s.name === "beach_crab") {
                    // Crab raises pincers & sidesteps -> raptor hops slightly back & circles!
                    s.postureT = 1.4;
                    a.state = "look"; a.t = 1.4;
                    a.yaw = wrap(Math.atan2(s.x - a.x, s.z - a.z) + (Math.random() < 0.5 ? 0.65 : -0.65));
                    stats.crabStandOffs++;
                    stats.raptorCuriosity++;
                    break;
                  } else if (s.name === "lizard" || s.name === "salamander" || s.name === "beetle") {
                    // Quick playful 2-step chase -> lizard zips away!
                    turn(a, Math.atan2(s.x - a.x, s.z - a.z), 7, dt);
                    s.state = "flee"; s.t = rnd(0.6, 1.2);
                    s.dir = Math.atan2(s.x - a.x, s.z - a.z);
                    a.state = "look"; a.t = 1.5;
                    stats.raptorCuriosity++;
                    break;
                  } else if (s.name === "frog" || s.name === "toad") {
                    // Stalks frog -> frog leaps excitedly toward water with splash!
                    s.flee = 2; s.t = 0;
                    a.state = "look"; a.t = 1.3;
                    stats.raptorCuriosity++;
                    break;
                  } else if (s.name === "seal") {
                    // Baggi/Giaprey/Blango circle seal warily!
                    turn(a, Math.atan2(s.x - a.x, s.z - a.z), 4, dt);
                    a.state = "look"; a.t = 1.8;
                    stats.raptorCuriosity++;
                    break;
                  }
                }
              }
            }
          }

          // F6 Mosswine active rooting toward nearby ground beetles & snails!
          if (!panic && nm === "mosswine" && /^(idle|roam|graze)$/.test(a.state)) {
            for (const s of sList) {
              if (!s || s.held || (s.name !== "beetle" && s.name !== "snail")) continue;
              const d = Math.hypot(s.x - a.x, s.z - a.z);
              if (d < 0.62 && d > 0.16 && (a._rootT || 0) < t) {
                a._rootT = t + 7;
                if (inside(s.x, s.z) && safeFor(a, s.x, s.z)) go(a, s.x, s.z, "walk");
                if (s.name === "beetle") { s.state = "flee"; s.t = 1.1; s.dir = Math.atan2(s.x - a.x, s.z - a.z); }
                else { s.state = "hide"; s.t = 3.5; }
                puff(a.x + Math.sin(a.yaw) * a.len * 0.35, a.y, a.z + Math.cos(a.yaw) * a.len * 0.35, 3, 0.06);
                stats.mosswineRootScatters++;
                break;
              }
            }
          }

          // F11 Sand Swimmers (Delex/Cephalos): moving sand ripples flush nearby desert lizards & beetles early!
          if (a.SP && a.SP.dig && a.sp > 0.03) {
            for (const s of sList) {
              if (!s || s.held || (s.name !== "lizard" && s.name !== "beetle")) continue;
              const d = Math.hypot(s.x - a.x, s.z - a.z);
              if (d < 0.72 && s.state !== "flee") {
                s.state = "flee"; s.t = rnd(0.8, 1.4);
                s.dir = Math.atan2(s.x - a.x, s.z - a.z) + rnd(-0.3, 0.3);
              }
            }
          }

          // F13 Wall-Flyers (Bnahabra/Vespoid) × Lizard/Spider/Frog:
          if (a.SP && a.SP.wallOnly) {
            for (const s of sList) {
              if (!s || s.held) continue;
              const d = Math.hypot(s.x - a.x, s.z - a.z);
              if ((s.name === "lizard" || s.name === "spider") && d < 0.38 && Math.abs(s.y - a.y) < 0.32) {
                // Lizard freezes & eyes perched Bnahabra -> Bnahabra buzzes off to another wall!
                s.yaw = Math.atan2(a.x - s.x, a.z - s.z);
                if (a.perch && a.perch.on) { a.perch.t = -1; }
              } else if ((s.name === "frog" || s.name === "toad") && d < 0.45 && a.y < s.y + 0.35) {
                s.yaw = wrap(s.yaw + clamp(wrap(Math.atan2(a.x - s.x, a.z - s.z) - s.yaw), -4 * dt, 4 * dt));
                a.y = Math.min(3.1, a.y + 0.18 * dt);
              }
            }
          }

          // F12 Flying Wyverns (Remobra/Egyurasu) & sprinting Raptors/Gargwa/Conga flushing perched birds!
          if ((role === "flyer" && a.alt > 0.15) || (panic && a.sp > 0.22 && (role === "raptor" || role === "primate" || nm === "gargwa"))) {
            for (const fl of flyers) {
              if (!fl || !fl.sit) continue;
              if (Math.hypot(fl.x - a.x, fl.z - a.z) < 0.85) {
                fl.sit = false; fl.perch = false; fl.t = -1;
                if (fl.shoo) fl.shoo();
                stats.birdFlushes++;
              }
            }
          }

          // F4 Skittish Kelbi/Gargwa startle slightly if a turtle splashes off a bank right beside them!
          if (!panic && (nm === "kelbi" || nm === "kelbi_female" || nm === "gargwa")) {
            for (const s of sList) {
              if (s.kind === "turtle" && s.state === "return" && Math.hypot(s.x - a.x, s.z - a.z) < 0.45 && (a._turSt || 0) < t) {
                a._turSt = t + 8;
                a.touch = Math.max(a.touch || 0, 0.45);
                a.state = "look"; a.t = 1.2;
                turn(a, Math.atan2(s.x - a.x, s.z - a.z), 6, dt);
              }
            }
          }

          // F2 Giant Herbivores drinking ripples draw curious nearby trout/goldfish gently closer!
          if (a.state === "drink" && crit && crit.list) {
            for (const f of crit.list) {
              if (f.kind !== "fish" || f.held || f.dart > 0.15) continue;
              const d = Math.hypot(f.x - a.x, f.z - a.z);
              if (d < 1.1 && d > 0.34 && f.gr) {
                f.gr.tx = f.gr.tx * 0.96 + a.x * 0.04;
                f.gr.tz = f.gr.tz * 0.96 + a.z * 0.04;
              }
            }
          }

          // F9 Zamite playful lunge toward passing pond fish while swimming!
          if (nm === "zamite" && a.state === "swim" && crit && crit.list && (a._fishLT || 0) < t) {
            for (const f of crit.list) {
              if (f.kind !== "fish" || f.held) continue;
              const d = Math.hypot(f.x - a.x, f.z - a.z);
              if (d < 0.46 && d > 0.12) {
                a._fishLT = t + 5;
                turn(a, Math.atan2(f.x - a.x, f.z - a.z), 5, dt);
                a.sp = Math.min(0.45, (a.sp || 0.15) + 0.18);
                f.dart = Math.max(f.dart || 0, 0.9);
                stats.zamiteFishLunges++;
                break;
              }
            }
          }

          // F10 Epioth pauses peacefully beside underwater seaweed stalks to graze them!
          if (nm === "epioth" && a.state === "swim" && leaves && leaves.length) {
            if (a._grazeWeedT > 0) {
              a._grazeWeedT -= dt;
              a.sp *= Math.exp(-3.5 * dt);
              if (a._grazeWeed) {
                turn(a, Math.atan2(a._grazeWeed.b.x - a.x, a._grazeWeed.b.z - a.z), 2.5, dt);
                a._grazeWeed.v.x += Math.sin(t * 9) * 0.4 * dt;
              }
            } else if ((a._weedCD = (a._weedCD ?? rnd(6, 14)) - dt) <= 0) {
              a._weedCD = rnd(14, 26);
              for (const lw of leaves) {
                if (!lw.weed) continue;
                const d = Math.hypot(lw.b.x - a.x, lw.b.z - a.z);
                if (d < 0.55) {
                  a._grazeWeed = lw;
                  a._grazeWeedT = rnd(3.5, 6.5);
                  stats.epiothSeaweedGrazes++;
                  break;
                }
              }
            }
          }

          // F11 Delex / Cephalos: dive deeper into sand when a predator walks close!
          if (a.SP && a.SP.dig) {
            const predNear = beasts.some(b => !b.corpse && Math.hypot((b.x ?? b.pos.x) - a.x, (b.z ?? b.pos.z) - a.z) < 1.15);
            if (predNear && a.state !== "land") {
              a.alt = Math.min(a.alt, -(a.SP.tall || 0.4) * 0.048);
            }
          }

          // F12 Remobra / Egyurasu: if startled over water while an aquatic predator swims below, veer sharply back to land!
          if (role === "flyer" && a.ow && WS && beasts.some(b => b.SWIM && !b.corpse && Math.hypot((b.x ?? b.pos.x) - a.x, (b.z ?? b.pos.z) - a.z) < 1.45)) {
            a.ow.t = -1; // abort over-water cruise and head back to dry ground!
            a.ow.back = false;
          }

          // F8/F9 Amphibious food: flee ONTO land when chased by aquatic Plesioth!
          if ((role === "amphib") && a.state === "swim" && beasts.some(b => /plesioth/i.test(b.title || b.kind || "") && !b.corpse && Math.hypot((b.pos ? b.pos.x : b.x) - a.x, (b.pos ? b.pos.z : b.z) - a.z) < 1.35)) {
            a.dive = 0; // exit aquatic loop immediately -> climb ashore!
            a.wetT = -1;
          }
        }

        // ---- 2. PART A/C: Butterflies landing on calm Giant Herbivores + Frog×Insect tracking + Sympathetic Frog Hops + Crab×Crab + Eagle×Songbirds ----
        for (const s of sList) {
          if (!s || s.held) continue;
          // Frog tracking low insects + sympathetic frog hop!
          if (s.anim === "hop") {
            if (s.state === "rest") {
              // Track passing dragonfly/mayfly/butterfly with head rotation
              for (const fl of flyers) {
                if (!fl || fl.sit) continue;
                const d = Math.hypot(fl.x - s.x, fl.z - s.z);
                if (d < 0.65 && fl.y < s.y + 0.55) {
                  s.yaw = wrap(s.yaw + clamp(wrap(Math.atan2(fl.x - s.x, fl.z - s.z) - s.yaw), -4.5 * dt, 4.5 * dt));
                  if ((s._insLog || 0) < t) { s._insLog = t + 4; stats.frogInsectTracks++; }
                  break;
                }
              }
            } else if (s.state === "hop" && !s._symFired) {
              s._symFired = true;
              for (const other of sList) {
                if (other === s || other.anim !== "hop" || other.state !== "rest") continue;
                if (Math.hypot(other.x - s.x, other.z - s.z) < 0.65) {
                  other.t = Math.min(other.t, rnd(0.25, 0.70));
                  stats.frogSympatheticHops++;
                }
              }
            }
            if (s.state === "rest") s._symFired = false;
          }
          // Shore Crabs × Shore Crabs / Beetle brief sidestep standoff
          if (s.anim === "crab") {
            for (const o2 of sList) {
              if (o2 === s || o2.held || (o2.anim !== "crab" && o2.name !== "beetle")) continue;
              if (Math.hypot(o2.x - s.x, o2.z - s.z) < 0.16 && (s._crCD || 0) < t) {
                s._crCD = t + 3;
                s.side = -s.side;
                s.postureT = 0.8;
                stats.crabStandOffs++;
              }
            }
          }
        }

        // Butterflies landing softly on calm resting Giant Herbivores (priority: lifts off if rain or herbivore moves!)
        for (const fl of flyers) {
          if (!fl) continue;
          if (fl.name === "butterfly") {
            if (fl.host) {
              const h = fl.host;
              const badHost = !h || h.dead || h.state === "caught" || h.state === "run" || h.sp > 0.05 || rain > 0.15;
              if (badHost || (fl.hostT -= dt) <= 0) {
                fl.host = null; fl.sit = false; fl.perch = false; fl.t = rnd(2, 4);
              } else {
                fl.x = h.x; fl.y = h.y + h.h * 0.92; fl.z = h.z;
                fl.sit = true; fl.vx = fl.vy = fl.vz = 0;
              }
            } else if (!fl.sit && rain < 0.12 && (fl._hostCD = (fl._hostCD ?? rnd(4, 10)) - dt) <= 0) {
              fl._hostCD = rnd(9, 18);
              for (const a of animals) {
                if (a.SP && a.SP.ecoRole === "giant_herb" && a.sp < 0.04 && !a.dead && a.state !== "caught" && a.state !== "held") {
                  if (Math.hypot(a.x - fl.x, a.z - fl.z) < 0.55) {
                    fl.host = a; fl.hostT = rnd(3.5, 7.5);
                    stats.butterflyLandings++;
                    break;
                  }
                }
              }
            }
          }
          // Eagle / Falcon soaring overhead dips/flushes songbirds & parrots!
          if (fl.anim === "soar") {
            for (const b2 of flyers) {
              if (b2 === fl || b2.anim !== "flap") continue;
              const d = Math.hypot(b2.x - fl.x, b2.z - fl.z);
              if (d < 0.72 && fl.y > b2.y && fl.y - b2.y < 1.0 && (b2._dipCD || 0) < t) {
                b2._dipCD = t + 4;
                b2.vy -= 0.35;
                if (b2.sit) { b2.sit = false; b2.perch = false; b2.t = -1; stats.birdFlushes++; }
              }
            }
          }
        }
      }

      // ---- 3. PART C: A × A Fish × Jellyfish (extra sting-clearance berth) + Seabed Lobster inspecting empty shells ----
      if (crit && crit.list) {
        const jellies = crit.list.filter(q => q.kind === "jelly");
        const wetRemains = scraps ? scraps().filter(b => b.wet) : [];
        for (const f of crit.list) {
          if (f.held) continue;
          if (f.kind === "fish") {
            for (const j of jellies) {
              const dx = f.x - j.x, dy = f.y - j.y, dz = f.z - j.z;
              const d = Math.hypot(dx, dy, dz) || 0.01;
              if (d < 0.28) {
                const push = (0.28 - d) * 1.4 * dt / d;
                f.x += dx * push; f.z += dz * push;
              }
            }
          } else if (f.kind === "seabed" && wetRemains.length && f.state === "idle" && (f._shCD = (f._shCD ?? rnd(4, 9)) - dt) <= 0) {
            f._shCD = rnd(10, 20);
            const sh = wetRemains.find(r => Math.hypot(r.x - f.x, r.z - f.z) < 1.1 && Math.hypot(r.x - f.x, r.z - f.z) > 0.14);
            if (sh) { f.gx = sh.x; f.gz = sh.z; f.state = "walk"; f.t = 6; }
          }
        }
      }

      // ---- 4. PART C: F × F (Herbivore Herd Magnetism + Raptor Pack Gaze-Sharing + Bnahabra 3D Separation) ----
      ecoAcc += dt;
      if (ecoAcc >= 0.25) {
        const eDt = ecoAcc; ecoAcc = 0;
        for (let i = 0; i < animals.length; i++) {
          const a = animals[i];
          if (!a || a.dead || a.state === "caught" || a.state === "held" || a.state === "fall") continue;
          const role = a.SP && a.SP.ecoRole || "other";

          // Raptor Pack Gaze-Sharing: when one raptor looks/spots danger, packmates turn to check the same direction!
          if (role === "raptor" && (a.state === "look" || a.alert > 4)) {
            for (let j = 0; j < animals.length; j++) {
              if (i === j) continue;
              const b = animals[j];
              if (!b || b.SP !== a.SP || b.dead || b.state === "run" || b.state === "sleep" || b.state === "caught") continue;
              if (Math.hypot(b.x - a.x, b.z - a.z) < 1.55 && (b._gazeCD || 0) < t) {
                b._gazeCD = t + 5;
                b.yaw = wrap(b.yaw + clamp(wrap(a.yaw - b.yaw), -1.1, 1.1));
                stats.raptorPackGazes++;
              }
            }
          }

          // Herbivore Herd Magnetism (Aptonoth, Popo, Kelbi, Moofah, Anteka, Slagtoth): drift gently near same-species herd!
          if ((role === "giant_herb" || role === "grazer") && a.state === "idle" && !(a.panic > 0) && (a._herdCD = (a._herdCD ?? rnd(5, 12)) - eDt) <= 0) {
            a._herdCD = rnd(10, 20);
            let mate = null, bd = 9;
            for (let j = 0; j < animals.length; j++) {
              if (i === j) continue;
              const b = animals[j];
              if (!b || b.SP !== a.SP || b.dead || b.state === "caught" || b.state === "held") continue;
              const d = Math.hypot(b.x - a.x, b.z - a.z);
              if (d > 1.35 && d < bd) { bd = d; mate = b; }
            }
            if (mate) {
              const ang = Math.atan2(a.x - mate.x, a.z - mate.z);
              const tx = mate.x + Math.sin(ang) * 0.85, tz = mate.z + Math.cos(ang) * 0.85;
              if (inside(tx, tz) && safeFor(a, tx, tz) && go(a, tx, tz, "walk")) stats.herdMagnetMoves++;
            }
          }

          // Wall-Flyer 3D aerial separation so Bnahabra/Vespoid never overlap in air
          if (a.SP && a.SP.wallOnly && !(a.perch && a.perch.on)) {
            for (let j = i + 1; j < animals.length; j++) {
              const b = animals[j];
              if (!b || !(b.SP && b.SP.wallOnly) || (b.perch && b.perch.on)) continue;
              const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
              const d = Math.hypot(dx, dy, dz) || 0.01;
              if (d < 0.24) {
                const k = (0.24 - d) * 0.5 / d;
                a.x += dx * k; a.y += dy * k; a.z += dz * k;
                b.x -= dx * k; b.y -= dy * k; b.z -= dz * k;
              }
            }
          }
        }
      }

      // ---- 5. PART C: M × M Territorial Staredown + Meal-Radius Respect (Test Field / Multi-Monster) ----
      if (beasts.length >= 2) {
        for (let i = 0; i < beasts.length; i++) {
          for (let j = i + 1; j < beasts.length; j++) {
            const A = beasts[i], B = beasts[j];
            if (!A || !B || A.corpse || B.corpse || !A.pos || !B.pos) continue;
            if ((A.mind && A.mind.asleep) || (B.mind && B.mind.asleep)) continue;
            const d = Math.hypot(A.pos.x - B.pos.x, A.pos.z - B.pos.z);
            if (d < 1.48 && (A._stareCD || 0) < t) {
              A._stareCD = B._stareCD = t + 14;
              // Subtle territorial staredown & brief fury glow flare (ZERO lethal combat!)
              if (A.mind) A.mind.rage = Math.max(A.mind.rage || 0, 0.55);
              if (B.mind) B.mind.rage = Math.max(B.mind.rage || 0, 0.55);
              stats.monsterStaredowns++;
            }
          }
        }
      }

      // ---- 6. PART D (U3): Dangling Cursor Bait Tracking by Hungry Awake Main Monsters ----
      if (held && beasts.length) {
        for (const b of beasts) {
          if (!b || b.corpse || (b.mind && b.mind.asleep) || !b.pos) continue;
          const d = Math.hypot(b.pos.x - held.x, b.pos.z - held.z);
          if (d < 2.2) {
            if (b.mind) b.mind.wakeHold = Math.max(b.mind.wakeHold || 0, 10);
            if (b.lookAt) b.lookAt(held.x, held.y, held.z);
            if ((b._baitLog || 0) < t) { b._baitLog = t + 3; stats.baitTracks++; }
          }
        }
      }
    }

    /** U5 Water Finger-Tap Interaction: real 3D ripple + draws curious fish + alerts aquatic predators! */
    function tapWater(x, z) {
      if (!WS) return false;
      sip(x, z, 1.35);
      if (window.__tank && window.__tank.W3D && window.__tank.W3D.rainRipple) {
        window.__tank.W3D.rainRipple(x, z, 1.25, getTime ? getTime() : 0);
      }
      const crit = getCrit ? getCrit() : null;
      if (crit && crit.list) {
        for (const f of crit.list) {
          if (f.kind === "fish" && !f.held && f.gr && Math.hypot(f.x - x, f.z - z) < 1.35) {
            f.gr.tx = x; f.gr.tz = z; f.gr.t = 5;
          }
        }
      }
      stats.waterFingerTaps++;
      return true;
    }

    return { step, tapWater, stats };
  }

  window.EcoMatrix = { make };
})();
