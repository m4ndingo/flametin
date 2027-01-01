/** Experimental bounded modeling kit: real planar convex chamfers.
 *
 * Width/radius is the *face setback* perpendicular to each original edge,
 * not a circular rounding radius. Only one segment and all true edges.
 * Input must be a closed, consistently outward oriented, convex triangle
 * mesh whose true vertices are trihedral (three planar faces). Flat normals
 * are deliberate. Positional weld is internal and never mutates input.
 * The output duplicates face vertices for hard normals but positions at
 * joints are byte-identical after a final weld.
 */
import {mesh,box} from './geometry.js';
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=a=>Math.hypot(...a), unit=a=>{const l=len(a);if(!(l>1e-14))throw Error('Degenerate modeling direction');return mul(a,1/l);};
const key=(a,b)=>a<b?a+','+b:b+','+a;
const inputTol=2e-6, faceTol=5e-6, clipTol=2e-10, weldTol=2e-8;
const fail=msg=>{throw new RangeError('Convex chamfer: '+msg);};
function intersect3(a,b,c){
 const d=dot(a.n,cross(b.n,c.n));
 if(!Number.isFinite(d)||Math.abs(d)<1e-8)fail('ill-conditioned trihedral vertex');
 return mul(add(add(mul(cross(b.n,c.n),a.d),mul(cross(c.n,a.n),b.d)),mul(cross(a.n,b.n),c.d)),1/d);
}
function planeDistance(p,f){return dot(p,f.n)-f.d;}
function addUnique(list,p,tol){
 let id=list.findIndex(q=>len(sub(q,p))<=tol);
 if(id<0){id=list.length;list.push(p);}
 return id;
}
function makeTopology(vertices,triangles){
 const edges=new Map();let volume=0;
 for(let f=0;f<triangles.length;f++){
  const t=triangles[f];
  if(new Set(t).size!==3)fail('triangle degenerates after positional weld');
  const [a,b,c]=t.map(i=>vertices[i]),n=cross(sub(b,a),sub(c,a));
  if(len(n)<=1e-12)fail('degenerate triangle');
  volume+=dot(a,cross(b,c))/6;
  for(let i=0;i<3;i++){const u=t[i],v=t[(i+1)%3],k=key(u,v),arr=edges.get(k)??[];arr.push({u,v,t:f});edges.set(k,arr);}
 }
 if(!(volume>1e-12))fail('requires positive oriented volume (outward winding)');
 for(const e of edges.values())if(e.length!==2||e[0].u!==e[1].v||e[0].v!==e[1].u)fail('open/nonmanifold or inconsistent winding');
 if(vertices.length-edges.size+triangles.length!==2)fail('mesh is not a single closed convex genus-zero shell');
 return {edges,volume};
}
function inputPolyhedron(m){
 if(!m||!m.positions||!m.indices||m.positions.length%3||m.indices.length%3||
    !m.positions.length||!m.indices.length||m.positions.length/3>4096||m.indices.length/3>2048)fail('invalid or oversized mesh (4096 vertices / 2048 triangles maximum)');
 if(!m.normals||m.normals.length!==m.positions.length||!Array.from(m.normals).every(Number.isFinite))fail('input normals must be finite Mesh data');
 if(m.surfacePhase!=null||m.growth!=null)fail('surfacePhase/growth cannot be preserved by this operator');
 const p=m.positions,I=m.indices,count=p.length/3;
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<p.length;i++){
  if(!Number.isFinite(p[i]))fail('nonfinite position');
  const j=i%3;lo[j]=Math.min(lo[j],p[i]);hi[j]=Math.max(hi[j],p[i]);
 }
 const extent=sub(hi,lo),scale=Math.max(...extent),center=mul(add(lo,hi),.5);
 if(!(scale>0)||Math.min(...extent)<scale*1e-6)fail('flat or ill-scaled input');
 // Extremely translated Float32 faces may quantize the expected millimetres;
 // solved vertices are checked again after output conversion.
 const referenced=new Set(),v=[],map=[];
 for(let i=0;i<count;i++)map.push(addUnique(v,mul(sub([p[i*3],p[i*3+1],p[i*3+2]],center),1/scale),inputTol));
 const triangles=[];
 for(let i=0;i<I.length;i+=3){
  const tri=[];
  for(let j=0;j<3;j++){const x=I[i+j];if(!Number.isInteger(x)||x<0||x>=count)fail('invalid triangle index');referenced.add(map[x]);tri.push(map[x]);}
  triangles.push(tri);
 }
 if(referenced.size!==v.length)fail('unreferenced vertex');
 const topo=makeTopology(v,triangles);
 // Group triangle supporting planes, not index edges: coplanar diagonals
 // never produce a chamfer plane.
 const faces=[],triFace=[];
 for(const T of triangles){
  const [a,b,c]=T.map(i=>v[i]),n=unit(cross(sub(b,a),sub(c,a))),d=dot(n,a);
  let f=faces.findIndex(q=>dot(n,q.n)>1-5e-9&&Math.abs(d-q.d)<faceTol);
  if(f<0){f=faces.length;faces.push({n,d,role:'base',id:'face-'+f});}
  triFace.push(f);
 }
 if(faces.length<4||faces.length>32)fail('requires 4–32 planar supporting faces');
 for(const f of faces)for(const p of v)if(planeDistance(p,f)>faceTol)fail('concave or nonplanar supporting faces');
 // True face-pair edge may contain collinear tessellation points. A chain
 // of segments is reduced to its two extrema; disjoint/branching chains
 // are forbidden.
 const chains=new Map();
 for(const [_,e] of topo.edges){
  const a=triFace[e[0].t],b=triFace[e[1].t];if(a===b)continue;
  const k=key(a,b),chain=chains.get(k)??{faces:[Math.min(a,b),Math.max(a,b)],segments:[]};
  chain.segments.push([e[0].u,e[0].v]);chains.set(k,chain);
 }
 const edges=[],incidence=new Map(),faceEdges=faces.map(()=>[]);
 for(const c of chains.values()){
  const degrees=new Map(),adj=new Map();
  for(const [a,b] of c.segments){
   for(const [u,w] of [[a,b],[b,a]]){degrees.set(u,(degrees.get(u)??0)+1);const list=adj.get(u)??[];list.push(w);adj.set(u,list);}
  }
  const ends=Array.from(degrees).filter(([_,d])=>d===1).map(([id])=>id);
  if(ends.length!==2||[...degrees.values()].some(d=>d!==1&&d!==2))fail('face-pair edge not a single chain');
  const found=new Set(),stack=[ends[0]];
  while(stack.length){let x=stack.pop();if(found.has(x))continue;found.add(x);stack.push(...adj.get(x));}
  if(found.size!==degrees.size)fail('disconnected edge chain');
  const [f0,f1]=c.faces,n0=faces[f0].n,n1=faces[f1].n;
  const sine=len(cross(n0,n1)),cosine=dot(n0,n1);
  if(sine<1e-4||Math.abs(cosine)>1-1e-8)fail('dihedral angle too small or ill-conditioned');
  const dir=unit(sub(v[ends[1]],v[ends[0]]));
  for(const u of degrees.keys())if(len(cross(dir,sub(v[u],v[ends[0]])))>faceTol)fail('noncollinear edge chain');
  const edge={faces:c.faces,ends,sine};
  edges.push(edge);faceEdges[f0].push(edge);faceEdges[f1].push(edge);
  for(const u of ends){
   let s=incidence.get(u);if(!s){s=new Set();incidence.set(u,s);}s.add(f0);s.add(f1);
  }
 }
 // Validate every supporting face is one connected edge loop.
 for(const e of faceEdges){
  const adj=new Map();
  for(const {ends:[u,v]} of e)for(const [a,b] of [[u,v],[v,u]]){let list=adj.get(a)??[];list.push(b);adj.set(a,list);}
  if(adj.size<3||[...adj.values()].some(x=>x.length!==2))fail('non-simple supporting face loop');
  const seen=new Set(),q=[adj.keys().next().value];while(q.length){const u=q.pop();if(seen.has(u))continue;seen.add(u);q.push(...adj.get(u));}
  if(seen.size!==adj.size)fail('disconnected/coplanar face boundaries');
 }
 if(incidence.size-edges.length+faces.length!==2)fail('invalid simplified convex topology');
 const vertices=[];
 for(const [id,fs] of incidence){
  if(fs.size!==3)fail('only trihedral (three-face) vertices are supported');
  const adjacent=[...fs].sort((a,b)=>a-b),p=intersect3(...adjacent.map(i=>faces[i]));
  if(len(sub(p,v[id]))>2e-5||faces.some(f=>planeDistance(p,f)>faceTol))fail('ill-conditioned or nonplanar input vertex');
  vertices.push({id,p,faces:adjacent});
 }
 if(edges.length!==vertices.length*1.5)fail('unsupported vertex valence');
 return {faces,edges,vertices,scale,center,extent,volume:topo.volume};
}
function basis(n){const u=unit(cross(Math.abs(n[1])<.9?[0,1,0]:[1,0,0],n));return [u,cross(n,u)];}
function simplify(poly){
 if(poly.length<3)return poly;
 let clean=[];for(const p of poly)if(!clean.length||Math.hypot(p[0]-clean.at(-1)[0],p[1]-clean.at(-1)[1])>1e-9)clean.push(p);
 if(clean.length>1&&Math.hypot(clean[0][0]-clean.at(-1)[0],clean[0][1]-clean.at(-1)[1])<=1e-9)clean.pop();
 for(let pass=0;pass<clean.length+2&&clean.length>3;pass++){
  let removed=false;
  for(let i=0;i<clean.length;i++){
   const a=clean[(i+clean.length-1)%clean.length],b=clean[i],c=clean[(i+1)%clean.length];
   const u=[b[0]-a[0],b[1]-a[1]],v=[c[0]-b[0],c[1]-b[1]],den=Math.hypot(...u)*Math.hypot(...v);
   if(den<1e-17||Math.abs(u[0]*v[1]-u[1]*v[0])<den*2e-7&&u[0]*v[0]+u[1]*v[1]>=0){clean.splice(i,1);removed=true;break;}
  }
  if(!removed)break;
 }
 return clean;
}
/** Reconstruct each plane intersection polygon in its own 2D coordinates.
 * Because all cuts remove material from the original bounded normalized
 * convex object [-.5,.5]^3, a seed square ±2 contains every final face.
 * All planes must survive as finite facets for the chosen width. */
function polygonOf(face,planes){
 const [u,v]=basis(face.n),o=mul(face.n,face.d);let poly=[[-2,-2],[2,-2],[2,2],[-2,2]];
 for(const other of planes){
  if(other===face)continue;
  const a=dot(other.n,u),b=dot(other.n,v),d=other.d-dot(other.n,o),next=[];
  if(Math.abs(a)+Math.abs(b)<1e-13){if(d<-clipTol)return [];continue;}
  for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],s=a*p[0]+b*p[1]-d,t=a*q[0]+b*q[1]-d;
   const pin=s<=clipTol,qin=t<=clipTol;
   if(pin)next.push(p);
   if(pin!==qin){
    const frac=Math.max(0,Math.min(1,s/(s-t)));
    const x=p[0]+frac*(q[0]-p[0]),y=p[1]+frac*(q[1]-p[1]);
    // Snap to the intersection line in the face coordinates.
    const delta=(a*x+b*y-d)/(a*a+b*b);next.push([x-a*delta,y-b*delta]);
   }
  }
  poly=next;if(poly.length<3)return [];
 }
 poly=simplify(poly);
 if(poly.length<3)return [];
 let area=0;for(let i=0;i<poly.length;i++){const [x,y]=poly[i],[a,b]=poly[(i+1)%poly.length];area+=x*b-y*a;}
 if(area<=2e-12)return [];
 return poly.map(([x,y])=>add(o,add(mul(u,x),mul(v,y))));
}
function widthOption(opts={}){
 const width=opts.radius??opts.width??0;
 if(opts.radius!==undefined&&opts.width!==undefined&&opts.width!==opts.radius)fail('radius and width aliases disagree');
 if(!Number.isFinite(width)||width<0)fail('radius/setback must be finite and nonnegative');
 if((opts.segments??1)!==1||(opts.angleThreshold??0)!==0)fail('only one planar segment and all true edges supported; rounded/selective bevel not implemented');
 return width;
}
export function bevelMeshAudit(input,opts={}){
 const width=widthOption(opts);
 if(width===0)return {mesh:input,stats:{neutral:true,width:0}};
 const p=inputPolyhedron(input),r=width/p.scale;
 if(r<1e-5||r>=.5||2*width>=Math.min(...p.extent))fail('setback too small to represent or exceeds half shortest extent');
 const planes=[...p.faces],edgePlane=new Map();
 for(let i=0;i<p.edges.length;i++){
  const e=p.edges[i],a=p.faces[e.faces[0]],b=p.faces[e.faces[1]],sum=add(a.n,b.n),l=len(sum);
  // On face a, moving r perpendicular to the shared edge changes n_b·x
  // by r*sin(theta). The bisector plane therefore has equal setback r
  // on both supporting faces for any admissible dihedral angle.
  const cut={n:mul(sum,1/l),d:(a.d+b.d-r*e.sine)/l,role:'edge',id:'edge-'+i};
  edgePlane.set(key(...e.faces),cut);planes.push(cut);
 }
 const corners=[];
 for(let i=0;i<p.vertices.length;i++){
  const v=p.vertices[i],fs=v.faces;
  const triangle=fs.map(fidx=>{
   const rest=fs.filter(j=>j!==fidx);
   return intersect3(p.faces[fidx],edgePlane.get(key(fidx,rest[0])),edgePlane.get(key(fidx,rest[1])));
  });
  let n=unit(cross(sub(triangle[1],triangle[0]),sub(triangle[2],triangle[0]))),d=dot(n,triangle[0]);
  if(dot(n,v.p)<d){n=mul(n,-1);d=-d;}
  if(dot(n,v.p)-d<=clipTol)fail('corner cap has collapsed');
  const cut={n,d,role:'corner',id:'corner-'+i};corners.push({cut,triangle});planes.push(cut);
 }
 // Any cap vertex intruding on another cut or supporting face means the
 // chosen setback has collided with another edge/corner. Reject; do not
 // silently remove a face, shrink width, or leave holes.
 for(const {triangle} of corners)for(const q of triangle)for(const f of planes)
   if(planeDistance(q,f)>2e-7)fail('setback collapses or intersects an adjacent face/corner; choose smaller width');
 const welded=[],facePolys=[];
 for(const f of planes){
  const poly=polygonOf(f,planes);if(poly.length<3)fail('setback removes required '+f.role+' facet');
  const ids=poly.map(q=>addUnique(welded,q,weldTol));
  if(new Set(ids).size!==ids.length)fail('facet degenerates at output weld');
  facePolys.push({f,ids});
 }
 const topoTriangles=[];for(const {ids} of facePolys)for(let k=1;k+1<ids.length;k++)topoTriangles.push([ids[0],ids[k],ids[k+1]]);
 const t=makeTopology(welded,topoTriangles);
 if(!(t.volume<p.volume))fail('chamfer must remove positive volume');
 for(const x of welded)for(const f of planes)if(planeDistance(x,f)>2e-7)fail('output escaped a convex clipping plane');
 // Convert each canonical vertex once to final Float32. Keep normals flat
 // through per-face duplicates, while joints are exact positional weld.
 const world=welded.map(q=>add(mul(q,p.scale),p.center).map(Math.fround));
 const exactKeys=new Set(world.map(q=>q.join(',')));
 if(exactKeys.size!==world.length)fail('output Float32 quantization merged distinct vertices');
 const normalizedWorld=world.map(q=>mul(sub(q,p.center),1/p.scale));
 const tf=makeTopology(normalizedWorld,topoTriangles);
 const pos=[],indices=[],normals=[];let minArea=Infinity;
 for(const {f,ids} of facePolys){
  const start=pos.length/3;
  for(const id of ids){pos.push(...world[id]);normals.push(...f.n);}
  for(let k=1;k+1<ids.length;k++){
   const a=normalizedWorld[ids[0]],b=normalizedWorld[ids[k]],c=normalizedWorld[ids[k+1]],cn=cross(sub(b,a),sub(c,a));
   const ar=len(cn)/2;if(!(ar>1e-12)||dot(unit(cn),f.n)<1-2e-5)fail('Float32 output face normal/winding unreliable; change scale or width');
   minArea=Math.min(minArea,ar*p.scale*p.scale);indices.push(start,start+k,start+k+1);
  }
 }
 const result=mesh(pos,indices,normals);
 const stats={neutral:false,width,semantics:'planar face setback (not circular radius)',inputFaces:p.faces.length,inputEdges:p.edges.length,inputVertices:p.vertices.length,
   outputFaces:planes.length,baseFaces:p.faces.length,edgeFaces:p.edges.length,cornerFaces:corners.length,
   weldedVertices:world.length,weldedEdges:tf.edges.size,triangles:topoTriangles.length,euler:world.length-tf.edges.size+topoTriangles.length,
   inputVolume:p.volume*p.scale**3,outputVolume:tf.volume*p.scale**3,minTriangleArea:minArea,
   scale:p.scale,facePlanes:planes.map(f=>({role:f.role,id:f.id,normal:f.n.slice(),offset:f.d*p.scale+dot(f.n,p.center)}))};
 return {mesh:result,stats};
}
export function bevelMesh(input,opts={}){return bevelMeshAudit(input,opts).mesh;}
/** Strict convex CCW XY profile, extruded along local Z, centered at ±depth/2.
 * Profiles with concavity, self-intersection, repeated or collinear vertices
 * are rejected. Optional planar chamfer on every actual edge of the prism. */
export function extrudeProfile(contour,depth,opts={}){
 if(!Array.isArray(contour)||contour.length<3||contour.length>28||!Number.isFinite(depth)||depth<=0||
    contour.some(p=>!p||p.length!==2||!Array.from(p).every(Number.isFinite)))fail('profile needs 3–28 finite CCW points and positive depth');
 const points=contour.map(p=>Array.from(p)),lo=[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1]))],
 hi=[Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))],scale=Math.max(hi[0]-lo[0],hi[1]-lo[1]);
 if(!(scale>0))fail('degenerate profile');
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1];
  if(Math.hypot(dx,dy)<scale*1e-6)fail('duplicate or too-short profile edge');
  for(let j=0;j<points.length;j++){
   if(j===i||j===(i+1)%points.length)continue;
   const q=points[j];
   if(dx*(q[1]-a[1])-dy*(q[0]-a[0])<=scale*scale*1e-8)fail('profile must be strictly convex CCW, no collinear points, holes or self-intersections');
  }
 }
 const pos=[],ind=[],nor=[],half=depth/2;
 function face(ps,n){let start=pos.length/3;for(const p of ps){pos.push(...p);nor.push(...n);}for(let k=1;k+1<ps.length;k++)ind.push(start,start+k,start+k+1);}
 face(points.map(([x,y])=>[x,y,half]),[0,0,1]);
 face(points.slice().reverse().map(([x,y])=>[x,y,-half]),[0,0,-1]);
 for(let i=0;i<points.length;i++){
  const [x,y]=points[i],[X,Y]=points[(i+1)%points.length];const n=unit([Y-y,x-X,0]);
  face([[x,y,-half],[X,Y,-half],[X,Y,half],[x,y,half]],n);
 }
 return bevelMesh(mesh(pos,ind,nor),opts);
}
/** Open slatted panel assembly in XY, separate convex bars, true air gaps.
 * Positive jointGap avoids overlapping or coincident coplanar rail ends.
 * This is not a monolithic Boolean-perforated plate. */
/** Build one panel with local, per-invocation templates. Each returned part
 * owns distinct mesh buffers; caching is construction-only, not GPU
 * instancing or a shared mutable mesh. Horizontal is a rigid +90-degree
 * rotation of a vertical panel with swapped outer dimensions. */
export function grillePanelAudit({width=1,height=.55,depth=.04,slats=5,frameWidth=.045,slatWidth=.022,jointGap=.001,radius=.002,orientation='vertical'}={}){
 if(orientation!=='vertical'&&orientation!=='horizontal')fail('panel orientation must be vertical or horizontal');
 const horizontal=orientation==='horizontal';
 for(const [name,v] of Object.entries({width,height,depth,frameWidth,slatWidth,jointGap}))if(!Number.isFinite(v)||v<=0)fail('panel '+name+' must be positive');
 if(horizontal)[width,height]=[height,width];
 if(!Number.isInteger(slats)||slats<1||slats>64)fail('panel slats must be integer 1–64');
 if(!Number.isFinite(radius)||radius<0)fail('panel radius must be nonnegative');
 const inW=width-2*frameWidth,inH=height-2*frameWidth,railW=inW-2*jointGap,slatH=inH-2*jointGap;
 const spacing=(inW-slats*slatWidth)/(slats+1);
 if(railW<=0||slatH<=0||spacing<=2*jointGap)fail('panel dimensions leave no positive, separated opening');
 const parts=[],templates=new Map();
 const copyMesh=m=>({positions:m.positions.slice(),normals:m.normals.slice(),indices:m.indices.slice()});
 const part=(id,w,h,x,y)=>{
  const k=w+','+h;let m;
  if(templates.has(k))m=copyMesh(templates.get(k));
  else {m=bevelMesh(box(w,h,depth),{radius});templates.set(k,m);}
  parts.push({id,mesh:m,position:[x,y,0],size:[w,h,depth]});
 };
 part('rail-left',frameWidth,height,-width/2+frameWidth/2,0);
 part('rail-right',frameWidth,height,width/2-frameWidth/2,0);
 part('rail-top',railW,frameWidth,0,height/2-frameWidth/2);
 part('rail-bottom',railW,frameWidth,0,-height/2+frameWidth/2);
 const openSlots=[];let x=-inW/2;
 for(let i=0;i<=slats;i++){
  openSlots.push({id:'slot-'+i,center:[x+spacing/2,0,0],width:spacing,height:inH});
  x+=spacing;
  if(i<slats){part('slat-'+i,slatWidth,slatH,x+slatWidth/2,0);x+=slatWidth;}
 }
 if(horizontal){
  const turn=([x,y,z])=>[-y,x,z],railIds={'rail-left':'rail-bottom','rail-right':'rail-top','rail-top':'rail-left','rail-bottom':'rail-right'};
  for(const p of parts){
   p.id=railIds[p.id]??p.id;
   p.position=turn(p.position);p.size=[p.size[1],p.size[0],p.size[2]];
   for(const a of [p.mesh.positions,p.mesh.normals])for(let i=0;i<a.length;i+=3){const x=a[i];a[i]=-a[i+1];a[i+1]=x;}
  }
  for(const slot of openSlots){slot.center=turn(slot.center);[slot.width,slot.height]=[slot.height,slot.width];}
 }
 const panel={parts,openSlots,size:horizontal?[height,width,depth]:[width,height,depth],jointGap,semantics:'disjoint convex bars, genuine open slots; no boolean union'};
 return {panel,stats:{orientation,parts:parts.length,uniqueMeshBuilds:templates.size,reusedMeshBuilds:parts.length-templates.size,
  triangles:parts.reduce((s,p)=>s+p.mesh.indices.length/3,0),
  expandedMeshBytes:parts.reduce((s,p)=>s+p.mesh.positions.byteLength+p.mesh.normals.byteLength+p.mesh.indices.byteLength,0)}};
}
export function grillePanel(opts={}){return grillePanelAudit(opts).panel;}


// Sign-only orientation filter. A zero return means UNCERTAIN, never a
// certified zero. See the accompanying C61 proof for the roundoff bound.
// A conservative exponent range excludes subnormal differences/products,
// overflow, and an underflowing determinant error bound.
const filterOrientLo=2**-450,filterOrientHi=2**450,filterOrientErr=16*Number.EPSILON;
function filterOrient(a,b,c){
 const rx=b[0]-a[0],ry=b[1]-a[1],sx=c[0]-a[0],sy=c[1]-a[1];
 const ax=Math.abs(rx),ay=Math.abs(ry),bx=Math.abs(sx),by=Math.abs(sy);
 if(!(ax===0||ax>=filterOrientLo&&ax<=filterOrientHi)||
    !(ay===0||ay>=filterOrientLo&&ay<=filterOrientHi)||
    !(bx===0||bx>=filterOrientLo&&bx<=filterOrientHi)||
    !(by===0||by>=filterOrientLo&&by<=filterOrientHi))return 0;
 const p=rx*sy,q=ry*sx,d=p-q,E=(Math.abs(p)+Math.abs(q))*filterOrientErr;
 return d>E?1:d< -E?-1:0;
}

/** Strict, opt-in extrusion of a single simple CCW XY contour.
 * No holes, self-touch, collinear adjacent corners, edge rounding or
 * Boolean operations. Preserve extrudeProfile (convex beveled) separately.
 * Predicate signs use a certified floating filter with exact integer fallback;
 * area coverage uses exact integers for represented Float32 coordinates.
 * the only triangulation is deterministic ear clipping, without epsilon ties.
 * Very small/ill-conditioned features fail closed before returning a mesh. */
export function extrudeSimpleProfile(contour,depth,opts={}){
 const failSimple=msg=>{throw new RangeError('Simple profile: '+msg);};
 if(!opts||Array.isArray(opts)||(Object.getPrototypeOf(opts)!==Object.prototype&&Object.getPrototypeOf(opts)!==null))failSimple('options must be plain data');
 const allowed={radius:0,width:0,segments:1,angleThreshold:0};
 for(const k of Reflect.ownKeys(opts)){
  const d=Object.getOwnPropertyDescriptor(opts,k);
  if(!Object.hasOwn(allowed,k)||!d||!Object.hasOwn(d,'value')||d.value!==allowed[k])failSimple('only unbeveled straight prism supported');
 }
 if(!Array.isArray(contour)||Object.getPrototypeOf(contour)!==Array.prototype||contour.length<3||contour.length>64||!Number.isFinite(depth)||depth<=0)failSimple('requires 3–64 finite CCW points and positive depth');
 const points=[];
 for(let i=0;i<contour.length;i++){
  const item=Object.getOwnPropertyDescriptor(contour,String(i)),p=item?.value;
  if(!Array.isArray(p)||Object.getPrototypeOf(p)!==Array.prototype||p.length!==2)failSimple('each point must be a finite XY pair');
  const x=Object.getOwnPropertyDescriptor(p,'0')?.value,y=Object.getOwnPropertyDescriptor(p,'1')?.value;
  if(!Number.isFinite(x)||!Number.isFinite(y))failSimple('each point must be a finite XY pair');
  points.push([x,y]);
 }
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const scale=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
 if(!(scale>=1e-4&&scale<=1e4)||points.some(p=>Math.max(...p.map(Math.abs))>1e6)||!(depth/scale>=1e-6&&depth/scale<=1e6)||depth>1e4)failSimple('profile/depth outside conservative representable range');
 const fp=points.map(p=>p.map(x=>Math.fround(x)===0?0:Math.fround(x))), half=Math.fround(depth/2), n=fp.length;
 if(!Number.isFinite(half)||!(half>0))failSimple('depth not representable at Float32');
 for(let i=0;i<n;i++)if(Math.hypot(fp[i][0]-points[i][0],fp[i][1]-points[i][1])>scale*1e-6)failSimple('Float32 position quantization exceeds extent tolerance');
 if(Math.abs(half*2-depth)>depth*1e-6)failSimple('Float32 depth quantization exceeds tolerance');
 if(new Set(fp.map(p=>p.join(','))).size!==n)failSimple('duplicate Float32 vertex');
 // Write each finite coordinate as m*2^e. Choose a common positive
 // unit for each axis from its nonzero exponents. The two positive axis
 // scale factors multiply every determinant by the same positive constant.
 // No sign, zero test or exact area-sum relation can change.
 const normalize=bits=>{
  let ex=Infinity,ey=Infinity;
  for(const [x,y] of bits){
   if(x.m!==0n&&x.e<ex)ex=x.e;
   if(y.m!==0n&&y.e<ey)ey=y.e;
  }
  return bits.map(([x,y])=>[
   x.m===0n?0n:x.m<<BigInt(x.e-ex),
   y.m===0n?0n:y.m<<BigInt(y.e-ey)]);
 };
 const view=new DataView(new ArrayBuffer(4)), exact=x=>{
  view.setFloat32(0,x,true);const u=view.getUint32(0,true),e=(u>>>23)&255,m=u&0x7fffff;
  const a=BigInt(e?m|0x800000:m);
  return {m:u>>>31?-a:a,e:e?e-150:-149};
 };
 const q=normalize(fp.map(p=>p.map(exact)));
 const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const signed=(xy,numeric,a,b,c)=>{
  const filtered=filterOrient(numeric[a],numeric[b],numeric[c]);
  if(filtered!==0)return filtered;
  const exact=orient(xy[a],xy[b],xy[c]);return exact>0n?1:exact<0n?-1:0;
 };
 const within=(a,b,c)=>(a[0]>=b[0]&&a[0]<=c[0]||a[0]>=c[0]&&a[0]<=b[0])&&(a[1]>=b[1]&&a[1]<=c[1]||a[1]>=c[1]&&a[1]<=b[1]);
 const contact=(xy,numeric,a,b,c,d)=>{
  const u=signed(xy,numeric,a,b,c),v=signed(xy,numeric,a,b,d),w=signed(xy,numeric,c,d,a),x=signed(xy,numeric,c,d,b);
  if((u===0&&within(numeric[c],numeric[a],numeric[b]))||(v===0&&within(numeric[d],numeric[a],numeric[b]))||(w===0&&within(numeric[a],numeric[c],numeric[d]))||(x===0&&within(numeric[b],numeric[c],numeric[d])))return true;
  return u!==0&&v!==0&&w!==0&&x!==0&&(u>0)!==(v>0)&&(w>0)!==(x>0);
 };
 // Reject invalid authored contours too, even if quantization happens
 // to repair a crossing; exact f64 integers need only a common exponent.
 const areaAndValidate=(xy,numeric)=>{
  // The direct comparisons of the original floating-point inputs are
  // exact order tests. Strictly disjoint boxes cannot have contact;
  // touching/overlapping boxes always use the full exact predicate.
  const boxes=numeric.map((a,i)=>{
   const b=numeric[(i+1)%n];
   return [Math.min(a[0],b[0]),Math.max(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[1],b[1])];
  });
  let a2=0n;
  for(let i=0;i<n;i++){
   const j=(i+1)%n,k=(i+2)%n,a=xy[i],b=xy[j];
   if(signed(xy,numeric,i,j,k)===0)failSimple('collinear adjacent corners');
   a2+=a[0]*b[1]-a[1]*b[0];
   const box=boxes[i];
   for(let l=i+1;l<n;l++){
    const m=(l+1)%n;if(l===j||m===i)continue;
    const other=boxes[l];
    if(box[1]<other[0]||other[1]<box[0]||box[3]<other[2]||other[3]<box[2])continue;
    if(contact(xy,numeric,i,j,l,m))failSimple('self-intersection or self-touch');
   }
  }
  if(a2<=0n)failSimple('contour must be CCW with positive area');
  return a2;
 };
 if(points.some((p,i)=>p.some((x,j)=>x!==fp[i][j]))){
  const dv=new DataView(new ArrayBuffer(8)),asBits=x=>{
   dv.setFloat64(0,x,true);const u=dv.getBigUint64(0,true),exp=Number((u>>52n)&0x7ffn),m=u&0xfffffffffffffn;
   const a=exp?m|0x10000000000000n:m;return {m:u>>63n?-a:a,e:exp?exp-1075:-1074};
  },bits=points.map(p=>p.map(asBits));
  areaAndValidate(normalize(bits),points);
 }
 for(let i=0;i<n;i++){const j=(i+1)%n;if(Math.hypot(fp[i][0]-fp[j][0],fp[i][1]-fp[j][1])<scale*1e-6)failSimple('too short edge');}
 const area2=areaAndValidate(q,fp);
 const remaining=Array.from({length:n},(_,i)=>i),cap=[];
 for(;remaining.length>3;){
  let found=false;
  for(let t=0;t<remaining.length;t++){
   const a=remaining[(t+remaining.length-1)%remaining.length],b=remaining[t],c=remaining[(t+1)%remaining.length];
   if(signed(q,fp,a,b,c)<=0)continue;
   // Closed containment keeps diagonals from passing through another vertex.
   const A=fp[a],B=fp[b],C=fp[c];
   const loX=Math.min(A[0],B[0],C[0]),hiX=Math.max(A[0],B[0],C[0]);
   const loY=Math.min(A[1],B[1],C[1]),hiY=Math.max(A[1],B[1],C[1]);
   let blocked=false;
   for(const p of remaining){
    if(p===a||p===b||p===c)continue;
    const P=fp[p];
    // Points strictly beyond the closed ear box cannot be contained.
    // Box-boundary points remain eligible for all exact closed tests.
    if(P[0]<loX||P[0]>hiX||P[1]<loY||P[1]>hiY)continue;
    if(signed(q,fp,a,b,p)>=0&&signed(q,fp,b,c,p)>=0&&signed(q,fp,c,a,p)>=0){blocked=true;break;}
   }
   if(blocked)continue;
   cap.push([a,b,c]);remaining.splice(t,1);found=true;break;
  }
  if(!found)failSimple('no valid ear (ill-conditioned or unsupported contour)');
 }
 cap.push(remaining.slice());
 let sum=0n;
 for(const [a,b,c] of cap){
  const area=orient(q[a],q[b],q[c]);
  const [A,B,C]=[fp[a],fp[b],fp[c]];
  const floatArea=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);
  if(area<=0n||!(floatArea>scale*scale*1e-8))failSimple('ill-conditioned cap triangle');
  sum+=area;
 }
 if(sum!==area2||cap.length!==n-2)failSimple('cap coverage check failed');
 const positions=[],indices=[],normals=[],push=(p,nn)=>{const i=positions.length/3;positions.push(...p);normals.push(...nn);return i;};
 for(let side of [1,-1]){
  const off=positions.length/3;
  for(const [x,y] of fp)push([x,y,side*half],[0,0,side]);
  for(const [a,b,c] of cap)indices.push(off+a,off+(side>0?b:c),off+(side>0?c:b));
 }
 for(let i=0;i<n;i++){
  const j=(i+1)%n,[x,y]=fp[i],[X,Y]=fp[j],normal=unit([Y-y,x-X,0]),start=positions.length/3;
  for(const p of [[x,y,-half],[X,Y,-half],[X,Y,half],[x,y,half]])push(p,normal);
  indices.push(start,start+1,start+2,start,start+2,start+3);
 }
 return mesh(positions,indices,normals);
}
