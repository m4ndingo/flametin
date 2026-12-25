import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rasterPointLights,rasterMaterialKind} from '../src/renderer.js';
test('point-light bridge packs no-light defaults, authored sRGB vectors and cap of 8',()=>{
 assert.deepEqual(rasterPointLights(undefined),[]);
 assert.deepEqual(rasterPointLights([]),[]);
 const light={position:[1,2,3],color:[.2,.3,.4],intensity:12};
 const inputs=Array.from({length:10},(_,i)=>({...light,position:[i,2,3]}));
 const result=rasterPointLights(inputs);
 assert.equal(result.length,8);assert.deepEqual(result[0],{...light,position:[0,2,3]});assert.equal(result[7].position[0],7);
 result[0].position[0]=100;assert.equal(inputs[0].position[0],0);
 assert.deepEqual(rasterPointLights([{...light,intensity:-1},{...light,position:[NaN,2,3]},{...light,color:'#ff0000'}]),[{...light,color:[1,0,0]}]);
});

test('raster ice and snow opt into specialized material response; all legacy kinds retain default',()=>{assert.equal(rasterMaterialKind('ice'),18);assert.equal(rasterMaterialKind('glacial-ice'),18);assert.equal(rasterMaterialKind('snow'),19);for(const k of ['water','masonry','rock','weathered-rock','leaf','wood',null,undefined])assert.equal(rasterMaterialKind(k),0);});
