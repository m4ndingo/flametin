import {film as current} from './research-arcus-refine08-combined.js';
/** No geometry, material, camera, textures, core shaders, or catalogue changes.
 * Three isolated lighting families are exposed for matched image tests.
 * Baseline remains canonical. Clear-sky uses the engine's existing directional
 * sky facility with zero cloud coverage, preserving daylight/background
 * intensity independently of diffuse sky fill. No image-derived lookup.
 */
export const settings=Object.freeze({
 sunsetSun:Object.freeze({direction:Object.freeze([-.976,.18,.12]),color:Object.freeze([1,.76,.49]),intensity:3.0,angularRadius:.035}),
 strongerKey:Object.freeze({intensity:3.8}),
 clearAir:Object.freeze({skyTop:Object.freeze([.26,.48,.76]),skyHorizon:Object.freeze([.57,.69,.82]),fogColor:Object.freeze([.58,.65,.76]),fogDensity:.009,clouds:Object.freeze({enabled:true,coverage:0,scale:1.6,elevation:1,haze:.055,azimuth:15,sunDisk:.7})}),
 clearAirDeep:Object.freeze({skyTop:Object.freeze([.16,.35,.64]),skyHorizon:Object.freeze([.46,.60,.78]),fogColor:Object.freeze([.58,.65,.76]),fogDensity:.009,clouds:Object.freeze({enabled:true,coverage:0,scale:1.6,elevation:1,haze:.025,azimuth:15,sunDisk:.7})}),
 balance:Object.freeze({ambient:.43}),
});
export function applyArcusLighting(frame,variant){
 if(variant==='baseline')return frame;
 if(!['sun','sky','sky-deep','balance','sun-sky-deep','sun-sky-deep-brighter'].includes(variant))throw Error('Unknown ARCUS light study variant');
 const sun=variant.startsWith('sun')?{...frame.sun,...settings.sunsetSun,...(variant.endsWith('-brighter')?settings.strongerKey:{})}:frame.sun;
 const sky=variant.includes('sky-deep')?settings.clearAirDeep:variant==='sky'||variant.startsWith('sun-sky')?settings.clearAir:{};
 const balance=variant==='balance'||variant.endsWith('-balance')?settings.balance:{};
 const environment=variant==='sun'?frame.environment:{...frame.environment,...sky,...balance};
 return {...frame,sun,environment};
}
export function createArcusLightStudy(variant){
 return {...current,id:'arcus-light-'+variant,title:'ARCUS · Ensayo '+variant,
 description:'Frozen ARCUS geometry, original materials and camera. Lighting or atmosphere only; no reference asset sampled.',
 frame:t=>applyArcusLighting(current.frame(t),variant)};
}
export const films=['baseline','sun','sky','sky-deep','balance','sun-sky-deep','sun-sky-deep-brighter'].map(createArcusLightStudy);
export const film=films[0];export default film;
