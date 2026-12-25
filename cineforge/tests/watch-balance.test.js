import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWatchBalance,createBalanceWheelMesh,createHairspringMesh,createPivotJewelMesh} from '../src/watch-balance.js';
const range=(m,k)=>{let lo=Infinity,hi=-Infinity;for(let i=k;i<m.positions.length;i+=3){lo=Math.min(lo,m.positions[i]);hi=Math.max(hi,m.positions[i]);}return [lo,hi];};
const radius=m=>{let lo=Infinity,hi=0;for(let i=0;i<m.positions.length;i+=3){let r=Math.hypot(m.positions[i],m.positions[i+2]);lo=Math.min(lo,r);hi=Math.max(hi,r);}return [lo,hi];};
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,JSON.stringify({a,b,tol}));
function topology(m){
 const p=m.positions,i=m.indices,edges=new Map(),vertices=new Set(),adj=new Map();let volume=0,minArea=Infinity;
 for(let j=0;j<i.length;j+=3){const t=[i[j],i[j+1],i[j+2]],q=t.map(x=>[p[x*3],p[x*3+1],p[x*3+2]]),[a,b,c]=q,u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]);
  const area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;minArea=Math.min(minArea,area);
  volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
  for(let k=0;k<3;k++){
   const x=t[k],y=t[(k+1)%3];vertices.add(x);vertices.add(y);
   const id=x<y?x+':'+y:y+':'+x,o=edges.get(id)??{n:0,sign:0};o.n++;o.sign+=x<y?1:-1;edges.set(id,o);
   let a=adj.get(x);if(!a)adj.set(x,a=[]);a.push(y);let b=adj.get(y);if(!b)adj.set(y,b=[]);b.push(x);
  }
 }
 assert.ok(minArea>1e-10,'non-degenerate triangle');assert.ok(volume>0,'outward orientation');
 assert.ok([...edges.values()].every(o=>o.n===2&&o.sign===0),'closed indexed manifold with consistent winding');
 assert.equal(vertices.size,p.length/3,'no unreferenced vertices');
 let connected=0,visited=new Set();for(const x of vertices)if(!visited.has(x)){connected++;const q=[x];visited.add(x);for(let j=0;j<q.length;j++)for(const y of adj.get(q[j]))if(!visited.has(y)){visited.add(y);q.push(y);}}
 return {euler:vertices.size-edges.size+i.length/3,volume,connected,minArea};
}
const hash=m=>{const h=createHash('sha256');for(const a of [m.positions,m.normals,m.indices])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));return h.digest('hex');};
test('balance profile is one connected closed pierced solid, three openings plus axle bore',()=>{
 for(const r of ['baseline','refined']){
  const m=createBalanceWheelMesh({revision:r}),t=topology(m);assert.equal(t.connected,1);assert.equal(t.euler,-6);near(radius(m)[0],.07);near(radius(m)[1],1.25);near(range(m,1)[0],0);near(range(m,1)[1],.18);
 }
 const a=createBalanceWheelMesh(),b=createBalanceWheelMesh({revision:'refined'});assert.notEqual(hash(a),hash(b));assert.ok(b.indices.length>a.indices.length);
});
test('hairspring real closed ribbon, pitch separation, fixed outer anchor, radial width and vertical stack',()=>{
 const o={innerRadius:.205,outerRadius:.87,width:.016,height:.038,y:1.035,turns:6.125,samplesPerTurn:104},m=createHairspringMesh(o),q=topology(m);
 assert.equal(q.connected,1);assert.equal(q.euler,2);near(range(m,1)[0],o.y);near(range(m,1)[1],o.y+o.height);
 const pitch=(o.outerRadius-o.innerRadius)/o.turns;assert.ok(pitch>6*o.width);
 const n=m.positions.length/3,j=(n-4)*3,last=m.positions.subarray(j);near((last[0]+last[3])*.5,-o.outerRadius);near((last[2]+last[5])*.5,0);
 assert.throws(()=>createHairspringMesh({...o,width:pitch}),/spring shape/);
});
test('true annular jewelled bearing and consistent A/B geometry pose/material/identity',()=>{
 const jewel=createPivotJewelMesh({bore:.032,radius:.118});const q=topology(jewel);assert.equal(q.connected,1);assert.equal(q.euler,0);near(radius(jewel)[0],.032);near(radius(jewel)[1],.118);
 const a=createWatchBalance(0,{revision:'baseline'}),b=createWatchBalance(4,{revision:'refined'});assert.equal(a.length,30);assert.equal(a.length,b.length);
 assert.deepEqual(a.map(o=>o.id),b.map(o=>o.id));
 assert.deepEqual(a.map(o=>[o.position,o.rotation,o.scale,o.material]),b.map(o=>[o.position,o.rotation,o.scale,o.material]));
 for(const part of [...a,...b])topology(part.mesh);
 for(const rev of [a,b]){const by=id=>rev.find(o=>o.id==='h-balance-'+id);
  near(range(by('wheel').mesh,1)[0]+by('wheel').position[1],.8);
  near(range(by('hub-sleeve').mesh,1)[0],.8);near(radius(by('hub-sleeve').mesh)[1],radius(by('wheel').mesh)[0]);
  near(radius(by('hub-sleeve').mesh)[0],radius(by('pivot').mesh)[1]);
  assert.ok(range(by('hairspring').mesh,1)[0]>range(by('wheel').mesh,1)[1]+by('wheel').position[1]);
  assert.ok(range(by('hairspring').mesh,1)[1]<range(by('cock').mesh,1)[0]);
  for(const [x,z,id,y] of [[-1.6,.15,'a',.58],[.245,.15,'b',.88],[1.955,.15,'c',.88]]){
   const seat=by('train-'+id+'-seat'),shaft=by('train-'+id+'-shaft');near(seat.position[0],x);near(seat.position[2],z);
   near(range(shaft.mesh,1)[0],y);near(range(shaft.mesh,1)[1],1.355);
   assert.ok(radius(shaft.mesh)[1]<radius(by('train-'+id+'-jewel').mesh)[0]);
  }
 }
 assert.equal(hash(b[0].mesh),hash(createWatchBalance(9,{revision:'refined'})[0].mesh));
});
test('custom center and radius, no gear seats and invalid arguments',()=>{
 const o=createWatchBalance(0,{id:'custom',center:[4,7],radius:1.6,baseY:2,pivots:[]});assert.equal(o.length,21);assert.deepEqual(o[0].position,[4,2.8,7]);near(radius(o[0].mesh)[1],1.6);
 assert.ok(o.every(a=>a.id.startsWith('custom-')));assert.throws(()=>createWatchBalance(0,{revision:'invalid'}),/options/);assert.throws(()=>createWatchBalance(0,{pivots:[{id:'p',center:[0,0],axleTop:1.4}]}),/pivot descriptor/);
});
