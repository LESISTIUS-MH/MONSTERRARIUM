// node test.js : does the circuit behave? Each test also runs with the wiring shuffled, as a control.
const p = __dirname + "/"; require(p + "flybrain_data.js"); require(p + "flybrain.js"); const F = globalThis.FlyBrain;
const run = (opt, sense, sec = 3, dt = 1 / 30) => { const m = new F.Mind(opt); const a = { turn: 0, forward: 0, flee: 0, eat: 0, drink: 0, jump: 0, rest: 0, chase: 0, stop: 0 }; const n = Math.round(sec / dt);
  for (let i = 0; i < n; i++) { const s = typeof sense === "function" ? sense(i * dt, m) : sense; const o = m.step(dt, s || {}); for (const k in a) a[k] += (k === "turn" ? o[k] : o[k] > .05 ? 1 : 0) / n; } a.mind = m; return a; };
if (process.env.T) for (const [k, v] of Object.entries(JSON.parse(process.env.T))) F.Mind[k] = k === 'BITE' ? h => h ** v : v;
let pass = 0, fail = 0; const out = [];
function t(name, want, got, extra = "") { const ok = want(got); (ok ? pass++ : fail++); out.push((ok ? "PASS " : "FAIL ") + name.padEnd(42) + extra); return ok; }
for (const net of process.env.T ? [undefined] : [undefined, F.shuffled(11)]) {
  const tag = net ? "[shuffled] " : "", o = n => ({ seed: n, net });
  const L = run({ ...o(1), energy: .8, water: .8 }, { loomL: 1 }, 2), R = run({ ...o(2), energy: .8, water: .8 }, { loomR: 1 }, 2), Q = run({ ...o(3), energy: .8, water: .8 }, {}, 6);
  t(tag + "threat left: flees and turns right", a => a.flee > .5 && a.turn > .25, L, `flee ${L.flee.toFixed(2)} turn ${L.turn.toFixed(2)}`);
  t(tag + "threat right: flees and turns left", a => a.flee > .5 && a.turn < -.25, R, `flee ${R.flee.toFixed(2)} turn ${R.turn.toFixed(2)}`);
  t(tag + "threat makes it jump", a => a.jump > 0, L, `jump ${L.jump.toFixed(2)}`);
  const sL = run({ ...o(4), energy: .15, water: .8 }, { foodL: 1 }, 3), sR = run({ ...o(5), energy: .15, water: .8 }, { foodR: 1 }, 3);
  t(tag + "food smell left: turns left", a => a.turn < -.05, sL, `turn ${sL.turn.toFixed(3)} walk ${sL.forward.toFixed(2)}`);
  t(tag + "food smell right: turns right", a => a.turn > .05, sR, `turn ${sR.turn.toFixed(3)}`);
  const E = run({ ...o(6), energy: .1, water: .8 }, { food: 1 }, 6), FULL = run({ ...o(7), energy: 1, water: .8 }, { food: 1 }, 6), B = run({ ...o(8), energy: .1, water: .8 }, { food: 1, bitter: 1 }, 4);
  t(tag + "hungry + food at mouth: eats and stands still", a => a.eat > .5 && a.forward < .2, E, `eat ${E.eat.toFixed(2)} walk ${E.forward.toFixed(2)} energy ${E.mind.energy.toFixed(2)}`);
  t(tag + "full: eats much less", a => a.eat < E.eat * .6, FULL, `eat ${FULL.eat.toFixed(2)} vs ${E.eat.toFixed(2)}`);
  t(tag + "bitter spoils the meal", a => a.eat < E.eat * .8, B, `eat ${B.eat.toFixed(2)}`);
  const W = run({ ...o(9), energy: .8, water: .05 }, { water: 1 }, 6), WN = run({ ...o(10), energy: .8, water: 1 }, { water: 1 }, 6);
  t(tag + "thirsty + water at mouth: drinks", a => a.drink > .4 && a.eat < .1, W, `drink ${W.drink.toFixed(2)} water ${W.mind.water.toFixed(2)}`);
  t(tag + "not thirsty: drinks much less", a => a.drink < W.drink * .6, WN, `drink ${WN.drink.toFixed(2)}`);
  const S = run({ ...o(11), energy: .8, water: .8, tired: .98 }, { light: 0 }, 25), AW = run({ ...o(12), energy: .8, water: .8, tired: .98 }, { light: 1 }, 25);
  t(tag + "tired and dark: falls asleep", a => a.rest > .3, S, `rest ${S.rest.toFixed(2)} tired ${S.mind.tired.toFixed(2)}`);
  t(tag + "bright light keeps it awake", a => a.rest < S.rest * .5 + .05, AW, `rest ${AW.rest.toFixed(2)}`);
  const SW = run({ ...o(13), energy: .8, water: .8, tired: .98 }, (t_, m) => ({ light: 0, loomL: t_ > 18 ? 1 : 0 }), 22);
  t(tag + "a threat wakes it", a => !a.mind.asleep && a.flee > 0, SW, `asleep ${SW.mind.asleep} flee ${SW.flee.toFixed(2)}`);
  let mx = 0, on = 0; for (const v of Q.mind.r) { if (v > mx) mx = v; if (v > .1) on++; }
  t(tag + "quiet: calm wandering, no runaway", a => a.flee < .02 && a.forward > .1 && on < F.cells * .12 && mx < 1.3, Q, `walk ${Q.forward.toFixed(2)} turn±${Math.abs(Q.turn).toFixed(2)} active ${on}/${F.cells} peak ${mx.toFixed(2)}`);
  const cd = run({ ...o(21), energy: .6, water: .7, tired: .2 }, t_ => ({ light: 1, loomL: t_ > 1 && t_ < 1.7 ? .9 : 0 }), 9), tail = (() => { let q = 0; for (let i = 0; i < 60; i++) q += cd.mind.step(1 / 30, { light: 1 }).flee > 0 ? 1 : 0; return q / 60; })();
  t(tag + "threat gone: fled, then calms down", a => a.flee > .08 && tail === 0, cd, `flee ${cd.flee.toFixed(2)} later ${tail.toFixed(2)}`);
  const E2 = run({ ...o(22), energy: .5, water: .7, tired: .2 }, { light: 1, food: 1 }, 5), W2 = run({ ...o(23), energy: .7, water: .5, tired: .2 }, { light: 1, water: 1 }, 5);
  t(tag + "half hungry: eats", a => a.eat > .5, E2, `eat ${E2.eat.toFixed(2)} energy ${E2.mind.energy.toFixed(2)}`); t(tag + "half thirsty: drinks", a => a.drink > .5, W2, `drink ${W2.drink.toFixed(2)}`);
  const S2 = run({ ...o(24), energy: .6, water: .7, tired: .65 }, { light: .1 }, 40), S3 = run({ ...o(25), energy: .6, water: .7, tired: .65 }, { light: 1 }, 40);
  t(tag + "a bit tired at night: sleeps", a => a.rest > .4, S2, `rest ${S2.rest.toFixed(2)}`); t(tag + "a bit tired by day: stays up", a => a.rest < .1, S3, `rest ${S3.rest.toFixed(2)}`);
  const P = run({ ...o(14), energy: .15, water: .8, predator: true }, { preyR: 1 }, 3), NP = run({ ...o(15), energy: .15, water: .8 }, { preyR: 1 }, 3);
  t(tag + "predator: chases prey, prey animal does not", a => a.chase > .3 && NP.chase === 0, P, `chase ${P.chase.toFixed(2)} vs ${NP.chase.toFixed(2)}`);
}
const m = new F.Mind({ seed: 1 }), K = 6, minds = Array.from({ length: K }, (_, i) => new F.Mind({ seed: i }));
for (let i = 0; i < 60; i++) for (const q of minds) q.step(1 / 30, { foodL: .3, light: 1 });
const t0 = process.hrtime.bigint(); for (let i = 0; i < 150; i++) for (const q of minds) q.step(1 / 30, { foodL: .3, preyR: .2, light: 1 }); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 150;
out.push(`SPEED ${K} animals ${ms.toFixed(2)} ms per step (budget 2.00), ${F.cells} cells, ${F.connections} connections, weakest kept ${F.minSynapses} synapses`);
console.log(out.join("\n")); console.log(`\n${pass} passed, ${fail} failed`);
