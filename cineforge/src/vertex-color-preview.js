/** Isolated continuous RGB relative multiplier preview shader derivation.
 * Original mesh, source geometry buffers, triangle/index order and all stock
 * shader strings remain untouched. Only an explicit dry frame variant uses
 * this smooth per-vertex signed delta stream. */
import {vertexColorMultiplierRoute} from './vertex-color-multiplier.js';
import {vertexColorOptIn,assertPlainVertexColorOptions,inspectVertexColorObjectsBeforeRect} from './vertex-color-entry.js';
function once(src,from,to){if(src.split(from).length!==2)throw Error('Vertex color P shader anchor missing/duplicated');return src.replace(from,to);}
export const VERTEX_COLOR_P_BUDGET=Object.freeze({taggedObjects:8,totalTaggedVertices:262144});
// Rect's existing scope guard iterates frame.objects before its own tag check.
// Prevent accessor execution at that narrow boundary, while preserving Rect
// error precedence for normal authored data descriptors.
export function assertVertexColorPreviewDataBeforeRect(frame,options={}){
 const objects=inspectVertexColorObjectsBeforeRect(frame);
 const explicit=vertexColorOptIn(options)||objects?.some(o=>o&&(typeof o==='object'||typeof o==='function')&&'vertexColorMultiplier' in o);
 if(explicit)assertPlainVertexColorOptions(options);
 if(explicit&&frame&&typeof frame==='object')for(const k of Reflect.ownKeys(frame))if(!Object.hasOwn(Object.getOwnPropertyDescriptor(frame,k),'value'))throw Error('Vertex color P: frame fields must be own data');
}
export function vertexColorPreviewRoute(frame,options={}){
 assertVertexColorPreviewDataBeforeRect(frame,options);
 const route=vertexColorMultiplierRoute(frame,{enabled:vertexColorOptIn(options)});
 if(route&&(options.inspectionReceiver||options._reflectionPass||options._transmissionPass))throw Error('Vertex color P: dry ordinary preview only');
 if(route){
  const vertices=[...route.values()].reduce((n,v)=>n+v.vertexCount,0);
  if(route.size>VERTEX_COLOR_P_BUDGET.taggedObjects||vertices>VERTEX_COLOR_P_BUDGET.totalTaggedVertices)throw Error('Vertex color P: tagged stream budget exceeded');
  for(const o of route.keys()){const m=o.mesh;if(!m.positions.every(Number.isFinite)||!m.normals.every(Number.isFinite)||!m.indices.every(i=>i<m.positions.length/3))throw Error('Vertex color P: invalid finite source vertex/index data');}
 }
 return route;
}
export function vertexColorRasterSources(stock,active=false){
 if(!active)return stock;
 const VERTEX=once(once(stock.VERTEX,
  'layout(location=2) in float aGrowth;\nuniform mat4 uModel,uVP,uLightVP;',
  'layout(location=2) in float aGrowth;\nlayout(location=3) in vec3 aVertexColorDelta;\nsmooth out highp vec3 vVertexColorDelta;\nuniform mat4 uModel,uVP,uLightVP;'),
  'vWorld=w.xyz; vLocal=aPos;vGrowth=aGrowth;',
  'vWorld=w.xyz; vLocal=aPos;vGrowth=aGrowth;vVertexColorDelta=aVertexColorDelta;');
 const FRAGMENT=once(once(stock.FRAGMENT,
  'uniform vec3 uColor,uEye,uLight,uSunColor,uFogColor,uHorizon,uSkyTop,uResolution;',
  'uniform vec3 uColor,uEye,uLight,uSunColor,uFogColor,uHorizon,uSkyTop,uResolution;\nsmooth in highp vec3 vVertexColorDelta;'),
  'vec3 base=linearize(clamp(uColor,0.,1.));',
  'vec3 base=clamp(linearize(clamp(uColor,0.,1.))*(vec3(1.)+vVertexColorDelta),0.,1.);');
 return {...stock,VERTEX,FRAGMENT};
}
