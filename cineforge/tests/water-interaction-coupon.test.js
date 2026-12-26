import {test} from 'node:test';
import assert from 'node:assert/strict';
import {film,films,prepareWaterInteractionCoupon} from '../examples/water-interaction-coupon.js';
import {createProjectCatalog} from '../src/project-catalog.js';
test('neutral water coupon uses shared physical simulation and verifies all selected frames',()=>{
 const {simulation,splash}=prepareWaterInteractionCoupon();assert.equal(simulation,prepareWaterInteractionCoupon().simulation);assert.ok(simulation.contact!==null);assert.ok(simulation.metrics.volumeError<1e-10);assert.ok(splash.landingEvents.length>0);
 const t=simulation.contact+.15,a=film.frame(t),b=films.find(f=>f.id.endsWith('-reflection')).frame(t),c=films.find(f=>f.id.endsWith('-splash')).frame(t);
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.objects.map(o=>o.id),b.objects.map(o=>o.id));
 assert.ok(a.objects.find(o=>o.id==='water-surface').material.planarReflection);assert.equal(b.objects.find(o=>o.id==='water-surface').material.planarReflection,false);
 assert.ok(a.objects.some(o=>o.category==='spray'));assert.ok(!c.objects.some(o=>o.category==='spray'));
 for(const t of [0,simulation.contact+.14,2,6])for(const o of film.frame(t).objects){assert.ok(o.mesh.positions.every(Number.isFinite));assert.ok(o.mesh.indices.every(i=>i<o.mesh.positions.length/3));}
 assert.ok(Math.abs(simulation.at(6).fraction-.55)<.05);
});
test('public coupon direct-module link works without adding official studies or local drafts',async()=>{
 const catalog=createProjectCatalog(),before=catalog.studies.length;
 const result=await catalog.fromQuery(new URLSearchParams({module:'water-interaction-coupon.js',film:'water-interaction-no-meniscus',t:'1'}));
 assert.equal(result.film.id,'water-interaction-no-meniscus');assert.equal(result.time,1);assert.equal(catalog.studies.length,before);assert.ok(catalog.link('./gpu.html',result.film,result.time).includes('water-interaction-coupon.js'));
});
