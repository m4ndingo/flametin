import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGpuAnimation} from '../src/gpu-animation.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {box} from '../src/geometry.js';
import {films} from '../examples/films.js';

function rayTriangle(t,o,d,id){
  const i=id*24,ax=t[i],ay=t[i+1],az=t[i+2];
  const bx=t[i+4],by=t[i+5],bz=t[i+6],cx=t[i+8],cy=t[i+9],cz=t[i+10];
  const px=d[1]*cz-d[2]*cy,py=d[2]*cx-d[0]*cz,pz=d[0]*cy-d[1]*cx;
  const det=bx*px+by*py+bz*pz;if(Math.abs(det)<1e-9)return Infinity;
  const x=o[0]-ax,y=o[1]-ay,z=o[2]-az,u=(x*px+y*py+z*pz)/det;if(u<0||u>1)return Infinity;
  const qx=y*bz-z*by,qy=z*bx-x*bz,qz=x*by-y*bx;
  const v=(d[0]*qx+d[1]*qy+d[2]*qz)/det;if(v<0||u+v>1)return Infinity;
  const dist=(cx*qx+cy*qy+cz*qz)/det;return dist>1e-6?dist:Infinity;
}
function trace(scene,o,d){
  let hit=Infinity,tri=-1;
  const f=new Float32Array(scene.nodes),u=new Uint32Array(scene.nodes),stack=[0];
  while(stack.length){
    const id=stack.pop(),node=id*8;
    let lo=0,hi=hit;
    for(let i=0;i<3;i++){
      if(Math.abs(d[i])<1e-12){if(o[i]<f[node+i]||o[i]>f[node+4+i]){hi=-1;break;}}
      else{const a=(f[node+i]-o[i])/d[i],b=(f[node+4+i]-o[i])/d[i];lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)break;}
    }
    if(lo>hi)continue;
    const start=u[node+3],n=u[node+7];
    if(n){for(let i=start;i<start+n;i++){const t=rayTriangle(scene.triangles,o,d,i);if(t<hit){hit=t;tri=i;}}}
    else stack.push(start,start+1);
  }
  return {hit,material:tri<0?null:[...scene.materials.subarray(scene.triangles[tri*24+3]*8,scene.triangles[tri*24+3]*8+8)]};
}
function cloneScene(s){return {...s,triangles:s.triangles.slice(),nodes:s.nodes.slice(0),materials:s.materials.slice()};}
function patch(s,update){
  assert(update.optimized);
  for(const w of update.writes){
    assert.equal(w.offset%4,0);assert.equal(w.data.byteLength%4,0);
    const dst=w.buffer==='nodes'?new Uint8Array(s.nodes):new Uint8Array(s[w.buffer].buffer);
    const src=w.data instanceof ArrayBuffer?new Uint8Array(w.data):new Uint8Array(w.data.buffer,w.data.byteOffset,w.data.byteLength);
    assert(w.offset+src.byteLength<=dst.byteLength,'dynamic write within allocation');
    dst.set(src,w.offset);
  }
  for(const k of ['nodeCount','triangleCount','materialCount'])s[k]=update[k];
}
function validate(s){
  const f=new Float32Array(s.nodes),u=new Uint32Array(s.nodes);
  const stack=[0],seen=new Uint8Array(s.nodeCount),seenTri=new Uint8Array(s.triangleCount);
  let num=0;
  while(stack.length){
    const i=stack.pop(),n=i*8;assert(i<s.nodeCount&&!seen[i],'valid and reachable node');
    seen[i]=1;num++;
    for(let k=0;k<3;k++)assert(Number.isFinite(f[n+k])&&Number.isFinite(f[n+k+4])&&f[n+k]<=f[n+k+4]);
    const start=u[n+3],count=u[n+7];
    if(count){
      assert(start+count<=s.triangleCount);
      for(let j=start;j<start+count;j++){assert.equal(seenTri[j],0);seenTri[j]=1;}
    }else{
      for(let j=start;j<=start+1;j++){
        assert(j<s.nodeCount);
        for(let k=0;k<3;k++)assert(f[j*8+k]>=f[n+k]&&f[j*8+k+4]<=f[n+k+4]);
        stack.push(j);
      }
    }
  }
  assert.equal(num,s.nodeCount);assert(seenTri.every(x=>x===1));
}
test('ALTA GPU static / dynamic plan matches full BVH including materials on moving poses',()=>{
  const film=films.find(f=>f.id==='alta'),plan=prepareGpuAnimation({film});
  assert(plan.optimized);assert.equal(plan.dynamicObjects,3);
  assert(plan.staticTriangles>450000);assert(plan.dynamicTriangleCapacity<6000);
  const combined=cloneScene(plan.initialScene);
  validate(combined);
  for(const index of [0,119,239,37]){
    const update=plan.update(index);patch(combined,update);validate(combined);
    const f=update.frame,full=buildGpuScene(f);
    assert.equal(full.triangleCount,combined.triangleCount);
    // Directed rays sample general scene and exact observatory center area.
    for(let k=0;k<32;k++){
      const origin=f.camera.eye,target=f.camera.target;
      const d=target.map((v,i)=>v-origin[i]+(i===0?((k%8)-3.5)*.8:i===1?(Math.floor(k/8)-1.5)*.85:0));
      const l=Math.hypot(...d),unit=d.map(v=>v/l),a=trace(combined,origin,unit),b=trace(full,origin,unit);
      assert(Math.abs(a.hit-b.hit)<1e-6||a.hit===b.hit,'ray '+k+' mismatch '+a.hit+' vs '+b.hit);
      assert.deepEqual(a.material,b.material);
    }
    assert(update.writes.reduce((n,w)=>n+w.data.byteLength,0)<700000);
  }
  // Update writes must not mutate initial GPU buffers, which may be reused.
  const baseline=cloneScene(plan.initialScene);validate(baseline);
  const firstFrame=film.frame(0);
  const d=firstFrame.camera.target.map((x,k)=>x-firstFrame.camera.eye[k]),l=Math.hypot(...d);
  assert.deepEqual(trace(baseline,firstFrame.camera.eye,d.map(x=>x/l)),
    trace(buildGpuScene(firstFrame),firstFrame.camera.eye,d.map(x=>x/l)));
});
test('static-only plans skip geometry writes and invalidate changed immutable transform',()=>{
  const mesh=box(),o={mesh,position:[0,0,0]},frames=[{objects:[o]},{objects:[{...o}]}];
  const p=prepareGpuAnimation(frames);assert(p.optimized&&p.staticOnly);assert.deepEqual(p.update(1).writes,[]);
  frames[1].objects[0].position=[1,0,0];
  const changed=p.update(1);assert(!changed.optimized);assert(changed.scene);
  assert(!p.update(0).optimized,'retired plan cannot resume stale patches');
});
test('topology count and prepared budget fallback without stale optimized patches',()=>{
  const mesh=box(),o={mesh,position:[0,0,0]};
  assert(!prepareGpuAnimation([{objects:[o]},{objects:[o,o]}]).optimized);
  const p=prepareGpuAnimation([{objects:[o,{...o,position:[2,0,0]}]},{objects:[o,{...o,visible:false}]}]);
  assert(p.optimized);
  const empty=p.update(1);assert(!empty.optimized);assert.equal(empty.scene.triangleCount,12);
});
