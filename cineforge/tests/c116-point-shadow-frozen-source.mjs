/** Test-only exact historical inverse. NEVER imported by ordinary or native
 * production routes. Retain the original golden hashes and verify the actual
 * new helper and both call sites at their exact unique boundaries before
 * projecting a source for comparison against a pre-C116 certificate. */
import assert from 'node:assert/strict';
const helper=`// Point-light visibility is a finite segment, distinct from the q-based
// lighting direction/attenuation. Re-aim from the existing offset receiver
// to the actual light, excluding only a small floating-point endpoint margin.
// A visible opaque lamp mesh must not enclose the mathematical point emitter.
fn pointVisible(q:vec3f,side:vec3f,lightPos:vec3f,source:u32)->bool{
 let origin=rayOffset(q,side);let z=lightPos-origin;let len=length(z);
 let eps=max(0.000002,len*0.000002);
 if(len<=eps){return false;}
 return intersect(origin,z/len,len-eps,true,source).index==MISS;
}
`;
const callA='  if(!pointVisible(q,-gn,light.positionPower.xyz,source)){return vec3f(0);}';
const callB=' if(!pointVisible(q,gn,light.positionPower.xyz,source)){return vec3f(0);}';
const oldA='  if(intersect(rayOffset(q,-gn),l,max(.0001,dist-.018),true,source).index!=MISS){return vec3f(0);}';
const oldB=' if(intersect(rayOffset(q,gn),l,max(.0001,dist-.018),true,source).index!=MISS){return vec3f(0);}';
function exactly(s,a){assert.equal(s.split(a).length,2,'C116 expected exactly one: '+a.slice(0,90));}
export function preC116PointShadowSource(source){
 assert.equal(typeof source,'string');
 exactly(source,helper);exactly(source,'fn pointVisible(');exactly(source,'fn pointDirect(');exactly(source,'fn pointLights(');
 exactly(source,callA);exactly(source,callB);
 assert(source.includes(helper+'fn pointDirect('),'C116 helper adjacent to pointDirect');
 const a=source.indexOf('fn pointDirect('),b=source.indexOf('fn pointLights(',a),p=source.indexOf(callA),q=source.indexOf(callB);
 assert(a<p&&p<q&&q<b,'C116 two branches inside pointDirect');
 assert(!source.includes(oldA)&&!source.includes(oldB),'mixed old/new endpoint bodies');
 return source.replace(helper,'').replace(callA,oldA).replace(callB,oldB);
}
