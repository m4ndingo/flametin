import {shelterFrame,assertShelterLiveFrame} from './shelter-materials.js';
/** Legacy native P/R programs do not load these opt-in shader variants.
 * Reject rather than let valid experiment metadata produce stock pictures.
 * This is a route refusal, not an implementation of native PBR/atmosphere. */
import {atmosphereFrameEnabled} from './physical-atmosphere.js';
import {clearcoatFrameEnabled} from './pbr-clearcoat-study.js';
import {energySubstrateFrameEnabled} from './pbr-substrate-energy.js';

export function denyRestrictedExperimentalNative(frame, backend) {
  const shelter=shelterFrame(frame);
  const name=atmosphereFrameEnabled(frame)?'Physical atmosphere':
    energySubstrateFrameEnabled(frame)?'Paired-Fresnel substrate':
    clearcoatFrameEnabled(frame)?'Clearcoat':
    backend!=='R'&&shelter?'Shelter materials':null;
  if(name)throw Error(`${name}: legacy native ${backend} cannot render the active experimental route; use the browser WebGL2 P or WebGPU R route`);
  if(shelter)assertShelterLiveFrame(frame);
  return frame;
}
