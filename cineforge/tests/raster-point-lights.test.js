import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rasterPointLights,rasterMaterialKind} from '../src/renderer.js';
test('point-light bridge packs no-light defaults, authored sRGB vectors, spots and cap of 16',()=>{
 assert.deepEqual(rasterPointLights(undefined),[]);
 assert.deepEqual(rasterPointLights([]),[]);
 const light={position:[1,2,3],color:[.2,.3,.4],intensity:12};
 assert.throws(()=>rasterPointLights(Array(17).fill(light)),/at most 16/);
 const inputs=Array.from({length:16},(_,i)=>({...light,position:[i,2,3]}));
 const result=rasterPointLights(inputs);
 assert.equal(result.length,16);assert.deepEqual(result[0].position,[0,2,3]);assert.deepEqual(result[0].color,light.color);assert.equal(result[0].intensity,light.intensity);assert.equal(result[0].isSpot,false);assert.equal(result[15].position[0],15);
 result[0].position[0]=100;assert.equal(inputs[0].position[0],0);
 assert.deepEqual(rasterPointLights([{...light,intensity:-1},{...light,position:[NaN,2,3]},{...light,color:'#ff0000'}]),[{...light,color:[1,0,0]}]);
 const spot=rasterPointLights([{...light,direction:[0,-2,0],innerAngle:.2,outerAngle:.5}]);
 assert.equal(spot.length,1);assert.deepEqual(spot[0].direction,[0,-1,0]);assert.ok(Math.abs(spot[0].cosInner-Math.cos(.2))<1e-6);assert.ok(Math.abs(spot[0].cosOuter-Math.cos(.5))<1e-6);
});

test('raster ice and snow opt into specialized material response; all legacy kinds retain default',()=>{assert.equal(rasterMaterialKind('ice'),18);assert.equal(rasterMaterialKind('glacial-ice'),18);assert.equal(rasterMaterialKind('snow'),19);for(const k of ['water','masonry','rock','weathered-rock','leaf','wood',null,undefined])assert.equal(rasterMaterialKind(k),0);});
