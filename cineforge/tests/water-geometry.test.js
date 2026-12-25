import test from 'node:test';import assert from 'node:assert/strict';import {mesh} from '../src/geometry.js';import {dampWaterGeometry} from '../src/water-geometry.js';
test('horizontal water damping preserves topology XZ material and other objects, updates normals and caches meshes',()=>{
 const m=mesh([0,0,0,1,.1,0,0,-.1,1],[0,2,1]),water={mesh:m,material:{kind:'water',color:[.2,.3,.2]}},stone={mesh:m,material:{kind:'stone'}},f={objects:[water,stone],camera:{}};
 assert.strictEqual(dampWaterGeometry(f,{strength:1}),f);
 const a=dampWaterGeometry(f,{strength:.2,level:0});
 assert.equal(a.objects[0].mesh.positions[4],Math.fround(m.positions[4]*.2));
 assert.deepEqual([...a.objects[0].mesh.indices],[...m.indices]);assert.equal(a.objects[0].mesh.positions[3],m.positions[3]);assert.equal(a.objects[0].mesh.positions[8],m.positions[8]);
 assert.notDeepEqual(a.objects[0].mesh.normals,m.normals);assert.strictEqual(a.objects[0].material,water.material);assert.strictEqual(a.objects[1],stone);assert.strictEqual(a.camera,f.camera);
 assert.strictEqual(dampWaterGeometry(f,{strength:.2,level:0}).objects[0].mesh,a.objects[0].mesh);
 assert.throws(()=>dampWaterGeometry(f,{strength:-1}),RangeError);
});
