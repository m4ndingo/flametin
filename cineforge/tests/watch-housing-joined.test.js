import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWatchHousing,WATCH_BRIDGES} from '../src/watch-housing.js';
import {createJoinedWatchHousing,contouredMechanicalPlate} from '../src/watch-housing-joined.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const a=createWatchHousing({revision:'refined'}),b=createJoinedWatchHousing();
function meshAudit(m,topY){const p=m.positions,I=m.indices,e=new Map(),vertices=new Set(),adj=new Map(),T=[];let vol=0,minArea=Infinity,topArea=0,maxRadius=0;
 for(let k=0;k<p.length;k+=3)maxRadius=Math.max(maxRadius,Math.hypot(p[k],p[k+2]));
 for(let k=0;k<I.length;k+=3){const v=Array.from(I.subarray(k,k+3)),q=v.map(j=>p.subarray(3*j,3*j+3));for(let i=0;i<3;i++){const a=v[i],b=v[(i+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),r=e.get(h)??[0,0];r[0]++;r[1]+=a<b?1:-1;e.set(h,r);vertices.add(a);if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a).add(b);adj.get(b).add(a);}
 const a=q[1].map((n,i)=>n-q[0][i]),b=q[2].map((n,i)=>n-q[0][i]),c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];minArea=Math.min(minArea,Math.hypot(...c)/2);vol+=(q[0][0]*c[0]+q[0][1]*c[1]+q[0][2]*c[2])/6;if(q.every(a=>Math.abs(a[1]-topY)<1e-6)){assert.ok(c[1]>0);T.push(q.flatMap(v=>[v[0],v[2]]));topArea+=c[1]/2;}}
 for(const r of e.values())assert.deepEqual(r,[2,0]);const stack=[I[0]],seen=new Set();while(stack.length){let u=stack.pop();if(seen.has(u))continue;seen.add(u);for(const v of adj.get(u))if(!seen.has(v))stack.push(v);}assert.equal(seen.size,vertices.size);assert.equal(seen.size,p.length/3);
 assert.ok(vol>0&&minArea>1e-9);return{chi:p.length/3-e.size+I.length/3,T,topArea,maxRadius};}
function hit(T,x,z){for(const [ax,az,bx,bz,cx,cz] of T){const det=(bx-ax)*(cz-az)-(bz-az)*(cx-ax),u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det,v=((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;if(u>=0&&v>=0&&u+v<=1)return true;}return false;}
function coverage(T,cx,cz,r){let n=0,hits=0;for(let j=0;j<50;j++)for(let i=0;i<50;i++){let x=cx+(2*(i+.5)/50-1)*r,z=cz+(2*(j+.5)/50-1)*r;if(Math.hypot(x-cx,z-cz)>=r)continue;n++;if(hit(T,x,z))hits++;}return hits/n;}
test('joined plate replaces exactly three upper bridge solids with one connected structural plate, preserves all other objects',()=>{
 let old=a.filter(x=>x.part!=='perforated-bridge'),next=b.filter(x=>x.part!=='six-bore-scalloped-plate');assert.deepEqual(next,old);assert.equal(a.length,17);assert.equal(b.length,15);assert.equal(new Set(b.map(o=>o.id)).size,15);const tri=b.reduce((s,x)=>s+x.mesh.indices.length/3,0);assert.equal(buildGpuScene({objects:b}).triangleCount,tri);assert.ok(tri<a.reduce((s,x)=>s+x.mesh.indices.length/3,0));
});
test('joined concave upper plate is one connected closed six-bore manifold, actual chamfers and support/pivot holes, substantial top area without blanketing gears',()=>{
 const o=b.find(x=>x.part==='six-bore-scalloped-plate'),q=meshAudit(o.mesh,1.28);assert.equal(q.chi,-10);assert.ok(q.maxRadius<4.23&&q.topArea>20);for(const d of WATCH_BRIDGES){assert.equal(hit(q.T,...d.pivot),false);assert.equal(hit(q.T,...d.foot),false);assert.equal(hit(q.T,d.pivot[0],d.pivot[1]-.28),true);}for(const [x,z,r] of [[-1.6,.15,1.44],[.245,.15,1.17],[1.955,.15,.72]])assert.ok(coverage(q.T,x,z,r)<.30);assert.equal(coverage(q.T,-.5,2.4,1.25),0);
 const Y=Array.from(o.mesh.positions).filter((_,i)=>i%3===1);assert.ok(Math.abs(Math.min(...Y)-1.05)<1e-6&&Math.abs(Math.max(...Y)-1.28)<1e-6);
});
test('concave polygon-with-holes plate builder works for unrelated shape and two real bores',()=>{
 const outline=[[-2,-1],[2,-1],[2,1],[.6,1],[.6,.25],[-.6,.25],[-.6,1],[-2,1]],bores=[{center:[-1,0],radius:.19},{center:[1,0],radius:.22}];for(const bevel of [0,.025]){let m=contouredMechanicalPlate({outline,bores,y0:2,y1:2.4,bevel,segments:32}),q=meshAudit(m,2.4);assert.equal(q.chi,-2);assert.ok(!hit(q.T,-1,0)&&!hit(q.T,1,0)&&!hit(q.T,0,.8)&&hit(q.T,0,-.5));}
 assert.throws(()=>contouredMechanicalPlate({outline,bores:[{center:[0,.2],radius:.3}]}),/bore intersects/);
});
