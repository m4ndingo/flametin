import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGpuScene} from '../src/gpu-scene.js';
import {box,mesh} from '../src/geometry.js';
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
function trace(scene,o,d,brute=false){
  let hit=Infinity;
  if(brute){for(let i=0;i<scene.triangleCount;i++)hit=Math.min(hit,rayTriangle(scene.triangles,o,d,i));return hit;}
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
    if(n){for(let i=start;i<start+n;i++)hit=Math.min(hit,rayTriangle(scene.triangles,o,d,i));}
    else stack.push(start,start+1);
  }
  return hit;
}
function validateNodes(s){
  assert.equal(s.nodes.byteLength,s.nodeCount*32);
  assert.equal(s.triangles.length,s.triangleCount*24);
  assert.equal(s.materials.length,s.materialCount*8);
  const f=new Float32Array(s.nodes),u=new Uint32Array(s.nodes),visited=new Set(),triangles=new Uint8Array(s.triangleCount),stack=[0];
  while(stack.length){
    const i=stack.pop(),n=i*8;
    assert(i<s.nodeCount&&!visited.has(i),'tree must be acyclic');
    visited.add(i);
    for(let k=0;k<3;k++)assert(Number.isFinite(f[n+k])&&Number.isFinite(f[n+k+4])&&f[n+k]<=f[n+k+4]);
    const start=u[n+3],count=u[n+7];
    if(count){
      assert(start+count<=s.triangleCount);
      for(let j=start;j<start+count;j++){assert.equal(triangles[j],0);triangles[j]=1;}
    }else{
      for(let j=start;j<=start+1;j++){
        assert(j<s.nodeCount);
        for(let k=0;k<3;k++)assert(f[j*8+k]>=f[n+k]&&f[j*8+k+4]<=f[n+k+4]);
        stack.push(j);
      }
    }
  }
  assert.equal(visited.size,s.nodeCount);assert(triangles.every(x=>x===1));
}
test('WebGPU packing: reflected/non-uniform TRS, linear material, valid normals, deterministic BVH',()=>{
  const shape=mesh([0,0,0,1,0,1,0,1,1],[0,1,2]),frame={objects:[
    {mesh:shape,material:{color:'#808080',kind:'copper',metallic:.8,roughness:.2},position:[1,2,3],scale:[-2,3,.5]},
    {mesh:box(),material:{color:[.2,.3,.4]},position:[0,0,0]},
    {mesh:box(),visible:false}
  ]};
  const s=buildGpuScene(frame,{leafSize:2}),b=buildGpuScene(frame,{leafSize:2});
  assert.equal(s.triangleCount,13);assert.equal(s.materialCount,2);
  assert(Math.abs(s.materials[0]-.21586)<.00001);
  assert.equal(s.materials[7],4);
  assert.deepEqual(s.triangles,b.triangles);assert.deepEqual(s.nodes,b.nodes);
  for(let i=0;i<s.triangleCount;i++){
    const j=i*24,a=s.triangles.subarray(j+4,j+7),b=s.triangles.subarray(j+8,j+11);
    const c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    for(let k=12;k<=20;k+=4){
      const n=s.triangles.subarray(j+k,j+k+3);
      assert(Math.abs(Math.hypot(...n)-1)<1e-5);
      assert(n[0]*c[0]+n[1]*c[1]+n[2]*c[2]>0);
    }
  }
  validateNodes(s);
});
test('WebGPU BVH matches brute intersections on actual KINEMA and ALTA frame',()=>{
  for(const id of ['kinema','alta']){
    const frame=films.find(f=>f.id===id).frame(2.8),scene=buildGpuScene(frame);
    validateNodes(scene);
    const eye=frame.camera.eye,target=frame.camera.target;
    for(let k=0;k<18;k++){
      const d=target.map((v,i)=>v-eye[i]+(i===0?((k%6)-2.5)*1.5:i===1?(Math.floor(k/6)-1)*1.3:0));
      const l=Math.hypot(...d),unit=d.map(v=>v/l),a=trace(scene,eye,unit),b=trace(scene,eye,unit,true);
      assert(a===b||Math.abs(a-b)<1e-6, id+' ray '+k+' mismatch '+a+' vs '+b);
    }
  }
});
test('WebGPU rejects excessive scene budgets and skips degenerate input',()=>{
  const frame={objects:[{mesh:box(),material:{color:[1,0,0]}}]};
  assert.throws(()=>buildGpuScene(frame,{maxTriangles:2}),/budget exceeded/);
  const shape=mesh([0,0,0,0,1,0,1,0,0],[0,1,2,0,0,1]);
  const s=buildGpuScene({objects:[{mesh:shape}]});
  assert.equal(s.triangleCount,1);assert.equal(s.skippedDegenerate,1);
});
