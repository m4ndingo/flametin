import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bakeCoupledFloatingSphere as bake,sphericalCapVolume} from '../src/coupled-water.js';
const sim=bake();
const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b} by more than ${tol}`);

test('sphere cap volume has analytic empty, half-full and full limits',()=>{
 const r=.34,V=4*Math.PI*r**3/3;
 assert.equal(sphericalCapVolume(r,-.1),0);
 near(sphericalCapVolume(r,r),V/2,1e-14);
 near(sphericalCapVolume(r,2*r),V,1e-14);
 near(sphericalCapVolume(r,3*r),V,1e-14);
});
test('free fall precedes coupling, then flotation approaches Archimedes',()=>{
 const r=sim.radius,t=.95;
 const before=sim.at(t),hit=sim.at(sim.contact),end=sim.at(10);
 near(before.y,1.3-.5*9.81*(t-.65)**2,.007);
 assert.equal(before.fraction,0);
 near(sim.sample(t,.8,0).height,0,1e-12);
 near(sim.contact,.65+Math.sqrt(2*(1.3-r)/9.81),.009);
 assert.ok(hit.vy<-4 && hit.vy>-4.7);
 assert.ok(sim.minY<-.15 && sim.minY>-.27);
 near(end.fraction,.45,.004);
 assert.ok(Math.abs(end.vy)<.02);
 near(end.buoyancyForce,sim.metrics.ballMass*9.81,10);
});
test('finite-volume free surface conserves displaced cap volume',()=>{
 assert.ok(sim.metrics.volumeError<1e-11);
 for(const t of [0,1.225,1.5,2,6,9,10]){
  const k=sim.frameTimes.findIndex(v=>Math.abs(v-t)<1e-7);
  if(k<0)continue;
  const total=sim.frames[k].reduce((a,v)=>a+v,0)*sim.grid.dx**2;
  near(total,sim.at(t).submergedVolume,1e-8);
 }
 assert.ok(sim.metrics.minDepth>0);
 assert.ok(sim.metrics.cfl<.9);
 assert.ok(sim.metrics.peakWaveEnergy>20);
 assert.ok(sim.metrics.endWaveEnergy<sim.metrics.peakWaveEnergy*.005);
});
test('wavefront propagates to distant cells rather than instant ring animation',()=>{
 const local=sim.sample(1.2,.30,.12),far=sim.sample(1.2,1.45,.12);
 assert.ok(local.height>.02);
 assert.ok(Math.abs(far.height)<.001);
 const later=sim.sample(1.65,1.45,.12);
 assert.ok(Math.abs(later.height)>.005);
 assert.ok(Number.isFinite(later.slopeX)&&Number.isFinite(later.slopeZ));
 assert.ok(Math.abs(sim.sample(8,.3,.12).height-sim.sample(8,1.45,.12).height)<.01);
});
test('local free-surface feedback materially affects penetration',()=>{
 const control=bake({feedback:false});
 assert.ok(Math.abs(sim.minY-control.minY)>.035);
 assert.equal(control.at(1.2).waterY,0);
 assert.ok(sim.at(1.2).waterY>.04);
 assert.ok(Math.abs(sim.at(1.2).waterVY)>.3);
});
test('halving dt and refining grid converge on contact, penetration, displacement and energy',()=>{
 const fineTime=bake({dt:1/480}),fineGrid=bake({spacing:.045,dt:1/360});
 for(const fine of [fineTime,fineGrid]){
  near(fine.contact,sim.contact,.009);
  near(fine.minY,sim.minY,.006);
  near(fine.at(10).fraction,sim.at(10).fraction,.004);
  near(fine.metrics.peakEta,sim.metrics.peakEta,.009);
  near(fine.metrics.peakWaveEnergy,sim.metrics.peakWaveEnergy,3);
  assert.ok(fine.metrics.volumeError<1e-11);
 }
});
test('landing event is deterministic, local, energy limited and net volume neutral',()=>{
 const landing={time:2,x:1,z:0,radius:.1,volume:.00005,amplitude:.013,energy:.005};
 const s=bake({landingEvents:[landing]});
 const again=bake({landingEvents:[landing]});
 assert.equal(s.metrics.landingEventsApplied,1);
 assert.ok(s.metrics.landingEnergy<=landing.energy+1e-12);
 assert.ok(s.metrics.landingEnergy>0);
 assert.ok(s.metrics.volumeError<1e-11);
 assert.ok(Math.abs(s.surfaceAt(2,1,0)-sim.surfaceAt(2,1,0))>.002);
 assert.deepEqual(s.frames[48],again.frames[48]);
 assert.deepEqual(s.at(5),again.at(5));
});
test('wet mask blocks waves across a dry barrier and samples dry space consistently',()=>{
 const domainContains=(x,z)=>Math.abs(x)<1.9&&Math.abs(z)<1.3&&Math.abs(x)>.18;
 const s=bake({basinRadiusX:2,basinRadiusZ:1.4,ballX:-.6,ballZ:0,domainContains,depthAt:()=>.4,release:1.9,duration:2,
  landingEvents:[{time:.2,x:-.8,z:0,radius:.1,amplitude:.015,energy:.05}]});
 assert.ok(Math.abs(s.surfaceAt(.2,-.8,0))>.001);
 near(s.surfaceAt(.7,.5,0),0,1e-12);
 assert.equal(s.sample(1,0,0).wet,false);
 near(s.surfaceAt(1,0,0),0,1e-12);
 assert.ok(s.metrics.volumeError<1e-11);
});
test('shallow regions cannot become negative or silently lose volume',()=>{
 const s=bake({duration:3,depthAt:(x,z)=>Math.max(.018,.7*(1-Math.hypot(x/2.3,z/1.77)**3))});
 assert.ok(s.metrics.minDepth>0);
 assert.ok(s.metrics.volumeError<1e-11);
 assert.ok(s.metrics.limiterActivations>0);
});
test('invalid dimensions, unstable Courant steps and oversize budgets fail explicitly',()=>{
 assert.throws(()=>bake({radius:-1}),/invalid/);
 assert.throws(()=>bake({dt:.02,spacing:.05}),/CFL/);
 assert.throws(()=>bake({spacing:.001}),/budget/);
 assert.throws(()=>bake({landingEvents:[{time:1,x:0,z:0,radius:0}]}),/landing event/);
});
