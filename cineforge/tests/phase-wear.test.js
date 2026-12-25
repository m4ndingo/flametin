import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGpuScene,MATERIAL_KIND} from '../src/gpu-scene.js';
import {rasterMaterialKind} from '../src/renderer.js';
import {withSurfacePhase} from '../src/surface-phase.js';
import {createProjectCatalog} from '../src/project-catalog.js';
import {film as prior} from '../examples/research-nautilus-material.js';
import {film as candidate} from '../examples/research-nautilus-wear.js';
test('phase wear material is agnostic to mesh, and requires one phase per vertex',()=>{
 const raw={positions:new Float32Array([0,0,0,1,0,0,0,1,0]),normals:new Float32Array([0,0,1,0,0,1,0,0,1]),indices:new Uint32Array([0,1,2])};
 const mesh=withSurfacePhase(raw,[0,3,7]);
 for(const kind of ['phase-pigment-worn','phase-laminate-worn']){
  const material={kind,color:[.4,.7,.8],grain:.6};assert.equal(MATERIAL_KIND[kind],rasterMaterialKind(kind));
  const pack=m=>buildGpuScene({objects:[{mesh:m,material}]});
  assert.deepEqual([15,19,23].map(i=>pack(mesh).triangles[i]),[0,3,7]);
  assert.throws(()=>pack(raw),/surface phase/);
 }
});
test('NAUTILUS wear changes only kind; exact geometry/BVH/phase, entry point works',async()=>{
 const a=prior.frame(4),b=candidate.frame(4);
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);
 assert.equal(a.objects.length,b.objects.length);
 let changes=0;for(let i=0;i<a.objects.length;i++){const x=a.objects[i],y=b.objects[i];assert.equal(x.mesh,y.mesh);assert.deepEqual(x.position,y.position);assert.deepEqual(x.rotation,y.rotation);assert.deepEqual(x.scale,y.scale);if(x===y)continue;changes++;assert.deepEqual({...x.material,kind:y.material.kind},y.material);}
 assert.equal(changes,10);
 const pa=buildGpuScene(a),pb=buildGpuScene(b);assert.deepEqual(pa.triangles,pb.triangles);assert.deepEqual(new Uint8Array(pa.nodes),new Uint8Array(pb.nodes));assert.equal(pb.triangleCount,158792);
 assert.equal(pa.materials.length,pb.materials.length);for(let i=0;i<pa.materials.length;i++){const x=pa.materials[i],y=pb.materials[i];assert.equal(y,i%8===7&&x===20?22:i%8===7&&x===21?23:x);}
 const cat=createProjectCatalog();await cat.loadModule('research-nautilus-wear.js');assert.equal(cat.find('nautilus-wear').duration,prior.duration);
});
