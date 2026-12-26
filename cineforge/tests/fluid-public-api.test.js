import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as pkg from 'cineforge-procedural';
import * as engine from '../src/engine.js';
import * as water from '../src/coupled-water.js';
import * as contact from '../src/water-contact.js';
import * as splash from '../src/fluid-splash.js';
const modules=[[water,['bakeCoupledFloatingSphere','sphericalCapVolume']],[contact,['createSphereWaterContact','radialWaterBoundary','buildSphereContactWaterMesh']],[splash,['createSplashSystem','signedMeshVolume']]];

test('fluid public APIs are the actual reusable module functions, not wrappers',()=>{
 for(const [module,names] of modules)for(const name of names){
  assert.equal(typeof pkg[name],'function',`${name} package export`);
  assert.equal(pkg[name],module[name]);
  assert.equal(engine[name],module[name]);
 }
});
test('public fluid APIs compose in a different procedural pool without scene imports',()=>{
 const contains=(x,z)=>Math.hypot(x/1.35,z/1.1)<1;
 const options={ballX:.12,ballZ:-.06,radius:.2,densityRatio:.55,initialY:.55,duration:1.8,release:0,basinRadiusX:1.35,basinRadiusZ:1.1,domainContains:contains,depthAt:()=>.45,spacing:.07};
 const first=engine.bakeCoupledFloatingSphere(options);
 assert.ok(first.contact!==null);
 const droplets=engine.createSplashSystem({impactTime:first.contact,impactSpeed:first.at(first.contact).vy,ballRadius:options.radius,centerX:options.ballX,centerZ:options.ballZ,densityRatio:options.densityRatio,dropCount:16,surfaceAt:first.surfaceAt});
 const sim=engine.bakeCoupledFloatingSphere({...options,landingEvents:droplets.landingEvents});
 const t=first.contact+.14;
 const c=engine.createSphereWaterContact({center:[options.ballX,sim.at(t).y,options.ballZ],radius:options.radius,sample:(x,z)=>sim.surfaceAt(t,x,z),time:t,angularSamples:32});
 const m=engine.buildSphereContactWaterMesh(c,{outerRadius:engine.radialWaterBoundary(c.center,contains,1.8),thetaSegments:32,radialSegments:12});
 assert.ok(m.positions instanceof Float32Array&&m.indices instanceof Uint32Array&&m.normals instanceof Float32Array);
 assert.ok(m.indices.length>0&&m.positions.every(Number.isFinite));
 assert.ok(sim.metrics.volumeError<1e-10);
 assert.ok(droplets.sample(t,sim.surfaceAt,sim.at).objects.length>0);
 assert.ok(pkg.sphericalCapVolume(.2,.2)>0);
});
