/* Blangonga (Monster Hunter Online em017). Measures in the model's own units; k turns them into metres. lip = how far behind the tip of the nose the teeth hold (the model is half as long in its own units as Nargacuga).
   In the game its body does not change in anger: it roars (Emotion_Angry), attacks 1.35 times as fast, fights low, and pants clouds of breath (Energy_Ability_Mst.ATT.Anger_Pant_em001 on bone HD02). That breath is drawn here. No ice breath. */
Prowler.WHO.blangonga={k:.123,len:.88,night:false,wade:.10,lip:.42,soft:2.4,head:"HD01",limbs:[["FL"],["FR"],["AL"],["AR"]],
 body:[[0,0,.12],[1.0,1.6,.12],[-1.0,1.6,.12],[.55,-.8,.12],[-.55,-.8,.12],[0,2.9,.32,1],[0,-2.5,.30,1],[0,-3.4,.34,1]],stance:[.75,1.7,.4,-.8],spring:.19,
 /* its own walk covers .290 m/s, the low steps of a fight .297: the paces lie close to that, so nothing plays in slow motion. Slower = shorter steps (cadence). runs: from this speed it hunts with the low fight steps. dry: it does not bathe in its drinking hole */
 stride:.2,cadence:.85,step:.9,steps:4,slack:.07,runs:.16,dry:true,turnLow:.010,sipHold:true,round:2.5,back:20,bored:10,quick:1000,
 pace:{calm:{f:.290,s:.06,b:.06,w:1},stalk:{f:.290,s:.05,b:.05,w:1.15},fast:{f:.333,s:.13,b:.10,w:1.75},drag:{f:.14,s:.04,b:.05,w:.55}},
 looks:async(T,{D,d,B,K,api})=>{
  const im=await new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=B.breath}),t=new T.Texture(im);t.needsUpdate=true;
  const N=12,p=new Float32Array(N*3).fill(-9),q=new Float32Array(N*3),g=new T.BufferGeometry;g.setAttribute("position",new T.BufferAttribute(p,3));g.setAttribute("q",new T.BufferAttribute(q,3));   // q: size, strength, turn
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{t:{value:t},l:{value:1}},vertexShader:"attribute vec3 q;varying vec2 v;void main(){v=q.yz;vec4 e=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*e;gl_PointSize=q.x*1945./-e.z;}",
   fragmentShader:"uniform sampler2D t;uniform float l;varying vec2 v;void main(){vec2 c=gl_PointCoord-.5;float s=sin(v.y),k=cos(v.y);float a=texture2D(t,mat2(k,s,-s,k)*c+.5).r*smoothstep(.5,.15,length(c))*v.x;if(a<.004)discard;gl_FragColor=vec4(vec3(.90,.94,1.)*(.25+.75*l),a);}"});
  const pts=new T.Points(g,m);pts.frustumCulled=false;pts.renderOrder=6;api.scene.add(pts);d.breathing=pts;
  const L=Array.from({length:N},()=>({t:9})),a=new T.Vector3,c=new T.Vector3;let clock=0,n=0,out=0;
  return{step(dt,fury){
   clock+=dt;const calm=fury<.25,every=d.state==="sleep"?4.4:calm?3.6:1.15;if(clock>every){clock=0;out=calm?1:4}
   if(out>0&&!d.corpse&&!d.wet&&(n-=dt)<0){n=.07;out--;const b=L.reduce((x,y)=>y.t>x.t?y:x);D.by.HD03.getWorldPosition(a);c.copy(d.mouth).sub(a).normalize();if(!isFinite(c.x)||c.lengthSq()<.1)c.set(Math.sin(d.yaw),0,Math.cos(d.yaw));b.t=0;b.a=calm?.14:.42;b.p=[d.mouth.x,d.mouth.y,d.mouth.z];const v=calm?.09:.26;b.v=[c.x*v,.02,c.z*v];b.r=Math.random()*6.28;b.l=calm?1.3:1}
   L.forEach((b,i)=>{b.t+=dt;const u=b.t/(b.l||1);if(u>=1){q[i*3+1]=0;p[i*3+1]=-9;return}const f=Math.exp(-2.2*dt);for(let k=0;k<3;k++){b.v[k]*=f;b.p[k]+=b.v[k]*dt}b.v[1]+=.03*dt;p.set(b.p,i*3);q[i*3]=.04+.12*Math.sqrt(u);q[i*3+1]=b.a*Math.min(1,u*8)*(1-u);q[i*3+2]=b.r+u*.5});
   g.attributes.position.needsUpdate=g.attributes.q.needsUpdate=true;m.uniforms.l.value=api.light?api.light():1}}}};
