import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createJoinedWatchHousing} from '../src/watch-housing-joined.js';
import {sampleMonotoneContour,JOINED_SMOOTH_CONTROL_POINTS,createJoinedWatchHousingSmooth} from '../src/watch-housing-joined-smooth.js';
import {WATCH_BRIDGES} from '../src/watch-housing.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-10;
const before=createJoinedWatchHousing(),after=createJoinedWatchHousingSmooth();
test('monotone Hermite contour keeps all original 37 control points, no overshoot, chord at most .04',()=>{
 const p=sampleMonotoneContour(JOINED_SMOOTH_CONTROL_POINTS),c=JOINED_SMOOTH_CONTROL_POINTS;assert.equal(c.length,37);assert.equal(p.length,627);for(const q of c)assert.ok(p.some(x=>near(x,q)));for(let i=1;i<p.length;i++){assert.ok(p[i][0]>p[i-1][0]);assert.ok(Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1])<=.04001);}for(let k=0;k<c.length-1;k++)for(const q of p.filter(q=>q[0]>c[k][0]&&q[0]<c[k+1][0])){assert.ok(q[1]>=Math.min(c[k][1],c[k+1][1])-1e-9&&q[1]<=Math.max(c[k][1],c[k+1][1])+1e-9);}assert.ok(sampleMonotoneContour([[0,0],[1,1],[2,0]]).every(q=>q[1]>=0&&q[1]<=1));
});
test('only joined plate geometry changes, same 15 IDs, same materials/pose/support, no dropped GPU triangles',()=>{
 assert.deepEqual(after.map(o=>o.id),before.map(o=>o.id));for(let i=0;i<before.length;i++){if(before[i].part==='six-bore-scalloped-plate'){assert.notDeepEqual(after[i].mesh,before[i].mesh);assert.deepEqual({...after[i],mesh:null},{...before[i],mesh:null});}else assert.deepEqual(after[i],before[i]);}let n=after.reduce((s,o)=>s+o.mesh.indices.length/3,0);assert.equal(n,45008);assert.equal(buildGpuScene({objects:after}).triangleCount,n);
});
test('smooth contour and explicit .022 bevel are watertight, same six holes and visible gears, zero inverted/degenerate faces',()=>{
 const o=after.find(o=>o.part==='six-bore-scalloped-plate'),p=o.mesh.positions,I=o.mesh.indices,e=new Map(),vertices=new Set(),adj=new Map(),T=[];let minArea=Infinity,vol=0,lo=Infinity,hi=-Infinity;for(let i=1;i<p.length;i+=3){lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i]);}assert.ok(Math.abs(lo-1.05)<1e-6&&Math.abs(hi-1.28)<1e-6);
 for(let k=0;k<I.length;k+=3){let v=Array.from(I.subarray(k,k+3)),q=v.map(j=>p.subarray(j*3,j*3+3));for(let j=0;j<3;j++){let a=v[j],b=v[(j+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),r=e.get(h)??[0,0];r[0]++;r[1]+=a<b?1:-1;e.set(h,r);vertices.add(a);if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a).add(b);adj.get(b).add(a);}let a=q[1].map((n,i)=>n-q[0][i]),b=q[2].map((n,i)=>n-q[0][i]),c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];minArea=Math.min(minArea,Math.hypot(...c)/2);vol+=(q[0][0]*c[0]+q[0][1]*c[1]+q[0][2]*c[2])/6;if(q.every(v=>Math.abs(v[1]-1.28)<1e-6)){assert.ok(c[1]>0);T.push(q.flatMap(v=>[v[0],v[2]]));}}
 for(const r of e.values())assert.deepEqual(r,[2,0]);assert.equal(p.length/3-e.size+I.length/3,-10);assert.ok(minArea>1e-9&&vol>0);let stack=[I[0]],seen=new Set();while(stack.length){let u=stack.pop();if(seen.has(u))continue;seen.add(u);for(const v of adj.get(u))if(!seen.has(v))stack.push(v);}assert.equal(seen.size,vertices.size);assert.equal(seen.size,p.length/3);
 function hit(x,z){for(const [ax,az,bx,bz,cx,cz] of T){const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax),u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det,v=((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;if(u>=0&&v>=0&&u+v<=1)return true;}return false;}
 for(const b of WATCH_BRIDGES){assert.equal(hit(...b.pivot),false);assert.equal(hit(...b.foot),false);}for(const [x,z,r,limit] of [[-1.6,.15,1.44,.30],[.245,.15,1.17,.30],[1.955,.15,.72,.30],[-.5,2.4,1.25,0]]){let count=0,hits=0;for(let j=0;j<50;j++)for(let i=0;i<50;i++){let px=x+(2*(i+.5)/50-1)*r,pz=z+(2*(j+.5)/50-1)*r;if(Math.hypot(px-x,pz-z)>=r)continue;count++;if(hit(px,pz))hits++;}assert.ok(hits/count<=limit);}
});
