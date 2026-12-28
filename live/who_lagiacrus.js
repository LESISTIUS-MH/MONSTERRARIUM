/* Lagiacrus (Monster Hunter XX em046; swims with the clips of 3 Ultimate em015). Raw units: about 26 long, hip 1.8 high. Angry: the shell crystals on its back and its eyes shine blue, as in the game. No lightning.
   FL and FR are its hind legs, AL and AR its front legs; only the end of a leg counts as a foot, or the thigh is taken for one. mealDeep: it drags its catch to the shallow edge of the water and eats there. */
Prowler.WHO.lagiacrus={k:.0672,len:1.78,night:false,wade:9,soft:4,back:20,drinkLevel:true,head:"HD00",limbs:[["FL","FL00","FL01"],["FR","FR00","FR01"],["AL","AL00","AL01","AL02"],["AR","AR00","AR01","AR02"]],
 body:[[0,-1,.12,1],[2.2,2,.12,1],[-2.2,2,.12,1],[1.8,-3,.12,1],[-1.8,-3,.12,1],[0,5,.32,1],[0,8,.36,1],[0,-7,.32,1],[0,-11,.38,1]],stance:[2.2,2,1.8,-3],spring:.5,bask:[45,110],mealDeep:.14,lit:1.15,
 /* its walk is low and hardly lifts the feet: when a foot stands is read from the clip (cadence, steps). round: it does not wait long for an animal in the way. glass: tail and head stay inside the panes */
 stride:.45,cadence:.85,step:.9,steps:4,slack:.09,runs:.22,round:2.5,quick:1000,dive:true,glass:{stand:["idle","walk","turn_left","turn_right"],lie:["sleep_start","sleep","sleep_end"]},
 swim:{from:.27,clear:.15,top:.05,air:300,idle:.52},tint:[.62,.92,.96],murk:[.05,.23,.27],haze:[.10,1.15],
 pace:{calm:{f:.170,s:.05,b:.06,w:.92},stalk:{f:.215,s:.06,b:.05,w:1.12},fast:{f:.540,s:.16,b:.10,w:1.52},drag:{f:.15,s:.05,b:.06,w:.4},swim:{f:.547,s:.08,b:.06,w:.72},dash:{f:1.65,s:.16,b:.1,w:1.7}},
 looks:async(T,o)=>{const l=await Gloss(T,{...o,dull:.67,shine:.31,sheen:.57});for(const m of o.mats){if(m.name!=="body")continue;m.metalness=.05;if(m.normalScale)m.normalScale.set(1.1,1.1)}return l},
 /* Its two own moves. The leap out of the water: run-up under water, clip 0:25 through the air, clip 0:20 when it lands. The slide: clips 2:7 (throws itself down), 2:8 (slides on its belly) and 2:9 (slides out, gets up); the teeth close on the food at the end. */
 moves:(T,c)=>{if(!c.C.breach||!c.C.slide_go)return null;   // an older data file without these clips
  const{d,D,K,C,P,N,S,api,by,deep,tall,home,wade,cell,gh,level,inPool,fits,near,room,crowded,walkTo,toNode,once,start,rest,giveUp,local,neckOf,alive,mouth,spot,snout,still,wayAt}=c;
  const rnd=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),tn=new T.Vector3,v3=new T.Vector3,ANG=2*Math.PI/16;
  const G=5,depthAt=(x,z)=>{const e=cell(x,z);return e<0?-1:deep[e]};Object.assign(d,{breaches:0,slides:0,slideHits:0,runups:0,noLeap:0});
  // where the mouth is ahead of the hips at the end of the throw and of the slide, measured in the clips
  const keep=D.g.position.clone(),turn=D.g.rotation.clone();D.g.position.set(0,0,0);D.g.rotation.set(0,0,0);const reach={};for(const n of["slide_go","slide"]){still(n,C[n].sec);spot(snout);reach[n]=mouth.z}still("leap_land",.4);spot(snout);reach.land=mouth.z;const FRONT=((d.strike?d.strike.z:.75)+reach.land)/2;
  for(const n in D.act){const a=D.act[n];a.enabled=true;a.reset();a.setEffectiveWeight(n==="idle"?1:0);if(!C[n].loop&&!n.startsWith("turn_")){a.setLoop(T.LoopOnce);a.clampWhenFinished=true}}D.mx.update(0);D.g.position.copy(keep);D.g.rotation.copy(turn);d.slideReach=reach;
  const GO=wayAt("slide_go",C.slide_go.sec)[1]*K,ON=wayAt("slide",C.slide.sec)[1]*K,OFF=wayAt("slide_end",C.slide_end.sec)[1]*K;

  // ---- real 3D splashes on surface entry/breach (body/jaw water runoff now runs on real 3D SkinnedMesh borders in DR.surface!)
  const skin=["HD00","NK03","BD01","BD02","AL03","AR03","FL03","FR03","TL01","TL03","TL05"].map(n=>by[n]).filter(b=>b),was=skin.map(()=>0);let soak=0;
  function burst(x,z,f){if(!inPool(x,z))return;api.sip&&api.sip(x,z,1.5+f*2);api.splash3D&&api.splash3D(x,z,clamp(2.2+f*4.8,1.5,8.5),1.15,clamp(.10+f*.10,.08,.22))}
  function step(dt){lay();
   const Y=level();let under=0;skin.forEach((b,i)=>{b.getWorldPosition(v3);const w=inPool(v3.x,v3.z)&&gh(v3.x,v3.z)<Y&&v3.y<Y?1:0;under+=w;if(w!==was[i]){const e=Math.hypot(d.vx,d.vz);if(c.jump)burst(v3.x,v3.z,.75);else if(e>.12)api.sip&&api.sip(v3.x,v3.z,1+e*2)}was[i]=w});
   soak=under>skin.length*.5?1:Math.max(0,soak-dt/14);d.dripping=soak;
  }

  // ---- head and tail lie on the sand, not in it: from the body to the tip every piece keeps its own direction, but points upwards as far as the ground under it and behind it needs (as with Mizutsune)
  const q1=new T.Quaternion,q2=new T.Quaternion,q3=new T.Quaternion,cur=new T.Vector3,dir=new T.Vector3,now=new T.Vector3,kept=new Map,NQ=["NK01","NK02","NK03","NK04","HD00"],TQ=["TL00","TL01","TL02","TL03","TL04","TL05"];
  const soil=(x,z)=>gh(clamp(x,-2.49,2.49),clamp(z,-2.99,-.01)),limb=(names,thick,tip)=>{const l=names.map(n=>by[n]).filter(b=>b);return{l,thick,tip,P:Array.from({length:l.length+1},()=>new T.Vector3)}};
  const NECK=limb(NQ,[.05,.04,.05,.05,.035,.015],()=>spot(snout)),tailEnd=new T.Vector3,TAIL=limb(TQ,[.07,.05,.03,.025,.03,.03,.015],()=>v3.copy(tailEnd).applyMatrix4(TAIL.l[TAIL.l.length-1].matrixWorld));
  {let far=0;const b=TAIL.l[TAIL.l.length-1],q=D.sk.bones.indexOf(b),v=new T.Vector3,G=D.sk;D.g.traverse(o=>{if(!o.isSkinnedMesh||!o.geometry.attributes.skinIndex)return;const g=o.geometry.attributes,i_=o.skeleton.bones.indexOf(b);for(let i=0;i<g.position.count;i++)for(let r=0;r<4;r++)if(g.skinIndex.getComponent(i,r)===i_&&g.skinWeight.getComponent(i,r)>.5){v.fromBufferAttribute(g.position,i).applyMatrix4(o.skeleton.boneInverses[i_]);const e=v.lengthSq();if(e>far){far=e;tailEnd.copy(v)}}})}
  const at=(L,i,o)=>i<L.l.length?L.l[i].getWorldPosition(o):o.copy(L.tip());
  function turnTo(b,from,to){q3.setFromUnitVectors(from,to);const k=kept.get(b);if(!k)kept.set(b,{raw:b.quaternion.clone(),set:new T.Quaternion});b.parent.getWorldQuaternion(q1);q2.copy(q1).invert();b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2);kept.get(b).set.copy(b.quaternion);b.updateMatrixWorld(true)}
  /** a bone that nothing has moved since the last frame gets its own pose back first, or the correction adds up */
  function undo(){let any=0;for(const[b,k]of kept)if(b.quaternion.equals(k.set)){b.quaternion.copy(k.raw);any=1}kept.clear();if(any)D.g.updateMatrixWorld(true)}
  function drape(L,sign,low){const n=L.l.length,P=L.P;for(let i=0;i<=n;i++)at(L,i,P[i]);cur.copy(P[0]);
   for(let i=0;i<n;i++){dir.subVectors(P[i+1],P[i]);const l=dir.length();let hx=dir.x,hz=dir.z,h=Math.hypot(hx,hz);if(h<.15*l){hx=sign*Math.sin(d.yaw);hz=sign*Math.cos(d.yaw);h=1}hx/=h;hz/=h;const e0=Math.asin(clamp(dir.y/l,-1,1));let el=e0,X=cur.x,Z=cur.z;
    for(let j=i+1;j<=n;j++){X+=P[j].x-P[j-1].x;Z+=P[j].z-P[j-1].z;el=Math.max(el,Math.min(1.2,Math.atan2(soil(X,Z)+L.thick[j]*low-cur.y,Math.max(.05,Math.hypot(X-cur.x,Z-cur.z)))))}
    if(el<e0+.002&&cur.distanceToSquared(P[i])<1e-6){cur.copy(P[i+1]);continue}
    for(let it=0;it<5;it++){const r=l*Math.cos(el),y=soil(cur.x+hx*r,cur.z+hz*r)+L.thick[i+1]*low;if(cur.y+l*Math.sin(el)>=y-.001)break;el=Math.max(el,Math.min(1.3,Math.asin(clamp((y-cur.y)/l,-1,1))))}
    dir.set(hx*Math.cos(el),Math.sin(el),hz*Math.cos(el));at(L,i+1,now).sub(cur).normalize();if(dir.dot(now)<.999995)turnTo(L.l[i],now,dir);at(L,i+1,cur)}}
  const over=n=>{by[n].getWorldPosition(v3);return v3.y-soil(v3.x,v3.z)},tipOver=L=>{const p=L.tip();return p.y-soil(p.x,p.z)};d.low={raw:[0,0,0,0],now:[0,0,0,0]};   // how far head, snout, last tail joint and tail tip are above the soil, before and after
  /** before the feet and the mouth are placed: the food hangs from the mouth. Not while it drinks: then the mouth is brought to the water */
  function trim(){undo();d.low.raw[0]=over("HD00");d.low.raw[1]=tipOver(NECK);if(!d.corpse&&!c.jump&&d.state!=="drink")drape(NECK,1,d.state==="eat"||c.act?.6:1)}
  function lay(){d.low.raw[2]=over("TL05");d.low.raw[3]=tipOver(TAIL);if(!d.corpse&&!c.jump)drape(TAIL,-1,1);const w=d.low.now;w[0]=over("HD00");w[1]=tipOver(NECK);w[2]=over("TL05");w[3]=tipOver(TAIL)}

  // ---- the leap out of the water
  const Rk=d.legs&&d.legs.Rk,bare=(X,Z,s,k)=>{if(!Rk)return true;for(const f of[-.25,0,.25])for(const l of[-.13,0,.13]){const e=cell(X+s*f+k*l,Z+k*f-s*l);if(e>=0&&Rk[e]>.06)return false}return true};   // it walks over stones, but does not throw itself down on them
  let asked=false;const leapWhy=d.leapWhy={},nay=w=>{if(asked)leapWhy[w]=(leapWhy[w]||0)+1;return null};   // why a take-off was called off
  /** the throw from (x,z) over e metres, if the whole way through the air and the landing are free */
  function arc(x,z,yaw,e,y0,but){
   const s=Math.sin(yaw),k=Math.cos(yaw),X=x+s*e,Z=z+k*e,g=cell(X,Z);if(g<0||deep[g]>.03||tall[g])return nay("landing");if(!fits(X,Z,yaw)||near({x:X,z:Z,yaw})<0)return nay("fit");if(!bare(X,Z,s,k))return nay("stone");if(crowded(X,Z,yaw,but))return nay("animal");
   const y1=gh(X,Z),top=Math.max(level()+.30,y1+.24),up=Math.sqrt(2*G*Math.max(.1,top-y0)),T1=(up+Math.sqrt(Math.max(.01,up*up+2*G*(y0-y1))))/G;
   for(let u=.05;u<=1;u+=.08){const t=u*T1,a=mix(x,X,u),b=mix(z,Z,u),y=y0+up*t-G*t*t/2;if(Math.abs(a)>2.3||b>-.2||b<-2.8)return nay("glass");for(let i=0;i<S.length;i+=3){const p=S[i]*.08-a,q=-S[i+1]*.08-b;if(p*p+q*q>.6)continue;const l=p*k-q*s,f=p*s+q*k,h=S[i+2]*.08-y;if(Math.abs(l)<.24&&f>-.55&&f<.72&&h>.02&&h<.45)return nay("solid")}
    if(u>.2&&u<.8&&gh(a,b)>y+.02)return nay("ground")}
   return{t:0,T:T1,x0:x,z0:z,x1:X,z1:Z,y0,y1,up,G}}
  const FAR=[1.0,1.15,.85,1.3,.7,1.45];
  /** where the neck of the food will be in t seconds; calm: it stands, grazes or drinks */
  const ahead=(a,t)=>{neckOf(a,tn);if((a.cornered||0)>0||(a.sp||0)<.02)return tn;const vx=isFinite(a.wvx)&&Math.abs(a.wvx)+Math.abs(a.wvz)>1e-4?a.wvx:Math.sin(a.yaw)*(a.sp||0),vz=isFinite(a.wvz)&&Math.abs(a.wvx)+Math.abs(a.wvz)>1e-4?a.wvz:Math.cos(a.yaw)*(a.sp||0);tn.x=clamp(tn.x+vx*t,-2.42,2.42);tn.z=clamp(tn.z+vz*t,-2.92,-.08);return tn},calm=a=>(a.sp||0)<.05&&!/run|walk|step|leave|swim/.test(a.state);
  /** places in the water from where a leap is possible; with a prey only those that land in front of it */
  let mine=null;const swims=(x,z,y)=>{const e=cell(x,z);return e>=0&&mine.has(((Math.round(y/ANG)%16)+16)%16*N+e)&&!(d.pokes&&d.pokes(x,z,y,"stand"))};   // it can really get there: part of the same connected water and beach
  let from_=null;   // every landing place with every distance from which the take-off is in deep enough water; searched once, the island does not change
  function plan(prey){let best=null,bs=-9;if(prey)ahead(prey,1);const px=tn.x,pz=tn.z,BF=FRONT;
   if(!from_){mine=new Set(home);from_=[];for(const v of home){const n=v%N;if(deep[n]>.03||tall[n])continue;const y=(v/N|0)*ANG;for(const e of FAR){const x=api.cx(n)-Math.sin(y)*e,z=api.cz(n)-Math.cos(y)*e;if(depthAt(x,z)>=.30&&fits(x,z,y)&&swims(x,z,y))from_.push(v,e)}}d.leapSpots=from_.length/2}
   if(!from_.length)return null;let arcs=0;for(let i=0;i<(prey?6000:500)&&arcs<120;i++){const j=(Math.random()*from_.length/2|0)*2,v=from_[j],n=v%N;const X=api.cx(n),Z=api.cz(n),yaw=(v/N|0)*ANG,s=Math.sin(yaw),k=Math.cos(yaw);let bonus=0;
    if(prey){const f=(px-X)*s+(pz-Z)*k,l=(px-X)*k-(pz-Z)*s;if(Math.abs(f-BF)>.38||Math.abs(l)>.32)continue;bonus=1.5-Math.abs(f-BF)*4-Math.abs(l)*4}
    const e=from_[j+1],x=X-s*e,z=Z-k*e;
    let run=0;while(run<.6&&depthAt(x-s*(run+.1),z-k*(run+.1))>.28&&fits(x-s*(run+.1),z-k*(run+.1),yaw)&&swims(x-s*(run+.1),z-k*(run+.1),yaw))run+=.1;
    const q=run*1.2+bonus*2-Math.hypot(x-d.x,z-d.z)*.25-Math.abs(wrap(yaw-d.yaw))*.12+rnd(0,.4);if(q<=bs)continue;arcs++;if(near({x,z,yaw})<0||!arc(x,z,yaw,e,level()-.10,prey))continue;bs=q;best={x,z,yaw,e,run}}
   return best}
  let R=null,breachT=rnd(35,80),huntLeap=0,slideT=0,laneT=0;
  function runup(prey,then){const b=plan(prey);if(!b){d.noLeap++;return false}
   const X=b.x-Math.sin(b.yaw)*b.run,Z=b.z-Math.cos(b.yaw)*b.run;c.way=null;R={...b,prey,then,t:0,stage:b.run>.15?0:1};d.runups++;
   const go=(x,z,st)=>walkTo((a,q,y)=>Math.hypot(a-x,q-z)<.09&&Math.abs(wrap(y-b.yaw))<.25,(a,q)=>Math.max(0,Math.hypot(a-x,q-z)-.09),"fast",st,()=>{if(!R)return;if(R.stage===0){R.stage=1;go(b.x,b.z,prey?"stalk":"runup")}else if(!launch(true)){/* the food walked on: look for a new place once or twice before it gives up */const again=prey&&alive(prey)&&(R.n||0)<2?(R.n||0)+1:0;R=null;if(again){if(runup(prey,then)){R.n=again;return}}else d.noLeap++;if(prey&&alive(prey)){c.prey=prey;d.state="stalk";c.stalk()}else rest(rnd(.5,1.5))}},()=>{R=null;d.noLeap++;leapWhy.way=(leapWhy.way||0)+1;rest(.5)});
   d.state=prey?"stalk":"runup";go(X,Z,d.state);return true}
  function launch(last){if(!c.afloat||c.act||c.grabbed)return false;const off=Math.hypot(d.x-R.x,d.z-R.z);if(!last&&(R.stage<1||off>.22||Math.hypot(d.vx,d.vz)<.2))return false;asked=last;
   if(R.prey&&!last&&!calm(R.prey)&&(R.hold=(R.hold||0)+1)<25)return false;   /* brief wait for alignment, then commit */
   for(const e of[R.e,R.e-.12,R.e+.12,R.e+.25,R.e-.25])for(const w of[0,.06,-.06]){const j=arc(d.x,d.z,d.yaw+w,e,d.y,R.prey);if(!j)continue;if(R.prey){ahead(R.prey,j.T+.15);const s=Math.sin(d.yaw+w),k=Math.cos(d.yaw+w),f=(tn.x-j.x1)*s+(tn.z-j.z1)*k,l=(tn.x-j.x1)*k-(tn.z-j.z1)*s;if(Math.abs(f-FRONT)>.42||Math.abs(l)>.34){nay("aim");continue}}const then=R.then,prey=R.prey;R=null;d.breaches++;d.yaw+=w;
    j.clip="breach";j.sp=(C.breach.sec*.86-.10)/j.T;j.land=()=>touchdown(prey,then);asked=false;c.jump=j;start("breach",.10);d.state=prey?"jump":"leapout";   /* calm: the shell stays dark */d.leapFrom=[+j.x0.toFixed(2),+j.z0.toFixed(2),+j.x1.toFixed(2),+j.z1.toFixed(2),+j.T.toFixed(2)];burst(d.x+Math.sin(d.yaw)*.4,d.z+Math.cos(d.yaw)*.4,1);return true}
   asked=false;return false}
  function touchdown(prey,then){for(const f of c.feet){spot(f);const g=gh(f.w.x,f.w.z);if(inPool(f.w.x,f.w.z)&&g<level())burst(f.w.x,f.w.z,.5);else{api.puff&&api.puff(f.w.x,g,f.w.z,7,.2);api.stamp&&api.stamp(f.w.x,f.w.z,.022,.8)}}api.thump&&api.thump(d.x,d.z);
   once("leap_land",{state:prey?"land":"landing",scale:0,sp:1.15,k:14,tick:t=>{if(!prey||c.grabbed||t<.05||t>1.2)return;if(t<.95)for(const q of[prey,...api.prey()]){if(!alive(q))continue;neckOf(q,tn);if(Math.hypot(mouth.x-tn.x,mouth.z-tn.z)<.23&&Math.abs(mouth.y-tn.y)<Math.max(.36,(q.h||.3)*.62)){d.meals++;d.leapHits=(d.leapHits||0)+1;c.prey=q;q.hard=0;c.grabbed={a:q,f:0,k:0,off:tn.clone().sub(mouth)};api.seize(q);c.smearFace();return}}if(t>.1&&alive(prey)){c.prey=prey;if(c.inReach(.08))c.snap()}},then:()=>{if(c.grabbed)c.haul();else if(prey&&alive(prey)){c.prey=prey;d.chaseT=0;d.replan=0;d.state="stalk";c.stalk()}else{rest(rnd(.6,2));then&&then()}}})}

  // ---- the slide
  const why=d.slideWhy={};const no=w=>{why[w]=(why[w]||0)+1;return null};
  /** the lane from (x,z) to a neck at (px,pz): how many slides, how long, and how far it can slide out behind it; null when something is in the way */
  function lane(x,z,yaw,px,pz,a){
   const f=Math.hypot(px-x,pz-z);let n=0,go=f-reach.slide_go,sc=go/GO;if(sc>1.1){n=1;go=f-reach.slide;sc=go/(GO+ON)}if(sc<.5||sc>1.12)return no("distance");if(depthAt(x,z)>.06||!fits(x,z,yaw))return no("start");
   const s=Math.sin(yaw),k=Math.cos(yaw);if(!room(x,z,yaw,go-.05))return no("room");
   for(let q=0;q<=go;q+=.08){const X=x+s*q,Z=z+k*q;if(depthAt(X,Z)>.08)return no("water");if(!bare(X,Z,s,k))return no("stone");if(Math.abs(gh(X+s*.2,Z+k*.2)-gh(X-s*.2,Z-k*.2))>.24)return no("slope");if(q<go-.25&&crowded(X,Z,yaw,a,true))return no("animal")}
   let off=0;while(off<OFF*.9&&room(x+s*(go+off),z+k*(go+off),yaw,.08)&&depthAt(x+s*(go+off),z+k*(go+off))<.12&&bare(x+s*(go+off),z+k*(go+off),s,k))off+=.08;const e=go+off+reach.slide;if(Math.abs(x+s*e)>2.42||z+k*e>-.06||z+k*e<-2.94){off=Math.max(0,off-.3);const g=go+off+reach.slide;if(Math.abs(x+s*g)>2.42||z+k*g>-.06||z+k*g<-2.94)return no("glass")}
   return{n,sc,go,off,yaw,s,k}}
  /** walk to the start of a free lane, facing the prey, and slide from there */
  function toLane(a){neckOf(a,tn);const px=tn.x,pz=tn.z;let b=null,bs=9;for(let i=0;i<5000;i++){const v=home[Math.random()*home.length|0],n=v%N;if(deep[n]>.05)continue;const x=api.cx(n),z=api.cz(n),r=Math.hypot(px-x,pz-z);if(r<1.05||r>2.6)continue;const yaw=Math.atan2(px-x,pz-z);if(Math.abs(wrap((v/N|0)*ANG-yaw))>.2)continue;const q=Math.hypot(x-d.x,z-d.z)+Math.abs(wrap(yaw-d.yaw))*.15;if(q<bs&&lane(x,z,yaw,px,pz,a)){bs=q;b=v}}
   if(b===null||bs>2.4){d.noLane=(d.noLane||0)+1;return false}c.way=null;d.lanes=(d.lanes||0)+1;L_=a;
   walkTo(...toNode(b),"stalk","stalk",()=>{L_=null;d.state="stalk";if(!trySlide())c.stalk()},()=>{L_=null;d.state="stalk";c.stalk()});return true}
  let L_=null;
  function trySlide(){
   const a=c.prey;if(slideT>0||c.afloat||c.act||c.grabbed||!alive(a))return false;ahead(a,.42);const px=tn.x,pz=tn.z,yaw=d.yaw+wrap(Math.atan2(px-d.x,pz-d.z)-d.yaw);if(Math.abs(yaw-d.yaw)>.7||tn.y-gh(px,pz)>.7)return false;
   for(let i=1;i<5;i++)if(!fits(d.x,d.z,mix(d.yaw,yaw,i/4)))return false;const l_=lane(d.x,d.z,yaw,px,pz,a);if(!l_)return false;const{n,sc,off,s,k}=l_;L_=null;   slideT=rnd(10,22);d.slides++;c.way=null;c.job=null;const y0=d.yaw;let hit=false,dust=0,shut=false;
   const bite=()=>{if(hit||shut)return;for(const q of[a,...api.prey()]){if(!alive(q))continue;neckOf(q,tn);if(Math.hypot(mouth.x-tn.x,mouth.z-tn.z)<.23&&Math.abs(mouth.y-tn.y)<Math.max(.38,(q.h||.3)*.64)){hit=true;d.slideHits++;d.meals++;c.prey=q;q.hard=0;c.grabbed={a:q,f:0,k:0,off:tn.clone().sub(mouth)};api.seize(q);c.smearFace();return}}};
   const steer=(dt,w)=>{if(!alive(a)||hit)return;neckOf(a,tn);const[l,g]=local(tn.x,tn.z);if(g<.2)return;const y=d.yaw+clamp(Math.atan2(l,g),-w*dt,w*dt);if(fits(d.x,d.z,y))d.yaw=y},track=dt=>{if((dust-=dt)<0){dust=.05;const x=d.x+s*.1,z=d.z+k*.1;if(inPool(x,z)&&gh(x,z)<level())burst(x,z,.35);else{api.puff&&api.puff(x+rnd(-.12,.12),gh(x,z),z+rnd(-.12,.12),4,.24);api.stamp&&api.stamp(x,z,.045,.45)}}};
   const end=()=>once("slide_end",{state:"grab",k:14,scale:off/OFF,tick:(t,dt)=>{if(t<.7){bite();if(t<.5)track(dt)}else shut=true},then:()=>{if(hit)c.haul();else{d.bad=a;giveUp(rnd(3,7))}}});
   once("slide_go",{state:"crouch",k:9,scale:sc,sp:1.15,tick:(t,dt)=>{if(t<.75){const u=clamp(t/.75,0,1),y=y0+(yaw-y0)*u*u*(3-2*u);if(fits(d.x,d.z,y))d.yaw=y}else{d.state="grab";steer(dt,.5);if(t>1.05){track(dt);bite()}}},then:()=>{if(n&&!hit)once("slide",{state:"grab",k:16,scale:sc,tick:(t,dt)=>{steer(dt,.4);track(dt);bite();if(hit&&c.act)c.act.scale=Math.min(c.act.scale,.6)},then:end});else end()}});
   return true}

  function decide(o,dt){breachT-=dt;huntLeap-=dt;slideT-=dt;laneT-=dt;
   if(R){R.t+=dt;if(R.t>22||c.raining){leapWhy.time=(leapWhy.time||0)+1;R=null;c.way=null;c.job=null;rest(.5);return true}if(R.stage&&launch(false))return true;if(!c.way&&!c.job&&!c.act&&!c.jump){R=null;rest(.5)}return true}
   if(d.state==="stalk"&&!c.act&&!c.jump&&!c.raining&&alive(c.prey)){
    if(c.afloat){if(huntLeap<0&&!c.job){huntLeap=.3;const say=w=>{leapWhy[w]=(leapWhy[w]||0)+1;return false};   /* the food it follows first, then any other near the water */
      const l=[c.prey,...api.prey().filter(q=>q!==c.prey)].filter(q=>alive(q)&&(depthAt(q.x,q.z)<.08||say("inWater"))&&(Math.hypot(q.x-d.x,q.z-d.z)<3.5||say("far"))&&(calm(q)||(q.sp||0)<.28||say("moves")));if(l.length)huntLeap=1;for(const a of l)if(runup(a)){c.prey=a;d.huntLeaps=(d.huntLeaps||0)+1;huntLeap=10;return true}}}
    else if(!c.job){if(depthAt(c.prey.x,c.prey.z)>=.27)return false;if(trySlide())return true;if(L_===c.prey&&c.way){d.chaseT+=dt;return d.chaseT<34}L_=null;if(slideT<0&&laneT<0){laneT=4;if(Math.random()<.8&&toLane(c.prey))return true}}return false}
   if(breachT<0&&d.state==="idle"&&!c.act&&!c.way&&!c.job&&!c.jump&&!c.grabbed&&!c.raining&&!o.rest){if(!c.afloat)return false;const bask=c.baskT<60&&Math.random()<.6;breachT=runup(null,()=>{if(bask)c.baskT=-1})?rnd(80,170):15;return!!R}
   return false}
  return{decide,step,trim,burst,S,lane,toLane,runup,trySlide,plan,arc,get afloat(){return c.afloat},set huntLeapT(v){huntLeap=v},set breachT(v){breachT=v},set slideT(v){slideT=v},get R(){return R},GO,ON,OFF}}};
