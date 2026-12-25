import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWatchHousing,perforatedMechanicalPlate,slottedMechanicalScrew,WATCH_BRIDGES,WATCH_PLATE_FASTENERS} from '../src/watch-housing.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const rangeY=o=>{let lo=Infinity,hi=-Infinity;for(let i=1;i<o.mesh.positions.length;i+=3){const y=o.mesh.positions[i]+o.position[1];lo=Math.min(lo,y);hi=Math.max(hi,y);}return[lo,hi];};
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const objects=revision=>createWatchHousing({revision});
// Actual vertical rays through the indexed triangles. A bore is geometrical
// only when no triangle covers its center, not when a material is dark.
function rayY(m,x,z){const p=m.positions,I=m.indices,out=[];for(let i=0;i<I.length;i+=3){const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3,dx=p[b]-p[a],dz=p[b+2]-p[a+2],ex=p[c]-p[a],ez=p[c+2]-p[a+2],rx=x-p[a],rz=z-p[a+2],den=dx*ez-ex*dz;if(Math.abs(den)<1e-12)continue;const u=(rx*ez-ex*rz)/den,v=(dx*rz-rx*dz)/den;if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)out.push(p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]));}return out.sort((a,b)=>a-b);}
function topology(m){const p=m.positions,I=m.indices,edges=new Map(),vertices=new Set(),adj=new Map();let volume=0,minArea=Infinity;
 for(let k=0;k<I.length;k+=3){const ids=Array.from(I.subarray(k,k+3)),q=ids.map(i=>p.subarray(i*3,i*3+3));for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),r=edges.get(h)??[0,0];r[0]++;r[1]+=a<b?1:-1;edges.set(h,r);vertices.add(a);if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a).add(b);adj.get(b).add(a);}
 const u=q[1].map((v,j)=>v-q[0][j]),v=q[2].map((v,j)=>v-q[0][j]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];minArea=Math.min(minArea,Math.hypot(...n)/2);volume+=(q[0][0]*n[0]+q[0][1]*n[1]+q[0][2]*n[2])/6;}
 const visited=new Set(),stack=[I[0]];while(stack.length){let a=stack.pop();if(visited.has(a))continue;visited.add(a);for(const b of adj.get(a))if(!visited.has(b))stack.push(b);}
 return {chi:vertices.size-edges.size+I.length/3,volume,minArea,bad:[...edges.values()].filter(r=>r[0]!==2||r[1]!==0).length,connected:visited.size===vertices.size,allVertices:vertices.size===p.length/3};
}
test('watch housing: 17 stable pieces, both revisions deterministic, finite unit normals, no discarded GPU triangles',()=>{
 const a=objects('baseline'),b=objects('refined');assert.equal(a.length,17);assert.equal(new Set(a.map(o=>o.id)).size,17);assert.deepEqual(a.map(o=>o.id),b.map(o=>o.id));assert.deepEqual(a.map(o=>o.material),b.map(o=>o.material));assert.deepEqual(a.map(o=>[o.position,o.rotation,o.scale]),b.map(o=>[o.position,o.rotation,o.scale]));assert.deepEqual(b,objects('refined'));
 for(const c of [a,b]){let n=0;for(const o of c){const m=o.mesh;n+=m.indices.length/3;assert.ok(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));for(let k=0;k<m.normals.length;k+=3)close(Math.hypot(...m.normals.subarray(k,k+3)),1,2e-6);}assert.equal(buildGpuScene({objects:c}).triangleCount,n);assert.ok(n<50000);}
 assert.ok(b.reduce((s,o)=>s+o.mesh.indices.length/3,0)>a.reduce((s,o)=>s+o.mesh.indices.length/3,0));
});
test('all 34 housing solids connected, watertight oriented two-manifold edge pairs; expected exact Euler bores',()=>{
 for(const r of ['baseline','refined'])for(const o of objects(r)){const q=topology(o.mesh),expected=o.part==='drilled-mainplate'?2-2*(WATCH_BRIDGES.length+1+WATCH_PLATE_FASTENERS.length):o.part==='perforated-bridge'?-2:o.part.includes('screw')?2:0;assert.equal(q.bad,0,o.id);assert.equal(q.chi,expected,o.id);assert.ok(q.connected&&q.allVertices&&q.volume>0&&q.minArea>1e-9,JSON.stringify({id:o.id,...q}));}
});
test('actual bores and bridge faces: through rays open, nearby solid rays hit; support/plate/fastener Y contact',()=>{
 for(const r of ['baseline','refined']){const a=objects(r),find=id=>a.find(o=>o.id===id),plate=find('horologium-base-drilled-mainplate'),rim=find('horologium-case-annular-bezel');close(rangeY(plate)[1],.15);close(rangeY(rim)[0],-.52);
  for(const p of [...WATCH_BRIDGES.map(b=>b.pivot),[-.5,2.4],...WATCH_PLATE_FASTENERS])assert.equal(rayY(plate.mesh,...p).length,0);
  assert.ok(rayY(plate.mesh,0,-1).length>0);
  for(const b of WATCH_BRIDGES){let prefix=`horologium-bridge-${b.name}-`,bridge=find(prefix+'perforated-bridge'),column=find(prefix+'support-column'),screw=find(prefix+'slotted-screw');assert.equal(rayY(bridge.mesh,...b.pivot).length,0);assert.equal(rayY(bridge.mesh,...b.foot).length,0);assert.ok(rayY(bridge.mesh,(b.pivot[0]+b.foot[0])/2,(b.pivot[1]+b.foot[1])/2).length>0);close(rangeY(column)[0],.15);close(rangeY(column)[1],1.05);close(rangeY(bridge)[0],1.05);close(rangeY(bridge)[1],1.28);assert.deepEqual(screw.position,[b.foot[0],1.28,b.foot[1]]);}
 }
});
test('true screw slots: cavity floor is 0.06 below crown, lobes remain full height, exact geometry not dark paint',()=>{
 for(const chamfer of [0,.016]){const m=slottedMechanicalScrew({chamfer,angle:0});let slot=rayY(m,.06,.012),top=rayY(m,.06,.10);assert.ok(slot.length>=2&&top.length>=2);close(slot.at(-1),.115-.060);close(top.at(-1),.115);const t=topology(m);assert.equal(t.chi,2);assert.equal(t.bad,0);}
});
test('agnostic perforated plate builder is reusable outside watch coordinates, with non-overlapping real bores',()=>{
 const outline=[[-2,-1],[2,-1],[2,1],[-2,1]],bores=[{center:[-1,0],radius:.25},{center:[1,0],radius:.30}],q=perforatedMechanicalPlate({outline,bores,y0:2,y1:2.4,bevel:.025,spacing:.073});const t=topology(q);assert.ok(t.connected&&t.volume>0);assert.equal(t.chi,-2);assert.equal(t.bad,0);assert.equal(rayY(q,-1,0).length,0);assert.equal(rayY(q,1,0).length,0);close(rayY(q,0,.2).at(-1),2.4);
 const transformed=createWatchHousing({revision:'refined',position:[3,-1,4],yaw:.4,scale:.7});assert.equal(transformed.length,17);assert.deepEqual(transformed[0].position,[3,-1,4]);assert.deepEqual(transformed[0].scale,[.7,.7,.7]);assert.deepEqual(transformed[0].rotation,[0,.4,0]);
});
