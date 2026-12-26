// Use `tsc --noEmit --strict --skipLibCheck --module nodenext --target ES2022 tests/fluid-public-api-types.ts`.
import { bakeCoupledFloatingSphere, createSplashSystem, createSphereWaterContact, radialWaterBoundary, buildSphereContactWaterMesh, signedMeshVolume } from 'cineforge-procedural';
import type { CoupledFloatingSphere, CoupledFloatingSphereOptions, CoupledSphereState, CoupledSurfaceSample, CoupledWaterLandingEvent, SplashSystem, SphereWaterContact, Mesh } from 'cineforge-procedural';
import { sphericalCapVolume } from '../src/engine.js';
const options: CoupledFloatingSphereOptions = { radius: .34, ballX: 0, ballZ: 0, domainContains: (x,z)=>Math.hypot(x,z)<2, depthAt: ()=>.7 };
const first: CoupledFloatingSphere = bakeCoupledFloatingSphere(options);
if (first.contact !== null) {
  const spray: SplashSystem = createSplashSystem({ impactTime:first.contact, impactSpeed:first.at(first.contact).vy, surfaceAt:first.surfaceAt });
  const events: readonly CoupledWaterLandingEvent[] = spray.landingEvents;
  const sim: CoupledFloatingSphere = bakeCoupledFloatingSphere({...options,landingEvents:events});
  const p: CoupledSphereState = sim.at(2);
  const wave: CoupledSurfaceSample = sim.sample(2,0,0);
  const y: number = wave.y;
  const contact: SphereWaterContact = createSphereWaterContact({ center:[0,p.y,0], radius:.34, sample:(x,z)=>sim.surfaceAt(2,x,z) });
  const mesh: Mesh = buildSphereContactWaterMesh(contact,{outerRadius:radialWaterBoundary(contact.center,(x,z)=>Math.hypot(x,z)<2,3)});
  const volume: number = signedMeshVolume(mesh) + sphericalCapVolume(.34,y);
  void volume;
}
// Deliberate invalid calls: compiler must reject misspelled options and wrong units type.
// @ts-expect-error typo
bakeCoupledFloatingSphere({ densityRation: .45 });
// @ts-expect-error invalid callback result
bakeCoupledFloatingSphere({ domainContains: (x,z)=>x+z });
