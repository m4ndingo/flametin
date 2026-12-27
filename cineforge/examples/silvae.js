// SILVAE: deterministic procedural woodland; no textures or external models.
import {mesh, parametric, fbm, rock} from '../src/geometry.js';
import {appendLeaf} from '../src/organic-geometry.js';
const TAU=Math.PI*2;
let seed=0x9d8cde;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const range=(a,b)=>a+(b-a)*rand(), clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]), mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1));
const m=(color,roughness=.85,metallic=0,grain=.2,kind)=>({color,roughness,metallic,grain,...(kind?{kind}:{})});
const instance=(mesh,material,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1])=>({mesh,material,position,rotation,scale});
const ground=m([.26,.245,.15],.90,0,.88,'soil'), trail=m([.40,.325,.235],.88,0,.9,'soil');
const bark=[m([.29,.21,.13],.9,0,.90,'bark'),m([.35,.265,.19],.96,0,.9,'bark'),m([.22,.19,.12],.86,0,.87,'bark')];
const leaf=[m([.26,.40,.115],.79,0,.25,'leaf'),m([.38,.50,.15],.73,0,.30,'leaf'),m([.15,.285,.10],.8,0,.35,'leaf'),m([.43,.53,.19],.75,0,.22,'leaf')];
const moss=m([.32,.42,.13],.91,0,.78,'moss'), stone=[m([.36,.40,.33],.74,0,.85,'wet-rock'),m([.23,.29,.24],.78,0,.85,'wet-rock')];
const water=m([.25,.33,.23],.080,0,.42,'water');
const river=z=>1.35*Math.sin(z*.135)+.45*Math.sin(z*.31);
const width=z=>1.25+.27*Math.sin(z*.28+.7);
const groundY=(x,z)=>{
 const d=Math.abs(x-river(z))-width(z), bank=clamp(d/1.1,0,1);
 const side=Math.abs(x-river(z)); const rise=Math.max(0,side-4.1);
 return -.34+bank*(.84+.26*fbm(x*.16,z*.16,4,36)+.20*fbm(x*.75,z*.75,3,7)) + rise*.17 + clamp(rise/4,0,1)*.92*fbm(x*.28,z*.27,4,9);
};
const pathX=z=>river(z)+width(z)+1.55;
const pathY=(x,z)=>groundY(x,z)+.048;
const batch=()=>({p:[],i:[]});
function quad(b,a,c,d,e){let k=b.p.length/3;b.p.push(...a,...c,...d,...e);b.i.push(k,k+1,k+2,k,k+2,k+3)}
function tube(b,points,radii,sides=8){
 const base=b.p.length/3;
 for(let j=0;j<points.length;j++){
  const t=norm(sub(points[Math.min(j+1,points.length-1)],points[Math.max(0,j-1)]));
  const ax=norm(cross(Math.abs(t[1])>.85?[1,0,0]:[0,1,0],t)), az=cross(t,ax);
  for(let k=0;k<sides;k++){let a=TAU*k/sides, r=radii[j]*(1+.14*Math.sin(3*a+j*.6)+.08*Math.sin(7*a+j*.19)+.05*Math.cos(11*a-j*.33));b.p.push(...add(points[j],add(mul(ax,r*Math.cos(a)),mul(az,r*Math.sin(a)))))}
  if(j>0)for(let k=0;k<sides;k++){let a=base+(j-1)*sides+k,c=base+(j-1)*sides+(k+1)%sides,d=c+sides,e=a+sides;b.i.push(a,c,d,a,d,e)}
 }
}
function blade(b,p,dir,len,w){
 const f=norm(dir), s=norm(cross(f,[0,1,0])), side=Math.hypot(...s)>.1?s:[1,0,0];
 const mid=add(p,mul(f,len*.48)), tip=add(p,mul(f,len));
 const q=add(mid,[0,w*.22,0]), a=add(mid,mul(side,w)), c=add(mid,mul(side,-w));
 const k=b.p.length/3;b.p.push(...p,...a,...q,...tip,...c);b.i.push(k,k+1,k+2,k+1,k+3,k+2,k+3,k+4,k+2,k+4,k,k+2);
}
// More detailed organic foliage for the foreground, cheap tapered leaves at distance.
function organicLeaf(b,p,dir,len,w,detail=3){
 appendLeaf(b,p,dir,len,w,{segments:detail,curve:.14,fold:.22,serration:.06,asymmetry:.07,seed:Math.round(Math.abs(p[0]*137+p[2]*277))});
}
// No forest generation on unrelated viewer/catalog imports. The original seed
// and complete object/mesh order are retained; cache only a successful build.
let cachedObjects;
function buildObjects(){
seed=0x9d8cde;
const objs=[];
// Adjacent terrain strips share path-edge vertices exactly; no intersecting ribbon.
const pathWidth=z=>1.45+.22*Math.sin(z*.73)+.08*Math.sin(z*3.1);
for(const [lo,hi,segments,material] of [
 [z=>-27,z=>pathX(z)-pathWidth(z)*.5,86,ground],
 [z=>pathX(z)-pathWidth(z)*.5,z=>pathX(z)+pathWidth(z)*.5,12,trail],
 [z=>pathX(z)+pathWidth(z)*.5,z=>27,45,ground]
]){
 const surface=parametric((u,v)=>{const z=14-81*v, x=lo(z)+(hi(z)-lo(z))*u;return[x,groundY(x,z),z]},segments,230);
 objs.push(instance(surface,material));
}
const stream=parametric((u,v)=>{const z=14-66*v,x=river(z)+(u-.5)*2*(width(z)+.40);return[x,.025+.009*Math.sin(z*12+x*9)+.007*Math.sin(z*17-x*6)+.004*Math.sin(z*26+x*5),z]},37,280);
objs.push(instance(stream,water));
const woody=bark.map(batch), leaves=leaf.map(batch), fern=leaf.map(batch), roots=batch(), mossBatch=batch();
function tree(x,z,h,r,variant){
 const far=z<-26||Math.abs(x-river(z))>12, y=groundY(x,z)-.06, b=woody[variant], lean=[range(-1.65,1.65),0,range(-1.25,1.25)], points=[], radii=[];
 for(let j=0;j<=15;j++){let v=j/15;points.push([x+lean[0]*v+.26*Math.sin(v*6)*v,y+h*v,z+lean[2]*v+.23*Math.sin(v*5)*v]);radii.push(Math.max(.023,r*Math.pow(1-v,.75)+r*.66*Math.exp(-v*21)))}
 tube(b,points,radii,far?10:18);
 for(let j=0;j<7;j++){
  let a=j*TAU/6+range(-.2,.2),dx=Math.cos(a),dz=Math.sin(a),l=range(.9,2.1)*r*3;
  const px=x+l*dx,pz=z+l*dz;
  tube(b,[[x,y+.6,z],[x+l*.42*dx,y+.13,z+l*.42*dz],[px,groundY(px,pz)-.01,pz]],[r*.44,r*.24,.012],7);
 }
 for(let j=0;j<(far?7:10);j++){
  let v=range(.26,.86), origin=points[Math.round(v*15)], a=j*2.399+range(-.32,.32), len=h*range(.16,.29)*(1-.45*v);
  const end=add(origin,[Math.cos(a)*len,len*range(.25,.70),Math.sin(a)*len]);
  tube(b,[origin,add(origin,[Math.cos(a)*len*.52,len*.16,Math.sin(a)*len*.52]),end],[r*.24,r*.105,.018],7);
  for(let k=0;k<(far?3:4);k++){
   let ang=a+range(-1.5,1.5), twig=add(end,[Math.cos(ang)*range(.5,1.2),range(.18,.9),Math.sin(ang)*range(.5,1.2)]);
   tube(b,[end,twig],[.035,.007],5);
   for(let n=0;n<(far?7:10);n++){
    let p=add(twig,[range(-1.05,1.05),range(-.35,.55),range(-1.05,1.05)]), aa=range(0,TAU);
    organicLeaf(leaves[(variant+n)%4],p,[Math.cos(aa),range(-.35,.35),Math.sin(aa)],range(.24,.45),range(.065,.13),2)
   }
  }
 }
}
// Uneven forest, heterogeneous trunk diameters and age. Keep the path free.
for(let z=10;z>-50;z-=4.2){
 for(let side of [-1,1])for(let row=0;row<3;row++){
  let zz=z+range(-1.95,1.95), x=river(zz)+side*(side>0?5.0:3.2)+side*(row*4.4+range(-.5,1.4));
  tree(x,zz,range(6.7,14.4),range(.17,.61),Math.floor(range(0,3)));
 }
}
// Distinct ancient stems and thin saplings staggered along wooded slopes.
for(const [x,z,h,r] of [[5,5,12.9,.75],[-4.5,-1.7,12.4,.69],[-2.8,-12.1,10.5,.49],[6.6,-21,14.4,.65]])tree(x,z,h,r,1);
for(let i=0;i<18;i++){
 const z=range(-49,11),sign=rand()>.5?1:-1,x=river(z)+sign*range(9,24);
 tree(x,z,range(5,9),range(.13,.25),i%3);
}
// Low-angle fronds, individual paired leaflets, on mossy river banks.
for(let i=0;i<255;i++){
 const z=i<185?range(-25,12):range(-54,12), side=rand()<.52?-1:1, x=river(z)+side*(width(z)+(rand()<.68?range(.58,1.0):range(2.35,6.8)));
 if(Math.abs(x-pathX(z))<.84)continue;
 const p=[x,groundY(x,z),z], L=range(.55,1.25);
 for(let j=0;j<6;j++){
  const a=j*TAU/6+range(-.26,.26), dx=Math.cos(a),dz=Math.sin(a), pts=[];
  for(let k=0;k<=7;k++){const v=k/7;pts.push(add(p,[dx*L*v,L*(.58*Math.sin(Math.PI*v*.84)+.12*v),dz*L*v]))}
  if(z>-25)tube(fern[2],pts,[.014,.012,.010,.009,.008,.006,.004,.002],4);
  for(let k=1;k<7;k++)for(let s of [-1,1]){
   const v=k/7, len=L*.31*Math.sin(Math.PI*v)*range(.8,1.15);
   organicLeaf(fern[(i+k)%3],pts[k],[dx*.47+dz*s,.12,dz*.47-dx*s],len,len*.185,(z>-13&&Math.abs(x-river(z))<3.8)?3:2)
  }
 }
}
// Layered understory: separate stems carry broad, folding elliptical leaves.
for(let i=0;i<190;i++){
 const z=range(-45,12), side=rand()>.5?1:-1,x=river(z)+side*(width(z)+range(.65,12.5));
 if(Math.abs(x-pathX(z))<1.92)continue;
 const base=[x,groundY(x,z),z], H=range(.28,.82);
 for(let j=0;j<5;j++){
  const a=range(0,TAU), f=[Math.cos(a),.8,Math.sin(a)], tip=add(base,[f[0]*H*.6,H,f[2]*H*.6]);
  const mid=add(base,[f[0]*H*.28,H*.5,f[2]*H*.28]);
  tube(woody[2],[base,mid,tip],[.014,.009,.003],5);
  for(let n=0;n<6;n++){
   const k=n/6, p=add(mid,mul(sub(tip,mid),k)), ang=a+((n%2)?1.35:-1.35)+range(-.3,.3);
   organicLeaf(leaves[(i+n)%4],p,[Math.cos(ang),range(-.22,.28),Math.sin(ang)],range(.095,.22),range(.029,.063),3);
  }
 }
}
// A litter layer follows the path, with individual curled fallen leaves.
const litter=[batch(),batch(),batch()], litterMat=[m([.45,.29,.12],.89,0,.6,'leaf'),m([.27,.18,.09],.94,0,.68,'leaf'),m([.56,.40,.22],.89,0,.65,'leaf')];
for(let i=0;i<6700;i++){
 const z=range(-37,12), x=pathX(z)+range(-2.2,2.4);
 if(Math.abs(x-river(z))<width(z)+.51)continue;
 const a=range(0,TAU),len=range(.035,.135),y=groundY(x,z)+.012;
 blade(litter[i%3],[x,y,z],[Math.cos(a),range(-.04,.13),Math.sin(a)],len,len*range(.21,.41));
}
litter.forEach((b,i)=>objs.push(instance(mesh(b.p,b.i),litterMat[i])));
for(let i=0;i<6500;i++){
 const z=range(-50,12), x=range(-15,15);if(Math.abs(x-river(z))<width(z)+.24||Math.abs(x-pathX(z))<.76)continue;
 let a=range(0,TAU); blade(mossBatch,[x,groundY(x,z),z],[Math.cos(a)*.5,1,Math.sin(a)*.5],range(.06,.27),range(.018,.04));
}
// Persistent shade beyond the camera's travel corridor: distant crooked stems and
// a multi-level low-detail canopy, breaking the bright empty horizon.
const bgRand=seed;
seed=0x5d1a902;
for(let i=0;i<78;i++){
 const a=range(0,1), side=i%2===0?-1:1, z=i<48?range(-62,-37):range(-38,6);
 const x=river(z)+side*(i<48?range(3.0,23):range(15,26));
 const H=range(5.2,12), r=range(.09,.29), y=groundY(x,z)-.06, b=woody[i%3];
 const d=range(-.9,.9), e=range(-.8,.8), tip=[x+d,y+H,z+e];
 tube(b,[[x,y,z],[x+d*.4,y+H*.5,z+e*.4],tip],[r,r*.62,.018],7);
 for(let j=0;j<5;j++){
  const t=.42+j*.105,a=j*2.39+range(-.4,.4), R=range(.8,2.4), p=[x+d*t,y+H*t,z+e*t], q=add(p,[Math.cos(a)*R,R*.4,Math.sin(a)*R]);
  tube(b,[p,q],[r*.3,.009],5);
  for(let n=0;n<17;n++){
   const v=range(0,TAU), origin=add(q,[range(-1.3,1.3),range(-.6,.6),range(-1.3,1.3)]);
   organicLeaf(leaves[(i+n)%3],origin,[Math.cos(v),range(-.4,.3),Math.sin(v)],range(.35,.68),range(.12,.22),2);
  }
 }
}
// Mid-distance leafy saplings conceal open slope while leaving the creek in view.
for(let i=0;i<42;i++){
 const z=range(-41,9), x=river(z)-(range(6.7,18.3)), y=groundY(x,z), H=range(3.2,6.1), r=range(.055,.105), b=woody[i%3];
 const d=range(-.55,.55), e=range(-.5,.5);
 tube(b,[[x,y,z],[x+d*.4,y+H*.5,z+e*.4],[x+d,y+H,z+e]],[r,r*.7,.009],6);
 for(let j=0;j<5;j++){
  const t=.32+j*.12,a=j*2.39+range(-.45,.45), R=range(.6,1.4), p=[x+d*t,y+H*t,z+e*t], q=add(p,[Math.cos(a)*R,R*.4,Math.sin(a)*R]);
  tube(b,[p,q],[r*.28,.007],5);
  for(let n=0;n<18;n++){
   const v=range(0,TAU), origin=add(q,[range(-.85,.85),range(-.3,.3),range(-.85,.85)]);
   organicLeaf(leaves[(i+n)%3],origin,[Math.cos(v),range(-.35,.35),Math.sin(v)],range(.26,.46),range(.085,.15),2);
  }
 }
}
// Ground plant carpets. Tiny folded leaves plus tufts clustered on shade-facing bank.
for(let i=0;i<7100;i++){
 const z=range(-42,12), sign=rand()<.52?-1:1, x=river(z)+sign*(width(z)+range(.43,4.7));
 if(Math.abs(x-pathX(z))<1.0)continue;
 const p=[x,groundY(x,z)+.015,z], angle=range(0,TAU);
 organicLeaf(mossBatch,p,[Math.cos(angle),range(.3,.9),Math.sin(angle)],range(.04,.18),range(.012,.038),2);
}
seed=bgRand;
for(const [bs,mats] of [[woody,bark],[leaves,leaf],[fern,leaf],[[mossBatch],[moss]]])bs.forEach((b,i)=>{if(b.i.length)objs.push(instance(mesh(b.p,b.i),mats[i]))});
const pebble=Array.from({length:5},(_,i)=>rock(29+i,3)), littlePebble=Array.from({length:5},(_,i)=>rock(29+i,2));
for(let i=0;i<145;i++){
 let z=range(-45,11), x=river(z)+(rand()<.5?-1:1)*(width(z)+range(-.22,.8)), s=range(.085,.56);
 objs.push(instance((s>.32&&z>-23?pebble:littlePebble)[i%5],stone[i%2],[x,groundY(x,z)+s*.24,z],[range(-.2,.2),range(0,TAU),range(-.2,.2)],[s*range(.8,1.5),s*.6,s]));
}
// Small physically modelled moss pillows nestled amongst rocks, avoiding creek and path.
const mossMat=m([.25,.36,.10],.93,0,.82,'moss');
for(let i=0;i<105;i++){
 const z=range(-32,11),sign=rand()>.5?1:-1,x=river(z)+sign*(width(z)+range(.5,2.6));
 if(Math.abs(x-pathX(z))<1.0)continue;
 const r=range(.07,.31);
 objs.push(instance(littlePebble[i%5],mossMat,[x,groundY(x,z)+.027,z],[0,range(0,TAU),0],[r*range(1,1.4),r*.3,r]));
}
// A few fallen logs give scale and break the repeated vertical pattern.
const trunks=batch();
for(const [x,z,l,a] of [[-4,-6,2.6,.4],[-5,-22,3.4,1.1],[6,-12,2.5,.75]]){
 const q=[x+l*Math.cos(a),groundY(x+l*Math.cos(a),z+l*Math.sin(a))+.23,z+l*Math.sin(a)];
 tube(trunks,[[x,groundY(x,z)+.28,z],q],[.23,.13],12);
}
objs.push(instance(mesh(trunks.p,trunks.i),bark[1]));
return objs;
}
export const silvae={
 id:'silvae', title:'SÍLVAE · El bosque húmedo', description:'Un travelling a ras de un sendero de bosque, entre helechos y un riachuelo de luz verde. Mallas y materiales calculados, sin modelos ni texturas externas.',
 duration:12,fps:24,
 frame(t){
  const u=clamp(t/12,0,1), z=8-20*u, x=pathX(z)+.13*Math.sin(u*TAU);
  return {objects:cachedObjects??(cachedObjects=buildObjects()),camera:{eye:[x,groundY(x,z)+1.47+.10*Math.sin(u*TAU),z],target:[river(z-7)+1.05,1.22+.4*Math.sin(u*Math.PI),z-8],fov:66,near:.045,far:90},
    time:t,shadowRadius:24,sun:{direction:[-.63,.69,-.35],color:[1,.87,.61],intensity:3.7},
    environment:{skyTop:[.46,.63,.74],skyHorizon:[.49,.57,.45],fogColor:[.52,.62,.49],fogDensity:.018,ambient:.62,exposure:1.03}};
 },
 cues:[{start:0,end:4,es:'Relieve, orillas y sendero definidos mediante campos de altura.',en:'Banks, relief and path defined by height fields.',formula:'h(x,z) = banco(d) · FBM(x,z)'},{start:4,end:8,es:'Troncos curvos, ramas y frondas generados por barrido y hojas individuales.',en:'Curved trunks, branches and fronds generated by sweeps and individual leaves.',formula:'T(s,θ)=C(s)+r(s)(N cosθ+B sinθ)'},{start:8,end:12,es:'Reflejos aproximados con superficie ondulada y material especular.',en:'Approximate water reflections with a rippled specular surface.',formula:'y=.025+.009 sin(12z+9x)+.007 sin(17z−6x)+.004 sin(26z+5x)'}]
};
