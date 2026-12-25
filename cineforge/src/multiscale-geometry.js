/** Deterministic hierarchical geometry fields and bounded implicit meshing.
 * All coordinates and displacement amplitudes are world units; no assets. */
import {mesh} from './geometry.js';
import {vec3Add as add,vec3Sub as sub,vec3Scale as mul,vec3Normalize as norm,vec3Dot as dot,vec3Cross as cross} from './math.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const num=(x,lo,hi,name)=>{if(!Number.isFinite(x)||x<lo||x>hi)throw new RangeError('Invalid '+name);return x;};
const integer=(x,lo,hi,name)=>{num(x,lo,hi,name);if(!Number.isInteger(x))throw new RangeError('Invalid '+name);return x;};
const vector=(v,name)=>{if(v?.length!==3||!Array.from(v).every(Number.isFinite))throw new RangeError('Invalid '+name);return Array.from(v);};
const positiveVec=(v,name)=>{const a=typeof v==='number'?[v,v,v]:vector(v,name);a.forEach(x=>num(x,1e-8,1e6,name));return a;};
const rangePair=(v,name,min=0)=>{if(v?.length!==2||!Array.from(v).every(Number.isFinite)||v[0]<min||v[0]>v[1])throw new RangeError('Invalid '+name);return v;};
const fade=x=>x*x*x*(x*(x*6-15)+10);
const lerp=(a,b,t)=>a+(b-a)*t;
const had=(a,b)=>a.map((x,i)=>x*b[i]);
function hash(x,y,z,seed){
 let h=Math.imul(x,0x1f123bb5)^Math.imul(y,0x5f356495)^Math.imul(z,0x6c50b47b)^Math.imul(seed,0x45d9f3b);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
 return ((h^(h>>>16))>>>0)/4294967295;
}
/** C2 anisotropic-capable 3D value noise; normalized range [0,1]. */
export function sculptNoise3(p,seed=1){
 const x=Math.floor(p[0]),y=Math.floor(p[1]),z=Math.floor(p[2]),u=fade(p[0]-x),v=fade(p[1]-y),w=fade(p[2]-z);
 const a=lerp(hash(x,y,z,seed),hash(x+1,y,z,seed),u);
 const b=lerp(hash(x,y+1,z,seed),hash(x+1,y+1,z,seed),u);
 const c=lerp(hash(x,y,z+1,seed),hash(x+1,y,z+1,seed),u);
 const d=lerp(hash(x,y+1,z+1,seed),hash(x+1,y+1,z+1,seed),u);
 return lerp(lerp(a,b,v),lerp(c,d,v),w);
}
const signed=(p,seed)=>2*sculptNoise3(p,seed)-1;
const band=(f,footprint)=>{
 // Nyquist-aware fade: avoid geometric aliasing for features below the mesh
 // spacing. Nothing is evaluated as "microgeometry" below representable LOD.
 if(!(footprint>0))return 1;
 return 1-fade(clamp((f*footprint-.25)/.45,0,1));
};
function initOctave(spec,label,defaults){
 if(spec===false||spec===null)return null;
 const s={...defaults,...spec};return {amplitude:num(s.amplitude,0,1e4,label+' amplitude'),frequency:positiveVec(s.frequency,label+' frequency')};
}
function axes(axis){
 const a=norm(vector(axis,'feature axis'));if(Math.hypot(...a)<1e-8)throw new RangeError('Invalid feature axis');
 const b=norm(cross(Math.abs(a[1])>.9?[1,0,0]:[0,1,0],a)),c=cross(a,b);
 return [a,b,c];
}
function featureSpec(feature){
 const center=vector(feature.center,'feature center'),radii=positiveVec(feature.radii,'feature radii');
 const depth=num(feature.depth,0,1e4,'feature depth'),kind=feature.kind??'pit';
 if(!['pit','ridge','chip','crevice'].includes(kind))throw new RangeError('Invalid feature kind');
 let basis=axes(feature.axis??[1,0,0]);
 if(feature.normal){const n=norm(vector(feature.normal,'feature normal'));const a=norm(sub(basis[0],mul(n,dot(basis[0],n))));if(Math.hypot(...a)&&Math.hypot(...n))basis=[a,norm(cross(n,a)),n];}
 return {center,radii,depth,kind,basis};
}
/** Hierarchical anisotropic real displacement field.
 * Independent macro, meso and micro frequency vectors produce geometric
 * relief at different world scales. C2 spatial warp and strata are optional.
 * Explicit compact-support features produce actual recessed chips/pits,
 * projecting ridges or elongated crevices instead of polygon material tags.
 * The callable receives a requested local mesh footprint in metres (0 means
 * no LOD attenuation). It is safe to use as an isofield perturbation too.
 */
export function createMultiscaleField({
 seed=1,
 macro={amplitude:.33,frequency:[.18,.27,.12]},
 meso={amplitude:.095,frequency:[.75,1.3,.52]},
 micro={amplitude:.018,frequency:[3.5,4.2,2.7]},
 warp={amplitude:.30,frequency:[.17,.23,.14]},
 strata=false,features=[],
}={}){
 integer(seed,-2147483648,4294967295,'seed');
 const layers=[
  initOctave(macro,'macro',{amplitude:.33,frequency:[.18,.27,.12]}),
  initOctave(meso,'meso',{amplitude:.095,frequency:[.75,1.3,.52]}),
  initOctave(micro,'micro',{amplitude:.018,frequency:[3.5,4.2,2.7]}),
 ];
 const w=initOctave(warp,'warp',{amplitude:.30,frequency:[.17,.23,.14]});
 let s=null;
 if(strata){
   const f={amplitude:.18,frequency:1.2,normal:[0,1,0],warp:.33,...strata};
   const normal=norm(vector(f.normal,'strata normal'));if(!Math.hypot(...normal))throw new RangeError('Invalid strata normal');
   s={amplitude:num(f.amplitude,0,1e4,'strata amplitude'),frequency:num(f.frequency,.001,1e4,'strata frequency'),normal,warp:num(f.warp,0,1e4,'strata warp')};
 }
 if(!Array.isArray(features)||features.length>4096)throw new RangeError('Invalid feature count');
 const nodes=features.map(featureSpec);
 return (p,footprint=0)=>{
   // The base grid has already validated position coordinates.
   let q=p;
   if(w?.amplitude){
     const x=had(p,w.frequency),weight=w.amplitude*band(Math.max(...w.frequency),footprint);
     q=add(p,[signed(x,seed+101)*weight,signed(x,seed+103)*weight,signed(x,seed+107)*weight]);
   }
   let h=0;
   for(let j=0;j<layers.length;j++){
     const l=layers[j];if(!l?.amplitude)continue;
     h+=l.amplitude*band(Math.max(...l.frequency),footprint)*signed(had(q,l.frequency),seed+11*j);
   }
   if(s?.amplitude){
     const drift=s.warp*signed(had(q,[.21,.17,.13]),seed+119);
     const phase=(dot(q,s.normal)+drift)*s.frequency*Math.PI*2;
     // Asymmetric continuous bands, with non-uniform modulation in space.
     const value=(Math.sin(phase)+.19*Math.sin(2*phase+.61))/1.19;
     const modulation=.45+.55*sculptNoise3(had(q,[.31,.24,.21]),seed+127);
     h+=s.amplitude*band(s.frequency*2,footprint)*value*modulation;
   }
   for(const node of nodes){
     const d=sub(p,node.center);
     // Quick spherical bound saves projection work for distant features.
     const rmax=Math.max(...node.radii);if(dot(d,d)>=rmax*rmax)continue;
     const a=dot(d,node.basis[0])/node.radii[0],b=dot(d,node.basis[1])/node.radii[1],c=dot(d,node.basis[2])/node.radii[2];
     const r2=a*a+b*b+c*c;if(r2>=1)continue;
     const support=(1-r2)**3,weight=band(1/Math.min(...node.radii),footprint);
     if(node.kind==='ridge')h+=node.depth*support*weight;
     else if(node.kind==='chip')h+=node.depth*support*(-1+2.7*r2)*weight;
     else h-=node.depth*support*weight;
   }
   return h;
 };
}
function seeded(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
}
/** Feature centers are sampled from actual indexed surface vertices.
 * Draw axes in each anchor's tangent plane; aspect[0] is long tangent,
 * aspect[1] short tangent, aspect[2] thickness/normal extent.
 * Deterministic, unique anchor vertex selection, optional predicate. */
export function scatterSculptFeatures(base,{
 count=24,seed=1,radiusRange=[.2,.9],depthRange=[.05,.2],aspect=[1,.5,.5],kind='chip',select,
}={}){
 integer(count,0,4096,'count');integer(seed,-2147483648,4294967295,'seed');
 const rr=rangePair(radiusRange,'radiusRange',1e-8),dd=rangePair(depthRange,'depthRange',0),ratios=positiveVec(aspect,'aspect');
 if(!base?.positions||!base?.normals||base.positions.length!==base.normals.length||base.positions.length%3)throw new TypeError('Expected base mesh');
 if(select!==undefined&&typeof select!=='function')throw new TypeError('Invalid select');
 const candidates=[];
 for(let i=0;i<base.positions.length/3;i++){
   const p=Array.from(base.positions.subarray(i*3,i*3+3)),n=Array.from(base.normals.subarray(i*3,i*3+3));
   if(!select||select(p,n,i))candidates.push(i);
 }
 const rng=seeded(seed),out=[];
 for(let j=0;j<Math.min(count,candidates.length);j++){
   const k=j+Math.floor(rng()*(candidates.length-j));[candidates[j],candidates[k]]=[candidates[k],candidates[j]];
   const i=candidates[j]*3,center=Array.from(base.positions.subarray(i,i+3)),n=norm(base.normals.subarray(i,i+3));
   const u=norm(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n)),v=cross(n,u);
   const phi=rng()*Math.PI*2,axis=add(mul(u,Math.cos(phi)),mul(v,Math.sin(phi)));
   const radius=lerp(rr[0],rr[1],rng()),depth=lerp(dd[0],dd[1],rng());
   // Explicit tangent-plane feature basis: primary tangent axis, second
   // tangent and normal extent. Store feature normal so generic placement
   // has the same oriented axes in the field.
   out.push({center,radii:ratios.map(x=>x*radius),depth,kind,axis,normal:n});
 }
 return out;
}
/** Same topology, actual displaced positions and fresh geometric normals.
 * Per-vertex edge length controls frequency attenuation. Optional boundary
 * lock preserves cave mouths or adjoining mesh seams. Backtrack globally
 * if any nondegenerate face reverses relative to its original normal.
 * This is a conservative local orientation safeguard, not a proof of
 * globally intersection-free geometry for arbitrarily large displacements.
 */
export function sculptMesh(base,field,{
 mode='normal',center=[0,0,0],strength=1,maxDisplacement=.6,preserveBoundary=true,minFaceDot=.10,maxBacktracks=8,
}={}){
 if(typeof field!=='function'||!base?.positions||!base?.indices||!base?.normals||base.positions.length!==base.normals.length)throw new TypeError('Expected mesh and scalar field');
 if(mode!=='normal'&&mode!=='radial')throw new RangeError('Invalid displacement mode');
 if(mode==='radial'&&typeof center!=='function')vector(center,'radial center');
 num(strength,0,100,'strength');num(maxDisplacement,0,1e5,'maxDisplacement');num(minFaceDot,0,1,'minFaceDot');integer(maxBacktracks,0,20,'maxBacktracks');
 const p=base.positions,idx=base.indices,vcount=p.length/3;
 const footprint=new Float64Array(vcount),counts=new Uint32Array(vcount),boundary=new Uint8Array(vcount);
 const edges=new Map();
 for(let j=0;j<idx.length;j+=3)for(let k=0;k<3;k++){
   const a=idx[j+k],b=idx[j+(k+1)%3],lo=Math.min(a,b),hi=Math.max(a,b),key=lo*vcount+hi;
   const existing=edges.get(key);
   if(existing){existing.count++;continue;}
   const l=Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2]);
   footprint[a]+=l;footprint[b]+=l;counts[a]++;counts[b]++;
   edges.set(key,{a,b,count:1});
 }
 if(preserveBoundary)for(const e of edges.values())if(e.count===1){boundary[e.a]=1;boundary[e.b]=1;}
 const offsets=new Float64Array(p.length),heights=new Float64Array(vcount);
 let requestedMoved=0;
 for(let i=0;i<vcount;i++){
   if(boundary[i])continue;
   const q=Array.from(p.subarray(i*3,i*3+3));
   const raw=field(q,counts[i]?footprint[i]/counts[i]:0);
   if(!Number.isFinite(raw))throw new RangeError('Non-finite displacement at vertex '+i);
   const h=clamp(raw*strength,-maxDisplacement,maxDisplacement);
   const dir=mode==='normal'?norm(base.normals.subarray(i*3,i*3+3)):norm(sub(q,typeof center==='function'?vector(center(q,i),'radial center'):center));
   const d=mul(dir,h);
   offsets.set(d,i*3);heights[i]=Math.hypot(...d);if(heights[i]>1e-9)requestedMoved++;
 }
 function faceNormal(pos,j){
   const a=idx[j]*3,b=idx[j+1]*3,c=idx[j+2]*3;
   return cross([pos[b]-pos[a],pos[b+1]-pos[a+1],pos[b+2]-pos[a+2]],[pos[c]-pos[a],pos[c+1]-pos[a+1],pos[c+2]-pos[a+2]]);
 }
 const originalNormals=Array.from({length:idx.length/3},(_,j)=>norm(faceNormal(p,j*3)));
 let scale=1,backtracks=0,positions;
 while(true){
   positions=Float32Array.from(p,(x,i)=>x+offsets[i]*scale);
   let failed=0;
   for(let j=0;j<idx.length;j+=3){
     const old=originalNormals[j/3];if(!Math.hypot(...old))continue;
     const n=norm(faceNormal(positions,j));
     if(dot(old,n)<minFaceDot){failed++;break;}
   }
   if(!failed)break;
   if(backtracks++>=maxBacktracks)throw new Error('Displacement cannot preserve face orientation within backtrack budget');
   scale*=.5;
 }
 const result=mesh(positions,idx);
 let sum=0,peak=0;for(const h of heights){sum+=(h*scale)**2;peak=Math.max(peak,h*scale);}
 return {mesh:result,stats:{triangles:idx.length/3,vertices:vcount,movedVertices:requestedMoved,lockedBoundaryVertices:boundary.reduce((a,b)=>a+b,0),
   effectiveScale:scale,backtracks,rmsDisplacement:Math.sqrt(sum/Math.max(1,vcount)),maxDisplacement:peak}};
}

/** A field gradient near a sharp CSG seam can disagree with one of
 * the adjacent discrete tetra faces. Project only affected vertex normals
 * into their incident-facing cone. Mesh positions/indices stay welded.
 * In an exceptional cone with no common hemisphere, retain the candidate
 * with the least angular disagreement instead of splitting topology.
 */
function constrainImplicitNormals(p,indices,normals){
 const count=p.length/3,marked=new Uint8Array(count);
 for(let j=0;j<indices.length;j+=3){
   const a=indices[j],b=indices[j+1],c=indices[j+2];
   const f=norm(cross(sub(p.subarray(b*3,b*3+3),p.subarray(a*3,a*3+3)),sub(p.subarray(c*3,c*3+3),p.subarray(a*3,a*3+3))));
   if(!Math.hypot(...f))continue;
   for(const id of [a,b,c])if(dot(f,normals.slice(id*3,id*3+3))<.015)marked[id]=1;
 }
 const cones=new Map();
 for(let j=0;j<indices.length;j+=3){
   const a=indices[j],b=indices[j+1],c=indices[j+2];if(!marked[a]&&!marked[b]&&!marked[c])continue;
   const f=norm(cross(sub(p.subarray(b*3,b*3+3),p.subarray(a*3,a*3+3)),sub(p.subarray(c*3,c*3+3),p.subarray(a*3,a*3+3))));
   if(!Math.hypot(...f))continue;
   for(const id of [a,b,c])if(marked[id]){
     if(!cones.has(id))cones.set(id,[]);
     cones.get(id).push(f);
   }
 }
 for(const [id,cone] of cones){
   let candidate=norm(normals.slice(id*3,id*3+3)),best=candidate;
   const score=v=>Math.min(...cone.map(f=>dot(f,v)));
   let bestScore=score(best);
   // Successive projections onto n·x≥0.025; normalize only after each
   // pass so the homogeneous feasible hemisphere is preserved.
   for(let pass=0;pass<72&&bestScore<.006;pass++){
     for(const f of cone){const gap=.025-dot(f,candidate);if(gap>0)candidate=add(candidate,mul(f,gap));}
     candidate=norm(candidate);
     const value=score(candidate);
     if(value>bestScore){bestScore=value;best=candidate;}
   }
   normals.splice(id*3,3,...best);
 }
}
/** Bounded marching-tetrahedra mesh for a scalar signed field.
 * Negative values are inside, positive outside. Each cube is split by a
 * fixed body diagonal into six tetrahedra; all neighboring cells share
 * face-diagonal orientation and edge vertices. Each grid point is sampled
 * once. Linear edge interpolation yields deterministic true geometry.
 * By default every boundary grid sample must be outside. Near-isovalue lattice ties are classified consistently outside with a
 * tiny scalar bias, keeping triangulation robust after float32 packing. A supplied
 * gradient (or symmetric derivative) gives outward normals. Complexity is
 * explicitly limited by grid cells and emitted triangles; no silent cap.
 */
export function implicitSurface(field,{
 min=[-1,-1,-1],max=[1,1,1],resolution=[32,32,32],iso=0,
 maxTriangles=250_000,maxCells=1_000_000,requireClosed=true,gradient,
}={}){
 if(typeof field!=='function'||gradient!==undefined&&typeof gradient!=='function')throw new TypeError('Expected scalar field and optional gradient');
 const lo=vector(min,'min bounds'),hi=vector(max,'max bounds');
 if(lo.some((x,i)=>!(hi[i]>x)))throw new RangeError('Implicit bounds must increase');
 const r=typeof resolution==='number'?[resolution,resolution,resolution]:vector(resolution,'resolution');
 r.forEach(x=>integer(x,2,512,'resolution'));
 num(iso,-1e20,1e20,'iso');integer(maxTriangles,1,2_000_000,'maxTriangles');integer(maxCells,1,4_000_000,'maxCells');
 const [nx,ny,nz]=r,nCells=nx*ny*nz;
 if(nCells>maxCells)throw new RangeError('Implicit cell budget exceeded');
 const [sx,sy,sz]=r.map((v,i)=>(hi[i]-lo[i])/v),dims=[nx+1,ny+1,nz+1],plane=dims[0]*dims[1],pointCount=plane*dims[2];
 const vals=new Float64Array(pointCount);let fieldRange=0;
 const index=(x,y,z)=>x+dims[0]*y+plane*z;
 const coord=id=>{
   const z=Math.floor(id/plane),q=id-z*plane,y=Math.floor(q/dims[0]),x=q-y*dims[0];
   return [lo[0]+x*sx,lo[1]+y*sy,lo[2]+z*sz];
 };
 const value=p=>{const f=field(p);if(!Number.isFinite(f))throw new RangeError('Non-finite implicit field');return f-iso;};
 for(let z=0;z<=nz;z++)for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
   const k=index(x,y,z),v=value([lo[0]+x*sx,lo[1]+y*sy,lo[2]+z*sz]);
   if(requireClosed&&(x===0||x===nx||y===0||y===ny||z===0||z===nz)&&v<=0)throw new RangeError('Implicit surface touches or crosses bounds');
   vals[k]=v;fieldRange=Math.max(fieldRange,Math.abs(v));
 }
 // A tie exactly at a lattice node makes several interpolated corners
 // collapse together; even near-zero (round-off) values may collapse when
 // Float32 packed. Use a single deterministic positive tie bias at sampled
 // nodes. A 1e-4 relative scalar threshold is negligible versus grid error.
 const tie=Math.max(Number.MIN_VALUE,fieldRange*1e-4);
 for(let i=0;i<vals.length;i++)if(Math.abs(vals[i])<tie)vals[i]=tie;
 const p=[],n=[],idx=[],lookup=new Map(),faceSet=new Set();
 const eps=Math.min(sx,sy,sz)*.16;
 const normalAt=q=>{
   let g;
   if(gradient)g=vector(gradient(q),'implicit gradient');
   else{
     g=[];
     for(let k=0;k<3;k++){
       const a=[...q],b=[...q];a[k]+=eps;b[k]-=eps;g.push((value(a)-value(b))/(2*eps));
     }
   }
   return norm(g);
 };
 const makeVertex=q=>{
   const id=p.length/3;p.push(...q);n.push(...normalAt(q));return id;
 };
 function crossing(a,b){
   const va=vals[a],vb=vals[b];
   const key=Math.min(a,b)*pointCount+Math.max(a,b);
   if(lookup.has(key))return lookup.get(key);
   const t=clamp(va/(va-vb),0,1),x=coord(a),y=coord(b),id=makeVertex(x.map((v,k)=>lerp(v,y[k],t)));
   lookup.set(key,id);return id;
 }
 const vertex=id=>p.slice(id*3,id*3+3),normal=id=>n.slice(id*3,id*3+3);
 function triangle(a,b,c,dir){
   if(a===b||b===c||a===c)return;
   const face=cross(sub(vertex(b),vertex(a)),sub(vertex(c),vertex(a)));
   if(Math.hypot(...face)<1e-12*Math.min(sx,sy,sz)**2)return;
   const key=[a,b,c].sort((x,y)=>x-y).join(',');
   if(faceSet.has(key))return;
   // Inside→outside tetra direction establishes topology orientation.
   // A curved-field gradient is used to break numerical ambiguity only.
   const signedDir=dot(face,dir);
   if(signedDir<0||(Math.abs(signedDir)<1e-16&&dot(face,add(add(normal(a),normal(b)),normal(c)))<0))[b,c]=[c,b];
   if(idx.length/3>=maxTriangles)throw new RangeError('Implicit triangle budget exceeded');
   idx.push(a,b,c);faceSet.add(key);
 }
 function tetra(ids){
   const inside=[],outside=[];
   for(const a of ids)(vals[a]<0?inside:outside).push(a);
   if(!inside.length||!outside.length)return;
   const avg=list=>mul(list.reduce((sum,id)=>add(sum,coord(id)),[0,0,0]),1/list.length);
   const dir=sub(avg(outside),avg(inside));
   if(inside.length===1){const a=inside[0];triangle(...outside.map(b=>crossing(a,b)),dir);}
   else if(outside.length===1){const a=outside[0];triangle(...inside.map(b=>crossing(a,b)),dir);}
   else{
     const [a,b]=inside,[c,d]=outside;
     const ac=crossing(a,c),ad=crossing(a,d),bd=crossing(b,d),bc=crossing(b,c);
     // Choose the shorter quad diagonal without changing neighboring
     // tetra boundary edges. Ties use fixed deterministic ordering.
     const e=sub(vertex(ac),vertex(bd)),f=sub(vertex(ad),vertex(bc));
     if(dot(e,e)<=dot(f,f)){triangle(ac,ad,bd,dir);triangle(ac,bd,bc,dir);}
     else{triangle(ac,ad,bc,dir);triangle(ad,bd,bc,dir);}
   }
 }
 // Corner numbering by x + 2y + 4z. Six tets share body diagonal 0→7.
 const tets=[[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]];
 for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
   const a=index(x,y,z),ids=[a,a+1,a+dims[0],a+dims[0]+1,a+plane,a+plane+1,a+plane+dims[0],a+plane+dims[0]+1];
   const sign=vals[a]<0;if(ids.every(k=>(vals[k]<0)===sign))continue;
   for(const t of tets)tetra(t.map(k=>ids[k]));
 }
 if(!idx.length)throw new Error('Implicit field has no surface at requested resolution');
 // Filter vertices unused due to exact-isovalue degeneracies. Preserve
 // indexed topology; zero gradients use area-weighted geometric normals.
 const remap=new Int32Array(p.length/3).fill(-1),positions=[],normals=[],indices=[];
 for(const a of idx){
   if(remap[a]<0){remap[a]=positions.length/3;positions.push(...vertex(a));normals.push(...normal(a));}
   indices.push(remap[a]);
 }
 const packed=Float32Array.from(positions);
 if(requireClosed){
   const edges=new Map(),vertices=packed.length/3;
   for(let j=0;j<indices.length;j+=3){
     const a=indices[j],b=indices[j+1],c=indices[j+2];
     const x=packed.subarray(a*3,a*3+3),y=packed.subarray(b*3,b*3+3),z=packed.subarray(c*3,c*3+3);
     if(Math.hypot(...cross(sub(y,x),sub(z,x)))<1e-14*Math.min(sx,sy,sz)**2)throw new Error('Implicit surface collapsed after Float32 packing; adjust bounds/resolution');
     for(const [u,v] of [[a,b],[b,c],[c,a]]){
       const key=Math.min(u,v)*vertices+Math.max(u,v);
       // Encode edge count in high bits and signed orientation in the low
       // count difference using a small two-counter record.
       const e=edges.get(key)??[0,0];e[0]++;e[1]+=u<v?1:-1;edges.set(key,e);
     }
   }
   for(const e of edges.values())if(e[0]!==2||e[1]!==0)throw new Error('Implicit surface is not a closed oriented manifold at this resolution');
 }
 const computed=mesh(packed,indices);
 for(let i=0;i<normals.length;i+=3)if(Math.hypot(...normals.slice(i,i+3))<1e-10)normals.splice(i,3,...computed.normals.subarray(i,i+3));
 constrainImplicitNormals(packed,indices,normals);
 return mesh(packed,indices,normals);
}
