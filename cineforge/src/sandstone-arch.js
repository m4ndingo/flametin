/** Wind-cut sandstone arch built as one welded closed volume.
 *
 * The asymmetric medial curve is authored as geological proportions, rather
 * than a torus primitive. Horizontal sediment interfaces run through the
 * entire solid in world coordinates, not around the curved centerline.
 * Baseline and eroded use identical stations, topology and material.
 * Relief is displacement of actual vertices, with no imported assets.
 */
import {mesh} from './geometry.js';
import {sculptNoise3} from './multiscale-geometry.js';
const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const signed=(p,seed)=>2*sculptNoise3(p,seed)-1;
const unit=v=>{let l=Math.hypot(...v);return v.map(x=>x/l);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const rng=seed=>{let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);};
const DEFAULT_MATERIAL=Object.freeze({kind:'sedimentary-rock-grain',color:[.56,.34,.215],roughness:.86,metallic:0,grain:.72});
// x,y,z, half-thickness in sculpting plane, half-depth
// A low sloping lintel and thick left escarpment carry a narrower column.
const STATIONS=[
 [-6.65,-1.15,.25,2.48,2.20],
 [-6.40, .80,.18,2.38,1.92],
 [-6.03,2.60,.07,2.03,1.60],
 [-5.27,4.52,-.03,1.90,1.60],
 [-3.88,6.18,-.21,1.56,1.47],
 [-1.76,6.68,-.31,1.10,1.25],
 [ .55,6.55,-.36, .86,1.03],
 [2.83,6.02,-.26, .84, .93],
 [4.78,5.27,-.11, .96, .91],
 [6.24,4.20,.04, .91, .86],
 [6.76,2.68,.22, .71, .72],
 [6.85, .90,.16, .86, .82],
 [7.03,-1.15,.08,1.35,1.16],
];
// Cubic Hermite with clamped endpoint tangents. Proportions retain exact
// stations while a smoothly turning tangent gives stable cross sections.
function station(u){
 const t=clamp(u,0,1)*(STATIONS.length-1),k=Math.min(STATIONS.length-2,Math.floor(t)),f=t-k;
 const a=STATIONS[Math.max(0,k-1)],b=STATIONS[k],c=STATIONS[k+1],d=STATIONS[Math.min(STATIONS.length-1,k+2)];
 const v=[],derivative=[];
 for(let j=0;j<5;j++){
  const m0=k===0?c[j]-b[j]:(c[j]-a[j])*.5,m1=k===STATIONS.length-2?c[j]-b[j]:(d[j]-b[j])*.5;
  v.push((2*f*f*f-3*f*f+1)*b[j]+(f*f*f-2*f*f+f)*m0+(-2*f*f*f+3*f*f)*c[j]+(f*f*f-f*f)*m1);
  derivative.push((6*f*f-6*f)*b[j]+(3*f*f-4*f+1)*m0+(-6*f*f+6*f)*c[j]+(3*f*f-2*f)*m1);
 }
 const T=unit(derivative.slice(0,3)),N=unit([-T[1],T[0],0]),B=unit(cross(T,N));
 return {center:v.slice(0,3),T,N,B,rad:v[3],depth:v[4]};
}
function radialPoint(u,phi,seed){
 const {center:c,N,B,rad,depth}=station(u),cs=Math.cos(phi),sn=Math.sin(phi);
 // A low superellipse exponent gives broad cliffs, but varied cross-section
 // phase produces irregular shoulder and underside surfaces. Ends are broad
 // and buried. Left inner foot projects an eroded talus toe toward aperture.
 const power=.76+.12*Math.sin(u*11+1.6)+.05*Math.cos(u*23);
 const n0=Math.sign(cs)*Math.abs(cs)**power,b0=Math.sign(sn)*Math.abs(sn)**power;
 const toe=(1-smooth(u/.15))*Math.max(0,-cs)**1.6*.43;
 const waves=1+.09*Math.sin(3*phi+u*5.4+.3)+.052*Math.cos(5*phi-u*10.1)+.042*Math.sin(2*phi+u*17.4);
 const v=[0,1,2].map(j=>N[j]*rad*n0*(1+toe)*waves+B[j]*depth*b0*waves);
 const q=c.map((x,j)=>x+v[j]),dir=unit(v);
 // Geological mass shape retained in both variants: slow anisotropic folds
 // and notches, deliberately different in X, Y, Z and across the span.
 const macro=(.23*signed([q[0]*.37,q[1]*.45,q[2]*.42],seed+271)+.11*signed([q[0]*.78,q[1]*1.12,q[2]*.67],seed+893));
 const edgeGate=smooth(u/.032)*smooth((1-u)/.032);
 return {point:q.map((x,j)=>x+dir[j]*macro*edgeGate),dir,center:c,edgeGate};
}
function bedLayers(seed){
 const random=rng(seed+301),levels=[];let y=-.7;
 while(y<8.9){
  y+=.21+.53*random()**1.25;
  levels.push({y,half:.045+.115*random(),depth:.075+.175*random(),slope:(random()-.5)*.032,phase:random()*TAU});
 }
 return levels;
}
function pitFeatures(seed){
 const random=rng(seed+639),out=[];
 // Wind-scoured cavities group irregularly on the front and sides of the
 // buttress and sheltered underside. They are recessed actual indentations,
 // not separate discs. Keep relief conservative on the narrow column.
 for(let i=0;i<42;i++){
  const u=i<22?.055+random()*.29:i<34?.79+random()*.156:.35+random()*.4;
  const phi=i<34?(.28+random()*.49)*Math.PI:(.75+random()*.55)*Math.PI;
  const sample=radialPoint(u,phi,seed);
  const rad=(.15+random()**1.25*.48)*(i<22?1:.64);
  out.push({q:sample.point,r:[rad*(1.15+.7*random()),rad*(.74+.45*random()),rad*(.85+.5*random())],depth:rad*(.32+.34*random())});
 }
 return out;
}
function bedRelief(p,seed,layers){
 // Bedding is globally near-horizontal; a gently warped stratigraphic
 // coordinate varies by X and Z, with irregular bed thickness and slope.
 const warp=.135*signed([p[0]*.24,0,p[2]*.30],seed+513)+.030*p[0]+.024*p[2];
 let delta=0;
 for(const b of layers){
  const y=p[1]+warp+b.slope*p[0]-.06*Math.sin(p[0]*.39+b.phase),rel=(y-b.y)/b.half;
  if(Math.abs(rel)<1.02){
   const notch=Math.max(0,1-Math.abs(rel));
   const shelf=Math.exp(-(((rel-.64)/.43)**2));
   const modulation=.53+.47*sculptNoise3([p[0]*.62,b.y*.38,p[2]*.59],seed+518);
   delta+=b.depth*modulation*(-.86*notch+.46*shelf);
  }
 }
 return delta;
}
function weathering(p,seed,pits,layers){
 // Meso-scale erosion is anisotropic, causing compact broken planes and
 // short grooves instead of periodic bands around the arch.
 const a=signed([p[0]*1.42,p[1]*1.98,p[2]*1.45],seed+117),b=signed([p[0]*3.2,p[1]*3.7,p[2]*3],seed+415);
 const block=Math.sign(a)*Math.abs(a)**.72*.15+.063*b;
 let pit=0;
 for(const f of pits){
  const d=((p[0]-f.q[0])/f.r[0])**2+((p[1]-f.q[1])/f.r[1])**2+((p[2]-f.q[2])/f.r[2])**2;
  if(d<1)pit=Math.max(pit,f.depth*(1-d)**1.45);
 }
 // Discontinuous joints; avoid making an evenly spaced series of stripes.
 const warp=.24*signed([p[0]*.62,p[1]*.38,p[2]*.68],seed+920);
 const zone=sculptNoise3([p[0]*.47,p[1]*.58,p[2]*.51],seed+255);
 const jointPhase=p[0]*.71+p[2]*.46+warp;
 const fract=jointPhase-Math.floor(jointPhase);
 const crack=-.075*Math.max(0,1-Math.abs(fract-.37)/.085)*smooth((zone-.46)/.35);
 return clamp(block+bedRelief(p,seed,layers)-pit+crack,-.34,.26);
}
// Piecewise planar tetrahedral lattice: no eased interpolation, hence true
// angular patches instead of the earlier rounded meso-frequency lobes.
function facetNoise(p,seed){
 const cell=p.map(Math.floor),f=p.map((v,j)=>v-cell[j]),axis=[0,1,2].sort((a,b)=>f[b]-f[a]),w=[1-f[axis[0]],f[axis[0]]-f[axis[1]],f[axis[1]]-f[axis[2]],f[axis[2]]];
 function h(q){let a=Math.imul(q[0],374761393)^Math.imul(q[1],668265263)^Math.imul(q[2],1442695041)^Math.imul(seed,1013904223);a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/2147483647.5-1;}
 const q=cell.slice();let v=w[0]*h(q);
 for(let i=0;i<3;i++){q[axis[i]]++;v+=w[i+1]*h(q);}return v;
}
const scalar=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0);
function fracturePlanes(seed){
 const random=rng(seed+2170),planes=[];
 // Local, oblique tangent cuts expose broad, flat mineral fracture faces.
 // Orient the planes independently, grouped at the thick buttress, crown
 // edge and right pillar. These are geometric cuts, not added patches.
 for(let i=0;i<23;i++){
  const u=i<11?.055+random()*.29:i<19?.34+random()*.43:.80+random()*.14;
  const phi=(.16+.68*random())*Math.PI,q=radialPoint(u,phi,seed);
  const localAxis=unit(cross(Math.abs(q.dir[1])<.9?[0,1,0]:[1,0,0],q.dir)),other=unit(cross(q.dir,localAxis));
  const tilt=(random()-.5)*.51,tilt2=(random()-.5)*.35;
  const normal=unit(q.dir.map((x,j)=>x+tilt*localAxis[j]+tilt2*other[j]));
  const size=i<11?.55+random()*.65:.31+random()*.43;
  planes.push({position:q.point,normal,axis:localAxis,other,ru:size*(.94+.5*random()),rv:size*(.54+.8*random()),depth:.095+.21*random()});
 }
 return planes;
}
function fracturedWeathering(p,dir,seed,pits,layers,planes){
 // Break the horizontal ledges into local, uneven beds. Each bed retreats
 // on one side of an actual interface, rather than a symmetric rounded groove.
 const warp=.155*signed([p[0]*.27,0,p[2]*.32],seed+540)+.026*p[0]+.018*p[2];
 let shelves=0;
 for(let j=0;j<layers.length;j++){
  const b=layers[j],y=p[1]+warp+b.slope*p[0]-.05*Math.sin(p[0]*.45+b.phase),rel=(y-b.y);
  const width=.08+b.half*.83,blockShade=sculptNoise3([p[0]*.58,b.y*.83,p[2]*.50],seed+589+j);
  const strength=(j%3===0?1:.53)*smooth((blockShade-.25)/.53);
  if(rel>-.7&&rel<width*1.6){
    // Inclined fracture retreat beneath lip, with a much broader ledge above.
    const recess=.95*smooth((rel+.64)/.48)*(1-smooth((rel+width*.62)/(width*1.38)));
    const lip=smooth((rel+width*.12)/(width*.53))*(1-smooth((rel-width*.55)/(width*.95)));
    shelves+=b.depth*strength*(-recess+.65*lip);
  }
 }
 const coarse=facetNoise([p[0]*.82,p[1]*1.18,p[2]*.80],seed+602),fine=facetNoise([p[0]*2.63,p[1]*3.45,p[2]*2.45],seed+2817);
 const patch=.11*coarse+.036*fine;
 let cut=0;
 for(const f of planes){
   const v=p.map((x,j)=>x-f.position[j]),u=scalar(v,f.axis)/f.ru,w=scalar(v,f.other)/f.rv,scope=u*u+w*w,angle=scalar(dir,f.normal);
   if(scope>=1||angle<.47||Math.abs(scalar(v,f.normal))>.8)continue;
   const mask=1-smooth((scope-.47)/.53);
   const intrusion=Math.max(0,(scalar(v,f.normal)+f.depth)/angle);
   cut=Math.max(cut,Math.min(.34,intrusion)*mask);
 }
 let pit=0;
 for(const f of pits){
   const x=(p[0]-f.q[0])/f.r[0],y=(p[1]-f.q[1])/f.r[1],z=(p[2]-f.q[2])/f.r[2],d=x*x+y*y+z*z;
   if(d<1)pit=Math.max(pit,f.depth*(1-d)**1.12);
 }
 return clamp(patch+shelves-Math.max(cut,pit*.90),-.34,.26);
}
// The localized test starts from the successful eroded specimen instead of
// globally replacing its relief. Seeded geological patches touch only some
// beds on the buttress, crown and pillar. Outside their finite support the
// old vertex coordinates are exactly unchanged.
function localizedLedgeZones(seed,pits,layers){
 const random=rng(seed+7206),zones=[];
 // Strong asymmetric front buttress slab, slanted shoulder slabs, small
 // chipped lip patches along the crown, and recessed pillar panels.
 const layout=[
  ['panel',.163,.23,.49,.61,1.22,.96,.20],
  ['panel',.217,.27,.25,.41,.88,.92,.19],
  ['panel',.28,.327,.44,.60,.85,.66,.20],
  ['ledge',.075,.13,.43,.58,.90,.38,.16],
  ['ledge',.29,.34,.10,.26,.88,.30,.15],
  ['ledge',.42,.47,.35,.51,.91,.30,.15],
  ['ledge',.55,.61,.41,.59,.79,.27,.15],
  ['ledge',.68,.74,.34,.53,.73,.28,.14],
  ['panel',.82,.88,.43,.64,.41,.66,.14],
  ['pocket',.105,.142,.40,.48,.42,.25,.18],
  ['pocket',.114,.159,.64,.72,.38,.30,.15],
  ['pocket',.269,.307,.68,.78,.35,.24,.14],
  ['pocket',.866,.919,.49,.60,.23,.34,.13],
  ['pocket',.904,.945,.30,.45,.21,.23,.12],
 ];
 for(const [kind,u0,u1,p0,p1,rx0,ry0,depth0] of layout){
  const u=mix(u0,u1,random()),phi=Math.PI*mix(p0,p1,random()),q=radialPoint(u,phi,seed);
  const localAxis=unit(cross([0,1,0],q.dir)),other=unit(cross(q.dir,localAxis));
  // Local tangent basis given a gentle dip or fracture angle. Horizontal
  // layers remain continuous elsewhere instead of becoming pipe rings.
  const dip=(random()-.5)*(kind==='ledge'?.30:.73),cs=Math.cos(dip),sn=Math.sin(dip);
  const axis=localAxis.map((x,j)=>x*cs+other[j]*sn),vertical=other.map((x,j)=>x*cs-localAxis[j]*sn);
  const tilt=(random()-.5)*.24,tilt2=(random()-.5)*.38;
  const normal=unit(q.dir.map((x,j)=>x+tilt*axis[j]+tilt2*vertical[j]));
  const old=weathering(q.point,seed,pits,layers),anchor=q.point.map((x,j)=>x+q.dir[j]*old);
  const rx=rx0*(.92+.19*random()),ry=ry0*(.88+.20*random()),depth=depth0*(.89+.15*random());
  zones.push({kind,anchor,axis,vertical,normal,rx,ry,depth,phase:random()*TAU});
 }
 return zones;
}
function localizedLedgeWeathering(p,dir,seed,pits,layers,zones){
 const old=weathering(p,seed,pits,layers);
 const oldPoint=p.map((x,j)=>x+dir[j]*old);
 let retreat=0;
 for(const f of zones){
   const v=oldPoint.map((x,j)=>x-f.anchor[j]),along=scalar(v,f.axis)/f.rx,up=scalar(v,f.vertical)/f.ry,normalDist=scalar(v,f.normal),angle=scalar(dir,f.normal);
   // Restrict each modification to the same exposed side, never cutting
   // through the opposite face or the arch aperture into another section.
   if(angle<.55||Math.abs(normalDist)>.64||Math.abs(along)>1.12||Math.abs(up)>1.12)continue;
   if(f.kind==='panel'){
     // The central plate is clipped by a real plane. A rounded eroded
     // shoulder survives outside the angular polygon rather than moving
     // the entire surface to another generic texture profile.
     const support=Math.max(Math.abs(along),Math.abs(up),.68*Math.abs(along+.58*up),.72*Math.abs(along-.64*up));
     if(support>=1)continue;
     const envelope=1-smooth((support-.62)/.38);
     const cut=Math.max(0,(normalDist+f.depth)/angle);
     retreat=Math.max(retreat,Math.min(.31,cut)*envelope);
   }else if(f.kind==='ledge'){
     // Break the edge of a harder bed: broader recess below a sharper,
     // irregular upper lip, envelope ending discontinuously in plan view.
     const slope=.19*along+.10*Math.sin(along*4.5+f.phase);
     const t=up-slope,span=Math.abs(along);
     if(span>=1||t<-.93||t>.24)continue;
     const spanGate=1-smooth((span-.68)/.32),bottom=smooth((t+.93)/.36),lip=1-smooth((t+.13)/.37);
     const cut=f.depth*spanGate*bottom*lip;
     retreat=Math.max(retreat,cut);
   }else{
     // Isolated, irregular elongated pits with uneven polygonal rim. Existing
     // old rounded scoops elsewhere are preserved; never scatter large
     // cavities uniformly over all surfaces.
     const phi=Math.atan2(up,along),rr=Math.hypot(along,up)/(1+.12*Math.sin(3*phi+f.phase)+.10*Math.sin(5*phi-f.phase));
     if(rr>=1)continue;
     const wall=(1-smooth((rr-.28)/.72))*(.91+.09*Math.sin(2*phi+f.phase));
     retreat=Math.max(retreat,f.depth*wall);
   }
 }
 // The new branch only retreats: it cannot widen a foot, displace the
 // crown outward, or create extra projections past the prior silhouette.
 return Math.min(old,Math.max(-.38,old-retreat));
}
export function createSandstoneArch({id='arcus-arch',seed=7441,detail='eroded',material=DEFAULT_MATERIAL}={}){
 if(typeof id!=='string'||!id||!Number.isInteger(seed)||!['baseline','eroded','fractured','localized-ledges'].includes(detail)||!material)throw new TypeError('invalid sandstone arch options');
 const nu=368,nv=128,layers=bedLayers(seed),pits=pitFeatures(seed),planes=detail==='fractured'?fracturePlanes(seed):null,zones=detail==='localized-ledges'?localizedLedgeZones(seed,pits,layers):null,positions=[],indices=[];
 for(let k=0;k<=nu;k++){
  const u=k/nu;
  for(let j=0;j<nv;j++){
   const phi=TAU*j/nv,{point:p,dir,edgeGate}=radialPoint(u,phi,seed);
   const d=detail==='localized-ledges'?localizedLedgeWeathering(p,dir,seed,pits,layers,zones)*edgeGate:detail==='fractured'?fracturedWeathering(p,dir,seed,pits,layers,planes)*edgeGate:weathering(p,seed,pits,layers)*edgeGate*(detail==='eroded'?1:.14);
   positions.push(...p.map((x,j)=>x+dir[j]*d));
  }
 }
 for(let k=0;k<nu;k++)for(let j=0;j<nv;j++){
  const a=k*nv+j,b=k*nv+(j+1)%nv,c=(k+1)*nv+j,d=(k+1)*nv+(j+1)%nv;
  indices.push(a,b,c,b,d,c);
 }
 const left=positions.length/3;positions.push(...station(0).center);
 const right=positions.length/3;positions.push(...station(1).center);
 for(let j=0;j<nv;j++){
  const n=(j+1)%nv;indices.push(left,n,j,right,nu*nv+j,nu*nv+n);
 }
 return [{id:id+'-rock',groupId:id,category:'sandstone',part:'continuous-eroded-natural-arch',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,mesh:mesh(positions,indices),material}];
}
