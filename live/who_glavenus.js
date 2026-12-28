/* Glavenus (Monster Hunter XX em080). Raw units: about 25 long with the tail blade, hip 3.4 high. A land animal: it wades, it does not swim. Calm: a dull blue-black blade. Angry: throat, back and blade glow like hot iron, as in the game. No fire. */
BEASTS.glavenus.meta.glows.tailheat[3]=1.5;   // the hot blade covers the blue steel below it; with less the blue shone through and it looked pink
Prowler.WHO.glavenus={k:.067,len:1.7,night:false,wade:.10,soft:3,head:"HD00",limbs:[["FL"],["FR"],["AL"],["AR"]],
 body:[[0,0,.12],[1.6,.4,.12],[-1.6,.4,.12],[0,3.6,.32,1],[0,5.6,.38,1],[0,-4,.36,1],[0,-8,.44,1],[0,-12,.5,1]],stance:[1.5,1.2,1.5,-1.4],spring:.5,lit:1.35,
 /* round: it goes round an animal in the way after 2.5 s. patience: after 3 tries without a way to one animal it takes another. back: it would rather turn than step back */
 round:2.5,patience:3,back:20,bored:8,quick:1200,   // bored: it does not stand about for long. quick: it finds its way in half the time, so it does not wait while it hunts
 /* tail and head stay inside the panes */
 glass:{stand:["idle","walk","turn_left","turn_right"],lie:["sleep_start","sleep","sleep_end"]},
 /* it sleeps and dies on its side. lows: how deep the skin then goes below the feet, measured in the game's clips. bed: what lies on the ground, body and curled tail */
 lows:{sleep_start:[.01,.02,.02,.02,0,.07,.02,0,.03,.24,.36,.36,.36,.41,.45,.4,.24,.19,.17,.17,.18,.25,.40,.40,.40],sleep:[.40,.40,.40],sleep_end:[.40,.40,.38,.34,.38,.66,.31,.46,.04,0,0,.02,.01,0,0,0,0,.01,.02,0,.03,.03,.02,.01,.01],
  death:[.02,0,.04,0,.01,.05,.01,.02,.01,0,0,0,0,.04,.07,.08,.1,.1,.11,.5,.29,0,.05,.19,.23]},
 bed:[[1.5,-3],[-2.5,-2],[3.5,-1],[-1,1],[4,1],[0,3],[1.5,4.5],[1,-6],[2,-8],[2.6,-10],[3.3,-12],[4.5,-14]],
 pace:{calm:{f:.218,s:.06,b:.07,w:1.07},stalk:{f:.218,s:.05,b:.06,w:1.18},fast:{f:.926,s:.15,b:.12,w:1.58},drag:{f:.17,s:.05,b:.06,w:.42}},
 /* the shine is the light of the room on its skin. Inside the mouth (its own corner of the body picture) there is none: it gave white slits in the cheeks, day and night */
 looks:async(T,o)=>{const l=await Gloss(T,{...o,dull:.65,shine:.25,sheen:.64});for(const m of o.mats){if(m.name!=="body")continue;m.metalness=.06;if(m.normalScale)m.normalScale.set(1.12,1.12);const was=m.onBeforeCompile,MO="step(.903,vMapUv.x)*step(.214,vMapUv.y)*step(vMapUv.y,.456)";m.userData.key+="mouth";
  m.onBeforeCompile=function(h,r){was.call(m,h,r);h.fragmentShader=h.fragmentShader.replace("totalEmissiveRadiance+=gE*",`float gI=${MO};roughnessFactor=mix(roughnessFactor,.8,gI);totalEmissiveRadiance+=(1.-gI)*gE*`)};m.needsUpdate=true}return l},
 /* dying it staggers aside before it falls: the body goes along with the steps, as far as there is room */
 moves:(T,c)=>{let was=null;return{S:c.S,decide:()=>false,step(){const d=c.d;if(!d.corpse){was=null;return}const p=c.wayAt("death",Math.min(c.D.act.death.time,c.C.death.sec));if(was){const s=Math.sin(d.yaw),k=Math.cos(d.yaw),l=(p[0]-was[0])*c.K,f=(p[1]-was[1])*c.K,x=d.x+l*k+f*s,z=d.z-l*s+f*k;if(c.fits(x,z,d.yaw)){d.x=x;d.z=z}}was=p}}}};
