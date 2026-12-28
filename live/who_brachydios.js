/* Brachydios (em089) for prowler.js. Raw units: about 15 long, 7.6 high. It walks on two legs; the arms are listed as feet too, so that the pounders rest on the ground when it eats. */
(function () {
"use strict";
const pic = u => new Promise((ok, no) => { const i = new Image; i.onload = () => ok(i); i.onerror = no; i.src = u; });
Prowler.WHO.brachydios = { k: .0762, len: 1.16, night: false, wade: .10, head: "HD04", back: 20, hang: [["AL01", "AL02", "AL03"], ["AR01", "AR02", "AR03"]], limbs: [["FL"], ["FR"], ["AL"], ["AR"]],
  body: [[0, -1, .12], [1.5, .2, .12], [-1.5, .2, .12], [1.3, -2, .12], [-1.3, -2, .12], [0, 3.6, .32, 1], [0, -5, .32, 1], [0, -7.6, .38, 1]], stance: [1.5, 1, 1.5, -3], spring: .6, stride: .2, cadence: 1, step: 1.1, slack: .08, round: 2.2, bored: 10, quick: 1000,
  smash: [{ n: "slam_r", b: "AR04" }, { n: "slam_l", b: "AL04" }, { n: "hook_r", b: "AR04", push: -1 }, { n: "hook_l", b: "AL04", push: 1 }, { n: "bite", b: null }],   // it kills with one blow and eats where the body lies
  pace: { calm: { f: .994, s: .07, b: .06, w: 1.24 }, stalk: { f: .994, s: .05, b: .05, w: 1.32 }, fast: { f: .994, s: .14, b: .10, w: 1.68 }, drag: { f: .15, s: .05, b: .06, w: .45 } },
  /* The slime is a swap of game pictures: em089_diff and em089_2_diff (dull, calm) and em089_1_diff and em089_3_diff (bright green, angry or just licked).
     Only the slime differs between them, so the green part of the bright picture is the slime: that part glows a little. No explosions. */
  looks: async (T, { B, api, mats }) => {
    const u = { uFresh: { value: 0 }, uLit: { value: .5 }, uDay: { value: 1 } }, tex = async s => { const t = new T.Texture(await pic(s)); t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; };
    for (const m of mats) { const s = B.slime[m.name]; if (!s) continue; const g = await tex(s), was = m.onBeforeCompile;
      m.onBeforeCompile = function (h) { was.call(m, h); Object.assign(h.uniforms, u, { uGreen: { value: g } });
        h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uGreen;uniform float uFresh,uLit,uDay;vec3 slimeGlow;float slimeAt;")
          .replace("#include <map_fragment>", `vec4 sBase=texture2D(map,vMapUv);vec3 sG=texture2D(uGreen,vMapUv).rgb;
            slimeAt=smoothstep(.02,.16,sG.g-max(sG.b,sBase.b*1.1));vec3 sk=mix(sBase.rgb,sG,uFresh*slimeAt);float sL=dot(sk,vec3(.3,.59,.11));sk=max(vec3(0.),mix(vec3(sL),sk,1.55));slimeGlow=sk*slimeAt*(.10+uFresh*.9)*uLit;diffuseColor*=vec4(sk,1.);
#undef USE_MAP
#include <map_fragment>
#define USE_MAP
`)
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(.36,.22,slimeAt*(.3+.7*uFresh));")
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=slimeGlow;
            {vec3 gV=normalize(vViewPosition),gR=reflect(-gV,normal);float gF=.045+.955*pow(1.-clamp(dot(normal,gV),0.,1.),5.);   // the hard shell shines a little: the lamps above, and the lava from the right
            float gL=smoothstep(0.,1.,gR.x);   // soft and mostly at the edges: as an even layer it looked like brown holes in the body at night
            totalEmissiveRadiance+=gF*(vec3(.92,.96,1.)*(.95*smoothstep(.35,.85,gR.y)+.25*smoothstep(.1,.8,gR.z))*uDay+vec3(1.,.34,.07)*(.13+.5*smoothstep(.05,.5,gF))*gL*gL*(1.-.6*uDay));}`); };
      m.customProgramCacheKey = () => "slime" + m.name; m.needsUpdate = true; }
    let rest = 25, now = 0, w = 0;
    return { u, step(dt, fury, d) {
      const f = fury * fury * (3 - 2 * fury), night = 1 - (api.light ? api.light() : 1), G = d.debug; now += dt; rest -= dt;
      // calm and awake it now and then licks its pounders (Reload): the slime is fresh again and slowly dulls
      if (G && rest < 0) { rest = 3; if (d.state === "idle" && !G.act && !G.way && !G.grabbed && fury < .05 && !d.corpse && d.depth < .01) { d.licks = (d.licks || 0) + 1; rest = 70 + Math.random() * 80; G.once("lick", { state: "lick", sp: .9 }); } }
      w = d.corpse ? Math.max(0, w - dt / 20) : d.state === "lick" ? Math.min(.7, w + dt / 8) : Math.max(0, w - dt / 90);
      u.uDay.value = api.light ? api.light() : 1; u.uFresh.value = d.corpse ? w : Math.max(w, f); u.uLit.value = (.55 + night * .9) * (1 + .12 * f * Math.sin(now * 5)); } };
  } };
})();
