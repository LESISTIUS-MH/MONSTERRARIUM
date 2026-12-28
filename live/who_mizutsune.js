/* Mizutsune (Monster Hunter XX em082; swims with the clips of Lagiacrus in 3 Ultimate). Raw units: about 19 long, hip 1.65 high. Its scales reflect with the game's own picture (em082_00_env). Angry: the fins light up. No bubbles, no water jets. */
Prowler.WHO.mizutsune={k:.070,len:1.32,night:false,wade:9,soft:4,back:20,round:3,head:"HD00",limbs:[["FL","FL00","FL01","FL02"],["FR","FR00","FR01","FR02"],["AL"],["AR"]],
 /* steps: a slow walk has shorter steps, not steps in slow motion; from runs on it glides forward low, its own way of hurrying. */
 dryBed:true,stride:.3,cadence:.9,step:.8,steps:4,slack:.075,runs:.24,quick:1000,dive:true,
 body:[[0,-.5,.12,1],[1.6,1.6,.12,1],[-1.6,1.6,.12,1],[1.4,-2.4,.12,1],[-1.4,-2.4,.12,1],[0,3.8,.32,1],[0,5.2,.36,1],[0,-5.5,.32,1],[0,-8.5,.40,1],[0,-10.2,.45,1]],stance:[1.5,1.6,1.3,-2.4],spring:.4,
 swim:{from:.22,clear:.11,top:.04,air:240,idle:.62,flat:.7,tail:.5,hips:.02},tint:[.72,.93,.90],murk:[.09,.22,.21],haze:[.10,1.2],
 pace:{calm:{f:.179,s:.05,b:.06,w:.83},stalk:{f:.179,s:.05,b:.05,w:.98},fast:{f:1.15,s:.13,b:.10,w:1.75},drag:{f:.12,s:.04,b:.05,w:.45},swim:{f:.563,s:.06,b:.05,w:.98},dash:{f:1.70,s:.13,b:.09,w:1.85}},
 /* the inner side of the fur has an alpha of about .45 all over: with the usual limit of .4 the filtered picture gets small holes. The fur lies a hair behind the scales, or dots of it come through them */
 looks:(T,o)=>{for(const m of o.mats)if(m.name==="fin"){m.alphaTest=.28;m.polygonOffset=true;m.polygonOffsetFactor=1;m.polygonOffsetUnits=4}return Gloss(T,{...o,dull:.62,shine:.28,sheen:.55})},
 /* Water on its body: where a part goes through the surface it splashes and makes a ring, and the fur keeps dripping for a while after the bath. It takes no decisions of its own. */
 moves:(T,c)=>{const{d,P,api,by,gh,level,inPool}=c;if(!P)return null;const rnd=(a,b)=>a+Math.random()*(b-a),ease=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u)},mix=(a,b,t)=>a+(b-a)*t,v=new T.Vector3;
  const skin=["HD00","NK03","BD01","BD03","AL03","AR03","FL02","FR02","TL01","TL02","TL03","TL04"].map(n=>by[n]).filter(b=>b),was=skin.map(()=>0),hush=skin.map(()=>0);let soak=0;
  /* the strokes come from the open sea of 3 Ultimate: in this shallow pool body, neck and tail swing half as far round the middle of the same movement, or the hips dig into the bed */
  for(const n of["swim","swim_fast"])for(const k of c.D.act[n].getClip().tracks){if(!/^(BD0[1-9]|NK|HD00|TL)/.test(k.name)||!k.name.endsWith("quaternion"))continue;const a=k.values,m=new T.Quaternion(0,0,0,0),q=new T.Quaternion;for(let i=0;i<a.length;i+=4){const s=a[i]*a[0]+a[i+1]*a[1]+a[i+2]*a[2]+a[i+3]*a[3]<0?-1:1;m.x+=s*a[i];m.y+=s*a[i+1];m.z+=s*a[i+2];m.w+=s*a[i+3]}m.normalize();for(let i=0;i<a.length;i+=4){q.fromArray(a,i).slerp(m,.5);q.toArray(a,i)}}
  /* while it swims the neck follows the bank upwards instead of going into the soil. Each frame looks at what is still wrong after the last correction. decide() puts the bones back before the clips move them again */
  const kept=[],ax=new T.Vector3,q1=new T.Quaternion,q2=new T.Quaternion,q3=new T.Quaternion,qy=new T.Quaternion,Y1=new T.Vector3(0,1,0),root=new T.Vector3;
  const chain=(names,part,sign,ext)=>({l:names.map(n=>by[n]).filter(b=>b),part,sign,ext,up:0,yaw:0}),NECK=chain(["NK01","NK02","NK03","NK04","HD00"],[.3,.3,.2,.1,.1],-1,1.35);
  const back=()=>{for(const[b,q]of kept)b.quaternion.copy(q);kept.length=0};
  function follow(C,dt,on,glass){const L=C.l,e=L.length-1;ax.set(Math.cos(d.yaw),0,-Math.sin(d.yaw));
   if(C.up>.005||Math.abs(C.yaw)>.005)L.forEach((b,i)=>{q3.setFromAxisAngle(ax,C.sign*C.up*C.part[i]);qy.setFromAxisAngle(Y1,C.yaw*C.part[i]);q3.premultiply(qy);kept.push([b,b.quaternion.clone()]);b.parent.getWorldQuaternion(q1);q2.copy(q1).invert();b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2);b.updateMatrixWorld(true)});
   L[0].getWorldPosition(root);let need=-1,x=0,z=0;for(let i=1;i<=e;i++){L[i].getWorldPosition(v);const k=i===e?C.ext:1,X=root.x+(v.x-root.x)*k,Z=root.z+(v.z-root.z)*k,Yy=root.y+(v.y-root.y)*k,l=Math.max(.08,Math.hypot(X-root.x,Z-root.z));need=Math.max(need,(gh(Math.max(-2.49,Math.min(2.49,X)),Math.max(-2.99,Math.min(-.01,Z)))+.04-Yy)/l);x=X;z=Z}
   C.up=on>.02?Math.max(0,Math.min(1.5*on,C.up+Math.max(-1.5,Math.min(5,need*9*on))*dt)):C.up*Math.exp(-4*dt);if(!glass)return;
   const far=(o,l)=>o/(Math.abs(l)<.12?.12*(Math.sign(l)||1):l),rx=x-root.x,rz=z-root.z;let turn=0;if(z>-.12)turn=far(z+.12,rx);else if(z<-2.9)turn=far(z+2.9,rx);if(Math.abs(x)>2.4)turn-=far(x-Math.sign(x)*2.4,rz);
   C.yaw=turn?Math.max(-1.5,Math.min(1.5,C.yaw+Math.max(-4,Math.min(4,turn*10))*dt)):C.yaw*Math.exp(-1.2*dt)}
  const soil=(x,z)=>gh(Math.max(-2.49,Math.min(2.49,x)),Math.max(-2.99,Math.min(-.01,z))),turnTo=(b,from,to)=>{q3.setFromUnitVectors(from,to);kept.push([b,b.quaternion.clone()]);b.parent.getWorldQuaternion(q1);q2.copy(q1).invert();b.quaternion.premultiply(q1).premultiply(q3).premultiply(q2);b.updateMatrixWorld(true)};
  /* trim(): its hips over the bank while its chest is in the water: the whole body tips round the chest until the hips are above the soil. Runs before the feet, the neck and the mouth are placed */
  let tip=0,rise=0;const HIPS=["BD00","TL00","TL01","FL00","FR00"].map(n=>by[n]).filter(b=>b),CHEST=by[c.B.meta.bones.chest],pv=new T.Vector3;
  function trim(dt){const swW=ease(d.swim);let a=0;if(!d.corpse&&!c.jump&&swW>.01&&CHEST){CHEST.getWorldPosition(pv);const s=Math.sin(d.yaw),k=Math.cos(d.yaw);for(const b of HIPS){b.getWorldPosition(v);const f=(pv.x-v.x)*s+(pv.z-v.z)*k;if(f<.12)continue;const r=Math.hypot(f,v.y-pv.y),e0=Math.atan2(v.y-pv.y,f),e1=Math.asin(Math.max(-1,Math.min(1,(soil(v.x,v.z)+(b.name==="TL01"?.05:.075)-pv.y)/r)));a=Math.max(a,e1-e0)}a=Math.min(.8,a)*swW}
   tip=a>tip?a+(tip-a)*Math.exp(-14*dt):a+(tip-a)*Math.exp(-4*dt);d.tip=tip;const g=c.D.g;if(tip>.004){ax.set(Math.cos(d.yaw),0,-Math.sin(d.yaw));q3.setFromAxisAngle(ax,tip);g.position.sub(pv).applyQuaternion(q3).add(pv);g.quaternion.premultiply(q3);g.updateMatrixWorld(true)}
   let up=0;if(!d.corpse&&!c.jump&&swW>.01)for(const b of HIPS){b.getWorldPosition(v);up=Math.max(up,soil(v.x,v.z)+.04-v.y)}up=Math.min(.25,up)*swW;rise=up>rise?up+(rise-up)*Math.exp(-20*dt):up+(rise-up)*Math.exp(-4*dt);d.rise=rise;if(rise>.002){g.position.y+=rise;g.updateMatrixWorld(true)}}
  /* drape(): the tail lies on the soil. From the hips to the tip every piece keeps its own direction, but points upwards as far as the bank behind it needs and turns along the glass before it would go through it */
  const TL=["TL00","TL01","TL02","TL03","TL04"].map(n=>by[n]).filter(b=>b),THICK=[.058,.05,.04,.037,.033,.025],P0=Array.from({length:TL.length+1},()=>new T.Vector3),cur=new T.Vector3,dir=new T.Vector3,now=new T.Vector3,side=TL.map(()=>0);let END=null;
  const endOf=(i,o)=>i<TL.length?TL[i].getWorldPosition(o):o.copy(END).applyMatrix4(TL[TL.length-1].matrixWorld);
  function drape(){if(!END){const e=TL[TL.length-1],s=Math.sin(d.yaw),k=Math.cos(d.yaw);e.getWorldPosition(v);const l=Math.max(.05,11.2*c.K-((d.x-v.x)*s+(d.z-v.z)*k));END=v.set(v.x-s*l,v.y,v.z-k*l).clone().applyMatrix4(e.matrixWorld.clone().invert())}
   const n=TL.length,th=.45+.55*ease(d.swim);for(let i=0;i<=n;i++)endOf(i,P0[i]);cur.copy(P0[0]);
   for(let i=0;i<n;i++){dir.subVectors(P0[i+1],P0[i]);const l=dir.length();let hx=dir.x,hz=dir.z,h=Math.hypot(hx,hz);if(h<.15*l){hx=-Math.sin(d.yaw);hz=-Math.cos(d.yaw);h=1}hx/=h;hz/=h;let el=Math.asin(Math.max(-1,Math.min(1,dir.y/l))),X=cur.x,Z=cur.z,vx=0,vz=0;
    for(let j=i+1;j<=n;j++){X+=P0[j].x-P0[j-1].x;Z+=P0[j].z-P0[j-1].z;el=Math.max(el,Math.min(1.2,Math.atan2(soil(X,Z)+THICK[j]*th-cur.y,Math.max(.05,Math.hypot(X-cur.x,Z-cur.z)))))}
    for(let it=0;it<5;it++){const r=l*Math.cos(el);vx=hx*r;vz=hz*r;let hit=false;const zc=Math.max(-2.92,Math.min(-.08,cur.z+vz)),xc=Math.max(-2.42,Math.min(2.42,cur.x+vx));if(zc!==cur.z+vz){hit=true;if(!side[i])side[i]=Math.sign(vx)||1;vz=zc-cur.z;vx=side[i]*Math.sqrt(Math.max(0,r*r-vz*vz))}else if(xc!==cur.x+vx){hit=true;if(!side[i])side[i]=Math.sign(vz)||-1;vx=xc-cur.x;vz=side[i]*Math.sqrt(Math.max(0,r*r-vx*vx))}if(!hit)side[i]=0;
     const y=soil(cur.x+vx,cur.z+vz)+THICK[i+1]*th;if(cur.y+l*Math.sin(el)>=y-.001)break;el=Math.max(el,Math.min(1.3,Math.asin(Math.max(-1,Math.min(1,(y-cur.y)/l)))))}
    dir.set(vx,l*Math.sin(el),vz).normalize();endOf(i+1,now).sub(cur).normalize();if(dir.dot(now)<.999995)turnTo(TL[i],now,dir);endOf(i+1,cur)}}
  /* fold(): a hanging foot that would be in the bed is drawn up; a heel that would sink in a steep bank is lifted and the foot turns with the slope */
  const goal=new T.Vector3,jo=new T.Vector3,heel=new T.Vector3,want=new T.Vector3,inside=o=>{o.x=Math.max(-2.44,Math.min(2.44,o.x));o.z=Math.max(-2.94,Math.min(-.06,o.z));return o};
  function fold(){const swW=ease(d.swim),padH=mix(.012,.03,swW),tipH=.03*swW;for(const f of c.feet){c.spot(f);inside(goal.copy(f.w));if(tipH>.001)goal.y=Math.max(goal.y,soil(goal.x,goal.z)+tipH);
    f.b.getWorldPosition(heel);inside(want.copy(heel));want.y=Math.max(want.y,soil(want.x,want.z)+padH);const low=want.distanceTo(heel)>.002;if(!low&&goal.distanceTo(f.w)<.002)continue;
    for(let it=0;it<5;it++)for(const b of f.chain){jo.setFromMatrixPosition(b.matrixWorld);if(low){f.b.getWorldPosition(now);dir.subVectors(want,jo)}else{now.copy(c.spot(f));dir.subVectors(goal,jo)}now.sub(jo).normalize();turnTo(b,now,dir.normalize())}
    if(low){f.b.getWorldPosition(jo);goal.y=Math.max(goal.y,soil(goal.x,goal.z)+tipH);now.subVectors(c.spot(f),jo).normalize();turnTo(f.b,now,dir.subVectors(goal,jo).normalize())}}}
  const lift=dt=>{if(d.corpse||c.jump)return;const swW=ease(d.swim);drape();fold();if(NECK.up>.005||swW>.02)follow(NECK,dt,!c.act&&!c.grabbed?swW:0,false)};
  function burst(x,z,f){if(!inPool(x,z))return;api.sip&&api.sip(x,z,1+f*2);api.splash3D&&api.splash3D(x,z,Math.min(7.5,1.8+f*4.2),.85,Math.min(.18,.08+f*.08))}
  function step(dt){back();lift(dt);const Y=level(),fast=Math.hypot(d.vx,d.vz);let under=0;
   skin.forEach((b,i)=>{b.getWorldPosition(v);const w=inPool(v.x,v.z)&&gh(v.x,v.z)<Y&&v.y<Y?1:0;under+=w;hush[i]-=dt;if(w!==was[i]&&hush[i]<0){hush[i]=.35;if(c.jump)burst(v.x,v.z,.9);else if(fast>.04)burst(v.x,v.z,Math.min(.6,.12+fast))}was[i]=w});
   const wet=under/skin.length;soak=wet>.35?1:Math.max(0,soak-dt/16);d.dripping=soak;
  }
  return{decide:()=>{back();return false},trim,step,burst}}};
