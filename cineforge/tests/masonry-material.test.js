import test from 'node:test';
import assert from 'node:assert/strict';
import {MATERIAL_KIND,buildGpuScene} from '../src/gpu-scene.js';
import {traceWGSL,traceCompatibilityWGSL} from '../src/webgpu-shaders.js';
import {box} from '../src/geometry.js';
test('aged masonry material kinds explicitly opt in; old material IDs remain stable',()=>{
  const kinds=['default','sandstone','weathered-rock','wet-rock','wood','masonry','aged-plaster',16,17];
  const objects=kinds.map((kind,i)=>({mesh:box(),position:[i,0,0],material:{kind,color:[.4,.4,.4],grain:.85}}));
  const s=buildGpuScene({objects});
  assert.equal(MATERIAL_KIND.masonry,16);
  assert.equal(MATERIAL_KIND['aged-plaster'],17);
  assert.equal(s.materialCount,7);
  assert.deepEqual(Array.from({length:7},(_,i)=>s.materials[i*8+7]),[0,2,3,14,15,16,17]);
});
test('native and compatibility shader use identical opt-in surface logic',()=>{
  const surface=code=>code.slice(code.indexOf('fn organicSurface('),code.indexOf('fn sky('));
  const a=surface(traceWGSL),b=surface(traceCompatibilityWGSL);
  assert.equal(a,b);
  assert.match(a,/if\(kind<9u\)\{return Surface\(baseAt\(m,q\),n,m.props.x\);\}/);
  assert.match(a,/else if\(kind==16u\)/);
  assert.match(a,/else if\(kind==17u\)/);
  assert.match(a,/band\(38\.0,footprint\)/);
  assert.match(a,/bumpNormal\(n,gn,v,grad\)/);
});
