import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWatchHousing,WATCH_BRIDGES} from '../src/watch-housing.js';
import {createScallopedWatchHousing,scallopedBridgeOutline} from '../src/watch-housing-scalloped.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function topTriangles(o){const m=o.mesh,p=m.positions,i=m.indices,T=[];for(let k=0;k<i.length;k+=3){const v=Array.from(i.subarray(k,k+3),x=>x*3);if(v.every(x=>Math.abs(p[x+1]-1.28)<1e-6))T.push(v.flatMap(x=>[p[x],p[x+2]]));}return T;}
function area(T){return T.reduce((s,[ax,az,bx,bz,cx,cz])=>s+((bz-az)*(cx-ax)-(bx-ax)*(cz-az))/2,0);}
function hit(T,x,z){for(const [ax,az,bx,bz,cx,cz] of T){const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax),u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det,v=((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;if(u>=0&&v>=0&&u+v<=1)return true;}return false;}
function coverage(T,cx,cz,r){let n=0,hits=0;for(let j=0;j<50;j++)for(let i=0;i<50;i++){const x=cx+(2*(i+.5)/50-1)*r,z=cz+(2*(j+.5)/50-1)*r;if(Math.hypot(x-cx,z-cz)>=r)continue;n++;if(hit(T,x,z))hits++;}return hits/n;}
const old=createWatchHousing({revision:'refined'}),next=createScallopedWatchHousing(),bridges=o=>o.filter(x=>x.part==='perforated-bridge');
test('scalloped option changes only three bridge solids, preserves all contacts/bores/materials/other IDs',()=>{
 assert.deepEqual(next.map(x=>x.id),old.map(x=>x.id));for(let i=0;i<old.length;i++){if(old[i].part==='perforated-bridge'){assert.notDeepEqual(next[i].mesh,old[i].mesh);assert.deepEqual({...next[i],mesh:null},{...old[i],mesh:null});}else assert.deepEqual(next[i],old[i]);}
 const n=next.reduce((s,x)=>s+x.mesh.indices.length/3,0);assert.equal(buildGpuScene({objects:next}).triangleCount,n);assert.ok(n<50000);
});
test('scalloped bridge wings are connected closed double-bore manifolds, no inverted or degenerate top faces, fit within rim',()=>{
 for(const o of bridges(next)){const m=o.mesh,p=m.positions,I=m.indices,e=new Map();let maxR=0,volume=0;for(let k=0;k<p.length;k+=3)maxR=Math.max(maxR,Math.hypot(p[k],p[k+2]));assert.ok(maxR<4.23);
 for(let k=0;k<I.length;k+=3){const v=Array.from(I.subarray(k,k+3)),q=v.map(j=>p.subarray(j*3,j*3+3));for(let i=0;i<3;i++){const a=v[i],b=v[(i+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),r=e.get(h)??[0,0];r[0]++;r[1]+=a<b?1:-1;e.set(h,r);}const a=q[1].map((n,i)=>n-q[0][i]),b=q[2].map((n,i)=>n-q[0][i]),c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];assert.ok(Math.hypot(...c)>1e-9);volume+=(q[0][0]*c[0]+q[0][1]*c[1]+q[0][2]*c[2])/6;if(q.every(a=>Math.abs(a[1]-1.28)<1e-6))assert.ok(c[1]>0);}
 for(const r of e.values())assert.deepEqual(r,[2,0]);assert.equal(p.length/3-e.size+I.length/3,-2);assert.ok(volume>0);
 const b=WATCH_BRIDGES.find(b=>o.id.includes(b.name)),T=topTriangles(o);assert.ok(!hit(T,...b.pivot)&&!hit(T,...b.foot));assert.ok(hit(T,(b.pivot[0]+b.foot[0])/2,(b.pivot[1]+b.foot[1])/2));}
});
test('scalloped broad wing surface area grows >2x but leaves gear faces and balance wheel clear in top projection',()=>{
 const T=bridges(old).flatMap(topTriangles),U=bridges(next).flatMap(topTriangles);assert.ok(area(U)/area(T)>2);for(const [x,z,r] of [[-1.6,.15,1.44],[.245,.15,1.17],[1.955,.15,.72]]){assert.ok(coverage(U,x,z,r)<.30);assert.ok(coverage(U,x,z,r)-coverage(T,x,z,r)<.02);}assert.equal(coverage(U,-.5,2.4,1.25),0);
});
test('scalloped outline reusable for arbitrary pivot and foot, not watch-specific orientation',()=>{
 const a=scallopedBridgeOutline({pivot:[2,4],foot:[2,6]}),b=scallopedBridgeOutline({pivot:[2,4],foot:[4,4]});assert.equal(a.length,b.length);assert.equal(a.length,192);assert.ok(a.every(p=>p.every(Number.isFinite)));assert.throws(()=>scallopedBridgeOutline({pivot:[2,4],foot:[2,4]}),/invalid/);
});
