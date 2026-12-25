// Opt-in butterfly compound-eye silhouette and articulated leg anatomy.
// Operates on existing asset-free body objects, not a particular camera/image.
// Existing material references, landmarks at body root, feet, and all other
// objects remain unchanged. The eye is a geometric envelope, not optical
// ommatidium simulation; this stance is not a locomotion/IK model.
import {mesh} from './geometry.js';
const TAU=Math.PI*2;
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/Math.max(1e-14,Math.hypot(...a)));
const mix=(a,b,t)=>a+(b-a)*t,lerp=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
function cubic(a,b,c,d,t){const s=1-t;return a.map((x,i)=>s*s*s*x+3*s*s*t*b[i]+3*s*t*t*c[i]+t*t*t*d[i]);}
const pathCurve=(a,b,c,d,steps)=>Array.from({length:steps+1},(_,i)=>cubic(a,b,c,d,i/steps));
function appendTube(p,idx,path,radii,sides=10,aspect=1){
 let n;
 const rows=path.map((pt,i)=>{
  const t=norm(sub(path[Math.min(i+1,path.length-1)],path[Math.max(0,i-1)]));
  const project=n?sub(n,mul(t,dot(n,t))):[0,0,0];
  n=Math.hypot(...project)>1e-10?norm(project):norm(cross(Math.abs(t[1])<.9?[0,1,0]:[1,0,0],t));
  const b=cross(t,n),r=radii[i];
  if(r===0){const j=p.length/3;p.push(...pt);return Array(sides).fill(j);}
  return Array.from({length:sides},(_,i)=>{const a=TAU*i/sides,j=p.length/3;p.push(...add(pt,add(mul(n,r*Math.cos(a)),mul(b,r*aspect*Math.sin(a)))));return j;});
 });
 for(let j=0;j<rows.length-1;j++)for(let k=0;k<sides;k++){
  const q=(k+1)%sides,a=rows[j][k],b=rows[j][q],c=rows[j+1][k],d=rows[j+1][q];
  if(a!==b&&b!==d&&a!==d)idx.push(a,b,d);if(a!==d&&d!==c&&a!==c)idx.push(a,d,c);
 }
}
// Closed chitin segment with tapered collars and directional setae. Hairs
// root within the tube; visual fibers stay short and not a painted texture.
function segment(a,b,radA,radB,curve,seed,withSetae=true){
 const p=[],i=[],steps=22;
 const dir=norm(sub(b,a));
 const path=pathCurve(a,add(lerp(a,b,.30),curve),add(lerp(a,b,.68),mul(curve,.75)),b,steps);
 const radius=t=>{
  if(t===0||t===1)return 0;
  // Broad proximal femur taper or shin diameter with a raised distal collar.
  const taper=Math.min(1,Math.sqrt(Math.min(t,1-t)/.070));
  return mix(radA,radB,t)*taper*(1+.11*Math.sin(Math.PI*t)+.18*Math.exp(-(((t-.86)/.09)**2)));
 };
 const r=path.map((_,k)=>radius(k/steps));
 appendTube(p,i,path,r,12,.91);
 if(withSetae){
  const n=norm(cross(Math.abs(dir[1])<.90?[0,1,0]:[1,0,0],dir)),bi=cross(dir,n);
  const N=12;
  for(let k=0;k<N;k++){
   const j=3+Math.floor(k*(steps-6)/(N-1)),theta=(seed+k*2.399963)*1.3;
   const outward=add(mul(n,Math.cos(theta)),mul(bi,Math.sin(theta)));
   const root=add(path[j],mul(outward,r[j]*.64)),l=.014+.009*(.5+.5*Math.sin(k*7.33+seed)),tip=add(root,add(mul(outward,r[j]*.35+l),mul(dir,l*.80)));
   const rad=.00145+.00045*(.5+.5*Math.cos(k*11.52));
   appendTube(p,i,[root,lerp(root,tip,.40),lerp(root,tip,.72),tip],[0,rad,rad*.48,0],5);
  }
 }
 return {mesh:mesh(p,i),path,radii:r};
}
function joint(center,axis,rad,half){
 const path=[],r=[],n=12,d=norm(axis);
 for(let j=0;j<=n;j++){const a=Math.PI*j/n;path.push(add(center,mul(d,-half*Math.cos(a))));r.push(j===0||j===n?0:rad*Math.sin(a));}
 const p=[],i=[];appendTube(p,i,path,r,14,.91);return mesh(p,i);
}
function tarsus(ankle,tip,side){
 const p=[],i=[],N=28,delta=sub(tip,ankle);
 const path=pathCurve(add(ankle,[0,.019,-.009]),add(lerp(ankle,tip,.28),[side*.009,.019,-.010]),add(lerp(ankle,tip,.72),[-side*.009,.018,.004]),tip,N);
 const rad=path.map((pt,j)=>{
  if(j===0||j===N)return 0;
  const t=j/N,groove=Math.pow(.5+.5*Math.cos(TAU*(t*5+.05)),8),r=mix(.017,.004,t)*(1-.30*groove);
  return Math.min(r,Math.max(.0005,(pt[1]-tip[1])*.60));
 });
 appendTube(p,i,path,rad,10,.89);
 // A paired, short pretarsal claw reaches alongside central toe, not through
 // the prescribed support point. The central tip remains exact.
 for(const s of [-1,1]){
  const a=add(path[N-5],[s*.002,.002,0]),b=add(tip,[s*.016,.0075,.009*side]);
  const pa=pathCurve(a,add(lerp(a,b,.3),[s*.006,.006,-.002]),add(lerp(a,b,.75),[s*.005,.006,.003]),b,8);
  appendTube(p,i,pa,pa.map((pt,k)=>k===0||k===8?0:Math.min(mix(.0034,.0016,k/8),(pt[1]-tip[1])*.55)),7);
 }
 return {mesh:mesh(p,i),path,radii:rad};
}
// Elliptical tapered (zygomorphic) contour; reshape an existing closed eye
// mesh instead of adding extra round beads or texture. Recompute its normals
// including anisotropic tangent micro-relief. Max relief under 2% radius.
function eyeEnvelope(o){
 const side=o.part.endsWith('left')?-1:1, p=o.mesh.positions, out=[];
 const old=[side*.149,.130,-.534],rr=[.108*.86,.139*.86,.112*.86];
 const cx=side*.128,cy=.145,cz=-.535,rx=.072,ry=.109,rz=.115;
 for(let k=0;k<p.length;k+=3){
  let x=side*(p[k]-old[0])/rr[0],y=(p[k+1]-old[1])/rr[1],z=(p[k+2]-old[2])/rr[2];
  const theta=Math.atan2(y,x),phi=Math.atan2(z,Math.hypot(x,y));
  // Stagger azimuth bands; taper to a smooth surface near poles.
  const d=1+.011*Math.cos(phi)*Math.cos(29*theta+3.1*Math.sin(phi*17))+.006*Math.cos(21*phi-11*theta);
  x*=d;y*=d;z*=d;
  // Inner/fore margin follows the head, outer rear corner integrated with
  // the head cuticle. Slightly faceted, vertically elongated envelope with a
  // tilted rearward shoulder rather than a detached glossy ball.
  const sx=side*(cx*side+rx*x*(1-.09*y)+.025*z+.008*y);
  const sy=cy+ry*y*(1+.06*z)-.018*z;
  const sz=cz+rz*z-.018*x-.009*y;
  out.push(sx,sy,sz);
 }
 return mesh(out,o.mesh.indices);
}
const configs=[
 {knee:[.295,-.137,-.765],ankle:[.345,.126,-.035],femur:[.035,.024],shin:[.022,.0135],curve:[0,.008,.007]},
 {knee:[.418,-.205,-.105],ankle:[.488,.118,-.012],femur:[.033,.022],shin:[.022,.0135],curve:[0,.010,-.010]},
 {knee:[.375,-.265,.420],ankle:[.438,.118,-.039],femur:[.032,.021],shin:[.021,.013],curve:[0,.012,.014]}
];
function posedLeg(parts,index){
 const side=index<3?-1:1, cfg=configs[index%3],foot=parts.foot.contact;
 if(!foot?.every(Number.isFinite)||foot[1]>-.47||foot[1]<-.96)throw Error('articulated leg support out of range');
 const root=Array.from(parts.femur.mesh.positions.subarray(0,3)), knee=[side*cfg.knee[0],cfg.knee[1],cfg.knee[2]];
 const ankle=[side*cfg.ankle[0],foot[1]+cfg.ankle[1],foot[2]+cfg.ankle[2]];
 const dirA=norm(sub(knee,root)),dirB=norm(sub(ankle,knee)),dirC=norm(sub(foot,ankle));
 const a=segment(root,add(knee,mul(dirA,.013)),...cfg.femur,cfg.curve,index*5.13);
 const b=segment(sub(knee,mul(dirB,.014)),add(ankle,mul(dirB,.010)),...cfg.shin,[side*.004,-.007,.001],index*5.13+1.9);
 const c=tarsus(ankle,foot,side);
 const meshes={femur:a.mesh,shin:b.mesh,knee:joint(knee,add(dirA,dirB),.026,.028),
  ankle:joint(ankle,add(dirB,dirC),.0175,.018),foot:c.mesh};
 return {meshes,root,knee,ankle,foot,paths:{femur:a.path,shin:b.path,foot:c.path},radii:{femur:a.radii,shin:b.radii,foot:c.radii}};
}
// Cache immutable mesh results independently of the ephemeral frame.objects
// array. Render/export may create a new wrapper per frame; static geometry
// must retain mesh identity for BVH/upload reuse while object parameters still
// come from the current frame. The leg key includes the underlying meshes and
// current contact coordinates so edited/reposed bodies invalidate safely.
const cache=new WeakMap(),eyeMeshCache=new WeakMap(),legMeshCache=new WeakMap();
function cachedEye(o){
 let m=eyeMeshCache.get(o.mesh);if(!m){m=eyeEnvelope(o);eyeMeshCache.set(o.mesh,m);}return m;
}
function cachedLeg(parts,index){
 const key=parts.femur.mesh,others=['shin','knee','ankle','foot'].map(k=>parts[k].mesh),contact=parts.foot.contact;
 const previous=legMeshCache.get(key);
 if(previous&&previous.index===index&&others.every((m,k)=>m===previous.others[k])&&contact?.length===3&&contact.every((x,k)=>x===previous.contact[k]))return previous.result;
 const result=posedLeg(parts,index);legMeshCache.set(key,{index,others,contact:[...contact],result});return result;
}
export function applyButterflyAnatomyDetail(body,{eyes=true,legs=true}={}){
 if(!body?.objects||!Array.isArray(body.objects))throw Error('expected procedural butterfly objects');
 if(!eyes&&!legs)return body;
 let cases=cache.get(body.objects);if(!cases){cases=new Map();cache.set(body.objects,cases);}
 const key=String(eyes)+String(legs);if(cases.has(key))return {...body,...cases.get(key)};
 const eyesMap=new Map(),partsByLeg=new Map();
 for(const o of body.objects){
  if(eyes&&(o.part==='eye-left'||o.part==='eye-right'))eyesMap.set(o.id,cachedEye(o));
  if(legs&&o.leg){const parts=partsByLeg.get(o.leg)||{};parts[o.part.slice(o.part.lastIndexOf('-')+1)]=o;partsByLeg.set(o.leg,parts);}
 }
 if(eyes&&eyesMap.size!==2)throw Error('expected two butterfly eyes');
 const legMap=new Map(),articulation=[];
 if(legs){
  for(const [index,name] of ['left-front','left-middle','left-rear','right-front','right-middle','right-rear'].entries()){
   const parts=partsByLeg.get(name);
   if(!parts||['femur','shin','knee','ankle','foot'].some(k=>!parts[k]))throw Error('missing articulated leg '+name);
   const p=cachedLeg(parts,index);articulation.push({leg:name,...p,meshes:undefined});
   for(const [k,m] of Object.entries(p.meshes))legMap.set(parts[k].id,m);
  }
 }
 const objects=body.objects.map(o=>eyesMap.has(o.id)?{...o,mesh:eyesMap.get(o.id)}:legMap.has(o.id)?{...o,mesh:legMap.get(o.id)}:o);
 const result={objects,anatomyRevision:'inset-compound-envelope-articulated-legs',articulation};
 cases.set(key,result);return {...body,...result};
}
