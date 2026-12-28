// node probe.js : what reaches the output cells for each single sense (real wiring vs shuffled)
const p = __dirname + "/"; require(p + "flybrain_data.js"); require(p + "flybrain.js"); const F = globalThis.FlyBrain;
const cases = { quiet: {}, loomL: { loomL: 1 }, loomR: { loomR: 1 }, preyL: { preyL: 1 }, preyR: { preyR: 1 }, foodL: { foodL: 1 }, foodR: { foodR: 1 }, waterL: { waterL: 1 }, waterR: { waterR: 1 }, sweet: { food: 1 }, bitter: { bitter: 1 }, both: { food: 1, bitter: 1 }, water: { water: 1 }, touch: { touch: 1 }, light: { light: 1 }, tired: {} };
for (const net of [undefined, F.shuffled(5)]) for (const [n, s] of Object.entries(cases)) {
  const m = new F.Mind({ seed: 3, net, energy: .3, water: .3, tired: n === "tired" ? 1 : 0, predator: /prey/.test(n) }); m.rnd = () => .5; let mx = 0; for (let i = 0; i < 45; i++) { m.energy = m.water = .3; m.step(1 / 30, { light: n === "light" ? 1 : 0, ...s }); }
  let act = 0; for (const v of m.r) { if (v > .1) act++; if (v > mx) mx = v; } const c = k => ["L", "R"].map(S => m.mean(F.cell[k][S]).toFixed(3)).join("/");
  console.log((net ? "SHUF " : "REAL ") + n.padEnd(7), "active", act, "DNa02", c("DNa02"), "DNa01", c("DNa01"), "DNa03", c("DNa03"), "GF", c("GF"), "esc", c("esc"), "walk", c("walk"), "MDN", c("MDN"), "MN9", c("MN9"), "Fdg", c("Fdg"), "pump", c("pump"), "dfb", c("dfb"), "llnv", c("llnv"), "groom", c("groom"), "stop", c("stop"));
}
