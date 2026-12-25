/** Opt-in macro understory. World-space soil, rooted branching foliage and
 * smoothly curved closed leaf blades, placed in the real viewing volume (not
 * the old, nearly horizontal garden behind a downward-pointing macro camera).
 * All geometry and pigments deterministic; no textures, sprites, overlay,
 * screen-space blur or synthetic defocus. Static authored camera is used only
 * once to choose planting bounds; the resulting geometry stays in world space.
 */
import {mesh,sweep,noise2} from './geometry.js';
import {add,sub,scale,dot,cross,normalize} from './math.js';
const TAU=Math.PI*2;
const gen=seed=>()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
const batch=()=>({p:[],i:[]});
function append(b,m){const offset=b.p.length/3;for(const x of m.positions)b.p.push(x);for(const n of m.indices)b.i.push(n+offset);}
const pigment=[
 [.017,.032,.009], [.025,.044,.010], [.034,.058,.013], [.046,.074,.016], [.061,.087,.019], [.081,.092,.027]
];
const terrainHeight=(x,z,seed,groundY)=>groundY+.7*Math.sin(.11*x+.27*Math.sin(z*.09))+.6*Math.cos(z*.105)+1.2*(noise2(x*.065,z*.065,seed)-.5);
function terrain(seed,camera,distance,groundY){
 // A real nearly horizontal rolling garden floor. Coordinates are fixed in
 // world space and leave at least 11 units of clearance below Papilio.
 const size=distance*1.65,center=add(camera.eye,scale(normalize(sub(camera.target,camera.eye)),distance*.54)),p=[],i=[],n=36;
 for(let j=0;j<=n;j++)for(let k=0;k<=n;k++){let x=center[0]+(k/n-.5)*size*2,z=center[2]+(j/n-.5)*size*2;p.push(x,terrainHeight(x,z,seed,groundY),z);}
 for(let j=0;j<n;j++)for(let k=0;k<n;k++){let a=j*(n+1)+k,b=a+1,c=a+n+1,d=c+1;i.push(a,c,b,b,c,d);}
 return mesh(p,i);
}
function leaf(root,dir,length,width,bend,twist,shape=0){
 // Cross-sections of a tapered elliptic leaf. Raised central ridge and
 // asymmetry are geometric; a single tip at each end avoids sliver faces.
 const ex=normalize(cross(dir,[0,1,0]));const n=normalize(cross(ex,dir));
 const p=[...root],i=[],nu=14,nv=8,thick=width*.018;
 for(let j=1;j<nu;j++){
  const t=j/nu,s=Math.sin(Math.PI*t),w=width*.5*Math.pow(s,.82+shape*.34)*(1+.09*Math.sin(t*7.2+twist)+shape*.22*Math.sin(Math.PI*2*t));
  for(let k=0;k<nv;k++){
   const a=TAU*k/nv,c=Math.cos(a),q=Math.sin(a),lateral=w*c*(1+.07*c*Math.sin(t*9)),rise=bend*Math.sin(Math.PI*t)+w*.12*(1-c*c)+twist*t*lateral+q*thick*s;
   p.push(...add(root,add(scale(dir,length*t),add(scale(ex,lateral),scale(n,rise)))));
  }
 }
 const tip=p.length/3;p.push(...add(root,scale(dir,length)));
 // Choose outward winding consistently (cross section ex, normal n; dir forward).
 for(let k=0;k<nv;k++)i.push(0,1+k,1+(k+1)%nv);
 for(let j=1;j<nu-1;j++)for(let k=0;k<nv;k++){let a=1+(j-1)*nv+k,b=1+(j-1)*nv+(k+1)%nv,c=a+nv,d=b+nv;i.push(a,c,b,b,c,d);}
 const last=1+(nu-2)*nv;for(let k=0;k<nv;k++)i.push(last+k,tip,last+(k+1)%nv);
 return mesh(p,i);
}
function makeObject(id,part,m,color,roughness){return {id,groupId:'macro-frustum-garden',category:'environment',part,mesh:m,material:{kind:'default',color,roughness,metallic:0,grain:.035},position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false};}
/** The generator is an opt-in fixed-camera composition helper, intended for
 * small subjects and an elevated view. All returned mesh vertices are real
 * world coordinates. Reuse the result across frames; it is not a billboard. */
export function createMacroFrustumGarden({camera,aspect=16/9,seed=3061,layout='dense',groundY=-14.4,depths=layout==='subdued'?[32,43,56]:[19,29,43]}={}){
 const subdued=layout==='subdued';if(!subdued&&layout!=='dense')throw RangeError('unknown macro garden layout');
 const colors=subdued?[[.013,.028,.007],[.018,.034,.008],[.024,.042,.009],[.030,.049,.012],[.035,.051,.014],[.044,.056,.017]]:pigment;
 if(!camera||![...camera.eye,...camera.target,camera.fov,camera.far,aspect,groundY].every(Number.isFinite)||camera.fov<=0||camera.fov>=90||aspect<.5||aspect>3||!Number.isSafeInteger(seed)||!Array.isArray(depths)||depths.length!==3||!depths.every((d,i)=>Number.isFinite(d)&&d>12&&d<camera.far*.7&&(!i||d>depths[i-1])))throw RangeError('macro garden requires a finite elevated camera and three far planting depths');
 const fwd=normalize(sub(camera.target,camera.eye)),right=normalize(cross(fwd,[0,1,0])),up=normalize(cross(right,fwd));
 if(Math.hypot(...right)<.8||fwd[1]>-.18||fwd[1]<-.88)throw RangeError('macro garden requires downward-oblique camera');
 const slope=Math.tan(camera.fov*Math.PI/360),rng=gen(seed),batches=pigment.map(batch),stems=batch();
 const counts=[0,0,0],plants=[];
 for(let layer=0;layer<3;layer++){
  const d=depths[layer],sx=d*slope*aspect,sy=d*slope;
  const cols=subdued?(layer===0?3:4):(layer===0?5:6),rows=subdued?3:(layer===0?3:4);
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const u=-1.24+2.48*(col+.25+.5*rng())/cols,v=-1.10+2.33*(row+.18+.64*rng())/rows;
   const depth=d+(rng()-.5)*d*.13;
   let center=add(camera.eye,add(scale(fwd,depth),add(scale(right,u*sx),scale(up,v*sy))));
   const baseY=terrainHeight(center[0],center[2],seed,groundY);
   if(center[1]<baseY+.65)continue;
   const base=[center[0]+(rng()-.5)*.8,baseY-.05,center[2]+(rng()-.5)*.8];
   // Main stem connects to the actual ground. Two branches carry broad leaves
   // at the side of the crown, not isolated floating camera-facing cards.
   const scalePlant=sy*(subdued?(.30+.35*rng()):(.32+.16*rng())),stemMid=add(scale(base,.55),scale(center,.45));
   stemMid[0]+=.4*(rng()-.5);stemMid[2]+=.5*(rng()-.5);
   append(stems,sweep([base,stemMid,center],Math.max(.025,scalePlant*.033),7));
   counts[layer]++;plants.push({center,base,layer,u,v});
   const phi0=rng()*TAU;
   const leafCount=subdued?(3+(rng()>.6?1:0)):4;
   for(let b=0;b<leafCount;b++){
    const phi=phi0+TAU*b/leafCount+(subdued?.85:.34)*(rng()-.5);
    const dir=normalize([Math.cos(phi),(subdued?-.44:-.16)+(subdued?1.18:.61)*rng(),Math.sin(phi)]),petiole=scalePlant*(.16+.2*rng());
    const join=add(center,[0,-scalePlant*.23*(b%2),0]);
    const tip=add(join,scale(dir,petiole));
    append(stems,sweep([center,join,tip].filter((p,i,a)=>!i||Math.hypot(...sub(p,a[i-1]))>1e-8),Math.max(.015,scalePlant*.017),6));
    const l=scalePlant*(subdued?(.65+1.23*rng()):(1.12+.72*rng())),w=l*(subdued?(.28+.58*rng()):(.43+.32*rng()));
    const bend=l*(.08+.07*rng()),twist=.36*(rng()-.5);
    // Palette clustered by plant, with a warmer upper-left canopy accent.
    // Colors remain subtle dark leafy pigments, not a painted photo or color
    // projection; illumination and occlusion still come from scene lights.
    const warmBias=Math.max(0,Math.min(1,(-u-.15)*.9+(v-.15)*.55));
    let palette=Math.min(pigment.length-1,Math.floor(rng()*3.2+warmBias*2.35+(layer===2?.35:0)));
    append(batches[palette],leaf(tip,dir,l,w,bend,twist,subdued?2*rng()-1:0));
   }
  }
 }
 if(!plants.length)throw RangeError('planting volume lies below soil; choose a lower groundY');
 const objects=[makeObject('macro-frustum-ground','garden-ground',terrain(seed,camera,camera.far,groundY),subdued?[.018,.034,.008]:[.018,.032,.010],.97),makeObject('macro-frustum-stems','garden-rooted-stems',mesh(stems.p,stems.i),subdued?[.017,.030,.007]:[.027,.049,.015],.96)];
 for(let i=0;i<batches.length;i++)if(batches[i].i.length)objects.push(makeObject(`macro-frustum-foliage-${i}`,'garden-closed-leaf-batch',mesh(batches[i].p,batches[i].i),colors[i],.93));
 return {objects,counts,plants};
}
