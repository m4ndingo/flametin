import test from 'node:test';
import assert from 'node:assert/strict';
import {iceCaveShell,iceStalactite} from '../src/ice-geometry.js';
import {vec3Cross as cross,vec3Sub as sub,vec3Dot as dot} from '../src/math.js';
const get=(m,i)=>Array.from(m.positions.subarray(i*3,i*3+3));
function triangles(m,fn){
 for(let j=0;j<m.indices.length;j+=3){
  const [a,b,c]=m.indices.subarray(j,j+3),p=get(m,a),q=get(m,b),r=get(m,c),normal=cross(sub(q,p),sub(r,p));
  assert.ok(Math.hypot(...normal)>1e-10,'nondegenerate');
  const avg=p.map((v,k)=>(v+q[k]+r[k])/3);
  fn(normal,avg,[a,b,c]);
 }
}
function topology(m){
 const edges=new Map();
 for(let j=0;j<m.indices.length;j+=3){
  for(let k=0;k<3;k++){
   const a=m.indices[j+k],b=m.indices[j+(k+1)%3],key=a<b?`${a},${b}`:`${b},${a}`;
   const e=edges.get(key)??{n:0,orientation:0};e.n++;e.orientation+=a<b?1:-1;edges.set(key,e);
  }
 }
 for(const e of edges.values())assert.ok(e.n===1||e.n===2&&e.orientation===0,'manifold winding');
 return [...edges.values()].filter(e=>e.n===1).length;
}
test('inward open cave shell, direction reversal and seeded asymmetric stratum relief',()=>{
 const width=z=>8+.6*Math.sin(z*.3),height=z=>5+.7*Math.cos(z*.2),centerX=z=>1.3*Math.sin(z*.1),floorY=z=>.2*Math.sin(z*.2);
 for(const [startZ,endZ] of [[8,-25],[-25,8]]){
  const opts={startZ,endZ,width,height,centerX,floorY,segments:48,rings:60,seed:9,roughness:.18,scallops:.13};
  const m=iceCaveShell(opts);
  assert.equal(m.indices.length/3,48*60*2);
  assert.equal(m.positions.length/3,49*61);
  assert.equal(topology(m),2*(48+60));
  for(let j=0;j<=60;j++){
   const z=startZ+(endZ-startZ)*j/60,first=get(m,j*49),last=get(m,j*49+48);
   assert.ok(Math.abs(first[2]-z)<1e-5&&Math.abs(last[2]-z)<1e-5);
   assert.ok(Math.abs(first[1]-floorY(z))<1e-5&&Math.abs(last[1]-floorY(z))<1e-5);
  }
  triangles(m,(n,p)=>assert.ok(dot(n,[p[0]-centerX(p[2]),p[1]-floorY(p[2]),0])<0,'interior-facing'));
  assert.deepEqual(m.positions,iceCaveShell(opts).positions);
  assert.notDeepEqual(m.positions,iceCaveShell({...opts,seed:10}).positions);
 }
});
test('neutral relief yields exact half elliptical arch and callback section dimensions',()=>{
 const m=iceCaveShell({startZ:0,endZ:-4,width:8,height:5,centerX:1,floorY:.3,segments:16,rings:8,roughness:0,scallops:0,archPower:1});
 assert.deepEqual(get(m,0).map(x=>Math.round(x*10)/10),[5,.3,0]);
 assert.deepEqual(get(m,8).map(x=>Math.round(x*10)/10),[1,5.3,0]);
 assert.deepEqual(get(m,16).map(x=>Math.round(x*10)/10),[-3,.3,0]);
 assert.throws(()=>iceCaveShell({width:()=>-1}),/width/);
 assert.throws(()=>iceCaveShell({startZ:2,endZ:2}),/length/);
});
test('closed, tapered icicles have no duplicate tip and correct outward winding',()=>{
 for(const sides of [6,12,24])for(const rings of [4,10]){
  const opts={length:2,radius:.24,sides,rings,seed:7,drift:[.2,-.12]};
  const m=iceStalactite(opts);
  assert.equal(m.indices.length/3,2*sides*rings);
  assert.equal(m.positions.length/3,sides*rings+2);
  assert.equal(topology(m),0);
  assert.equal(Array.from({length:m.positions.length/3},(_,i)=>get(m,i)[1]).filter(y=>y===-2).length,1);
  triangles(m,(n,p,ids)=>{
    // Surface areas near taper tip must point away from curved centerline, cap upward.
    if(ids.includes(sides*rings)){assert.ok(n[1]>0);return}
    const t=-p[1]/2;
    assert.ok(dot(n,[p[0]-.2*t*t,0,p[2]+.12*t*t])>0);
  });
  assert.deepEqual(m.positions,iceStalactite(opts).positions);
 }
 assert.throws(()=>iceStalactite({length:0}),/length/);
 assert.throws(()=>iceStalactite({rings:1}),/rings/);
});
test('smooth glacial profile reduces high-frequency normal disagreement without extra geometry',()=>{
 const opts={startZ:8,endZ:-19.5,
  width:(z,t)=>8.1+.60*Math.sin(z*.19+1.5)+.40*Math.sin(z*.44)+1.55*t-.20*Math.exp(-(((z+10)/3)**2)),
  height:(z,t)=>5.35+.56*Math.sin(z*.15-1)+.40*Math.sin(z*.39+1.1)+2.05*t,
  centerX:(z,t)=>.24*Math.sin(z*.18)+5.65*Math.max(0,t)**1.72,
  floorY:-.24,segments:156,rings:218,roughness:.20,scallops:.15,archPower:.72,seed:71};
 const legacy=iceCaveShell(opts),same=iceCaveShell({...opts,profile:'legacy'}),smooth=iceCaveShell({...opts,profile:'smooth'});
 assert.deepEqual(legacy.positions,same.positions,'default legacy geometry exact');
 assert.equal(legacy.indices.length,smooth.indices.length);
 assert.equal(legacy.positions.length,smooth.positions.length);
 assert.notDeepEqual(legacy.positions,smooth.positions);
 function disagreement(m){
  const angles=[];let backward=0;
  triangles(m,(face,p,ids)=>{
    const len=Math.hypot(...face);
    for(const id of ids){
      const cosine=dot(face,m.normals.subarray(id*3,id*3+3))/len;
      if(cosine<0)backward++;
      angles.push(Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI);
    }
  });
  angles.sort((a,b)=>a-b);
  return {backward,p95:angles[Math.floor(.95*angles.length)],max:angles.at(-1)};
 }
 const a=disagreement(legacy),b=disagreement(smooth);
 assert.ok(a.backward>0&&a.p95>15,'legacy steep profile control');
 assert.equal(b.backward,0);
 assert.ok(b.p95<6&&b.max<18,'smooth profile maintains accurate normals');
 // Keep real macro-relief rather than simply replacing the cave with a tube.
 const neutral=iceCaveShell({...opts,profile:'smooth',roughness:0,scallops:0});
 assert.ok(smooth.positions.some((value,j)=>j%3!==2&&Math.abs(value-neutral.positions[j])>.3));
 assert.throws(()=>iceCaveShell({...opts,profile:'unknown'}),/profile/);
});
test('sculpted opt-in oblique strata preserve triangle budget, smooth/legacy modes and valid normals',()=>{
 const opts={startZ:8,endZ:-19.5,
  width:(z,t)=>8.1+.60*Math.sin(z*.19+1.5)+.40*Math.sin(z*.44)+1.55*t-.20*Math.exp(-(((z+10)/3)**2)),
  height:(z,t)=>5.35+.56*Math.sin(z*.15-1)+.40*Math.sin(z*.39+1.1)+2.05*t,
  centerX:(z,t)=>.24*Math.sin(z*.18)+5.65*Math.max(0,t)**1.72,
  floorY:-.24,segments:156,rings:218,roughness:.29,scallops:.20,archPower:.78,seed:71};
 const smooth=iceCaveShell({...opts,profile:'smooth'});
 const legacy=iceCaveShell({...opts,profile:'legacy'});
 for(const profile of ['legacy','smooth']){
  const original=profile==='legacy'?legacy:smooth;
  assert.deepEqual(original.positions,iceCaveShell({...opts,profile,strataAmplitude:.17,strataFrequency:3.8}).positions);
  assert.deepEqual(original.normals,iceCaveShell({...opts,profile,strataAmplitude:0,strataFrequency:.5}).normals);
 }
 const sculpted=iceCaveShell({...opts,profile:'sculpted',strataAmplitude:.13});
 const unbanded=iceCaveShell({...opts,profile:'sculpted',strataAmplitude:0});
 assert.equal(sculpted.indices.length,smooth.indices.length);
 assert.deepEqual(sculpted.indices,smooth.indices);
 assert.deepEqual(sculpted.positions,iceCaveShell({...opts,profile:'sculpted',strataAmplitude:.13}).positions);
 const delta=sculpted.positions.some((value,j)=>j%3!==2&&Math.abs(value-unbanded.positions[j])>.35);
 assert.ok(delta,'strata should be visible macro geometry, not only a normal perturbation');
 const angle=[];
 triangles(sculpted,(face,p,ids)=>{
  const len=Math.hypot(...face);
  for(const id of ids){
   const n=sculpted.normals.subarray(id*3,id*3+3),d=dot(face,n)/(len*Math.hypot(...n));
   assert.ok(d>0,'no reversed face corner');
   angle.push(Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI);
  }
 });
 angle.sort((a,b)=>a-b);
 assert.ok(angle[Math.floor(angle.length*.95)]<12);
 assert.ok(angle.at(-1)<45);
 assert.throws(()=>iceCaveShell({...opts,profile:'sculpted',strataAmplitude:.5}),/strataAmplitude/);
});
