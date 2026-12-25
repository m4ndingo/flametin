import test from 'node:test';
import assert from 'node:assert/strict';
import {createLinenCloth,createLinenSurface,linenContactHeight} from '../src/linen-geometry.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const opts={id:'ceramica-linen',center:[.16,0,.08],width:.52,length:.48,seed:285,flatZones:[{center:[0,-.025],radius:.115,fade:.035}],thickness:.0035};
function closed(m){const edges=new Map();for(let j=0;j<m.indices.length;j+=3){const q=Array.from(m.indices.subarray(j,j+3));for(let k=0;k<3;k++){const a=q[k],b=q[(k+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),v=edges.get(h)??[0,0];v[0]++;v[1]+=a<b?1:-1;edges.set(h,v);}}assert.ok([...edges.values()].every(v=>v[0]===2&&v[1]===0),'closed consistently oriented mesh');}
test('linen deterministic closed shell, both actual physical sides and real seam threads',()=>{
 for(const revision of ['baseline','refined']){const a=createLinenCloth({...opts,revision}),b=createLinenCloth({...opts,revision});assert.deepEqual(a,b);assert.equal(a.length,2);closed(a[0].mesh);assert.ok(a.every(o=>o.mesh.positions.every(Number.isFinite)&&o.mesh.normals.every(Number.isFinite)));const scene=buildGpuScene({objects:a});assert.equal(scene.triangleCount,a.reduce((s,o)=>s+o.mesh.indices.length/3,0));}
});
test('table contact and protected saucer footprint remain planar; no folds through table or tableware',()=>{
 const s=createLinenSurface(opts),a=createLinenCloth(opts)[0].mesh,p=a.positions;let contact=0,max=-Infinity,protectedCount=0;const topCount=(112+1)*(104+1);
 for(let k=0;k<p.length;k+=3){const x=p[k],y=p[k+1],z=p[k+2];assert.ok(y>=-1e-8);max=Math.max(max,y);if(y===0)contact++;if(k/3<topCount&&Math.hypot(x-.16,z-.055)<.10){protectedCount++;assert.ok(Math.abs(y-.0035)<1e-7);}}
 assert.ok(contact>1000&&protectedCount>1000);assert.ok(max<.035);assert.equal(s.contactY,linenContactHeight(0,.0035));assert.equal(s.map(.5,.5).top[1],.0035);
});
test('refinement adds genuine relief while preserving cloth ID, material, contact height and footprint',()=>{
 const a=createLinenCloth({...opts,revision:'baseline'}),b=createLinenCloth({...opts,revision:'refined'});assert.deepEqual(a.map(o=>[o.id,o.material,o.position]),b.map(o=>[o.id,o.material,o.position]));assert.ok(b[0].mesh.indices.length>a[0].mesh.indices.length);assert.equal(a[1].mesh.indices.length,b[1].mesh.indices.length);const ar=createLinenSurface({...opts,revision:'baseline'}),br=createLinenSurface(opts);let different=0;for(let i=0;i<30;i++)for(let j=0;j<30;j++){const v=ar.map(i/29,j/29),w=br.map(i/29,j/29);assert.equal(v.x,w.x);assert.equal(v.z,w.z);if(v.top[1]!==w.top[1])different++;if(v.flat)assert.equal(v.top[1],w.top[1]);}assert(different>300);
});
