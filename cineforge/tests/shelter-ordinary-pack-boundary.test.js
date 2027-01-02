import test from 'node:test';
import assert from 'node:assert/strict';
import {plateFrame} from '../examples/shelter-materials.js';
import {assertShelterLiveFrame} from '../src/shelter-materials.js';
import {prepareOrdinaryGpuFrame} from '../src/gpu-preparation-core.js';
import {checkPreparedResult} from '../src/gpu-preparation-contract.js';
const opts={width:64,height:36,traversalDetail:'escape-left-first'};
const plate=t=>plateFrame(t,16/9);
const obj=f=>f.objects.find(o=>o.material.kind==='mineral-translucent');
test('actual ordinary Worker pack rejects all Shelter fields, including authored tags an ABI8 pack would erase',()=>{
  const valid=plate(1);assert(assertShelterLiveFrame(valid));
  assert.throws(()=>prepareOrdinaryGpuFrame(valid,opts),/Shelter materials/);
  for(const [key,value] of [['shelterCoordinateSpace','object'],['opacity',.5],['subsurface',.5]]){
    const f=plate(1),o=obj(f);assert(o);o.material={...o.material,[key]:value};
    assert.throws(()=>assertShelterLiveFrame(f),/Shelter/);
    assert.throws(()=>prepareOrdinaryGpuFrame(f,opts),/Shelter materials/);
  }
});
test('stock neutral plate accepts exact ordinary pack; receiver rejects Shelter kinds and fractional alpha without recomputing BVH',()=>{
  const f=plate(0),prepared=prepareOrdinaryGpuFrame(f,opts);
  assert.equal(checkPreparedResult(prepared,opts),prepared);
  const copy=()=>({...prepared,scene:{...prepared.scene,materials:prepared.scene.materials.slice()}});
  for(const kind of [51,52,53,54,55,51.25]){const bad=copy();bad.scene.materials[7]=kind;assert.throws(()=>checkPreparedResult(bad,opts),/Shelter materials/);}
  assert.equal(checkPreparedResult(prepared,opts),prepared);
});
