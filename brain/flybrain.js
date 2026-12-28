/* FlyBrain: a small piece of the real male fruit fly brain (Janelia male CNS v1.0, CC-BY 4.0) steering a tank animal.
   REAL (from the wiring file): which cells exist, who connects to whom, number of synapses, left/right, sign from the predicted transmitter.
   OURS (not in a wiring map, marked "ours" below): firing dynamics and gain, the energy/water/sleep levels, wandering noise, reading cells out as movements, predator changes.
   Load flybrain_data.js first. */
(function (G) {
  "use strict";
  const D = G.FLYWIRING, raw = s => typeof atob === "function" ? Uint8Array.from(atob(s), c => c.charCodeAt(0)) : new Uint8Array(Buffer.from(s, "base64"));
  const N = D.n, M = D.m, row = new Uint32Array(raw(D.row).buffer), pre = new Uint16Array(raw(D.pre).buffer), syn = new Uint16Array(raw(D.syn).buffer), tot = new Float32Array(raw(D.tot).buffer), sign = new Int8Array(raw(D.sign).buffer), type = new Uint16Array(raw(D.type).buffer);
  const GAIN = 6.5, TAU = .045, TH = .02;                       // ours: one gain, one time constant and one threshold for every cell
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, up = x => x > 0 ? x : 0;
  /** The wiring the other way round: for each cell, who it sends to. Only cells that are firing have to be walked. */
  function net(preArr) {
    const w = new Float32Array(M), cnt = new Uint32Array(N + 1);
    for (let i = 0; i < N; i++) for (let e = row[i]; e < row[i + 1]; e++) { w[e] = GAIN * sign[preArr[e]] * syn[e] / tot[i]; cnt[preArr[e] + 1]++; }   // synapses as share of everything the receiving cell takes in
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    const start = cnt.slice(), post = new Uint16Array(M), ww = new Float32Array(M);
    for (let i = 0; i < N; i++) for (let e = row[i]; e < row[i + 1]; e++) { const k = cnt[preArr[e]]++; post[k] = i; ww[k] = w[e]; }
    return { row: start, post, w: ww };
  }
  const W0 = net(pre);
  // cell groups by side
  const grp = {}; for (const k in D.groups) { const all = D.groups[k]; grp[k] = { all, L: all.filter(i => D.side[i] === "L"), R: all.filter(i => D.side[i] === "R") }; }
  const SENS = new Uint8Array(N); for (const k of ["loom", "target", "food", "moist", "sweet", "water", "bitter", "lb2", "lb4", "pharynx", "touch"]) for (const i of (grp[k] || { all: [] }).all) SENS[i] = 1;   // sense cells follow the world, they do not tire and do not excite each other here
  const byType = (re, S) => { const r = new RegExp("^(" + re + ")$"), o = []; for (let i = 0; i < N; i++) if (r.test(D.names[type[i]]) && (!S || D.side[i] === S)) o.push(i); return o; };
  const cell = {}; for (const [k, re] of Object.entries({ DNa02: "DNa02", DNa01: "DNa01", DNa03: "DNa03", DNb01: "DNb01", GF: "DNp01", esc: "DNp02|DNp04|DNp11|DNp103|DNp06", MN9: "MN9", Fdg: "GNG588", pump: "MN11D|MN11V|MN12D", walk: "DNp09|DNg97|DNge053|DNg100", MDN: "MDN", dfb: "FB6A_.*|FB6C_.*|FB6E|FB6I|FB7A|ExR1|ExR2", er5: "ER5", smell: "DM1_lPN|VA2_adPN|DM2_lPN|DM4_adPN|DA2_lPN|VM7d_adPN|VM7v_adPN", damp: "VP5\\+Z_adPN|VP1d_il2PN|VP1l\\+_lvPN|VP4\\+_vPN|VP4_vPN|VP3\\+_l2PN", llnv: "l-LNv", groom: "DNg62|DNge078", stop: "DNg75|AN19A018|DNg60" })) cell[k] = { L: byType(re, "L"), R: byType(re, "R"), all: byType(re) };
  /** Same number and strength of connections, but each one lands on a random cell: the control. */
  function shuffled(seed) { const rnd = rng(seed), p = pre.slice(); for (let i = M - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } return net(p); }
  function rng(a) { a = a >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /** predator: ours. Prey movement counts about three times as much and is also felt as courtship-type arousal (pC1, which really does turn up
      LC10a tracking in male flies), looming counts for a fifth, and biting is driven by caught prey (senses.food) instead of plants. */
  const r01 = m => m.rnd();
  class Mind {
    constructor(o = {}) {
      this.predator = !!o.predator; this.nocturnal = !!o.nocturnal; this.need = this.spent = this.wasBed = false; this.nod = 0; const r = this.rnd = rng((o.seed ?? 1) * 7919 + 13); this.net = o.net || W0;
      this.r = new Float32Array(N); this.x = new Float32Array(N); this.I = new Float32Array(N); this.a = new Float32Array(N);
      this.energy = o.energy ?? .4 + .4 * r(); this.water = o.water ?? .5 + .4 * r(); this.tired = o.tired ?? .3 * r(); this.awake = 0; this.asleep = false;   // ours: body levels, 0..1
      this.nT = 0; this.nW = 0; this.alarm = 0; this.meal = 0; this.sip = 0; this.jumpWait = 0; this.wakeHold = 0; this.t = 0;
      this.out = { forward: 0, turn: 0, flee: 0, eat: 0, drink: 0, rest: 0, chase: 0, jump: 0, stop: 0, back: 0, groom: 0 };
    }
    get hunger() { return 1 - this.energy; } get thirst() { return 1 - this.water; }
    mean(c) { let s = 0; for (const i of c) s += this.r[i]; return c.length ? s / c.length : 0; }
    put(g, v) { if (v) for (const i of g) this.I[i] += v; }
    /** dt seconds. senses, all optional, 0..1: loomL loomR, preyL preyR, foodL foodR (smell), food (at the mouth), waterL waterR (damp air), water (at the mouth), bitter, touch, light. */
    step(dt, s = {}) {
      const I = this.I, r = this.r, hunger = this.hunger, thirst = this.thirst, P = this.predator, v = k => clamp(s[k] || 0, 0, 1); I.fill(0); this.t += dt;
      const calm = this.asleep ? .35 : 1, light = v("light");                                        // ours: senses are duller while asleep
      const lg = calm * (P ? .2 : 1), tg = calm * (P ? 1 : .3);
      this.put(grp.loom.L, v("loomL") * lg); this.put(grp.loom.R, v("loomR") * lg); this.put(grp.target.L, v("preyL") * tg); this.put(grp.target.R, v("preyR") * tg);
      if (P) this.put(grp.court.all, (.12 + .32 * hunger) * Math.max(v("preyL"), v("preyR")));
      const sm = calm * (.15 + .85 * hunger); this.put(grp.food.L, v("foodL") * sm); this.put(grp.food.R, v("foodR") * sm);      // hungry flies smell food better (Root 2011); strength ours
      const dm = calm * (.1 + .9 * thirst); this.put(grp.moist.L, v("waterL") * dm); this.put(grp.moist.R, v("waterR") * dm);
      const bite = Math.max(v("food") * (.04 + .96 * Mind.BITE(hunger)), v("water") * (.04 + .96 * Mind.BITE(thirst))); this.put(grp.sweet.all, bite); this.put(grp.water.all, bite); this.put(grp.bitter.all, v("bitter")); this.put(grp.touch.all, v("touch") * calm);   // hunger sharpens sweet taste (Inagaki 2012)
      this.put(grp.hunger.all, up(hunger - .3)); this.put(grp.thirst.all, clamp(.35 + .6 * (hunger - thirst), 0, 1));             // ISN cells: up with hunger, down with thirst (Jourjine 2016)
      this.put(grp.light.all, light); this.put(grp.sleepdrive.all, up(this.tired - .25));                                          // l-LNv: light keeps awake; ER5: sleep pressure (Liu 2016)
      // ours: a little restless drive so a quiet animal still wanders, slowly drifting left and right
      const q = Math.sqrt(dt), g = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2; this.nT += -this.nT * dt / 2.2 + .55 * q * g(); this.nW += -this.nW * dt / 4 + .4 * q * g();
      const act = this.asleep ? 0 : clamp(.22 + .16 * this.nW + .1 * hunger, 0, .6); this.put(cell.walk.all, act); this.put(cell.DNa02.R, up(this.nT) * act * .7); this.put(cell.DNa02.L, up(-this.nT) * act * .7);
      // the network itself
      const nt = this.net, nrow = nt.row, npost = nt.post, nw = nt.w, x = this.x, k = 1 - Math.exp(-dt / TAU), kt = 1 - Math.exp(-dt / Mind.TIRETAU);                       // ours: a cell that keeps firing gets tired, so a fright dies out
      x.set(I); for (let j = 0; j < N; j++) { const v = r[j] * Mind.G; if (v === 0) continue; for (let e = nrow[j], z = nrow[j + 1]; e < z; e++) x[npost[e]] += nw[e] * v; }   // only cells that are firing push
      for (let i = 0; i < N; i++) { const se = SENS[i], f = se ? 0 : this.a[i] += (r[i] - this.a[i]) * kt, a = (se ? I[i] : x[i]) - TH - Mind.TIRE * f, y = a > 0 ? a / (1 + a) * 1.5 : 0, v = r[i] + (y - r[i]) * k; r[i] = v < 1e-4 ? 0 : v; }
      return this.read(dt, s, light);
    }
    /** ours: from cells to movement. Each line names the cells it listens to. */
    read(dt, s, light) {
      const o = this.out, m = c => this.mean(c), L = {}, R = {}; for (const k of ["DNa02", "DNa01", "DNa03", "DNb01", "GF", "esc", "smell", "damp"]) { L[k] = m(cell[k].L); R[k] = m(cell[k].R); }
      const esL = .5 * L.GF + .5 * L.esc, esR = .5 * R.GF + .5 * R.esc, es = Math.max(esL, esR); this.dbg = { esL, esR, stL: L.DNa02, stR: R.DNa02, feed: 0, sleep: 0 };
      this.alarm = Math.max(this.alarm * Math.exp(-dt / 1.2), clamp((es - .12) * 3, 0, 1)); if (es > .12) this.away = esL > esR ? 1 : -1;
      const nose = clamp((L.smell + R.smell) * 7, 0, 1), damp = clamp((L.damp + R.damp) * 7, 0, 1), sniff = nose * clamp(((+s.foodR || 0) - (+s.foodL || 0)) * 3, -1, 1) + damp * clamp(((+s.waterR || 0) - (+s.waterL || 0)) * 3, -1, 1), st = (R.DNa02 - L.DNa02) + .5 * (R.DNa01 - L.DNa01) + .5 * (R.DNa03 - L.DNa03) + sniff, feed = this.dbg.feed = 3 * m(cell.MN9.all) + m(cell.Fdg.all), sleep = this.dbg.sleep = m(cell.dfb.all) + m(cell.er5.all), walk = m(cell.walk.all);
      this.dbg.steer = st; this.dbg.sniff = sniff; this.dbg.smell = nose; this.dbg.damp = damp; this.dbg.walk = walk;
      o.flee = this.alarm > .15 ? this.alarm : 0; this.jumpWait -= dt; o.jump = 0; const gf = Math.max(L.GF, R.GF); if (gf > .45 && this.jumpWait < 0) { o.jump = 1; this.jumpWait = 2.5; }
      const prey = Math.max(+s.preyL || 0, +s.preyR || 0), pDrive = clamp((this.hunger - .06) * 2.4, 0, 1.45);
      o.chase = this.predator && !o.flee && !this.asleep ? clamp(prey * pDrive, 0, 1) * (m(grp.target.all) > .06 ? 1 : 0) : 0;
      if (o.chase > .45 && prey > .55 && this.jumpWait < 0) { o.jump = 1; this.jumpWait = 2.2; }
      // mouth: the feeding motor cells decide, the contact says whether it is food or water
      const go = feed > Mind.FEED && !o.flee && !this.asleep, f = s.food || 0, w = s.water || 0; o.eat = go && f >= w && f > 0 ? clamp(feed * 7, .4, 1) : 0; o.drink = go && w > f ? clamp(feed * 7, .4, 1) : 0;
      // ours: levels
      const work = this.asleep ? .03 : .3 + Math.abs(o.forward), eDiv = this.predator ? (o.chase > .15 ? 380 : 520) : 1000;
      this.energy = clamp(this.energy - dt * work / eDiv + o.eat * dt / 18, 0, 1); this.water = clamp(this.water - dt * work / 900 + o.drink * dt / (s.night === undefined || this.predator ? 12 : 26), 0, 1);
      if (this.asleep) { this.tired = clamp(this.tired - dt / (s.night === undefined ? 60 : 2400), 0, 1); this.awake = 0; } else { this.tired = clamp(this.tired + dt / (s.night === undefined ? 540 : 12000), 0, 1); this.awake += dt; }
      this.wakeHold -= dt;
      if (s.night !== undefined) {   // ours, the rules of the tank: asleep in its own night, or with less than 30% energy by its day (until 80%); only hunger or thirst below 30% wakes it early
        const bed = !!s.night !== this.nocturnal, en = 1 - this.tired, low = Math.min(this.energy, this.water); if (low < .3) this.need = true; else if (low > .45) this.need = false;
        if (bed && !this.wasBed) this.nod = (this.predator ? 20 : 75) * r01(this);
        if (this.asleep) { if (this.spent) { if (en > .3) this.spent = false; } else if (this.need || !bed && (this.wasBed || en > .8)) { this.asleep = false; this.wakeHold = 5; } }
        else { this.nod -= dt; if (en < .03) this.asleep = this.spent = true; else if (!this.need && this.wakeHold < 0 && !o.eat && !o.drink && !o.flee && (bed ? this.nod < 0 : en < .3)) this.asleep = true; }   // worn out completely: it drops off, however hungry
        this.wasBed = bed; if (this.asleep) o.flee = o.eat = o.drink = o.chase = o.jump = 0;
      } else { const dark = 1 - light, wake = o.flee || (s.touch || 0) > .4 || m(cell.llnv.all) > .55 && this.tired < (this.nap ? .45 : .8) || this.tired < .04; if (wake) { if (this.asleep) this.wakeHold = 15; this.asleep = false; } else if (!this.asleep && this.wakeHold < 0 && !o.eat && !o.drink && !o.chase && (sleep * (.1 + .9 * dark) > Mind.SLEEP || this.tired > .92)) { this.asleep = true; this.nap = this.tired > .92; } }   // worn out: a nap, also by day
      o.rest = this.asleep ? 1 : 0; o.stop = o.rest || o.eat || o.drink ? 1 : 0; o.back = clamp(m(cell.MDN.all) * 1.5 - .3, 0, 1); o.groom = clamp(m(cell.groom.all) * 1.5 - .3, 0, 1);
      const flee = o.flee ? this.away * o.flee : 0; o.turn = o.stop ? 0 : clamp(st * 5 * (o.flee ? .3 : 1) * (Math.abs(sniff) > .05 ? .3 : 1) + sniff * .9 + flee, -1, 1); o.forward = o.stop ? 0 : o.flee ? clamp(.5 + o.flee, 0, 1) : clamp(walk * 1.6 + o.chase * .6 + .7 * Math.max(nose, damp), 0, 1);
      return o;
    }
  }
  Mind.FEED = .05; Mind.SLEEP = .045; Mind.G = 1; Mind.TIRE = .8; Mind.TIRETAU = 1.5; Mind.BITE = h => h;
  G.FlyBrain = { Mind, shuffled, cells: N, connections: M, minSynapses: D.minsyn, groups: grp, cell, names: i => D.names[type[i]] + "_" + D.side[i] };
})(typeof window === "undefined" ? globalThis : window);
