// NAUTILUS · La marea y la concha. Procedural study with fixed light/materials.
// This authored macro scene uses 1 scene unit = 10 cm; no photo, texture, asset import.
import {mesh,parametric,fbm,noise2} from '../src/geometry.js';
import {createNautilusShell,createBeachPebble,createBeachGrains} from '../src/nautilus-geometry.js';
const clamp=(t,a=0,b=1)=>Math.max(a,Math.min(b,t)),smooth=t=>{t=clamp(t);return t*t*(3-2*t)},TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
const seeded=s=>()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
const mat=(color,roughness,metallic=0,grain=0,kind='default')=>({color,roughness,metallic,grain,kind});
// Shell pigments follow the longitudinal growth section: the same assignments
// and palette in both versions, not a texture nor a painted normal effect.
const shellPigments=[
 mat([.80,.72,.59],.30,.025,.28),mat([.76,.64,.50],.32,.025,.32),mat([.72,.55,.39],.33,.025,.31),mat([.64,.45,.30],.34,.025,.30),
 mat([.58,.36,.23],.35,.025,.31),mat([.51,.30,.18],.34,.025,.32),mat([.45,.24,.14],.35,.025,.35),mat([.46,.25,.145],.36,.025,.35),
 mat([.83,.77,.65],.24,.035,.15),mat([.72,.60,.44],.24,.035,.19)
];
const sandMats=[mat([.36,.30,.23],.78,0,.78,'soil'),mat([.33,.27,.20],.62,.02,.72,'soil'),mat([.29,.245,.19],.47,.05,.66,'soil'),mat([.27,.23,.18],.38,.05,.61,'soil')];
const grainMats=[mat([.31,.24,.17],.62,0,.3,'sand'),mat([.49,.41,.30],.69,0,.29,'sand'),mat([.62,.53,.42],.63,0,.32,'sand'),mat([.70,.59,.42],.62,0,.28,'sand')];
const shoreMat=mat([.28,.32,.30],.087,0,.79,'water'),foamMat=mat([.64,.65,.60],.42,0,.30,'default');
const stoneMats=[mat([.19,.205,.19],.29,.035,.35,'wet-rock'),mat([.63,.52,.40],.40,.015,.42,'wet-rock'),mat([.50,.36,.21],.37,.02,.55,'wet-rock'),mat([.37,.35,.30],.38,.025,.42,'wet-rock'),mat([.68,.64,.52],.46,.01,.40,'wet-rock')];
const instance=(id,groupId,category,part,mesh,material,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],castShadow=true)=>({id,groupId,category,part,mesh,material,position,rotation,scale,castShadow});
// Tidal edge curves behind the shell, running diagonally to the right.
function tideEdge(x){return -2.05+.55*x+.12*Math.sin(x*1.65+.6)+.06*Math.sin(x*6.2+1.1);}
function supportPatch(x,z){return (1-smooth((Math.abs(x-.30)-1.20)/.32))*(1-smooth((Math.abs(z-.23)-.87)/.22));}
function sandY(x,z){const d=z-tideEdge(x),flat=supportPatch(x,z);const natural=-.045+.026*clamp(d,-5,4)+.011*(fbm(x*3.1,z*3.9,3,205)-.5)+.011*(fbm(x*23,z*24,3,237)-.5)+.0045*Math.sin(z*26+x*5+fbm(x*2,z*2,3,12)*4);return mix(natural,-.015,flat);}
function waterY(x,q){const z=tideEdge(x)-q,blend=smooth(q/.40),wave=.015*Math.sin(q*15.3+x*2.2)+.010*Math.sin(q*38.1-x*3.6)+.006*Math.sin(q*59+x*4.9);const y=mix(sandY(x,z)+.006,-.025+wave*blend,blend);return Math.max(y,sandY(x,z)+.0045);}
function subsets(m,grouper,count){const bins=Array.from({length:count},()=>[]);for(let j=0;j<m.indices.length;j+=3){let x=0,y=0,z=0;for(let k=0;k<3;k++){let a=m.indices[j+k]*3;x+=m.positions[a]/3;y+=m.positions[a+1]/3;z+=m.positions[a+2]/3;}bins[grouper(x,y,z)].push(m.indices[j],m.indices[j+1],m.indices[j+2]);}return bins.map((ix,k)=>{const remap=new Map(),p=[],n=[],out=[];for(const a of ix){let b=remap.get(a);if(b===undefined){b=p.length/3;remap.set(a,b);p.push(...m.positions.subarray(a*3,a*3+3));n.push(...m.normals.subarray(a*3,a*3+3));}out.push(b);}return ix.length?{zone:k,mesh:mesh(p,out,n)}:null;}).filter(Boolean);}
const common=[],groups=[];const group=(id,type,label,objects,position=[0,0,0],extra={})=>{groups.push({id,type,label,objectIds:objects.map(o=>o.id),position,...extra});common.push(...objects);};
const bed=parametric((u,v)=>{const x=-5.4+10.8*u,z=4.8-12*v;return[x,sandY(x,z),z]},132,140);
const bedParts=subsets(bed,(x,y,z)=>{let d=z-tideEdge(x);d+=.24*(fbm(x*1.2,z*1.15,3,54)-.5);return d<.20?3:d<.65?2:d<1.6?1:0;},4).map(({zone,mesh:m})=>instance('sand-bank-zone-'+zone,'sand','sand','wetness-zone-'+zone,m,sandMats[zone]));
const grains=createBeachGrains({seed:401,count:1700,region:[-2.7,2.7,-1.25,4.0],heightAt:sandY,accept:(x,z)=>z>tideEdge(x)+.10&&!(Math.abs(x-.3)<.92&&z>-.45&&z<.52)}).map(({id,mesh:m},i)=>instance(id,'sand','sand','mineral-grains-'+i,m,grainMats[i]));
group('sand','sand','Arena húmeda y granos minerales',[...bedParts,...grains],[0,0,0],{seed:401});
const water=parametric((u,v)=>{const q=60*v**2.5,w=8.5+q*.7,x=(2*u-1)*w;return[x,waterY(x,q),tideEdge(x)-q]},134,58);
const waterObjects=[instance('shore-water','shore','water','tidal-water',water,shoreMat,[0,0,0],[0,0,0],[1,1,1],false)];
// Broken irregular crest strips. Thin actual surfaces, no image decals,
// no claim of simulated transparent foam or volumetric fluid.
const sr=seeded(181),foamP=[],foamI=[];
for(let i=0;i<36;i++){
 const center=-4+8*sr(),width=.09+.26*sr(),q=.007+.018*sr();
 const steps=10,base=foamP.length/3;
 for(let k=0;k<=steps;k++){
  const t=k/steps,x=center+width*(t-.5),w=(.006+.010*Math.sin(TAU*t*1.5+sr()))*Math.sin(Math.PI*t)*.7+.002;
  for(const d of [Math.max(0,q-w*.15),q+w])foamP.push(x,waterY(x,d)+.003,tideEdge(x)-d);
 }
 for(let k=0;k<steps;k++){const a=base+k*2,b=a+1,c=a+2,d=c+1;foamI.push(a,c,d,a,d,b);}
}
waterObjects.push(instance('shore-foam','shore','water','broken-foam-crests',mesh(foamP,foamI),foamMat,[0,0,0],[0,0,0],[1,1,1],false));
group('shore','shore','Orilla de marea, ondas y rompiente',waterObjects,[0,0,0],{seed:181});
const stones=[[-1.28,1.33,.36,.14,.27,0,822],[-1.43,.67,.24,.085,.18,1,823],[-.60,1.85,.22,.076,.17,2,824],[-.98,2.55,.27,.09,.19,1,825],[1.44,.44,.17,.072,.15,1,826],[1.44,1.35,.16,.07,.12,3,827],[-1.32,-.34,.27,.117,.20,0,828],[-1.53,.1,.15,.06,.10,2,829],[-1.68,-1.1,.20,.09,.15,3,830],[1.78,-.60,.15,.056,.11,4,831]];
const rng=seeded(371);
for(let i=0;i<23;i++){
 let x=-2.95+5.9*rng(),z=-1.25+4.65*rng();if(z<tideEdge(x)+.05||supportPatch(x,z)>.60)continue;
 const w=.055+.16*rng(),d=w*(.58+.6*rng()),h=w*(.22+.30*rng());if(stones.some(s=>Math.hypot(s[0]-x,s[1]-z)<(s[2]+w)*.65))continue;
 stones.push([x,z,w,h,d,Math.floor(rng()*stoneMats.length),901+i]);
}
for(let k=0;k<stones.length;k++){
 const [x,z,w,h,d,c,seed]=stones[k],id='pebble-'+String(k+1).padStart(2,'0'),o=instance(id,id,'pebble','rounded-mineral-body',createBeachPebble({seed,size:[w,h,d],detail:k<10?5:3}),stoneMats[c],[x,sandY(x,z)-.003,z],[0,(seed%71)*.087,0]);
 group(id,'pebble','Canto rodado '+(k+1),[o],o.position,{seed,dimensions:[w,h,d],supportIds:['sand']});
}
const fixed=common,inventory=groups;
function make(revision){
 const shell=createNautilusShell({revision,seed:821}),origin=[0,-.017,0];
 const shellObjects=shell.parts.map(p=>instance(p.id,'shell','shell',p.role,p.mesh,shellPigments[p.zone],origin));
 const hero={id:'shell',type:'shell',label:'Concha espiral de nautilus',objectIds:shellObjects.map(o=>o.id),position:origin,supportIds:['sand'],dimensions:shell.bounds.dimensions,seed:shell.seed};
 return{objects:[...shellObjects,...fixed],inventory:[hero,...inventory],shell};
}
const baseline=make('baseline'),refined=make('refined');
// Both versions intentionally share every camera/light/material and common
// beach object. Reference time 4 s: nearly stationary low macro framing.
function frameFor(data,t){const u=clamp(t/10),x=.46+.11*(u-.4),z=4.66-.18*(u-.4);return{objects:data.objects,camera:{eye:[x,2.38,z],target:[.46,.82,.05],fov:24.8,near:.045,far:90},shadowRadius:4.7,shadowTarget:[0,.9,0],time:t,
 sun:{direction:[-.81,.39,-.43],color:[1,.78,.47],intensity:3.85},environment:{skyTop:[.46,.54,.67],skyHorizon:[.84,.76,.62],fogColor:[.63,.58,.49],fogDensity:.0007,ambient:.49,exposure:1.04}};}
const cues=[{start:0,end:3.3,es:'Una espiral logarítmica hace crecer de forma continua la sección oval de la concha.',en:'A logarithmic spiral continuously grows the oval section of the shell.',formula:'r(t)=R·exp[g(t−T)]'},{start:3.3,end:6.7,es:'La última cámara tiene pared, borde y un interior hueco que retrocede.',en:'The last chamber has a wall, lip and true recessed hollow interior.',formula:'P(t,φ)=C(t)+a(t)cosφ N(t)+b(t)sinφ B(t)'},{start:6.7,end:10,es:'Arena, granos minerales, cantos redondeados y la línea curva de marea se generan con semillas.',en:'Sand, mineral grains, rounded pebbles and a curving tide edge are seeded.',formula:'z_orilla(x)=−2.05+0.55x+Σ a_i sin(k_i x+φ_i)'}];
export const film={id:'nautilus',title:'NAUTILUS · La marea y la concha',description:'Estudio macro: concha espiral hueca, arena húmeda, cantos rodados y línea de marea. Geometría y pigmentación originales por código.',duration:10,fps:24,inventory:refined.inventory,frame:t=>frameFor(refined,t),cues};
export const baselineFilm={...film,id:'nautilus-baseline',title:'NAUTILUS · Geometría inicial',inventory:baseline.inventory,frame:t=>frameFor(baseline,t)};
export const nautilus=film;
export const nautilusEvidence={sceneUnitMeters:.1,referenceTime:4,shell:{seed:821,method:'Logarithmic section sweep, real connected thick wall and hollow last chamber. Material bands share identical topology and labels in A/B; no claim of globally tested self-intersection avoidance or fluid simulation.',baseline:{bounds:baseline.shell.bounds,mouthCenter:baseline.shell.mouthCenter,mouthAxis:baseline.shell.mouthAxis,wallThickness:baseline.shell.wallThickness},refined:{bounds:refined.shell.bounds,mouthCenter:refined.shell.mouthCenter,mouthAxis:refined.shell.mouthAxis,wallThickness:refined.shell.wallThickness}},grainCount:1700,pebbleCount:stones.length};
export function createNautilusDiagnostic(type,{baseline:useBaseline=false}={}){const f=useBaseline?baselineFilm:film,item=f.inventory.find(o=>o.type===type||o.id===type);if(!item)throw Error('Unknown NAUTILUS inventory type '+type);return f.frame(4).objects.filter(o=>o.groupId===item.id);}
export default film;
