import test from 'node:test';
import assert from 'node:assert/strict';
import {film as old} from '../examples/research-lumen-active.js';
import {film as ocean} from '../examples/research-lumen-far-swell.js';
import {film as coast} from '../examples/research-lumen-flakes-feather.js';
import {film as active} from '../examples/research-lumen-v2-active.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,setParameterMode} from '../src/project-parameters.js';
import {createProjectCatalog} from '../src/project-catalog.js';

const byId=f=>Object.fromEntries(f.objects.map(o=>[o.id,o]));
test('LUMEN selected geometry preserves all non-target objects and original lighting, camera and material state',()=>{
 const t=4,a=old.frame(t),b=active.frame(t),c=byId(b),ob=byId(ocean.frame(t)),cb=byId(coast.frame(t));
 for(const k of ['camera','sun','environment','lights'])assert.deepEqual(a[k],b[k]);
 for(const o of a.objects){
  assert.deepEqual(o.material,c[o.id].material);
  if(!['lumen-ocean-water','lumen-promontory-bedrock'].includes(o.id))assert.deepEqual(o,c[o.id]);
 }
 assert.deepEqual(c['lumen-ocean-water'].mesh,ob['lumen-ocean-water'].mesh);
 assert.deepEqual(c['lumen-promontory-bedrock'].mesh,cb['lumen-promontory-bedrock'].mesh);
 assert.equal(b.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),297071);
});
test('LUMEN light A/B is effective and leaves new geometry intact; deterministic t4 and animated t8 ocean',()=>{
 const a=active.frame(4),b=active.frame(8),repeat=active.frame(4),s=createProjectParameters(active.id);
 assert.deepEqual(repeat,a);const aa=byId(a),bb=byId(b);
 assert.strictEqual(aa['lumen-promontory-bedrock'].mesh,bb['lumen-promontory-bedrock'].mesh);
 assert.notDeepEqual(aa['lumen-ocean-water'].mesh.positions,bb['lumen-ocean-water'].mesh.positions);
 assert.strictEqual(applyProjectParameters(a,s),a);
 const edited=updateProjectParameter(s,'sunIntensity',.6),f=applyProjectParameters(a,edited);
 assert.equal(f.sun.intensity,a.sun.intensity*.6);assert.strictEqual(f.objects,a.objects);assert.strictEqual(f.camera,a.camera);
 assert.strictEqual(applyProjectParameters(a,setParameterMode(edited,'A')),a);
});
test('old mutable LUMEN link resolves selected v2 module; official project ID/time preserved',async()=>{
 const catalog=createProjectCatalog();
 const result=await catalog.fromQuery(new URLSearchParams('film=lumen&module=research-lumen-active.js&t=4'));
 assert.equal(result.film.id,'lumen');
 assert.equal(result.film.frame(4).objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),297071);
});
