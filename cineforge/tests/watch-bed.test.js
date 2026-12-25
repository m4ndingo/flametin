import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWatchBed,machinedMechanicalBed,WATCH_BED_FEATURES,WATCH_BED_EXTRA_FEATURES} from '../src/watch-bed.js';
import {film as active} from '../examples/research-horologium-smooth-cock.js';
import {film as candidate,applyWatchBed} from '../examples/research-horologium-bed.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {auditMeshNormals} from '../scripts/mesh_normal_audit.js';
const near=(a,b,tol=2e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const TAU=Math.PI*2;
function rayY(m,x,z){const p=m.positions,I=m.indices,out=[];for(let i=0;i<I.length;i+=3){const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3,dx=p[b]-p[a],dz=p[b+2]-p[a+2],ex=p[c]-p[a],ez=p[c+2]-p[a+2],rx=x-p[a],rz=z-p[a+2],den=dx*ez-ex*dz;if(Math.abs(den)<1e-12)continue;const u=(rx*ez-ex*rz)/den,v=(dx*rz-rx*dz)/den;if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)out.push(p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]));}return out.sort((a,b)=>a-b);}
// Connected, oriented, welded 2-manifold edge pairs and signed positive volume.
function topology(m){const p=m.positions,I=m.indices,edges=new Map(),vertices=new Set(),adj=new Map();let volume=0,minArea=Infinity;
 for(let k=0;k<I.length;k+=3){const ids=Array.from(I.subarray(k,k+3)),q=ids.map(i=>p.subarray(i*3,i*3+3));for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),r=edges.get(h)??[0,0];r[0]++;r[1]+=a<b?1:-1;edges.set(h,r);vertices.add(a);if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a).add(b);}
 const u=q[1].map((v,j)=>v-q[0][j]),v=q[2].map((v,j)=>v-q[0][j]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];minArea=Math.min(minArea,Math.hypot(...n)/2);volume+=(q[0][0]*n[0]+q[0][1]*n[1]+q[0][2]*n[2])/6;}
 const visited=new Set(),stack=[I[0]];while(stack.length){let a=stack.pop();if(visited.has(a))continue;visited.add(a);for(const b of adj.get(a))if(!visited.has(b))stack.push(b);}
 return {chi:vertices.size-edges.size+I.length/3,volume,minArea,bad:[...edges.values()].filter(r=>r[0]!==2||r[1]!==0).length,connected:visited.size===vertices.size,allVertices:vertices.size===p.length/3};
}
function radialSamples(center,r,N=48){return Array.from({length:N},(_,i)=>[center[0]+r*Math.cos(TAU*i/N),center[1]+r*Math.sin(TAU*i/N)]);}
function envelope(m){let ymin=Infinity,ymax=-Infinity,rmax=0;for(let i=0;i<m.positions.length;i+=3){ymin=Math.min(ymin,m.positions[i+1]);ymax=Math.max(ymax,m.positions[i+1]);rmax=Math.max(rmax,Math.hypot(m.positions[i],m.positions[i+2]));}return [ymin,ymax,rmax];}
const assertWatertight=(m,holes)=>{const a=topology(m);assert.equal(a.chi,2-2*holes);assert.equal(a.bad,0);assert.ok(a.volume>0&&a.connected&&a.allVertices&&a.minArea>1e-9,JSON.stringify(a));const n=auditMeshNormals(m);assert.equal(n.degenerateTriangles,0);assert.equal(n.backwardCorners,0);assert.equal(n.invalidCorners,0);assert.ok(n.angleDegrees.max<90,JSON.stringify(n));return a;};
test('milled plate is one connected, oriented closed mesh, 10 through-bores and 7 genuine blind/annular cavities',()=>{
 const {mesh:m,features}=createWatchBed();assertWatertight(m,10);assert.equal(features.filter(x=>x.kind!=='through').length,7);
 assert.ok(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));for(let k=0;k<m.normals.length;k+=3)near(Math.hypot(...m.normals.subarray(k,k+3)),1);
 assert.deepEqual(createWatchBed(),createWatchBed());assert.equal(buildGpuScene({objects:[{id:'bed',mesh:m,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],material:{kind:'default',color:[.5,.5,.5],roughness:1,metallic:0}}]}).triangleCount,m.indices.length/3);
 for(const a of features){assert.ok(a.kind==='through'||a.maxScale>.36);const desc=WATCH_BED_FEATURES.find(x=>x.id===a.id);
  if(desc.bore){assert.equal(rayY(m,...a.center).length,0);for(const p of radialSamples(a.center,desc.bore*.65,24))assert.equal(rayY(m,...p).length,0);}
  if(a.kind==='blind'){const rays=rayY(m,...a.center);near(rays.at(0),-.34);near(rays.at(-1),a.floor);for(const p of radialSamples(a.center,a.minimumRadius*.4)){const ys=rayY(m,...p);near(ys.at(0),-.34);near(ys.at(-1),a.floor);}}
  if(a.kind==='annular'){const rad=(a.minimumRadius+(a.innerRadius))/2;for(const p of radialSamples(a.center,rad)){const ys=rayY(m,...p);near(ys.at(0),-.34);near(ys.at(-1),a.floor);}
   for(const p of radialSamples(a.center,a.innerRadius-.07)){const ys=rayY(m,...p);near(ys.at(-1),.15);}}
 }
});
test('all 5 support feet and 6 fasteners retain contact pads, full plate envelope and no material/camera/pose changes',()=>{
 const f=active.frame(4),g=applyWatchBed(f),prev=f.objects.find(o=>o.id==='horologium-base-drilled-mainplate'),next=g.objects.find(o=>o.id===prev.id);assert.equal(f.objects.length,g.objects.length);for(const k of Object.keys(f))if(k!=='objects')assert.strictEqual(g[k],f[k]);for(let i=0;i<f.objects.length;i++){if(f.objects[i]!==prev)assert.strictEqual(f.objects[i],g.objects[i]);else for(const k of Object.keys(prev))if(k!=='mesh')assert.strictEqual(next[k],prev[k]);}
 envelope(prev.mesh).forEach((x,i)=>near(x,envelope(next.mesh)[i]));
 for(const a of WATCH_BED_FEATURES)if(a.footRadius){for(const r of [.02,a.footRadius*.5,a.footRadius])for(const p of radialSamples(a.center,r))near(rayY(next.mesh,...p).at(-1),.15);}
 for(const a of WATCH_BED_FEATURES.filter(x=>x.id.startsWith('fastener-')))for(const r of [.15,.17])for(const p of radialSamples(a.center,r,32))near(rayY(next.mesh,...p).at(-1),.15);
 assert.deepEqual(candidate.frame(4),g);assert.ok(candidate.frame(0).objects.find(o=>o.id===prev.id).mesh===next.mesh);
});
test('reusable plate without watch coordinates: blind and through cavities in a rectangular coupon',()=>{
 const opts={outline:[[-2,-1],[2,-1],[2,1],[-2,1]],features:[{id:'bore',center:[-1,0],bore:.18,pocket:{radius:.60,depth:.17,innerRadius:.32,bevel:.025}},{id:'blind',center:[1.0,0],pocket:{radius:[.55,.65],depth:.22,power:4}}],y0:2,y1:2.4,bevel:.02,spacing:.062};const result=machinedMechanicalBed(opts);assert.deepEqual(machinedMechanicalBed(opts),result);
 assertWatertight(result.mesh,1);assert.equal(rayY(result.mesh,-1,0).length,0);near(rayY(result.mesh,1,0).at(-1),2.18);near(rayY(result.mesh,1,0)[0],2);near(rayY(result.mesh,-.55,0).at(-1),2.23);near(rayY(result.mesh,0,0).at(-1),2.4);
 assert.throws(()=>machinedMechanicalBed({outline:[[-2,-1],[2,-1],[2,1],[-2,1]],features:[{id:'bad',center:[0,0],pocket:{radius:1,depth:4}}]}),/invalid pocket/);
});

test('expanded machining retains every previous recess scale, floor and support; two extra false-through blind recesses',()=>{
 const a=createWatchBed(),b=createWatchBed({revision:'expanded'});assertWatertight(b.mesh,10);assert.equal(b.features.length,a.features.length+2);for(const q of a.features){const p=b.features.find(x=>x.id===q.id);assert.equal(p.kind,q.kind);assert.equal(p.floor,q.floor);assert.equal(p.maxScale,q.maxScale);}
 for(const a of WATCH_BED_FEATURES)if(a.footRadius){for(const r of [.02,a.footRadius*.5,a.footRadius])for(const p of radialSamples(a.center,r))near(rayY(b.mesh,...p).at(-1),.15);}
 for(const a of WATCH_BED_FEATURES.filter(x=>x.id.startsWith('fastener-')))for(const r of [.15,.17])for(const p of radialSamples(a.center,r,32))near(rayY(b.mesh,...p).at(-1),.15);
 for(const a of b.features.filter(q=>WATCH_BED_EXTRA_FEATURES.some(x=>x.id===q.id))){const centerY=rayY(b.mesh,...a.center);near(centerY[0],-.34);near(centerY.at(-1),a.counterboreFloor??a.floor);if(a.kind==='stepped'){for(const p of radialSamples(a.center,.285)){const yy=rayY(b.mesh,...p);near(yy[0],-.34);near(yy.at(-1),a.floor);}}}
});
