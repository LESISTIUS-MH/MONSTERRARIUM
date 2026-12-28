/* Test field: open grass with a pool. It has no monster of its own: the Monsters button (live\index.html) puts up to two in, the In the tank button takes them out again.
   A new monster needs one line in `menu` below, live\data_<name>.js, live\who_<name>.js and a picture live\thumbs\m_<name>.jpg (test: live_test_general.ps1 -Only field -Mode zoopics).
   For tests: index.html?scene=field&who=rathalos or &who=daimyo,glavenus. A name that is not in the menu works there too.
   steady: on this open field nothing interrupts the roaming food, so it may not keep turning the same way (live\index.html, roam). */
{const land=id=>(T,a)=>{if(!(window.BEASTS&&BEASTS[id]))throw new Error("no file data_"+id+".js");if(!Prowler.WHO[id])throw new Error("Prowler.WHO."+id+" is missing (who_"+id+".js)");return Prowler.make(T,a,id)};
/* Daimyo drinks at the deepest spot it can reach, and here that would hide it completely: water deeper than this many metres is closed for it, so it wades but its shell stays above the surface */
const shallow=(a,most)=>{const solid=[...a.solid];for(let c=0;c<a.GX*a.GY;c++){const x=a.cx(c),z=a.cz(c),g=a.gh(x,z);if(x>a.pool[1]&&-z<a.pool[3]&&a.pool[0]-g>most)solid.push(x/.08,-z/.08,g/.08)}return{...a,solid}};
/* soil = where blood sticks, in the monster's own measures */
const one=(id,name,o={})=>({name,files:["data_"+id+".js","prowler.js","gloss.js","who_"+id+".js"],make:land(id),soil:[{c:[0,3,6],s:[1.2,1.3,1.8]}],...o});
const menu={daimyo:one("daimyo","Daimyo Hermitaur",{files:["data_daimyo.js","daimyo.js"],make:(T,a)=>Daimyo.make(T,shallow(a,.30)),soil:[{c:[-.6,1.6,6.1],s:[1.7,1.5,2.3]},{c:[.6,1.6,6.1],s:[1.7,1.5,2.3]}]}),
 nargacuga:one("nargacuga","Nargacuga",{files:["data_nargacuga.js","prowler.js"],soil:[{c:[0,3,6.2],s:[1.2,1.2,1.7]}]}),
 blangonga:one("blangonga","Blangonga",{soil:[{c:[0,2.35,2.9],s:[.55,.5,.75]}]}),brachydios:one("brachydios","Brachydios"),mizutsune:one("mizutsune","Mizutsune",{soil:[{c:[0,2.6,5.4],s:[1,1.1,1.5]}]}),lagiacrus:one("lagiacrus","Lagiacrus"),glavenus:one("glavenus","Glavenus"),
 plesioth:{name:"Plesioth",files:["data_plesioth.js","plesioth.js"],make:(T,a)=>Plesioth.make(T,a),mouth:true,soil:[{c:[0,2.45,5.8],s:[1.05,1.15,1.6]}]}};
HOMES.field={button:"Test field",beast:"",menu,most:2,other:id=>one(id,id[0].toUpperCase()+id.slice(1)),files:["data_apceros.js"],steady:true,noseUp:true,food:"Aptonoth or Apceros",size:.55,
 ambient:{fish:["sardine","sardine","sardine","goldenfish","goldenfish","trout","trout"],ground:["frog","frog"],dragonfly:2,air:["butterfly","butterfly"],fireflies:8},
 sun:[0xfff4de,3.3,[-2.6,8.4,.4],[.1,.8,-1.5]],hemi:[0xe0ecec,0x5a5a34,1.6],shade:0x12160c,dust:0x8a7a58,animal:1.7,plant:1.9,tint:{l016_plant13_01:[2.4,2.3,.9],l016_plant13_03:[2.4,2.3,.9]},soil:[{c:[0,3,6],s:[1.2,1.3,1.8]}]}}
