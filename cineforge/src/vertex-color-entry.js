/** Explicit direct authored P / stock-fast R still entry. Other callers must
 * reject tagged data rather than dropping it in an unsupported renderer.
 * No automatic flag inferred from metadata, URL, material or neutral values. */
import {inspectVertexColorFrameObjects} from './vertex-color-multiplier.js';
import {resolveRectLightRoute} from './rect-light-route.js';

// Only on malformed object-array inspection: preserve the existing Rect error
// family without evaluating a getter or relaxing either route.
export function inspectVertexColorObjectsBeforeRect(frame){
 try{return inspectVertexColorFrameObjects(frame);}catch(error){
  if(frame&&typeof frame==='object'&&'areaLights' in frame)resolveRectLightRoute(frame);
  throw error;
 }
}

export function hasAuthoredVertexColor(frame){
 const objects=inspectVertexColorObjectsBeforeRect(frame);
 return !!objects?.some(o=>o!==null&&(typeof o==='object'||typeof o==='function')&&'vertexColorMultiplier' in o);
}
export function vertexColorOptIn(options){
 if(!options||(typeof options!=='object'&&typeof options!=='function')||!('vertexColorExperiment' in options))return false;
 const d=Object.getOwnPropertyDescriptor(options,'vertexColorExperiment');
 if(!d?.enumerable||!Object.hasOwn(d,'value')||typeof d.value!=='boolean')throw Error('Vertex RGB multiplier: explicit own boolean vertexColorExperiment option required');
 return d.value;
}
export function assertPlainVertexColorOptions(options){
 if(!options||Object.getPrototypeOf(options)!==Object.prototype||Reflect.ownKeys(options).some(k=>typeof k!=='string'||!Object.hasOwn(Object.getOwnPropertyDescriptor(options,k),'value')))throw Error('Vertex RGB multiplier: direct render options must be plain own data');
}
export function denyVertexColorOffline(frame,label='Worker/animation/export/viewer route'){
 if(hasAuthoredVertexColor(frame))throw Error('Vertex RGB multiplier: '+label+' unsupported; use explicit direct P or stock-fast R still API');
 return frame;
}
