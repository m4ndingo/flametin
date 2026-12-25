import {test} from 'node:test';import assert from 'node:assert/strict';import {traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL} from '../src/webgpu-shaders.js';import {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL} from '../src/webgpu-diagnostics.js';
test('Schlick Fresnel handles only tiny cosine roundoff in all physical traversals',()=>{
 const line=s=>s.match(/fn fresnel\(vh:f32,f0:vec3f\)->vec3f\{[^}]+\}/)?.[0],source=line(traceWGSL);assert.match(source,/if\(vh>1\.0&&vh<=1\.00001\)\{return f0;\}/);
 for(const s of [traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL,diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL])assert.equal(line(s),source);
 const vh=1+2**-23;assert.equal(Math.fround(vh),1.0000001192092896);assert.ok(1-vh<0);const ratio=x=>x>1&&x<=1.00001?.04:.04+.96*(1-x)**5;assert.equal(ratio(vh),.04);assert.ok(Number.isNaN(ratio(NaN)));assert.notEqual(ratio(1.01),.04);for(const v of [0,.3,.8,1])assert.equal(ratio(v),.04+.96*(1-v)**5);
});
