import {preC116PointShadowSource} from './c116-point-shadow-frozen-source.mjs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {extendedLightingTraceWGSL} from '../src/extended-lighting-wgsl.js';
import {makeRectTraceWGSL} from '../src/rect-light-wgsl.js';
import {finiteVolumeTraceWGSL} from '../src/finite-medium-local-wgsl.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {box} from '../src/geometry.js';
import {cpuAnyHit,buildBvhEscapes} from '../src/gpu-compat.js';
const bases=[traceWGSL,traceCompatibilityWGSL,traceDirectionalCompatibilityWGSL,traceNearCompatibilityWGSL];
const count=(s,a)=>s.split(a).length-1;
function visibilitySource(s){const a=s.indexOf('fn pointVisible('), b=s.indexOf('fn pointDirect(',a);assert.ok(a>=0&&b>a);return s.slice(a,b).trim();}
function directSource(s){const a=s.indexOf('fn pointDirect('),b=s.indexOf('fn pointLights(',a);assert.ok(a>=0&&b>a);return s.slice(a,b).trim();}
const sha=s=>createHash('sha256').update(s).digest('hex');
// Visibility uses the original scaled offset and source triangle exclusion,
// and no centimeter-sized endpoint omission. q-based photometry stays independent.
test('all stock WGSL traversals share one finite point visibility implementation',()=>{
 const vis=visibilitySource(traceWGSL),direct=directSource(traceWGSL);
 for(const source of bases){
  assert.equal(visibilitySource(source),vis);assert.equal(directSource(source),direct);assert.equal(count(source,'fn pointVisible('),1);
  assert.match(vis,/let origin=rayOffset\(q,side\);let z=lightPos-origin;let len=length\(z\);/);
  assert.match(vis,/let eps=max\(0\.000002,len\*0\.000002\);/);assert.match(vis,/if\(len<=eps\)\{return false;\}/);
  assert.match(vis,/intersect\(origin,z\/len,len-eps,true,source\)\.index==MISS/);
  assert.equal(count(direct,'!pointVisible('),2);assert.match(direct,/if\(!pointVisible\(q,-gn,light.positionPower.xyz,source\)\)/);assert.match(direct,/if\(!pointVisible\(q,gn,light.positionPower.xyz,source\)\)/);
  assert.doesNotMatch(direct,/dist-\.018/);assert.match(direct,/let dist=sqrt\(d2\);let l=delta\/dist;/);assert.match(direct,/let strength=light.color.xyz\*\(light.positionPower.w\/max\(d2,.0625\)\);/);assert.match(direct,/leafTransmit\(base\)\*\.24\*\(-ni\)\/PI\*strength/);
 }
});
test('existing extended/spot, finite and Rect scopes keep their own unchanged visibility',()=>{
 for(const source of bases){
  assert.equal(extendedLightingTraceWGSL(source,false),source);assert.equal(makeRectTraceWGSL(source,false),source);
  const ext=extendedLightingTraceWGSL(source,true),rect=makeRectTraceWGSL(source,true);
  const direct=ext.slice(ext.indexOf('fn extPointDirect('),ext.indexOf('fn extPointLights('));assert.match(direct,/len-eps,true,source/);assert.doesNotMatch(direct,/pointVisible\(/);
  assert.match(rect,/dist-endpointEps,true,source/);assert.equal(count(rect,'fn pointVisible('),1);
 }
 assert.equal(sha(preC116PointShadowSource(finiteVolumeTraceWGSL())),'14c0bb9713ddf0286751a0f43567aba109ff6ea3f4d97016c7932249271fa826');
});
test('historical projection restores exact prior shader; helper, duplicate and unrelated mutation cannot be hidden',()=>{
 const prior='7d8e3a112f7c2e4884b3e6156a4dc9aad0c22feb9003df6c9db14ee377bd94f1';
 assert.equal(sha(preC116PointShadowSource(traceWGSL)),prior);assert.notEqual(sha(traceWGSL),prior);
 assert.throws(()=>preC116PointShadowSource(traceWGSL.replace('len*0.000002','len*0.000003')));
 assert.throws(()=>preC116PointShadowSource(traceWGSL+'\nfn pointVisible('));
 assert.throws(()=>preC116PointShadowSource(traceWGSL.replace('if(!pointVisible(q,-gn','if(!pointVisible(q, gn')));
 const unrelated=traceWGSL.replace('const PI: f32 = 3.14159265359;','const PI: f32 = 3.14159;');assert.notEqual(sha(preC116PointShadowSource(unrelated)),prior);
});
test('actual packed thin blockers near light endpoint are inside corrected segment, behind blockers are outside (CPU oracle, not shader execution)',()=>{
 const material={kind:'default',color:[.3,.3,.3],roughness:.5,metallic:0,grain:0};
 // The test scene contains only an opaque plate, while q is an independently
 // chosen mathematical receiver. CPU any-hit and escape path are independent
 // geometric witnesses. Keep the receiver offset and small endpoint threshold.
 const q=[0,0,0],n=[0,1,0],light=[.125,2,0],oldDelta=light.map((x,i)=>x-q[i]),oldDist=Math.hypot(...oldDelta),oldD=oldDelta.map(x=>x/oldDist),origin=q.map((x,i)=>x+.000035*n[i]),delta=light.map((x,i)=>x-origin[i]),len=Math.hypot(...delta),d=delta.map(x=>x/len),eps=Math.max(.000002,len*.000002);
 for(const [offset,expectedOld,expectedNew] of [[-.025,true,true],[-.005,false,true],[+.005,false,false],[+.025,false,false]]){
  const scene=buildGpuScene({objects:[{id:'opaque-plate',mesh:box(.04,.001,.04),position:[.125,2+offset,0],material,castShadow:true}]});
  const esc=buildBvhEscapes(scene.nodes,scene.nodeCount);
  for(const links of [null,esc]){assert.equal(cpuAnyHit(scene,origin,oldD,Math.max(.0001,oldDist-.018),links),expectedOld);assert.equal(cpuAnyHit(scene,origin,d,len-eps,links),expectedNew);}
 }
});
